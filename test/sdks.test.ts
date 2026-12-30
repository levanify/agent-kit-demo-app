import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { getSdks } from "../kit/src/sdks.ts";

const root = join(import.meta.dirname, "..");
const folder = mkdtempSync(join(tmpdir(), "sdks-"));
after(() => rmSync(folder, { recursive: true }));
const checkout = join(folder, "work/agent-kit");
const git = (...args: string[]) => {
  const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
  const { status, stdout, stderr } = spawnSync("git", [...who, ...args], {
    ...{ cwd: checkout, encoding: "utf8" },
  });
  assert.equal(status, 0, stderr);
  return stdout;
};
const get = async (from?: string) => {
  const ready: string[] = [];
  await getSdks(join(folder, "sdks"), ["kit"], {
    ...{ tools: join(root, "node_modules/.bin"), from, onReady: (id) => ready.push(id) },
  });
  return ready;
};
const copied = (file: string) => join(folder, "sdks/agent-kit", file);

test("--from takes what is committed in a checkout, builds a copy, and leaves the checkout alone", async () => {
  mkdirSync(checkout, { recursive: true });
  git("init", "--quiet");
  writeFileSync(join(checkout, "package.json"), '{ "name": "kit", "private": true }\n');
  writeFileSync(join(checkout, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\nimporters:\n  .: {}\n");
  writeFileSync(join(checkout, "main.ts"), "first");
  git("add", ".");
  git("commit", "--quiet", "--message", "first");
  writeFileSync(join(checkout, "main.ts"), "not finished");
  assert.deepEqual(await get(join(folder, "work")), ["kit"]);
  assert.equal(readFileSync(copied("main.ts"), "utf8"), "first");
  assert.match(git("status", "--short"), /^ M main.ts\n$/);

  git("commit", "--quiet", "--all", "--message", "second");
  await get(join(folder, "work"));
  assert.equal(readFileSync(copied("main.ts"), "utf8"), "not finished");
});

test("what was interrupted is built again, and what is built is not", async () => {
  const marker = copied("node_modules/.agent-kit");
  const built = readFileSync(marker, "utf8");
  assert.equal(built, git("rev-parse", "HEAD").trim());
  writeFileSync(copied("node_modules/of-the-build"), "");
  await get(join(folder, "work"));
  assert.ok(existsSync(copied("node_modules/of-the-build")));
  rmSync(marker);
  await get(join(folder, "work"));
  assert.equal(readFileSync(marker, "utf8"), built);
});

test("a checkout that is not there is said, and not passed over", async () => {
  await assert.rejects(get(join(folder, "nowhere")), /git fetch/);
});
