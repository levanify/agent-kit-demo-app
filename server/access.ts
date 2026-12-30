/**
 * Sets up Agent Access: an organization, and this app and every product as a project. What only a person
 * can do, it does once as the two made-up people of the demo: one allows this app to work in each product
 * for them, and the other accepts an invitation.
 */
import { connectOperator, type Settings } from "@agent-access/cli";
import { connectAccess, readAccessSettings } from "@agent-access/client";
import { gatewayProject } from "../kit/src/managed.ts";
import { kitOrigin, kitResource } from "./settings.ts";
import { projectFor } from "../kit/src/products.ts";
import { setUp } from "../kit/src/setup.ts";
import {
  accessUrl,
  appUrl,
  load,
  type ProductId,
  productOf,
  products,
  save,
} from "./settings.ts";

export interface Prepared {
  organization: string;
  projects: Partial<Record<ProductId | "app" | "kit", Settings>>;
  demoOwner?: string;
  colleague: { name: string; email: string; password: string };
}

export const company = "Halden Capital";
export const operator = { name: "Mia Holm", email: "mia@halden.example" };
const colleague = { name: "Ben Aas", email: "ben@halden.example" };

type Form = Record<string, string | readonly string[]>;
/** A browser that only knows cookies and forms. */
export class Visitor {
  readonly #cookies = new Map<string, string>();

  async send(address: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(address, accessUrl);
    const headers = new Headers(init.headers);
    headers.set(
      "cookie",
      [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; "),
    );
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
      const isJson = response.headers
        .get("content-type")
        ?.startsWith("application/json");
      const said = isJson ? await response.clone().json() : undefined;
      const next =
        response.headers.get("location") ??
        (said?.redirect ? said.url : undefined);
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
      const why = /class="failed"[^>]*>([^<]+)</.exec(
        await response.text(),
      )?.[1];
      throw new Error(
        `Agent Access refused ${path}: ${why ?? response.status}`,
      );
    }
    return response;
  }
}

export async function signInAsOperator(ownerKey: string): Promise<Visitor> {
  const visitor = new Visitor();
  await visitor.submit("/signin", {
    with: "owner-key",
    key: ownerKey,
    return: "/",
    ...operator,
  });
  return visitor;
}

export async function prepare(
  ownerKey: string,
  password: string,
  activate: (prepared: Prepared) => Promise<void>,
): Promise<Prepared> {
  const known = JSON.parse(load("prepared.json") ?? "null") as Prepared | null;
  const prepared: Prepared = known ?? {
    ...{
      organization: "",
      projects: {},
      colleague: { ...colleague, password },
    },
  };
  const operatorApi = connectOperator({ url: accessUrl, ownerKey });
  await operatorApi.call("begin", operator);
  // Each time, so that a product that is new in this version is connected too.
  const { organization } = await setUp(
    operatorApi,
    {
      organization: { id: prepared.organization, name: company },
      projects: {
        kit: gatewayProject(kitOrigin),
        app: {
          ...{
            name: "Agent Kit Demo",
            url: appUrl,
            callback: `${appUrl}/access/callback`,
          },
          ...{ resource: `${appUrl}/v1`, scopes: ["read", "write"] },
        },
        ...(Object.fromEntries(
          products.map(({ id, url }) => [id, projectFor(id, url)]),
        ) as Record<ProductId, ReturnType<typeof projectFor>>),
      },
    },
    {
      settings: (key) => prepared.projects[key] ?? null,
      keep(key, settings) {
        prepared.projects[key] = settings;
      },
      replaceSecret: () => true,
    },
  );
  prepared.organization = organization;
  await activate(prepared);
  if (!known) {
    // The person you sign in as has said yes already. Ben has not, and is asked in the app.
    const mia = await signInAsOperator(ownerKey);
    const settings = readAccessSettings({ ...prepared.projects.app });
    if (!settings) throw Error("Missing app registration");
    const [members] = await connectAccess(settings).call("members", {
      principals: [`organization:${organization}`],
    });
    if (
      !members ||
      members.more ||
      members.people.length !== 1 ||
      !members.people[0]
    )
      throw Error("Expected one initial demo owner");
    prepared.demoOwner = members.people[0].id;
    const selected = products.flatMap(({ id }) =>
      id === "memory" ? [] : [prepared.projects[id]?.AGENT_ACCESS_ID ?? ""],
    );
    if (selected.length) {
      const query = new URLSearchParams({
        project: settings.id,
        resource: kitResource,
        return: appUrl + "/",
      });
      await mia.submit(`/agents/allow?${query}`, {
        do: "allow",
        organization,
        scope: ["read", "write"],
        product: selected,
      });
    }
    const { email, name } = colleague;
    const { url } = await operatorApi.call("invite", {
      organization,
      email,
      role: "member",
    });
    await new Visitor().submit(url, { name, password });
  }
  save("prepared.json", JSON.stringify(prepared, null, 2));
  return prepared;
}

/**
 * The company's one brain, open to everybody in the organization. Brain lets only a person make or share
 * one, never an agent, so this signs in to it as the operator would.
 */
export async function prepareBrain(
  ownerKey: string,
  organization: string,
): Promise<string> {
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
    if (!response.ok)
      throw new Error(
        `Brain answered ${response.status}: ${await response.text()}`,
      );
    return response.json();
  };
  const { brain } = await send("", { name: company, organization });
  await send(`/${brain.id}/sharing`, {
    principal: `organization:${organization}`,
    role: "editor",
  });
  save("brain-id", brain.id);
  return brain.id;
}
