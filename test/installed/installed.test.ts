/**
 * Installs Agent Access, Kit and four products, and works in them through Kit with an MCP client.
 * With `SDKS_FROM=..` it takes the checkouts beside this one instead of the pinned releases.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { freePort } from "../../kit/src/ports.ts";
import { promised } from "../promised.ts";
import { newKit } from "./kit.ts";

const kit = newKit();
const { SDKS_FROM } = process.env;
const from = SDKS_FROM ? ["--from", resolve(SDKS_FROM)] : [];
let agent: Awaited<ReturnType<typeof kit.agent>>;
let installed: string[];
/** What Memory keeps. */
let fact: string;

before(() => {
  const { ok, says } = kit.run(
    ...["--organization", "Halden Capital", "--products", "tables,kanban,crm,memory"],
    ...["--name", "Mia Holm", "--email", "mia@halden.example", "--background", ...from],
  );
  assert.ok(ok, says);
  assert.match(says, /^Everything is started\.$/m);
  assert.match(says, /^ {2}Access +http/m);
});
after(async () => {
  await agent?.close();
  kit.remove();
});

test("an agent reaches every product through one address", async () => {
  agent = await kit.agent();
  assert.deepEqual(await agent.products(), ["crm", "kanban", "kit", "memory", "tables"]);
  await agent.call("tables_create_base", { title: "Launch plan" });
  assert.match(await agent.call("tables_list_bases"), /Launch plan/);
  await agent.call("crm_create_company", { key: "first", data: { name: "Nordvik Marine" } });
  assert.match(
    await agent.call("crm_search", { kind: "companies", q: "Nordvik" }),
    /Nordvik Marine/,
  );
  await agent.call("kanban_commit", {
    ...{ project: "NOR", expectedRevision: 0, requestId: "first" },
    edits: [
      { type: "createProject", name: "Nordvik" },
      { type: "create", fields: { title: "Check the model" } },
    ],
  });
  assert.match(
    await agent.call("kanban_task", { project: "NOR", task: "NOR-1" }),
    /Check the model/,
  );
  const made = await agent.call("memory_remember", { text: "Prefers tea", kind: "preference" });
  fact = /"id":"(\w+)"/.exec(made)?.[1] ?? "";
  assert.ok((await agent.call("memory_recall", { query: "tea" })).includes(fact));
  installed = kit.programs();
  assert.equal(installed.length, 6);
});

test("--remove takes the tools of a product away, and restarts nothing", async () => {
  const { ok, says } = kit.run("--remove", "tables");
  assert.ok(ok, says);
  assert.deepEqual(await agent.products(), ["crm", "kanban", "kit", "memory"]);
  await assert.rejects(agent.call("tables_list_bases"));
  assert.match(
    await agent.call("crm_search", { kind: "companies", q: "Nordvik" }),
    /Nordvik Marine/,
  );
  const left = kit.programs();
  assert.equal(left.length, 5);
  assert.ok(left.every((one) => installed.includes(one)));
});

test("--add gives them back with their data, and restarts nothing", async () => {
  const { ok, says } = kit.run("--add", "tables", ...from);
  assert.ok(ok, says);
  assert.deepEqual(await agent.products(), ["crm", "kanban", "kit", "memory", "tables"]);
  assert.match(await agent.call("tables_list_bases"), /Launch plan/);
  assert.equal(kit.programs().filter((one) => installed.includes(one)).length, 5);
});

test("a second start says that it runs already, and restarts nothing", () => {
  const programs = kit.programs();
  const plain = kit.run();
  assert.equal(plain.ok, false);
  assert.match(plain.says, /It runs already/);
  const again = kit.run("--background", ...from);
  assert.ok(again.ok, again.says);
  assert.deepEqual(kit.programs(), programs);
});

test("the owner key is not in a log", () => {
  const log = kit.read(".agent-kit/logs/access.log");
  assert.match(log, /Agent Access is running/);
  assert.equal(log.includes(kit.read(".agent-kit/secrets/owner-key")), false);
});

test("--stop ends every program, --only-setup starts none, and --background has everything again", async () => {
  const programs = kit.programs();
  assert.equal(kit.run("--stop").ok, true);
  for (const pid of programs) assert.throws(() => process.kill(Number(pid), 0), { code: "ESRCH" });
  const set = kit.run("--only-setup", ...from);
  assert.ok(set.ok, set.says);
  assert.match(kit.run("--stop").says, /Nothing runs here/);
  const { ok, says } = kit.run("--background", ...from);
  assert.ok(ok, says);
  assert.match(await agent.call("tables_list_bases"), /Launch plan/);
  assert.ok((await agent.call("memory_recall", { query: "tea" })).includes(fact));
  // Only a new version copies the data first.
  assert.equal(existsSync(join(kit.folder, ".agent-kit/backups")), false);
});

test("a product whose port is taken is named, and starts on another port while the others run", async (t) => {
  assert.ok(kit.run("--stop").ok);
  const { tables = "" } = kit.chosen().products;
  // A program of its own, because this one waits while the setup program runs.
  const code = `require("http").createServer((q, r) => r.end()).listen(${new URL(tables).port}, () => console.log("on"))`;
  const other = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => other.kill());
  await new Promise((done) => other.stdout.once("data", done));
  const partly = kit.run("--background", ...from);
  assert.equal(partly.ok, false);
  assert.match(partly.says, /^! Tables: Something else already answers/m);
  assert.match(partly.says, /^Started, except Tables\.$/m);
  assert.doesNotMatch(partly.says, /Everything is started/);
  const others = kit.programs();

  const file = kit.read("agent-kit.json");
  const moved = `http://localhost:${await promised(freePort(Number(new URL(tables).port) + 1, new Set()))}`;
  writeFileSync(join(kit.folder, "agent-kit.json"), file.replace(tables, moved));
  const { ok, says } = kit.run("--background", ...from);
  assert.ok(ok, says);
  assert.ok(says.includes(moved), says);
  assert.match(await agent.call("tables_list_bases"), /Launch plan/);
  assert.ok(others.every((one) => kit.programs().includes(one)));
});
