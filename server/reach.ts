/** Works in the products for a person, through Kit and with what they allowed. */
import type { People } from "@agent-access/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { kitResource, type ProductId, products } from "./settings.ts";

export class NotAllowed extends Error {}
export type Reach = ReturnType<typeof reach>;
export type Connection = ReturnType<Reach>;

const Visibility = z.object({ ui: z.object({ visibility: z.array(z.string()) }) });
/** Others are for the panels of the products. */
function isForModels({ _meta }: Tool): boolean {
  const { data } = Visibility.safeParse(_meta);
  return !data || data.ui.visibility.includes("model");
}
const Text = z.tuple([z.object({ type: z.literal("text"), text: z.string() })], z.unknown());
/** As data where a product gives it, and otherwise the JSON in its text. */
function contentOf(result: object): unknown {
  if ("structuredContent" in result && result.structuredContent) return result.structuredContent;
  const { data } = Text.safeParse("content" in result ? result.content : undefined);
  try {
    return data && JSON.parse(data[0].text);
  } catch {
    return undefined;
  }
}

export function reach(people: People, organization: string) {
  return (person: string, signal?: AbortSignal) => {
    const grant = async () => {
      const allowed = (await people.passes?.reachable(person))?.find(
        ({ resource }) => resource === kitResource,
      )?.allowed;
      return allowed?.organization === organization ? allowed : null;
    };
    async function send(url: string | URL, init: RequestInit = {}) {
      if (String(url) !== kitResource) throw new NotAllowed("Unexpected Kit endpoint");
      const pass = await people.passes?.get(person, kitResource);
      if (!pass || !(await grant()))
        throw new NotAllowed("Allow Agent Kit for the demo organization first.");
      const headers = new Headers(init.headers);
      headers.set("authorization", `Bearer ${pass.token}`);
      return fetch(url, { ...init, headers, redirect: "error" });
    }
    /** This object lives for one step, so the list does too. The grant is checked on each request. */
    let catalog: Tool[] | undefined;
    async function usingKit<T>(work: (client: Client, tools: Tool[]) => Promise<T>) {
      const client = new Client({ name: "agent-kit-tour", version: "0.4.0" });
      const signals = [AbortSignal.timeout(55_000), ...(signal ? [signal] : [])];
      const transport = new StreamableHTTPClientTransport(new URL(kitResource), {
        fetch: (url, init) =>
          send(url, {
            ...init,
            signal: AbortSignal.any([...signals, ...(init?.signal ? [init.signal] : [])]),
          }),
      });
      try {
        await client.connect(transport as Parameters<typeof client.connect>[0]);
        catalog ??= (await client.listTools()).tools.filter(isForModels);
        return await work(client, catalog);
      } finally {
        await client.close().catch(() => {});
      }
    }
    const tools = async (id?: ProductId) => {
      const all = catalog ?? (await usingKit(async (_, list) => list));
      return all.filter(({ name }) => !id || name.startsWith(`${id}_`));
    };
    return {
      grant,
      tools,
      /** The names of the products that it may work in. */
      async allowed() {
        const names = (await tools()).map(({ name }) => name);
        return products
          .filter(({ id }) => names.some((name) => name.startsWith(`${id}_`)))
          .map(({ name }) => name);
      },
      /** `Answer` names what is needed of the answer. Anything else in it is dropped. */
      async tool<T>(
        id: ProductId | "kit",
        action: string,
        input: Record<string, unknown>,
        Answer: z.ZodType<T>,
      ): Promise<T> {
        const name = `${id}_${action}`;
        return usingKit(async (client, list) => {
          if (!list.some((tool) => tool.name === name))
            throw new NotAllowed(`${name} is unavailable for this grant.`);
          const result = await client.callTool({ name, arguments: input }, undefined, {
            timeout: 30_000,
            ...(signal && { signal }),
          });
          if (result.isError)
            throw new Error(
              `${name} could not be confirmed. Check the product history before retrying.`,
            );
          const { data, error } = Answer.safeParse(contentOf(result));
          if (error) throw new Error(`${name} returned something else.\n${z.prettifyError(error)}`);
          return data;
        });
      },
    };
  };
}
