/** Connects what somebody chose to Agent Access, wherever it runs. */
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Operator, PRODUCTS, readSettings, writeSettings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import * as prompt from "@clack/prompts";
import { askSure, askText, isAsking } from "./ask.ts";
import { gatewayProject } from "./core.ts";
import { chosen, type Kit } from "./kit.ts";
import { isInKit, type ProductId, projectFor } from "./products.ts";
import { permittedIn, setUp } from "./setup.ts";
import { Stop } from "./stop.ts";
import { openStore } from "./store.ts";

export type Who = { name?: string; email?: string };
export type Key = ProductId | "app" | "kit";
export const labelOf = (id: ProductId) => (id === "harness" ? "AI chat" : PRODUCTS[id].name);
const nameOf = (key: Key, kit: Kit) =>
  key === "app" ? (kit.app?.name ?? "Your app") : key === "kit" ? "Agent Kit" : labelOf(key);
export const namesOf = (keys: readonly Key[], kit: Kit) =>
  keys.map((key) => nameOf(key, kit)).join(", ");

/** Says who runs the server when nobody does yet. */
export async function begin(operator: Operator, who: Who): Promise<void> {
  if ((await operator.call("server", {})).operator) return;
  if (!isAsking && !(who.name && who.email))
    throw new Stop("Say who runs Agent Access, with --name and --email.");
  if (!(who.name && who.email))
    prompt.log.info("You will run Agent Access, which knows who is who.");
  await operator.call("begin", {
    name: who.name ?? (await askText("Your name")),
    email: who.email ?? (await askText("Your email address")),
  });
}

/** Where the settings of each are, beside this kit or in your app. */
export const settingsFile = (folder: string, kit: Kit, key: Key) =>
  key === "app" && kit.app
    ? resolve(folder, kit.app.env)
    : join(folder, kit.runs === "here" ? ".agent-kit/settings" : "settings", `${key}.env`);

export async function connect(
  folder: string,
  kit: Kit,
  operator: Operator,
  /** `gateway`: the address of Kit, if there is one. */
  options: { replacesSecrets: boolean; gateway: string | undefined },
) {
  const { gateway } = options;
  const store = openStore(join(folder, ".agent-kit"));
  const file = (key: Key) => settingsFile(folder, kit, key);
  const { app } = kit;
  const projects = {
    // First, so that there is a gateway when the products come.
    ...(gateway && { kit: gatewayProject(gateway) }),
    ...Object.fromEntries(chosen(kit).map(({ id, url }) => [id, projectFor(id, url)])),
    ...(app && {
      app: {
        name: app.name,
        url: app.url,
        callback: `${app.url}/access/callback`,
        resource: app.agents ?? null,
        scopes: app.agents ? ["read", "write"] : [],
      } satisfies ProjectInput,
    }),
  } as Record<Key, ProjectInput>;
  const inKit: Key[] = [
    ...chosen(kit).flatMap(({ id }) => (isInKit(id) ? [id] : [])),
    ...(app?.agents ? (["app"] as const) : []),
  ];
  /** They were connected before, from somewhere else. */
  const replaced = new Set<Key>();
  const { organization, skipped } = await setUp(
    operator,
    {
      organization: { id: store.load("organization"), name: kit.organization },
      projects,
      inKit: gateway ? inKit : undefined,
    },
    {
      settings: (key) => readSettings(file(key)),
      keep(key, settings) {
        // It can be the file of somebody's app, which stays as it is when nothing is new.
        if (!isDeepStrictEqual(readSettings(file(key)), settings))
          writeSettings(file(key), settings);
      },
      async replaceSecret(key) {
        const question = `${nameOf(key, kit)} is connected already, and its secret is not here. Make a new one? It stops working until it has it.`;
        const may = options.replacesSecrets || (isAsking && (await askSure(question)));
        if (may) replaced.add(key);
        return may;
      },
      permitted: permittedIn(store),
    },
  );
  store.save("organization", organization);
  return { skipped, replaced };
}
