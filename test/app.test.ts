import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { pretendPeople } from "@agent-access/client/testing";
import { projectOf } from "@levanify/harness-server";
import catalogue from "../catalogue.json" with { type: "json" };
import { freePort } from "../kit/src/kit.ts";
import type { Result, Step } from "../server/story/types.ts";
import { nordvik } from "./nordvik.ts";
import { pretendKit, pretendParser } from "./stand-ins.ts";

const folder = mkdtempSync(join(tmpdir(), "demo-"));
const taken = new Set<number>();
const parserPort = await freePort(47_300, taken);
const port = await freePort(47_320, taken);
Object.assign(process.env, {
  ...{ DEMO_DATA: folder, DEMO_PORT: String(port), DEMO_PRODUCTS: "tables,memory" },
  ...{ DOC_PARSER_URL: `http://127.0.0.1:${parserPort}`, DOC_PARSER_KEY: "parser-key" },
  ...{ ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", GEMINI_API_KEY: "" },
});
// These read where they are when they are loaded.
const { createApp } = await import("../server/app.ts");
const { appUrl, kitOrigin, kitResource } = await import("../server/settings.ts");

const kit = await pretendKit(Number(new URL(kitOrigin).port));
const closeParser = await pretendParser(parserPort, nordvik);
const people = pretendPeople(projectOf(appUrl));
const organization = people.organization("Halden Capital");
people.project("Agent Kit", kitResource);
const { app, harness } = await createApp({
  ...{ people, organization, brain: undefined, problems: { memory: "It did not start." } },
});
after(async () => {
  kit.close();
  closeParser();
  await harness.close();
  rmSync(folder, { recursive: true, force: true });
});

const mia = people.person("Mia Holm", organization);
const ben = people.person("Ben Aas", organization);
people.letIn(mia.id, kitResource, organization);
const ask = (path: string, who?: { cookie: string }, init: RequestInit = {}) =>
  app.request(`${appUrl}${path}`, {
    ...init,
    headers: { ...(who && { cookie: who.cookie }), origin: appUrl, ...init.headers },
  });
const get = async (path: string, who: { cookie: string }) => {
  const response = await ask(path, who);
  assert.equal(response.status, 200, path);
  return (await response.json()) as Record<string, never>;
};
const play = async (step: Step, who: { cookie: string }) =>
  (await (await ask(`/api/story/${step}`, who, { method: "POST" })).json()) as Result;
const callsOf = (name: string) => kit.calls.filter((call) => call.name === `tables_${name}`).length;

test("somebody who is not signed in is sent to sign in, and gets nothing else", async () => {
  assert.equal((await ask("/")).status, 303);
  for (const [method, path] of [
    ["GET", "/api/me"],
    ["GET", "/api/health"],
    ["GET", "/api/sample.pdf"],
    ["GET", "/api/story"],
    ["POST", "/api/read"],
    ["POST", "/api/story/tables"],
    ["POST", "/api/story/restart"],
  ] as const)
    assert.equal((await ask(path, undefined, { method })).status, 401, path);
  assert.equal(kit.calls.length, 0);
});

test("a page of another site cannot act as whoever looks at it", async () => {
  for (const path of ["/api/read", "/api/story/access", "/api/story/restart"]) {
    const headers = { origin: "https://evil.example" };
    assert.equal((await ask(path, mia, { method: "POST", headers })).status, 403, path);
  }
});

test("me says who somebody is, and what this app may do for them", async () => {
  const his = await get("/api/me", ben);
  const hers = await get("/api/me", mia);
  const allowed = (me: { products?: { id: string; allowed: unknown }[] }) =>
    Object.fromEntries((me.products ?? []).map(({ id, allowed: scopes }) => [id, scopes]));
  assert.deepEqual(hers.person, { id: mia.id, name: "Mia Holm", email: mia.email });
  // Kit offers no tool of Memory, whatever was allowed.
  assert.deepEqual(allowed(hers), { tables: ["read", "write"], memory: null });
  assert.deepEqual(allowed(his), { tables: null, memory: null });
});

test("health says which part does not answer, and why", async () => {
  const all = (await (await ask("/api/health", mia)).json()) as { id: string }[];
  const of = (id: string) => all.find((one) => one.id === id);
  assert.deepEqual(of("doc-parser"), { id: "doc-parser", up: true, problem: null });
  assert.deepEqual(of("memory"), { id: "memory", up: false, problem: "It did not start." });
});

test("the sample is the report as a PDF", async () => {
  const response = await ask("/api/sample.pdf", mia);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(new TextDecoder("latin1").decode(await response.arrayBuffer()), /^%PDF-/);
});

test("a file comes back as text, and something else than a file is refused", async () => {
  const send = (value: string | File) => {
    const body = new FormData();
    body.set("file", value);
    return ask("/api/read", mia, { method: "POST", body });
  };
  const response = await send(new File(["%PDF"], "report.pdf"));
  assert.deepEqual(await response.json(), { name: "report.pdf", text: nordvik });
  assert.equal((await send("not a file")).status, 400);
});

test("a step makes its work in a product once, also when the tour is played again", async () => {
  assert.equal((await play("tables", mia)).status, "failed");
  assert.equal((await play("doc-parser", mia)).status, "done");
  const first = await play("tables", mia);
  assert.equal(first.status, "done", first.says);
  assert.equal((await play("tables", mia)).status, "done");
  assert.deepEqual([callsOf("create_base"), callsOf("edit_base")], [1, 1]);
  assert.ok(kit.calls.every(({ token }) => token === `pass-of-${mia.id}`));
});

test("a step goes on where it broke off", async () => {
  await ask("/api/story/restart", mia, { method: "POST" });
  await play("doc-parser", mia);
  const before = callsOf("create_base");
  kit.breaksOnce = true;
  assert.equal((await play("tables", mia)).status, "failed");
  assert.equal((await play("tables", mia)).status, "done");
  assert.equal(callsOf("create_base"), before + 1);
});

test("a step does nothing for somebody who did not allow it", async () => {
  await play("doc-parser", ben);
  const before = kit.calls.length;
  const { status, says } = await play("tables", ben);
  assert.equal(status, "failed");
  assert.match(says, /Allow Agent Kit/);
  assert.equal(kit.calls.length, before);
});

test("a tour is seen only by the person who took it", async () => {
  const stepsOf = async (who: { cookie: string }) =>
    ((await (await ask("/api/story", who)).json()) as Result[]).map(({ step }) => step);
  assert.deepEqual(await stepsOf(mia), ["doc-parser", "tables"]);
  const cleo = people.person("Cleo", organization);
  assert.deepEqual(await stepsOf(cleo), []);
});

test("starting the tour again forgets its results, and only one's own", async () => {
  await play("doc-parser", ben);
  const response = await ask("/api/story/restart", mia, { method: "POST" });
  assert.deepEqual(await response.json(), []);
  assert.deepEqual(await (await ask("/api/story", mia)).json(), []);
  assert.notDeepEqual(await (await ask("/api/story", ben)).json(), []);
});

test("a product that is not here is skipped, and an unknown step is not found", async () => {
  const { status, says } = await play("crm", mia);
  assert.deepEqual([status, says], ["skipped", "Product not installed."]);
  assert.equal((await ask("/api/story/paint", mia, { method: "POST" })).status, 404);
});

test("somebody of another organization cannot take the tour in this one", async () => {
  const eve = people.person("Eve", people.organization("Elsewhere"));
  people.letIn(eve.id, kitResource, organization);
  const before = kit.calls.length;
  assert.equal((await ask("/api/story/access", eve, { method: "POST" })).status, 403);
  assert.equal(kit.calls.length, before);
});

test("the catalogue has every endpoint of this app", () => {
  // Those of Harness are in the catalogue of its own repository.
  const theirs = new Set(harness.app.routes.map(({ method, path }) => `${method} ${path}`));
  const ours = app.routes
    .filter(({ method }) => method !== "ALL")
    .map(({ method, path }) => `${method} ${path}`)
    .filter((route) => !theirs.has(route));
  assert.deepEqual([...new Set(ours)].sort(), Object.keys(catalogue.endpoints).sort());
});
