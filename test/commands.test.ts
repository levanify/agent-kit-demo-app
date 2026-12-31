/** What the setup program says and how it ends, word for word as the released version. Agents and scripts read it. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { pretendAccess } from "./access.ts";
import { sameAsReleased } from "./released.ts";

const main = join(import.meta.dirname, "../kit/src/main.ts");
const { INIT_CWD: _, AGENT_ACCESS_OWNER_KEY: __, KIT_ORIGIN: ___, ...outside } = process.env;

function newFolder(t: TestContext) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "commands-")));
  t.after(() => rmSync(folder, { recursive: true }));
  /** Not in one step, because the stand-in for Agent Access answers from this program. */
  const run = async (args: readonly string[], env: Record<string, string> = {}) => {
    const child = spawn(process.execPath, [main, ...args], {
      ...{ cwd: folder, env: { ...outside, ...env }, stdio: ["ignore", "pipe", "pipe"] },
    });
    const said = { stdout: "", stderr: "" };
    child.stdout.on("data", (text) => {
      said.stdout += text;
    });
    child.stderr.on("data", (text) => {
      said.stderr += text;
    });
    const status = await new Promise((done) => child.once("close", done));
    const clean = (text: string) => text.replaceAll(folder, "<folder>");
    return { status, stdout: clean(said.stdout), stderr: clean(said.stderr) };
  };
  return { folder, run };
}

test("every wrong command says what to do, and changes nothing", async (t) => {
  const { folder, run } = newFolder(t);
  const all: Record<string, unknown> = {};
  for (const args of [
    ["--help"],
    ["-h", "--nonsense"],
    ["--nonsense"],
    ["--name"],
    ["--stop=yes"],
    ["one", "two"],
    ["--stop"],
    ["other", "--stop"],
    [],
    ["other", "--background"],
    ["--organization", "Acme"],
    ["--products", "tables"],
    ["--organization", " ", "--products", "tables"],
    ["--organization", "Acme", "--products", "tables, paint"],
    ["--organization", "Acme", "--products", "tables", "--access", "nowhere"],
    ["--organization", "Acme", "--products", "tables", "--access", "http://access.example.com"],
    ["--organization", "Acme", "--products", "tables", "--access", "https://access.example.com"],
    [
      ...["--organization", "Acme", "--products", "doc-parser"],
      ...["--access", "https://access.example.com"],
    ],
    [
      ...["--organization", "Acme", "--products", "tables", "--access"],
      ...["https://access.example.com", "--addresses", "tables"],
    ],
    [
      ...["--organization", "Acme", "--products", "tables", "--access"],
      ...["https://access.example.com", "--addresses", "tables=nowhere"],
    ],
    ["--organization", "Acme", "--products", "tables", "--app", "Shop"],
    ["--organization", "Acme", "--products", "tables", "--app", "=http://localhost:1"],
  ])
    all[args.join(" ")] = await run(args);
  sameAsReleased("wrong-commands", all);
  assert.throws(() => readFileSync(join(folder, "agent-kit/agent-kit.json")), { code: "ENOENT" });
});

test("a wrong agent-kit.json is named with what it must be, and stays as it is", async (t) => {
  const { folder, run } = newFolder(t);
  const right = {
    ...{ organization: "Acme", runs: "elsewhere", access: "https://access.example.com" },
    products: { tables: "https://tables.example.com" },
  };
  const all: Record<string, unknown> = {};
  mkdirSync(join(folder, "kit"));
  for (const text of [
    "{",
    "null",
    "[]",
    "{}",
    ...[
      { organization: 1 },
      { organization: "" },
      { runs: "cloud" },
      { access: "https://access.example.com/" },
      { access: undefined },
      { products: { paint: "https://paint.example.com" } },
      { products: { tables: "tables" } },
      { products: { tables: null } },
      { docParser: "nowhere" },
      { app: { name: "Shop", url: "http://localhost:3000" } },
      { app: { name: "Shop", url: "localhost", env: ".env" } },
    ].map((wrong) => JSON.stringify({ ...right, ...wrong })),
  ]) {
    writeFileSync(join(folder, "kit/agent-kit.json"), text);
    all[text] = await run(["kit"]);
    assert.equal(readFileSync(join(folder, "kit/agent-kit.json"), "utf8"), text);
  }
  const none = JSON.stringify({ ...right, products: undefined, note: "of somebody" });
  writeFileSync(join(folder, "kit/agent-kit.json"), none);
  all["for a server, without the owner key"] = await run(["kit"]);
  // What it does not know stays in the file.
  all["the file after that"] = readFileSync(join(folder, "kit/agent-kit.json"), "utf8");
  sameAsReleased("wrong-files", all);
});

test("products on servers: what it says and what is in every file", async (t) => {
  const access = await pretendAccess();
  t.after(() => access.close());
  const { folder, run } = newFolder(t);
  const at = access.operator.address;
  const clean = (text: string) =>
    text.replaceAll(at, "<access>").replaceAll(at.slice(7), "<access host>");
  const all: Record<string, unknown> = {};
  const key = { AGENT_ACCESS_OWNER_KEY: "owner" };
  const kit = { KIT_ORIGIN: "https://kit.example.com" };
  const keep = async (name: string, args: string[], env: Record<string, string>) => {
    const { status, stdout, stderr } = await run(["kit", ...args], env);
    all[name] = { status, stdout: clean(stdout), stderr: clean(stderr) };
  };
  await keep(
    "nobody runs it yet",
    [
      ...["--organization", "Acme", "--products", "tables,kanban,harness,brain", "--access", at],
      ...["--addresses", "tables=https://tables.example.com,kanban=https://kanban.example.com,"],
      ...["--app", "Shop=https://shop.example.com"],
    ],
    key,
  );
  await keep(
    "a first setup",
    [
      ...["--organization", "Acme", "--products", "tables,kanban,harness", "--access", at],
      "--addresses",
      "tables=https://tables.example.com,kanban=https://kanban.example.com,harness=https://chat.example.com",
      ...["--app", "Shop=https://shop.example.com", "--name", "Mia", "--email", "mia@example.com"],
    ],
    { ...key, ...kit },
  );
  await keep("a wrong key", [], { AGENT_ACCESS_OWNER_KEY: "", ...kit });
  await keep("a wrong address of Kit", [], { ...key, KIT_ORIGIN: "http://kit.example.com" });
  await keep("a path in it", [], { ...key, KIT_ORIGIN: "https://kit.example.com/mcp" });
  await keep("without Kit", [], key);
  writeFileSync(join(folder, "kit/.env"), "KIT_ORIGIN=https://kit.example.com\n");
  await keep("with Kit from .env", [], key);
  rmSync(join(folder, "kit/settings/harness.env"));
  await keep("a lost file", [], key);
  await keep("a new secret", ["--replace-secrets"], key);
  await keep("one more and one less", ["--add", "memory", "--remove", "kanban"], key);
  await keep(
    "one more, with where it is",
    [...["--add", "memory", "--remove", "kanban"], "--addresses", "memory=https://m.example.com"],
    key,
  );
  const master = /HARNESS_MASTER_KEY=(\w+)/;
  for (const file of ["tables", "kanban", "harness", "kit", "app", "memory"]) {
    const text = readFileSync(join(folder, `kit/settings/${file}.env`), "utf8");
    all[`settings/${file}.env`] = clean(text)
      .replace(master, "HARNESS_MASTER_KEY=<made>")
      .replace(/KIT_REFERENCE_KEYS=\w{64}/, "KIT_REFERENCE_KEYS=<made>");
  }
  all["agent-kit.json"] = clean(readFileSync(join(folder, "kit/agent-kit.json"), "utf8"));
  sameAsReleased("elsewhere", all);
});
