/** Works in the other products for a signed-in person, with a pass that Agent Access gives for each request. */
import type { People } from "@agent-access/client";
import { mcpOf, type ProductId, productOf } from "./settings.ts";

export class NotAllowed extends Error {}
interface Tool {
  name: string;
  description?: string;
  inputSchema: { properties?: Record<string, unknown>; required?: string[] };
}

export type Reach = ReturnType<typeof reach>;
export function reach(people: People) {
  return (person: string) => {
    const authorization = async (id: ProductId) => {
      const pass = await people.passes?.get(person, mcpOf(id));
      if (!pass) throw new NotAllowed(`You have not allowed this app to use ${productOf(id).name} yet.`);
      return `Bearer ${pass.token}`;
    };
    async function send(id: ProductId, path: string, body?: unknown, method?: string) {
      const response = await fetch(`${productOf(id).url}${path}`, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: {
          authorization: await authorization(id),
          accept: "application/json, text/event-stream",
          ...(body !== undefined && { "content-type": "application/json" }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      if (!response.ok)
        throw new Error(`${productOf(id).name} answered ${response.status} to ${path}: ${text.slice(0, 400)}`);
      // Some answer a tool call with one server-sent event, others with plain JSON.
      const line = /^data: (.*)$/m.exec(text)?.[1];
      return JSON.parse(line ?? text);
    }
    return {
      /** The products in which this person lets the app work. */
      async allowed(): Promise<string[]> {
        const all = (await people.passes?.reachable(person)) ?? [];
        return all.flatMap(({ name, allowed }) => (allowed ? [name] : []));
      },
      /** The plain HTTP API. */
      // biome-ignore lint/suspicious/noExplicitAny: each product has its own shapes, and no shared types.
      http: (id: ProductId, path: string, body?: unknown): Promise<any> => send(id, `/v1${path}`, body),
      /** What an agent can do there. */
      async tools(id: ProductId): Promise<Tool[]> {
        const { result } = await send(id, "/mcp", {
          ...{ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        });
        return result.tools;
      },
      /** A tool over MCP, for what a product offers only there. */
      // biome-ignore lint/suspicious/noExplicitAny: as above.
      async tool(id: ProductId, name: string, input: object): Promise<any> {
        const params = { name, arguments: input };
        const { result, error } = await send(id, "/mcp", {
          ...{ jsonrpc: "2.0", id: 1, method: "tools/call", params },
        });
        const said = result?.content?.[0]?.text;
        if (error || result?.isError) throw new Error(`${name}: ${error?.message ?? said}`);
        return result.structuredContent ?? JSON.parse(said);
      },
    };
  };
}
