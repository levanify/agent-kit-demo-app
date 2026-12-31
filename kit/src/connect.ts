/** Connects what somebody chose to Agent Access, wherever it runs. */
import { isDeepStrictEqual } from "node:util";
import type { ProjectInput } from "@agent-access/client";
import { Effect } from "effect";
import { askSure, askText, tell } from "./ask.ts";
import { chosen, namesOf, settingsFile } from "./chosen.ts";
import { gatewayProject } from "./core.ts";
import { keepSettings, settingsIn } from "./folder.ts";
import type { Key, Kit, Who } from "./kit.ts";
import { Operator } from "./operator.ts";
import { isInKit, projectFor } from "./products.ts";
import { isAsking } from "./settings.ts";
import { permittedIn, setUp } from "./setup.ts";
import { Stop } from "./stop.ts";
import { Store } from "./store.ts";

/** Says who runs the server when nobody does yet. */
export const begin = Effect.fn("begin")(function* (who: Who) {
  const operator = yield* Operator;
  if ((yield* operator.call("server", {})).operator) return;
  if (!isAsking && !(who.name && who.email))
    return yield* new Stop({
      ...{ reason: "command", message: "Say who runs Agent Access, with --name and --email." },
    });
  if (!(who.name && who.email)) yield* tell("You will run Agent Access, which knows who is who.");
  yield* operator.call("begin", {
    name: who.name ?? (yield* askText("Your name")),
    email: who.email ?? (yield* askText("Your email address")),
  });
});

const projectsOf = (kit: Kit, gateway: string | undefined) => {
  const { app } = kit;
  // First, so that there is a gateway when the products come.
  const projects: (readonly [Key, ProjectInput])[] = gateway
    ? [["kit", gatewayProject(gateway)]]
    : [];
  for (const { id, url } of chosen(kit)) projects.push([id, projectFor(id, url)]);
  if (app)
    projects.push([
      "app",
      {
        name: app.name,
        url: app.url,
        callback: `${app.url}/access/callback`,
        resource: app.agents ?? null,
        scopes: app.agents ? ["read", "write"] : [],
      },
    ]);
  return projects;
};

export const connect = Effect.fn("connect")(function* (
  folder: string,
  kit: Kit,
  /** `gateway`: the address of Kit, if there is one. */
  options: { readonly replacesSecrets: boolean; readonly gateway: string | undefined },
) {
  const { gateway, replacesSecrets } = options;
  const store = yield* Store;
  const file = (key: Key) => settingsFile(folder, kit, key);
  const inKit: Key[] = [
    ...chosen(kit).flatMap(({ id }) => (isInKit(id) ? [id] : [])),
    ...(kit.app?.agents ? (["app"] as const) : []),
  ];
  /** They were connected before, from somewhere else. */
  const replaced = new Set<Key>();
  const { organization, skipped } = yield* setUp(
    {
      organization: { id: yield* store.load("organization"), name: kit.organization },
      projects: projectsOf(kit, gateway),
      inKit: gateway ? inKit : undefined,
    },
    {
      settings: (key) => settingsIn(file(key)),
      keep: (key, settings) =>
        Effect.gen(function* () {
          // It can be the file of somebody's app, which stays as it is when nothing is new.
          if (!isDeepStrictEqual(yield* settingsIn(file(key)), settings))
            yield* keepSettings(file(key), settings);
        }),
      replaceSecret: (key) =>
        Effect.gen(function* () {
          const question = `${namesOf([key], kit)} is connected already, and its secret is not here. Make a new one? It stops working until it has it.`;
          const may = replacesSecrets || (isAsking && (yield* askSure(question)));
          if (may) replaced.add(key);
          return may;
        }),
      permitted: permittedIn(store),
    },
  );
  yield* store.save("organization", organization);
  return { skipped, replaced };
});
