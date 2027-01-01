import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, type TestContext, test } from "node:test";
import { Effect, Fiber, Redacted } from "effect";
import { TestClock } from "effect/testing";
import catalogue from "../catalogue.json" with { type: "json" };
import { again } from "../kit/src/again.ts";
import { ending } from "../kit/src/background.ts";
import { kitText } from "../kit/src/chosen.ts";
import { kitResource } from "../kit/src/core.ts";
import { chosenIn, keepChosen } from "../kit/src/folder.ts";
import { KIT, productIds } from "../kit/src/folders.ts";
import type { Kit } from "../kit/src/kit.ts";
import { OPTIONS } from "../kit/src/options.ts";
import { freePort } from "../kit/src/ports.ts";
import { products, projectFor } from "../kit/src/products.ts";
import { running } from "../kit/src/running.ts";
import { Stop } from "../kit/src/stop.ts";
import { storeAt } from "../kit/src/store.ts";
import manifest from "../package.json" with { type: "json" };
import { outside } from "./outside.ts";
import { promised } from "./promised.ts";

const root = join(import.meta.dirname, "..");
const folder = mkdtempSync(join(tmpdir(), "kit-"));
after(() => rmSync(folder, { recursive: true }));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [join(root, "kit/src/main.ts"), ...args], {
    ...{ encoding: "utf8", cwd: folder, env: outside },
  });

test("a download that breaks off is tried again, and what goes on failing is said", async () => {
  let tries = 0;
  const breaksOff = (times: number) =>
    Effect.suspend(() => {
      if (++tries > times) return Effect.succeed("all of it");
      return new Stop({ reason: "download", message: `broken ${tries}` });
    });
  const tried = (times: number) =>
    promised(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(again(breaksOff(times)));
        yield* TestClock.adjust("1 minute");
        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(TestClock.layer())),
    );
  assert.equal(await tried(2), "all of it");
  tries = 0;
  await assert.rejects(tried(9), /broken 3/);
  assert.equal(tries, 3);
});

test("what runs is found again by a shell in another language", async (t) => {
  const own = mkdtempSync(join(tmpdir(), "kit-"));
  t.after(() => rmSync(own, { recursive: true }));
  const remember = `
    const { ownMark } = await import("./kit/src/running.ts");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(${JSON.stringify(join(own, ".agent-kit"))});
    writeFileSync(${JSON.stringify(join(own, ".agent-kit/running"))}, ownMark());
    console.log("written");
    setInterval(() => {}, 1000);`;
  const started = spawn(process.execPath, ["--input-type=module", "--eval", remember], {
    ...{ cwd: root, env: { ...outside, LC_ALL: "de_DE.UTF-8" } },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => started.kill());
  await once(started.stdout, "data");
  assert.equal(running(own)?.pid, started.pid);
});

test("a choice is written without secrets and read again", async (t) => {
  t.after(() => rmSync(join(folder, KIT)));
  const kit: Kit = {
    ...{
      organization: "Acme",
      runs: "here" as const,
      access: "http://localhost:8788",
    },
    products: { tables: "http://localhost:4500" },
    app: { name: "Shop", url: "http://localhost:3000", env: "../shop/.env" },
  };
  await promised(keepChosen(folder, kit, {}));
  const read = () => promised(chosenIn(folder));
  assert.deepEqual(await read(), kit);
  for (const [change, says] of [
    [{ products: { paint: "http://localhost:1" } }, /"paint" is not one of/],
    [{ products: { tables: "http://localhost:4500/x" } }, /without a path/],
    [{ runs: "cloud" }, /"here" or "elsewhere"/],
    [{ organization: " " }, /name of your company/],
    [{ products: "tables" }, /"products" must name each product/],
    [{ app: null }, /"app" needs "name", "url" and "env"/],
    [{ app: { ...kit.app, agents: 1 } }, /"app" has something else than text/],
  ] as const) {
    writeFileSync(join(folder, KIT), JSON.stringify({ ...kit, ...change }));
    await assert.rejects(read(), says);
  }
});

test("a port that something uses is passed over, and none is given twice", async () => {
  const other = createServer().listen(0, "127.0.0.1");
  await new Promise((done) => other.once("listening", done));
  const { port } = other.address() as { port: number };
  const taken = new Set<number>();
  const first = await promised(freePort(port, taken));
  assert.notEqual(first, port);
  assert.notEqual(await promised(freePort(port, taken)), first);
  other.close();
});

test("a secret stays the same and is for its owner only", async () => {
  const store = storeAt(join(folder, "store"));
  const first = await promised(store.secret("key"));
  assert.equal(Redacted.value(first), Redacted.value(await promised(store.secret("key"))));
  assert.doesNotMatch(JSON.stringify([first, String(first)]), new RegExp(Redacted.value(first)));
  assert.equal(statSync(join(folder, "store/secrets/key")).mode & 0o777, 0o600);
});

test("the list of products and what is known of each have the same ones, in the same order", () => {
  assert.deepEqual(Object.keys(products), productIds);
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
  const write = (url: string) =>
    writeFileSync(join(at, KIT), kitText({ ...kit, products: { tables: url } }));
  write(tables);
  const module = (name: string) => JSON.stringify(join(root, `kit/src/${name}.ts`));
  const code = `
    import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
    import { ownMark } from ${module("running")};
    process.chdir(${JSON.stringify(at)});
    mkdirSync(".agent-kit");
    process.on("SIGUSR2", () => writeFileSync(".agent-kit/answer", JSON.stringify({
      says: JSON.parse(readFileSync("agent-kit.json", "utf8")).products.tables,
      failed: ${JSON.stringify(failed)},
    })));
    writeFileSync(".agent-kit/running", ownMark());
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
  return { at, change: write };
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

test("the guide names what the client of Agent Access needs beside it", () => {
  const client = readFileSync(join(root, "node_modules/@agent-access/client/package.json"), "utf8");
  const needed = Object.entries<string>(JSON.parse(client).peerDependencies);
  assert.ok(needed.length);
  const guide = readFileSync(join(root, "SETUP.md"), "utf8");
  for (const [name, version] of needed)
    assert.ok(guide.includes(`--save-exact ${name}@${version}`), `${name} ${version}`);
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
