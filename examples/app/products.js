/** Works in the products of Agent Kit for a signed-in person. Copy this file: it needs nothing else. */
export function productsFor(people, person) {
  async function send(product, path, body) {
    // The names that Agent Access has for them, such as Tables.
    const all = (await people.passes?.reachable(person)) ?? [];
    const found = all.find(({ name }) => name.toLowerCase() === product);
    if (!found) throw new Error(`${product} is not connected to this Agent Access.`);
    // Lasts ten minutes. The client gives the same one again while it is good.
    const pass = await people.passes.get(person, found.resource);
    if (!pass) throw new NotAllowed(product, found.resource);
    const response = await fetch(new URL(path, found.resource), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${pass.token}`,
        accept: "application/json, text/event-stream",
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${product} answered ${response.status}: ${text.slice(0, 400)}`);
    // Some answer a tool call with one server-sent event, others with plain JSON.
    return JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text);
  }
  return {
    /** The plain HTTP API: `http("tables", "/bases", { title: "Orders" })`. */
    http: (product, path, body) => send(product, `/v1${path}`, body),
    /** A tool that agents have: `tool("sites", "create_site", { … })`. */
    async tool(product, name, input) {
      const params = { name, arguments: input };
      const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params };
      const { result, error } = await send(product, "/mcp", call);
      const said = result?.content?.[0]?.text;
      if (error || result?.isError) throw new Error(`${name}: ${error?.message ?? said}`);
      return result.structuredContent ?? JSON.parse(said);
    },
  };
}
/** The person has not said yes yet. Send them to `people.passes.page(error.resource, backTo)`. */
export class NotAllowed extends Error {
  constructor(product, resource) {
    super(`You have not allowed this app to use ${product} yet.`);
    this.resource = resource;
  }
}
