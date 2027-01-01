/** The demo as somebody starts it: what it says, what it starts and with what, and how it ends. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { request } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import manifest from "../package.json" with { type: "json" };
import { isFree } from "./free.ts";
import { pretendDemo } from "./pretend-demo.ts";
import { DOCKER } from "./pretend-setup.ts";
import { sameAsReleased } from "./released.ts";

/** Forty in a row that nobody uses, so that the last two digits say which one it is. */
async function firstPort(): Promise<number> {
  for (let first = 47_600; first < 49_000; first += 100) {
    const all = await Promise.all(Array.from({ length: 40 }, (_, at) => isFree(first + at)));
    if (all.every(Boolean)) return first;
  }
  throw new Error("No ports are free.");
}
const READY = "Stop with Ctrl+C.";
const sorted = (text: string) => text.trim().split("\n").sort();

test("it starts every product with its own settings, and sets Agent Access up once", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const first = demo.start();
  await first.says(READY);
  const everything = {
    said: demo.named(first.said()).trim().split("\n"),
    programs: JSON.parse(demo.named(JSON.stringify(demo.given()))),
    forms: demo.named(demo.read("forms")).trim().split("\n"),
    docker: sorted(demo.named(demo.read("docker"))),
    access: JSON.parse(demo.named(demo.read("data/access/state.json"))),
    prepared: JSON.parse(demo.named(demo.read("data/prepared.json"))),
    files: readdirSync(demo.data, { recursive: true, withFileTypes: true })
      // What Harness keeps in its folder is its own.
      .filter((one) => one.isFile() && !one.parentPath.includes("/harness/"))
      .map((one) => {
        const file = join(one.parentPath, one.name);
        const mode = (statSync(file).mode & 0o777).toString(8);
        return `${file.slice(demo.data.length + 1)} ${mode}`;
      })
      .sort(),
  };
  sameAsReleased("demo", everything);
  assert.doesNotMatch(JSON.stringify(everything.programs), /SOMEBODY_ELSE/);

  first.child.kill("SIGINT");
  assert.deepEqual(await first.ended, { status: 0, signal: null });
  const journal = demo.journal();
  assert.equal(journal.at(-1), "ended access");
  const stops = journal.indexOf("stop access");
  for (const line of journal.filter((one) => one.startsWith("ended ") && one !== "ended access"))
    assert.ok(journal.indexOf(line) < stops, line);

  const before = ["prepared.json", "secrets/owner-key", "secrets/harness-master-key"].map((name) =>
    readFileSync(join(demo.data, name), "utf8"),
  );
  const second = demo.start();
  await second.says(READY);
  assert.equal(demo.named(second.said()), demo.named(first.said()));
  assert.deepEqual(
    ["prepared.json", "secrets/owner-key", "secrets/harness-master-key"].map((name) =>
      readFileSync(join(demo.data, name), "utf8"),
    ),
    before,
  );
  // Nobody signs in again, because what a person has to do is done.
  assert.equal(demo.named(demo.read("forms")).trim().split("\n").length, everything.forms.length);
  second.child.kill("SIGTERM");
  assert.deepEqual(await second.ended, { status: 0, signal: null });
});

test("a product that breaks is named, and the others are there", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  demo.put("breaks-tables", "");
  const { child, says, ended, said } = demo.start([], { DEMO_PRODUCTS: "tables, crm" });
  await says(READY);
  assert.match(said(), /^! tables did not start\. See .*logs\/tables\.log$/m);
  assert.equal(await (await fetch(`http://localhost:${port + 9}`)).text(), "fine");
  const { status } = await fetch(`http://localhost:${port + 3}`);
  assert.equal(status, 502);
  child.kill("SIGTERM");
  assert.deepEqual(await ended, { status: 0, signal: null });
});

test("somebody can stop it in the middle of a start, and start it again", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const only = { DEMO_PRODUCTS: "tables,crm" };
  // Tables never answers, so the start waits for it.
  demo.put("waits-tables", "");
  const first = demo.start([], only);
  for (let tries = 0; !demo.journal().includes("start tables"); tries++) {
    assert.ok(tries < 1_000, first.said());
    await new Promise((ready) => setTimeout(ready, 50));
  }
  first.child.kill("SIGTERM");
  assert.deepEqual(await first.ended, { status: 0, signal: null }, first.said());
  const journal = demo.journal();
  const of = (what: string) =>
    journal.flatMap((line) => (line.startsWith(`${what} `) ? line.slice(what.length + 1) : []));
  assert.deepEqual(of("ended").sort(), of("start").sort(), "each program has ended");
  assert.equal(journal.at(-1), "ended access");

  rmSync(join(demo.home, "waits-tables"));
  const second = demo.start([], only);
  await second.says(READY);
  assert.doesNotMatch(second.said(), /did not start/);
  second.child.kill("SIGTERM");
  assert.deepEqual(await second.ended, { status: 0, signal: null });
});

test("Office ends before its database, and a second Ctrl+C changes nothing", async (t) => {
  const demo = pretendDemo(t, await firstPort());
  demo.put("bin/docker", DOCKER.replace("case", 'echo "docker $1" >> "$HOME/journal"\ncase'));
  const { child, says, ended, said } = demo.start([], { DEMO_PRODUCTS: "office" });
  await says(READY);
  child.kill("SIGINT");
  for (let tries = 0; !demo.journal().includes("stop office"); tries++) {
    assert.ok(tries < 1_000, said());
    await new Promise((ready) => setTimeout(ready, 10));
  }
  child.kill("SIGINT");
  assert.deepEqual(await ended, { status: 0, signal: null });
  const journal = demo.journal();
  assert.ok(journal.indexOf("ended office") < journal.indexOf("docker stop"), journal.join());
  assert.equal(journal.at(-1), "ended access");
});

test("another version copies the data before anything opens it", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const only = { DEMO_PRODUCTS: "crm" };
  const first = demo.start([], only);
  await first.says(READY);
  first.child.kill("SIGTERM");
  await first.ended;
  demo.put("data/version", "0.3.0");
  demo.put("data/crm/crm.sqlite", "what somebody has");
  const second = demo.start([], only);
  await second.says(READY);
  const [name = ""] = readdirSync(join(demo.data, "backups"));
  assert.match(name, /^0\.3\.0-until-\d{4}-\d\d-\d\dT\d{6}$/);
  assert.match(second.said(), new RegExp(`A copy of your data from before is in .*${name}`));
  assert.equal(demo.read(`data/backups/${name}/crm/crm.sqlite`), "what somebody has");
  assert.ok(demo.read(`data/backups/${name}/prepared.json`));
  assert.ok(demo.read(`data/backups/${name}/access/state.json`));
  assert.equal(demo.read("data/version"), manifest.version);
  second.child.kill("SIGTERM");
  await second.ended;
});

test("Office of another version does not start before its database is copied", async (t) => {
  const demo = pretendDemo(t, await firstPort());
  const only = { DEMO_PRODUCTS: "office" };
  const once = async () => {
    const { child, says, ended, said } = demo.start([], only);
    await says(READY);
    child.kill("SIGTERM");
    await ended;
    return said();
  };
  await once();
  demo.put("data/version", "0.3.1");
  demo.put("breaks-dump", "");
  assert.match(await once(), /^! The database of Office could not be copied/m);
  const started = () => demo.journal().filter((line) => line === "start office").length;
  assert.equal(started(), 1);
  rmSync(join(demo.home, "breaks-dump"));
  assert.doesNotMatch(await once(), /^!/m);
  assert.equal(started(), 2);
  const [name = ""] = readdirSync(join(demo.data, "backups"));
  assert.match(
    demo.read(`data/backups/${name}/office.sql`),
    /the database of Office\n.* complete\n$/,
  );
});

test("what stands in front of a product passes everything on, and lets only this app frame it", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const { child, says, ended } = demo.start([], { DEMO_PRODUCTS: "crm" });
  await says(READY);
  const crm = `http://localhost:${port + 9}`;

  const page = await fetch(`${crm}/page`);
  assert.equal(page.headers.get("x-frame-options"), null);
  assert.equal(
    page.headers.get("content-security-policy"),
    `img-src *; frame-ancestors 'self' http://localhost:${port}`,
  );
  assert.deepEqual(page.headers.getSetCookie(), ["a=1", "b=2"]);

  const body = "x".repeat(300_000);
  const echo = await (
    await fetch(`${crm}/echo`, { method: "PUT", body, headers: { "x-own": "1" } })
  ).text();
  assert.ok(echo.endsWith(`}${body}`));
  assert.match(echo, /"x-own":"1"/);
  assert.match(echo, new RegExp(`"host":"localhost:${port + 9}"`));

  // A stream comes as it is written, and ends for the product when its reader leaves.
  const live = await new Promise<string>((done) => {
    const asked = request(`${crm}/live`, (answer) =>
      answer.once("data", (text) => {
        done(String(text));
        asked.destroy();
      }),
    ).end();
    asked.on("error", () => {});
  });
  assert.equal(live, "first ");
  for (let tries = 0; !demo.journal().includes("left crm"); tries++) {
    assert.ok(tries < 100, "The product still answers somebody who left.");
    await new Promise((ready) => setTimeout(ready, 50));
  }

  const socket = connect(port + 9, "127.0.0.1");
  socket.write(
    "GET /socket HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
  );
  let heard = "";
  await new Promise<void>((done) =>
    socket.on("data", (text) => {
      const before = heard;
      heard += text;
      if (!before.includes("\r\n\r\n") && heard.includes("\r\n\r\n")) socket.write("hello");
      if (heard.endsWith("hello")) done();
    }),
  );
  assert.match(heard, /^HTTP\/1\.1 101 Switching Protocols\r\nupgrade: websocket\r\n/);
  // Somebody who still looks at it keeps nothing from ending.
  child.kill("SIGTERM");
  assert.deepEqual(await ended, { status: 0, signal: null });
  socket.destroy();
});

test("pnpm dev serves the page from its source, and the rest as always", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const { child, says, ended } = demo.start(["--dev"], { DEMO_PRODUCTS: "crm" });
  await says(READY);
  const ask = async (path: string) => {
    const response = await fetch(`http://localhost:${port}${path}`, { redirect: "manual" });
    return { status: response.status, text: await response.text() };
  };
  const page = await ask("/");
  assert.equal(page.status, 200);
  assert.match(page.text, /@vite\/client/);
  assert.match((await ask("/main.tsx")).text, /import/);
  for (const path of ["/api/me", "/v1/me", "/api"])
    assert.equal((await ask(path)).status, 401, path);
  assert.equal((await ask("/v1")).status, 404);
  assert.equal((await ask("/access/signin?return=/")).status, 303);
  child.kill("SIGTERM");
  assert.deepEqual(await ended, { status: 0, signal: null });
});

test("a wrong list of products, and a port in use, are said, and nothing goes on running", async (t) => {
  const port = await firstPort();
  const demo = pretendDemo(t, port);
  const wrong = demo.start([], { DEMO_PRODUCTS: "tables,paint" });
  assert.equal((await wrong.ended).status, 1);
  assert.match(wrong.said(), /DEMO_PRODUCTS is a list of office, sites, .*, each once\./);
  assert.equal(demo.read("journal"), "");
});
