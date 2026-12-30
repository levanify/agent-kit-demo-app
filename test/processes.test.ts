import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { freePort } from "../kit/src/kit.ts";
import { createRunner } from "../kit/src/processes.ts";

const logs = mkdtempSync(join(tmpdir(), "logs-"));
after(() => rmSync(logs, { recursive: true }));
const taken = new Set<number>();
/** A server that answers with its own environment. */
const program = async (name: string) => {
  const port = await freePort(47_100, taken);
  const code = `console.log("began"); require("http").createServer((q, r) => r.end(JSON.stringify(process.env))).listen(${port}, "127.0.0.1")`;
  return {
    ...{ name, command: process.execPath, args: ["-e", code], env: { OWN: "yes" } },
    health: `http://127.0.0.1:${port}/`,
  };
};

test("a product runs until it is stopped, and does not see the keys of others", async (t) => {
  process.env.SOME_API_KEY = "for another product";
  t.after(() => delete process.env.SOME_API_KEY);
  const runner = createRunner(logs);
  const service = await program("first");
  await runner.start(service);
  const env = (await (await fetch(service.health)).json()) as Record<string, string>;
  assert.equal(env.OWN, "yes");
  assert.equal(env.SOME_API_KEY, undefined);
  assert.match(readFileSync(join(logs, "first.log"), "utf8"), /began/);
  await runner.stop();
  await assert.rejects(fetch(service.health));
});

test("stopping one product leaves the others running", async () => {
  const [one, other] = [createRunner(logs), createRunner(logs)];
  const [first, second] = [await program("one"), await program("other")];
  await Promise.all([one.start(first), other.start(second)]);
  await one.stop();
  await assert.rejects(fetch(first.health));
  assert.equal((await fetch(second.health)).status, 200);
  await other.stop();
});

test("a program that ends, and a port in use, are said at once", async () => {
  const runner = createRunner(logs);
  const service = await program("ends");
  await assert.rejects(
    runner.start({ ...service, args: ["-e", "process.exit(1)"] }),
    /ends did not start\. See .*ends\.log/,
  );
  await runner.start(service);
  await assert.rejects(runner.start(service), /Something else already answers/);
  await runner.stop();
});
