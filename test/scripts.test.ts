import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const root = join(import.meta.dirname, "..");
const folder = mkdtempSync(join(tmpdir(), "scripts-"));
after(() => rmSync(folder, { recursive: true }));
const run = (script: string, args: string[] = [], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [join(root, "scripts", script), ...args], {
    ...{ cwd: root, encoding: "utf8", env: { ...process.env, ...env } },
  });

test("reset deletes the data of this demo and nothing beside it", () => {
  const data = join(folder, "data");
  mkdirSync(join(data, "tables"), { recursive: true });
  writeFileSync(join(folder, "other"), "");
  // Ports that no demo has, so that its containers are not those of somebody.
  const { status, stderr } = run("reset.ts", [], { DEMO_DATA: data, DEMO_PORT: "47900" });
  assert.equal(status, 0, stderr);
  assert.equal(existsSync(data), false);
  assert.ok(existsSync(join(folder, "other")));
});

test("setup refuses an SDK that it does not know, before it gets anything", () => {
  const { status, stderr } = run("setup.ts", ["kanban", "paint"]);
  assert.equal(status, 1);
  assert.match(stderr, /"paint" is not one of/);
  const wrong = run("setup.ts", [], { DEMO_PRODUCTS: "tables,paint" });
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /DEMO_PRODUCTS is a list of/);
});

test("pins refuses what is not a plain release", () => {
  for (const choice of ["kit=v0.1.0-beta.1", "paint=v1.0.0", "kit"]) {
    const { status, stderr } = run("pins.ts", [choice]);
    assert.equal(status, 1);
    assert.match(stderr, /must be like kit=v0\.1\.0/);
  }
});
