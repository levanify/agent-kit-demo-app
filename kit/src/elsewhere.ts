/** Connects products that run on servers to an Agent Access there, and writes the settings for each. */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { connectOperator, readEnv, readSettings, writeEnv } from "@agent-access/cli";
import { askSecret, isAsking } from "./ask.ts";
import { begin, connect, type Key, labelOf, namesOf, settingsFile, type Who } from "./connect.ts";
import { gatewaySettings, kitResource } from "./core.ts";
import { chosen, type Kit } from "./kit.ts";
import { products } from "./products.ts";
import { Stop } from "./stop.ts";
import { openStore } from "./store.ts";

const DOCS = "https://levanify.github.io/agent-kit-docs";

function gatewayOrigin(folder: string): string | undefined {
  const origin = process.env.KIT_ORIGIN ?? readEnv(join(folder, ".env")).KIT_ORIGIN;
  if (!origin) return undefined;
  if (!URL.canParse(origin) || new URL(origin).origin !== origin || !origin.startsWith("https://"))
    throw new Stop(
      "KIT_ORIGIN must be an address such as https://kit.example.com, without a path.",
    );
  return origin;
}

/** Kit does not start while it has a setting from before 0.1 that nobody reads any more. */
function dropOldSettings(file: string): void {
  if (!existsSync(file)) return;
  const old = /^\s*(?:[A-Z]+_MCP|KIT_SITES_PUBLISH|KIT_TIMELINE_\w+)\s*=/;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  if (lines.some((line) => old.test(line)))
    writeFileSync(file, lines.filter((line) => !old.test(line)).join("\n"));
}

export async function runElsewhere(
  folder: string,
  kit: Kit,
  who: Who,
  replacesSecrets: boolean,
): Promise<void> {
  const ownerKey =
    process.env.AGENT_ACCESS_OWNER_KEY ||
    (isAsking ? await askSecret(`The owner key of ${kit.access}. It is not kept`) : "");
  if (!ownerKey) throw new Stop("Set AGENT_ACCESS_OWNER_KEY to the owner key of Agent Access.");
  const gateway = gatewayOrigin(folder);
  const operator = connectOperator({ url: kit.access, ownerKey });
  await begin(operator, who);
  const { skipped, replaced } = await connect(folder, kit, operator, { replacesSecrets, gateway });
  const store = openStore(join(folder, ".agent-kit"));
  const file = (key: Key) => settingsFile(folder, kit, key);

  const people = gateway && !skipped.includes("kit") ? readSettings(file("kit")) : null;
  if (gateway && people) {
    dropOldSettings(file("kit"));
    writeEnv(file("kit"), gatewaySettings(gateway, people, store.secret("references")));
  }
  const oldPolicy = join(folder, "settings/access-policy.env");
  if (existsSync(oldPolicy)) {
    rmSync(oldPolicy);
    console.log(
      "Agent Access keeps the permits itself now. KIT_POLICY must not be in its settings any more, so settings/access-policy.env is gone.",
    );
  }

  const ready = chosen(kit).filter(({ id }) => !skipped.includes(id));
  for (const { id, url } of ready) {
    const more: Record<string, string> = { [products[id].address]: url };
    if (id === "kanban") more.KANBAN_MANAGED = "1";
    if (id === "harness") {
      if (gateway) more.KIT_MCP = kitResource(gateway);
      // Whatever people store in it is encrypted with this, so it is made once.
      if (!replaced.has(id) && !readEnv(file(id)).HARNESS_MASTER_KEY)
        more.HARNESS_MASTER_KEY = store.secret("harness-master-key");
    }
    writeEnv(file(id), more);
  }
  const row = (name: string, url: string, settings: string) =>
    console.log(`  ${name.padEnd(11)} ${url.padEnd(34)} ${settings}`);
  console.log(`\nConnected to ${kit.access}. Start each on its server with its settings:\n`);
  if (gateway && people) row("Agent Kit", gateway, "settings/kit.env");
  for (const { id, url } of ready) row(labelOf(id), url, `settings/${id}.env`);
  if (kit.app && !skipped.includes("app")) row(kit.app.name, kit.app.url, kit.app.env);
  if (kit.products.harness && !readEnv(file("harness")).HARNESS_MASTER_KEY)
    console.log(
      "\nThe AI chat was set up before: keep the HARNESS_MASTER_KEY that its server has.",
    );
  if (skipped.length)
    console.log(
      `\nLeft as they were: ${namesOf(skipped, kit)}. Their secrets are not here, and --replace-secrets makes new ones.`,
    );
  console.log(`\nThese files hold secrets. How to run each product: ${DOCS}/integrate/deploy`);
}
