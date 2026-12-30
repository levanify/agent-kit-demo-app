import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { parseEnv } from "node:util";
import { pretendAccess } from "./access.ts";

const main = join(import.meta.dirname, "../kit/src/main.ts");
const { INIT_CWD: _, ...env } = process.env;

/** Products that run on servers already, and an Agent Access there. */
async function start(t: TestContext) {
  const access = await pretendAccess();
  const folder = mkdtempSync(join(tmpdir(), "elsewhere-"));
  t.after(() => {
    access.close();
    rmSync(folder, { recursive: true });
  });
  const run = async (...options: string[]) => {
    const child = spawn(process.execPath, [main, "kit", ...options], {
      cwd: folder,
      env: { ...env, AGENT_ACCESS_OWNER_KEY: "owner", KIT_ORIGIN: "https://kit.example.com" },
    });
    let says = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (text) => {
        says += text;
      });
    const code = await new Promise((done) => child.once("close", done));
    return { ok: code === 0, says };
  };
  const settings = (file: string) => parseEnv(readFileSync(join(folder, file), "utf8"));
  const install = (...more: string[]) =>
    run(
      ...["--organization", "Acme", "--products", "tables,harness", "--access"],
      ...[access.operator.address, "--name", "Mia", "--email", "mia@example.com", "--addresses"],
      "tables=https://tables.example.com,harness=https://chat.example.com",
      ...more,
    );
  return { access, folder, run, install, settings };
}

test("products on servers get their settings, and Kit is told nothing about them", async (t) => {
  const { access, install, settings } = await start(t);
  const { ok, says } = await install();
  assert.ok(ok, says);
  const tables = settings("kit/settings/tables.env");
  assert.equal(tables.ORIGIN, "https://tables.example.com");
  assert.equal(tables.AGENT_ACCESS_SECRET, "secret-of-app_tables");
  assert.equal(settings("kit/settings/harness.env").KIT_MCP, "https://kit.example.com/mcp");
  const kit = settings("kit/settings/kit.env");
  assert.equal(kit.KIT_ORIGIN, "https://kit.example.com");
  assert.deepEqual(
    Object.keys(kit).filter((name) => /_MCP$|POLICY/.test(name)),
    [],
  );
  assert.deepEqual(access.permits(), ["app_tables read,write"]);
  // Secrets are for files, and not for the terminal.
  assert.doesNotMatch(says, /secret-of/);
});

test("--add and --remove change only the permit", async (t) => {
  const { access, folder, run, install, settings } = await start(t);
  await install();
  const before = readFileSync(join(folder, "kit/settings/kit.env"), "utf8");
  const added = await run("--add", "crm", "--addresses", "crm=https://crm.example.com");
  assert.ok(added.ok, added.says);
  assert.deepEqual(access.permits(), ["app_crm read,write", "app_tables read,write"]);
  assert.equal(settings("kit/settings/crm.env").CRM_ORIGIN, "https://crm.example.com");
  assert.ok((await run("--remove", "tables")).ok);
  assert.deepEqual(access.permits(), ["app_crm read,write"]);
  assert.equal(readFileSync(join(folder, "kit/settings/kit.env"), "utf8"), before);
});

test("a setup of 0.2 loses the settings that Kit refuses, and keeps the others", async (t) => {
  const { folder, install, run, settings } = await start(t);
  await install();
  const file = join(folder, "kit/settings/kit.env");
  const key = settings("kit/settings/kit.env").KIT_REFERENCE_KEYS;
  writeFileSync(
    file,
    `${readFileSync(file, "utf8")}\nTABLES_MCP=https://tables.example.com/mcp\nMY_OWN=stays\n`,
  );
  writeFileSync(join(folder, "kit/settings/access-policy.env"), "KIT_POLICY={}\n");
  const { ok, says } = await run();
  assert.ok(ok, says);
  const kit = settings("kit/settings/kit.env");
  assert.equal(kit.TABLES_MCP, undefined);
  assert.equal(kit.MY_OWN, "stays");
  assert.equal(kit.KIT_REFERENCE_KEYS, key);
  assert.equal(existsSync(join(folder, "kit/settings/access-policy.env")), false);
  assert.match(says, /KIT_POLICY must not be in its settings/);
});

test("--app writes the settings of somebody's app beside what is there", async (t) => {
  const { folder, install, settings } = await start(t);
  mkdirSync(join(folder, "shop"));
  writeFileSync(join(folder, "shop/.env"), "MINE=1\n");
  const { ok, says } = await install(
    "--app",
    "Shop=http://localhost:3000",
    "--app-env",
    "shop/.env",
  );
  assert.ok(ok, says);
  const app = settings("shop/.env");
  assert.equal(app.MINE, "1");
  assert.ok(app.AGENT_ACCESS_ID && app.AGENT_ACCESS_SECRET && app.AGENT_ACCESS_URL);
});

test("--replace-secrets is needed before the secret of a running product changes", async (t) => {
  const { folder, install, run, settings } = await start(t);
  await install();
  const file = "kit/settings/tables.env";
  rmSync(join(folder, file));
  const { says } = await run();
  assert.match(says, /Left as they were: Tables/);
  assert.equal(existsSync(join(folder, file)), false);
  assert.ok((await run("--replace-secrets")).ok);
  assert.equal(settings(file).AGENT_ACCESS_SECRET, "new-secret-of-app_tables");
});
