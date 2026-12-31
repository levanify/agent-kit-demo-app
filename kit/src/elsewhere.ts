/** Connects products that run on servers to an Agent Access there, and writes the settings for each. */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Console, Effect, Redacted, Schema } from "effect";
import { askSecret } from "./ask.ts";
import { chosen, namesOf, settingsFile } from "./chosen.ts";
import { begin, connect } from "./connect.ts";
import { gatewaySettings, kitResource } from "./core.ts";
import { onFiles } from "./files.ts";
import { addTo, allIn, settingsIn } from "./folder.ts";
import { HttpsAddress, type Key, type Kit, type Who } from "./kit.ts";
import { Operator, operatorAt } from "./operator.ts";
import { labelOf, products } from "./products.ts";
import { isAsking, kitOrigin, ownerKey } from "./settings.ts";
import { Stop } from "./stop.ts";
import { Store } from "./store.ts";

const DOCS = "https://levanify.github.io/agent-kit-docs";

const gatewayOrigin = Effect.fn("gatewayOrigin")(function* (folder: string) {
  const origin = kitOrigin ?? (yield* allIn(join(folder, ".env"))).KIT_ORIGIN;
  if (!origin) return undefined;
  if (Schema.is(HttpsAddress)(origin)) return origin;
  return yield* new Stop({
    reason: "command",
    message: "KIT_ORIGIN must be an address such as https://kit.example.com, without a path.",
  });
});
/** Kit does not start while it has a setting from before 0.1 that nobody reads any more. */
const dropOldSettings = (file: string) =>
  onFiles(() => {
    if (!existsSync(file)) return;
    const old = /^\s*(?:[A-Z]+_MCP|KIT_SITES_PUBLISH|KIT_TIMELINE_\w+)\s*=/;
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    if (lines.some((line) => old.test(line)))
      writeFileSync(file, lines.filter((line) => !old.test(line)).join("\n"));
  });
const dropOldPolicy = (folder: string) =>
  onFiles(() => {
    const file = join(folder, "settings/access-policy.env");
    if (!existsSync(file)) return false;
    rmSync(file);
    return true;
  });

const connectAll = Effect.fn("connectAll")(function* (
  folder: string,
  kit: Kit,
  who: Who,
  options: { readonly replacesSecrets: boolean; readonly gateway: string | undefined },
) {
  const { gateway } = options;
  const store = yield* Store;
  yield* begin(who);
  const { skipped, replaced } = yield* connect(folder, kit, options);
  const file = (key: Key) => settingsFile(folder, kit, key);

  const people = gateway && !skipped.includes("kit") ? yield* settingsIn(file("kit")) : null;
  if (gateway && people) {
    yield* dropOldSettings(file("kit"));
    yield* addTo(file("kit"), gatewaySettings(gateway, people, yield* store.secret("references")));
  }
  if (yield* dropOldPolicy(folder))
    yield* Console.log(
      "Agent Access keeps the permits itself now. KIT_POLICY must not be in its settings any more, so settings/access-policy.env is gone.",
    );

  const ready = chosen(kit).filter(({ id }) => !skipped.includes(id));
  for (const { id, url } of ready) {
    // Whatever people store in the chat is encrypted with this, so it is made once.
    const needsKey =
      id === "harness" && !replaced.has(id) && !(yield* allIn(file(id))).HARNESS_MASTER_KEY;
    yield* addTo(file(id), {
      [products[id].address]: url,
      ...(id === "kanban" && { KANBAN_MANAGED: "1" }),
      ...(id === "harness" && gateway && { KIT_MCP: kitResource(gateway) }),
      ...(needsKey && {
        HARNESS_MASTER_KEY: Redacted.value(yield* store.secret("harness-master-key")),
      }),
    });
  }
  const row = (name: string, url: string, settings: string) =>
    Console.log(`  ${name.padEnd(11)} ${url.padEnd(34)} ${settings}`);
  yield* Console.log(`\nConnected to ${kit.access}. Start each on its server with its settings:\n`);
  if (gateway && people) yield* row("Agent Kit", gateway, "settings/kit.env");
  for (const { id, url } of ready) yield* row(labelOf(id), url, `settings/${id}.env`);
  if (kit.app && !skipped.includes("app")) yield* row(kit.app.name, kit.app.url, kit.app.env);
  if (kit.products.harness && !(yield* allIn(file("harness"))).HARNESS_MASTER_KEY)
    yield* Console.log(
      "\nThe AI chat was set up before: keep the HARNESS_MASTER_KEY that its server has.",
    );
  if (skipped.length)
    yield* Console.log(
      `\nLeft as they were: ${namesOf(skipped, kit)}. Their secrets are not here, and --replace-secrets makes new ones.`,
    );
  yield* Console.log(
    `\nThese files hold secrets. How to run each product: ${DOCS}/integrate/deploy`,
  );
});

export const runElsewhere = Effect.fn("runElsewhere")(function* (
  folder: string,
  kit: Kit,
  who: Who,
  replacesSecrets: boolean,
) {
  const key = ownerKey
    ? Redacted.make(ownerKey)
    : isAsking
      ? yield* askSecret(`The owner key of ${kit.access}. It is not kept`)
      : undefined;
  if (!key || !Redacted.value(key))
    return yield* new Stop({
      ...{
        reason: "command",
        message: "Set AGENT_ACCESS_OWNER_KEY to the owner key of Agent Access.",
      },
    });
  const gateway = yield* gatewayOrigin(folder);
  yield* connectAll(folder, kit, who, { replacesSecrets, gateway }).pipe(
    Effect.provideService(Operator, yield* operatorAt(kit.access, key)),
  );
});
