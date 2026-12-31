import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, type TestContext, test } from "node:test";
import catalogue from "../catalogue.json" with { type: "json" };
import { again } from "../kit/src/again.ts";
import { ending, running } from "../kit/src/background.ts";
import { kitResource } from "../kit/src/core.ts";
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

test("a download that breaks off is tried again, and what goes on failing is said", async () => {
  let tries = 0;
  const breaksOff = (times: number) => async () => {
    if (++tries <= times) throw new Error(`broken ${tries}`);
    return "all of it";
  };
  assert.equal(await again(breaksOff(2), 1), "all of it");
  tries = 0;
  await assert.rejects(again(breaksOff(9), 1), /broken 3/);
  assert.equal(tries, 3);
});

test("what runs is found again by a shell in another language", async (t) => {
  const own = mkdtempSync(join(tmpdir(), "kit-"));
  t.after(() => rmSync(own, { recursive: true }));
  const remember = `
    const { rememberRunning } = await import("./kit/src/background.ts");
    const { openStore } = await import("./kit/src/store.ts");
    rememberRunning(openStore(${JSON.stringify(join(own, ".agent-kit"))}));
    console.log("written");
    setInterval(() => {}, 1000);`;
  const started = spawn(process.execPath, ["--input-type=module", "--eval", remember], {
    ...{ cwd: root, env: { ...env, LC_ALL: "de_DE.UTF-8" } },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => started.kill());
  await once(started.stdout, "data");
  assert.equal(running(own)?.pid, started.pid);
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

/** What runs in the background, without any product. It answers a change with the address of Tables. */
async function pretendRunning(t: TestContext, failed: string[]) {
  const at = mkdtempSync(join(tmpdir(), "running-"));
  const tables = "http://localhost:4500";
  const kit = { organization: "Acme", runs: "here" as const, access: "http://localhost:8788" };
  writeKit(at, { ...kit, products: { tables } });
  const module = (name: string) => JSON.stringify(join(root, `kit/src/${name}.ts`));
  const code = `
    import { answerChange, onChange, rememberRunning } from ${module("background")};
    import { readKit } from ${module("kit")};
    import { openStore } from ${module("store")};
    const store = openStore(${JSON.stringify(join(at, ".agent-kit"))});
    onChange(() => answerChange(store, {
      says: readKit(${JSON.stringify(at)}).products.tables, failed: ${JSON.stringify(failed)},
    }));
    rememberRunning(store);
    setInterval(() => {}, 1000);
    console.log("runs");`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => {
    child.kill();
    rmSync(at, { recursive: true });
  });
  await new Promise((done) => child.stdout.once("data", done));
  return { at, change: (url: string) => writeKit(at, { ...kit, products: { tables: url } }) };
}

test("--background gives what runs already the changed file", async (t) => {
  const { at, change } = await pretendRunning(t, []);
  change("http://localhost:4501");
  const { status, stdout, stderr } = run(at, "--background");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /http:\/\/localhost:4501/);
  const plain = run(at);
  assert.equal(plain.status, 1);
  assert.match(plain.stderr, /It runs already\..*--background/);
});

test("a change after which a product does not run is no success", async (t) => {
  const { at } = await pretendRunning(t, ["Tables"]);
  assert.equal(run(at, "--background").status, 1);
  assert.equal(run(at, "--add", "kanban").status, 1);
});

test("the last line says which products did not start", () => {
  assert.equal(ending([]), "Everything is started.");
  assert.equal(ending(["Tables", "Kanban"]), "Started, except Tables, Kanban.");
});

test("the guide says how agents connect, and how an app links to a product", () => {
  const guide = readFileSync(join(root, "SETUP.md"), "utf8");
  const address = kitResource("http://localhost:4600");
  assert.ok(guide.includes(`claude mcp add --scope user --transport http agent-kit ${address}`));
  assert.ok(guide.includes(`codex mcp add agent-kit --url ${address}`));
  assert.ok(guide.includes("/access/signin?return="));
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
  const inside = ["check", "standard", "lint", "format", "typecheck", "test", "build"];
  const scripts = Object.keys(manifest.scripts).filter(
    (name) => !inside.includes(name) && !name.startsWith("test:") && !name.startsWith("kit"),
  );
  const options = Object.keys(OPTIONS).map((name) => `kit --${name}`);
  assert.deepEqual(Object.keys(catalogue.commands).sort(), [...scripts, ...options].sort());
});
