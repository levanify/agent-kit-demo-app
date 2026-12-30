import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import catalogue from "../catalogue.json" with { type: "json" };
import { freePort, KIT, readKit, writeKit } from "../kit/src/kit.ts";
import { OPTIONS } from "../kit/src/options.ts";
import { projectFor } from "../kit/src/products.ts";
import { openStore } from "../kit/src/store.ts";
import manifest from "../package.json" with { type: "json" };

/** Not what pnpm says about where the tests were started. */
const { INIT_CWD: _, ...env } = process.env;
const root = join(import.meta.dirname, "..");
const folder = mkdtempSync(join(tmpdir(), "kit-"));
after(() => rmSync(folder, { recursive: true }));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [join(root, "kit/src/main.ts"), ...args], {
    ...{ encoding: "utf8", cwd: folder, env },
  });

test("a choice is written without secrets and read again", () => {
  const kit = {
    ...{
      organization: "Acme",
      runs: "here" as const,
      access: "http://localhost:8788",
    },
    products: { tables: "http://localhost:4500" },
    app: { name: "Shop", url: "http://localhost:3000", env: "../shop/.env" },
  };
  writeKit(folder, kit);
  assert.deepEqual(readKit(folder), kit);
  for (const [change, says] of [
    [{ products: { paint: "http://localhost:1" } }, /"paint" is not one of/],
    [{ products: { tables: "http://localhost:4500/x" } }, /without a path/],
    [{ runs: "cloud" }, /"here" or "elsewhere"/],
    [{ organization: " " }, /name of your company/],
  ] as const) {
    writeFileSync(join(folder, KIT), JSON.stringify({ ...kit, ...change }));
    assert.throws(() => readKit(folder), says);
  }
  rmSync(join(folder, KIT));
});

test("a port that something uses is passed over, and none is given twice", async () => {
  const other = createServer().listen(0, "127.0.0.1");
  await new Promise((done) => other.once("listening", done));
  const { port } = other.address() as { port: number };
  const taken = new Set<number>();
  const first = await freePort(port, taken);
  assert.notEqual(first, port);
  assert.notEqual(await freePort(port, taken), first);
  other.close();
});

test("a secret stays the same and is for its owner only", () => {
  const store = openStore(join(folder, "store"));
  assert.equal(store.secret("key"), store.secret("key"));
  assert.equal(statSync(join(folder, "store/secrets/key")).mode & 0o777, 0o600);
});

test("agents may publish in Sites, and reach the chat somewhere else", () => {
  assert.ok(projectFor("sites", "http://localhost:1").scopes.includes("publish"));
  assert.equal(projectFor("harness", "http://localhost:1").resource, "http://localhost:1/v1");
});

test("without a terminal it says what is missing, and asks nothing", () => {
  for (const [args, says] of [
    [[], /Say --organization and --products/],
    [["--organization", "Acme"], /Say both/],
    [["--organization", "Acme", "--products", "paint"], /"paint" is not one of/],
    [
      ["--organization", "A", "--products", "tables", "--access", "https://access.example.com"],
      /--addresses tables=/,
    ],
  ] as const) {
    const { status, stderr } = run(...args);
    assert.equal(status, 1);
    assert.match(stderr, says);
    assert.doesNotMatch(stderr, /^\s+at /m);
  }
});

test("the guide for agents names only what the program knows", () => {
  const { stdout } = run("--help");
  const guide = readFileSync(join(root, "SETUP.md"), "utf8");
  const commands = [...guide.matchAll(/run kit[\s\S]*?```/g)].join("\n");
  for (const [flag] of commands.matchAll(/--[a-z][a-z-]*/g))
    if (flag !== "--dir") assert.ok(stdout.includes(flag), flag);
});

test("the catalogue has every command that people have", () => {
  /** For whoever works on this repository. */
  const inside = [
    "check",
    "standard",
    "lint",
    "format",
    "typecheck",
    "test",
    "build",
    "docs:tools",
  ];
  const scripts = Object.keys(manifest.scripts).filter(
    (name) => !inside.includes(name) && !name.startsWith("test:") && !name.startsWith("kit"),
  );
  const options = Object.keys(OPTIONS).map((name) => `kit --${name}`);
  assert.deepEqual(Object.keys(catalogue.commands).sort(), [...scripts, ...options].sort());
});
