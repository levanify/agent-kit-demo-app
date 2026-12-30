import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { backUp } from "../kit/src/backup.ts";
import { openStore } from "../kit/src/store.ts";

const newStore = (t: TestContext) => {
  const folder = mkdtempSync(join(tmpdir(), "backup-"));
  t.after(() => rmSync(folder, { recursive: true }));
  return openStore(folder);
};

test("the first start of a new version copies the data, and the next one does not", (t) => {
  const store = newStore(t);
  // As 0.2 left it, which wrote no version.
  store.save("data/tables/tables.db", "before");
  store.save("logs/kit.log", "nothing to keep");
  const copy = backUp(store, ["data", "not-there"]);
  assert.match(copy ?? "", /backups\/0\.2\.0-until-/);
  store.save("data/tables/tables.db", "after");
  assert.equal(readFileSync(join(copy ?? "", "data/tables/tables.db"), "utf8"), "before");
  assert.equal(existsSync(join(copy ?? "", "logs")), false);
  assert.equal(backUp(store, ["data"]), undefined);
});

test("a new setup has nothing to copy", (t) => {
  const store = newStore(t);
  assert.equal(backUp(store, ["data"]), undefined);
  store.save("data/tables/tables.db", "new");
  assert.equal(backUp(store, ["data"]), undefined);
});
