/** A product that does not listen when it is told to stop. In a file of its own, because it takes a minute. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isFree } from "./free.ts";
import { pretendDemo } from "./pretend-demo.ts";

test("a product that does not listen is ended after a minute with all that it started, and then the others", {
  timeout: 240_000,
}, async (t) => {
  const port = 47_300;
  const demo = pretendDemo(t, port);
  demo.put("deaf-tables", "");
  const { child, says, ended, said } = demo.start([], { DEMO_PRODUCTS: "tables" });
  await says("Stop with Ctrl+C.");
  const its = Number(demo.read("child-tables"));
  assert.ok(process.kill(its, 0));
  child.kill("SIGTERM");
  assert.deepEqual(await ended, { status: 0, signal: null }, said());
  assert.deepEqual(demo.journal().slice(-4), [
    "stop kit",
    "ended kit",
    "stop access",
    "ended access",
  ]);
  assert.throws(() => process.kill(its, 0), { code: "ESRCH" });
  // Where Tables itself listened, behind the proxy.
  assert.ok(await isFree(port + 13), "Tables goes on running.");
});
