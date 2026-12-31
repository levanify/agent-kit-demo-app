/** An MCP client that somebody connects through their browser, as Claude or Cursor does. */

import {
  Client,
  type OAuthClientInformationMixed,
  type OAuthClientProvider,
  type OAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import type { Person } from "../person.ts";

const callback = "http://127.0.0.1:1/callback";

/** Allows everything that the page offers, for `organization`. Returns what the client is told. */
async function consent(
  person: Person,
  address: URL,
  organization: string,
): Promise<URLSearchParams> {
  const page = await (await person.open(address.href)).text();
  const request = /name="request" value="([^"]+)"/.exec(page)?.[1]?.replaceAll("&amp;", "&");
  if (!request) throw new Error("Agent Access showed no consent page.");
  const product = [...page.matchAll(/<input[^>]*name="product"[^>]*>/g)].flatMap(
    ([box]) => /value="([^"]+)"/.exec(box)?.[1] ?? [],
  );
  const answer = await person.submit("/oauth2/consent", {
    ...{ request, organization, product, answer: "allow", allProducts: "yes" },
    scope: ["read", "write", "offline_access"],
  });
  const said = new URL(answer.headers.get("location") ?? "").searchParams;
  if (!said.has("code")) throw new Error("Agent Access gave no code.");
  return said;
}

export async function connectAgent(person: Person, url: string, organization: string) {
  let known: OAuthClientInformationMixed | undefined;
  let tokens: OAuthTokens | undefined;
  let verifier = "";
  let page: URL | undefined;
  const auth: OAuthClientProvider = {
    redirectUrl: callback,
    clientMetadata: { client_name: "Test agent", redirect_uris: [callback] },
    clientInformation: () => known,
    saveClientInformation: (client) => {
      known = client;
    },
    tokens: () => tokens,
    saveTokens: (given) => {
      tokens = given;
    },
    redirectToAuthorization: (address) => {
      page = address;
    },
    saveCodeVerifier: (made) => {
      verifier = made;
    },
    codeVerifier: () => verifier,
  };
  async function open() {
    const transport = new StreamableHTTPClientTransport(new URL(url), { authProvider: auth });
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    try {
      await client.connect(transport);
    } catch (error) {
      if (!(error instanceof UnauthorizedError) || !page) throw error;
      await transport.finishAuth(await consent(person, page, organization));
      return undefined;
    }
    return client;
  }
  const client = (await open()) ?? (await open());
  if (!client) throw new Error("The agent could not connect.");
  return {
    /** The products that it has tools of. */
    async products() {
      const { tools } = await client.listTools();
      return [...new Set(tools.map(({ name }) => name.split("_")[0] ?? ""))].sort();
    },
    async call(name: string, input: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: input });
      if (result.isError) throw new Error(JSON.stringify(result.content));
      return JSON.stringify(result.structuredContent ?? result.content);
    },
    close: () => client.close(),
  };
}
