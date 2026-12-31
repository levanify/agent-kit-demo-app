/** Kit with one product in memory, and Doc Parser, as this app reaches them. */
import { EventEmitter, once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { setTimeout } from "node:timers/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

async function listen(port: number, handler: RequestListener) {
  const server = createServer(handler).listen(port, "127.0.0.1");
  await once(server, "listening");
  return () => {
    server.close();
    server.closeAllConnections();
  };
}

type Values = Record<string, string | number>;
type Edit = { edit: string; table: string; records: { values: Values }[] };
/** Tables, as much of it as the tour uses, with the bases of each person apart. */
export async function pretendKit(port: number) {
  const calls: { name: string; token: string }[] = [];
  const arrivals = new EventEmitter();
  const kit = {
    calls,
    /** The next call to change a base is lost after it was done, as when a connection breaks. */
    breaksOnce: false,
    /** Every answer takes this long, in ms. */
    waits: 0,
    /** Waits until somebody asks it something. */
    asked: () => once(arrivals, "asked"),
    close: () => {},
  };
  const bases = new Map<string, Edit[]>();
  function run(name: string, input: Record<string, unknown>) {
    if (name === "tables_create_base") {
      const base = `a_${bases.size}`;
      bases.set(base, []);
      return { base, revision: 0, address: `http://localhost:1/#${base}` };
    }
    const base = bases.get(String(input.base));
    if (!base) throw new Error("There is no such base.");
    if (name === "tables_edit_base") {
      base.splice(0, base.length, ...(input.edits as Edit[]));
      return { revision: 1 };
    }
    const added = base.find(({ edit, table }) => edit === "addRecords" && table === input.table);
    const records = (added?.records ?? []).map(({ values }, at) => ({
      id: `r_${at}`,
      values: {
        ...values,
        ...("EBITDA" in values && {
          "Net debt to EBITDA": Number(values["Net debt"]) / Number(values.EBITDA),
        }),
      },
    }));
    return { records };
  }
  kit.close = await listen(port, async (request, response) => {
    arrivals.emit("asked");
    if (kit.waits) await setTimeout(kit.waits);
    if (request.method !== "POST") return response.writeHead(405).end();
    const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
    const server = new Server({ name: "kit", version: "1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: ["create_base", "edit_base", "read_records"].map((name) => ({
        ...{ name: `tables_${name}`, inputSchema: { type: "object" as const } },
      })),
    }));
    server.setRequestHandler(
      CallToolRequestSchema,
      ({ params: { name, arguments: input = {} } }) => {
        calls.push({ name, token });
        const structuredContent = run(name, input);
        if (kit.breaksOnce && name === "tables_edit_base") {
          kit.breaksOnce = false;
          throw new Error("The connection broke.");
        }
        return { content: [], structuredContent };
      },
    );
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport as Parameters<typeof server.connect>[0]);
    return transport.handleRequest(request, response);
  });
  return kit;
}

/** Reads every file as this text. */
export const pretendParser = (port: number, text: string) =>
  listen(port, (request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (request.headers["x-api-key"] !== "parser-key" && pathname !== "/ready")
      return response.writeHead(401).end();
    const said = pathname.startsWith("/v1/result")
      ? { status: "success", document: { md_content: text } }
      : { task_id: "t", task_status: "success" };
    return response.writeHead(200).end(JSON.stringify(said));
  });
