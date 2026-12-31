import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { installEngine } from "../kit/src/office-engine.ts";
import { promised } from "./promised.ts";

test("Office setup never unpacks an unverified release", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "office-release-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("missing", { status: 404 }),
  );
  await assert.rejects(promised(installEngine(folder)), /HTTP 404/);
  request.mock.mockImplementation(async () => new Response("truncated archive"));
  await assert.rejects(promised(installEngine(folder)), /failed verification/);
  assert.equal(existsSync(join(folder, "packages/server/engine")), false);
});
