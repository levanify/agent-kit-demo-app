/**
 * Sets up Agent Access once: an operator, an organization, a colleague, every product as a project, and
 * leave for this app to work in each product for the operator.
 *
 * Agent Access has no API or command for this, so it fills in the forms that a person would.
 */
import { accessUrl, appUrl, load, productOf, products, save } from "./settings.ts";

export interface Settings {
  AGENT_ACCESS_URL: string;
  AGENT_ACCESS_ID: string;
  AGENT_ACCESS_SECRET: string;
}
export interface Prepared {
  organization: string;
  projects: Record<string, Settings>;
  colleague: { name: string; email: string; password: string };
}

export const company = "Halden Bikes";
export const operator = { name: "Mia Holm", email: "mia@halden.example" };
const colleague = { name: "Ben Aas", email: "ben@halden.example" };

type Form = Record<string, string | readonly string[]>;
/** A browser that only knows cookies and forms. */
export class Visitor {
  readonly #cookies = new Map<string, string>();

  async send(address: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(address, accessUrl);
    const headers = new Headers(init.headers);
    headers.set("cookie", [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; "));
    const response = await fetch(url, { ...init, headers, redirect: "manual" });
    for (const line of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (/max-age=0/i.test(line)) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
    return response;
  }
  /** Follows redirects, on any of our servers. Cookies of localhost are shared by all ports. */
  async open(address: string): Promise<Response> {
    let url = new URL(address, accessUrl);
    for (let step = 0; step < 10; step++) {
      const response = await this.send(url.href);
      // To a program, Agent Access names the next address in JSON.
      const isJson = response.headers.get("content-type")?.startsWith("application/json");
      const said = isJson ? await response.clone().json() : undefined;
      const next = response.headers.get("location") ?? (said?.redirect ? said.url : undefined);
      if (!next) return response;
      url = new URL(next, url);
    }
    throw new Error(`${address} leads in circles.`);
  }
  async submit(path: string, form: Form): Promise<Response> {
    const pairs = Object.entries(form).flatMap(([name, value]) =>
      [value].flat().map((one): [string, string] => [name, one]),
    );
    const response = await this.send(path, {
      method: "POST",
      body: new URLSearchParams(pairs),
      headers: { origin: accessUrl },
    });
    if (response.status >= 400) {
      const why = /class="failed"[^>]*>([^<]+)</.exec(await response.text())?.[1];
      throw new Error(`Agent Access refused ${path}: ${why ?? response.status}`);
    }
    return response;
  }
}
const shownOnce = (page: string) => {
  const text = /<pre>([^<]+)</.exec(page)?.[1];
  if (!text) throw new Error("Agent Access did not show what was made.");
  return text.replaceAll("&amp;", "&");
};

export async function signInAsOperator(ownerKey: string): Promise<Visitor> {
  const visitor = new Visitor();
  await visitor.submit("/signin", { with: "owner-key", key: ownerKey, return: "/", ...operator });
  return visitor;
}

export async function prepare(ownerKey: string, password: string): Promise<Prepared> {
  const known = load("prepared.json");
  if (known) return JSON.parse(known) as Prepared;

  const mia = await signInAsOperator(ownerKey);
  const made = await mia.submit("/", { do: "create", name: company });
  const organization = /org_\w+/.exec(made.headers.get("location") ?? "")?.[0];
  if (!organization) throw new Error("Agent Access did not say which organization it made.");

  const connect = async (
    name: string,
    url: string,
    resource: string,
    scope: readonly string[],
  ): Promise<Settings> => {
    const callback = `${url}/access/callback`;
    const form = { do: "connect", name, url, callback, resource, scope };
    const text = shownOnce(await (await mia.submit("/server/projects", form)).text());
    return Object.fromEntries(text.split("\n").map((line) => line.split("="))) as Settings;
  };
  const projects: Record<string, Settings> = {
    app: await connect("Agent Kit Demo", appUrl, `${appUrl}/v1`, ["read", "write"]),
  };
  for (const { id, name, url, scopes } of products)
    projects[id] = await connect(name, url, `${url}/mcp`, scopes);

  // The person you sign in as has said yes already. Ben has not, and is asked in the app.
  for (const { url, scopes } of products) {
    const query = new URLSearchParams({
      project: projects.app?.AGENT_ACCESS_ID ?? "",
      resource: `${url}/mcp`,
      return: `${appUrl}/`,
    });
    await mia.submit(`/agents/allow?${query}`, { do: "allow", organization, scope: scopes });
  }

  const invited = await mia.submit(`/organizations/${organization}/people`, {
    ...{ do: "invite", email: colleague.email, role: "member" },
  });
  const link = shownOnce(await invited.text());
  await new Visitor().submit(link, { name: colleague.name, password });

  const prepared = { organization, projects, colleague: { ...colleague, password } };
  save("prepared.json", JSON.stringify(prepared, null, 2));
  return prepared;
}

/**
 * The company's one brain, open to everybody in the organization. Brain lets only a person make or share
 * one, never an agent, so this signs in to it as the operator would.
 */
export async function prepareBrain(ownerKey: string, organization: string): Promise<string> {
  const known = load("brain-id");
  if (known) return known;
  const { url } = productOf("brain");
  const mia = await signInAsOperator(ownerKey);
  await mia.open(`${url}/access/signin?return=/`);
  const send = async (path: string, body: object) => {
    const response = await mia.send(`${url}/v1/brains${path}`, {
      method: "POST",
      headers: { origin: url, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Brain answered ${response.status}: ${await response.text()}`);
    return response.json();
  };
  const { brain } = await send("", { name: company, organization });
  await send(`/${brain.id}/sharing`, { principal: `organization:${organization}`, role: "editor" });
  save("brain-id", brain.id);
  return brain.id;
}
