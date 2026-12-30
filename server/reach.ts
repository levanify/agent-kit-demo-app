import type { People } from "@agent-access/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { kitResource, products, type ProductId } from "./settings.ts";

export class NotAllowed extends Error {}
export type Reach = ReturnType<typeof reach>;
export function reach(people: People, organization: string) {
  return (person: string, signal?: AbortSignal) => {
    const grant = async () => {
      const allowed = (await people.passes?.reachable(person))?.find(
        (p) => p.resource === kitResource,
      )?.allowed;
      return allowed?.organization === organization ? allowed : null;
    };
    // This object lives for one step. Recheck the grant on each request.
    let catalog: Tool[] | undefined;
    async function usingKit<T>(
      work: (client: Client, tools: Tool[]) => Promise<T>,
    ) {
      const client = new Client({ name: "agent-kit-tour", version: "0.2.0" });
      const deadline = AbortSignal.timeout(55000);
      const transport = new StreamableHTTPClientTransport(
        new URL(kitResource),
        {
          fetch: async (url, init) => {
            if (String(url) !== kitResource)
              throw new NotAllowed("Unexpected Kit endpoint");
            const pass = await people.passes?.get(person, kitResource);
            if (!pass || !(await grant()))
              throw new NotAllowed(
                "Allow Agent Kit for the demo organization first.",
              );
            const headers = new Headers(init?.headers);
            headers.set("authorization", "Bearer " + pass.token);
            headers.set("x-kit-client", "tour");
            return fetch(url, {
              ...init,
              headers,
              redirect: "error",
              signal: AbortSignal.any([
                deadline,
                ...(signal ? [signal] : []),
                ...(init?.signal ? [init.signal] : []),
              ]),
            });
          },
        },
      );
      try {
        await client.connect(transport);
        if (catalog) return await work(client, catalog);
        const tools: Tool[] = [];
        const seen = new Set<string>();
        let cursor: string | undefined;
        do {
          const page = await client.listTools(cursor ? { cursor } : undefined);
          tools.push(
            ...page.tools.filter((t) => {
              const ui = t._meta?.ui as { visibility?: string[] } | undefined;
              return !ui?.visibility || ui.visibility.includes("model");
            }),
          );
          cursor = page.nextCursor;
          if (cursor && (seen.has(cursor) || seen.size >= 31))
            throw Error("Invalid Kit tool list");
          if (cursor) seen.add(cursor);
        } while (cursor);
        catalog = tools;
        return await work(client, tools);
      } finally {
        await client.close().catch(() => {});
      }
    }
    const tools = (id?: ProductId) =>
      (catalog
        ? Promise.resolve(catalog)
        : usingKit(async (_, names) => names)
      ).then((names) =>
        names.filter((t) => !id || t.name.startsWith(id + "_")),
      );
    return {
      grant,
      tools,
      async allowed() {
        const names = (await tools()).map((t) => t.name);
        return products
          .filter(({ id }) => names.some((n) => n.startsWith(id + "_")))
          .map((p) => p.name);
      },
      // Each step validates the product-specific fields it uses.
      async tool(
        id: ProductId | "kit",
        action: string,
        input: object,
      ): Promise<any> {
        const name = id + "_" + action;
        return usingKit(async (client, tools) => {
          if (!tools.some((t) => t.name === name))
            throw new NotAllowed(name + " is unavailable for this grant.");
          const result = await client.callTool(
            { name, arguments: { ...input } },
            undefined,
            { signal, timeout: 30000 },
          );
          if (result.isError)
            throw Error(
              name +
                " could not be confirmed. Check the product history before retrying.",
            );
          if (result.structuredContent) return result.structuredContent;
          const block = Array.isArray(result.content)
            ? result.content[0]
            : null;
          // Only the existing JSON wire format. Never infer identifiers from prose.
          if (
            ["office", "whiteboard", "sites", "video"].includes(id) &&
            block?.type === "text"
          ) {
            try {
              const data = JSON.parse(block.text);
              if (data && typeof data === "object") return data;
            } catch {}
          }
          throw Error(name + " returned no supported result.");
        });
      },
    };
  };
}
