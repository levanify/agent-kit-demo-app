/**
 * Sets up Agent Access: an organization, and this app and every product as a project. What only a person
 * can do, it does once as the two made-up people of the demo: one allows this app to work in each product
 * for them, and the other accepts an invitation.
 */
import { connectOperator, PRODUCTS, type Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { gatewayProject } from "../kit/src/core.ts";
import { projectFor } from "../kit/src/products.ts";
import { permittedIn, setUp } from "../kit/src/setup.ts";
import {
  accessUrl,
  appUrl,
  kitOrigin,
  kitResource,
  load,
  type ProductId,
  productOf,
  products,
  save,
  store,
} from "./settings.ts";
import { signInAsOperator, Visitor } from "./visitor.ts";

export interface Prepared {
  organization: string;
  projects: Partial<Record<ProductId | "app" | "kit", Settings>>;
  colleague: { name: string; email: string; password: string };
}

export const company = "Halden Capital";
const operator = { name: "Mia Holm", email: "mia@halden.example" };
const colleague = { name: "Ben Aas", email: "ben@halden.example" };

export async function prepare(ownerKey: string, password: string): Promise<Prepared> {
  const known = JSON.parse(load("prepared.json") ?? "null") as Prepared | null;
  const prepared: Prepared = known ?? {
    organization: "",
    projects: {},
    colleague: { ...colleague, password },
  };
  const operatorApi = connectOperator({ url: accessUrl, ownerKey });
  await operatorApi.call("begin", operator);
  // Each time, so that a product that is new in this version is connected too.
  const { organization } = await setUp<ProductId | "app" | "kit">(
    operatorApi,
    {
      organization: { id: prepared.organization, name: company },
      projects: {
        kit: gatewayProject(kitOrigin),
        app: {
          name: "Agent Kit Demo",
          url: appUrl,
          callback: `${appUrl}/access/callback`,
          resource: `${appUrl}/v1`,
          scopes: ["read", "write"],
        },
        ...(Object.fromEntries(products.map(({ id, url }) => [id, projectFor(id, url)])) as Record<
          ProductId,
          ProjectInput
        >),
      },
      inKit: products.map(({ id }) => id),
    },
    {
      settings: (key) => prepared.projects[key] ?? null,
      keep(key, settings) {
        prepared.projects[key] = settings;
      },
      replaceSecret: () => true,
      permitted: permittedIn(store),
    },
  );
  prepared.organization = organization;
  if (!known) {
    // The person you sign in as has said yes already. Ben has not, and is asked in the app.
    const mia = await signInAsOperator(accessUrl, ownerKey, operator);
    const work = products.flatMap(({ id }) => {
      const project = prepared.projects[id]?.AGENT_ACCESS_ID;
      return project && PRODUCTS[id].kind === "work" ? [project] : [];
    });
    if (work.length) {
      const query = new URLSearchParams({
        project: prepared.projects.app?.AGENT_ACCESS_ID ?? "",
        resource: kitResource,
        return: `${appUrl}/`,
      });
      await mia.submit(`/agents/allow?${query}`, {
        do: "allow",
        organization,
        scope: ["read", "write"],
        product: work,
        // Also what is added later.
        allProducts: "yes",
      });
    }
    const { email, name } = colleague;
    const { url } = await operatorApi.call("invite", { organization, email, role: "member" });
    await new Visitor(accessUrl).submit(url, { name, password });
  }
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
  const mia = await signInAsOperator(accessUrl, ownerKey, operator);
  await mia.open(`${url}/access/signin?return=/`);
  const send = async (path: string, body: object) => {
    const response = await mia.send(`${url}/v1/brains${path}`, {
      method: "POST",
      headers: { origin: url, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`Brain answered ${response.status}: ${await response.text()}`);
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
