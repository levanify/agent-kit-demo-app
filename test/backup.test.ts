import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { Effect } from "effect";
import { backUp } from "../kit/src/backup.ts";
import { Store, storeAt } from "../kit/src/store.ts";
import { promised } from "./promised.ts";

const newStore = (t: TestContext) => {
  const folder = mkdtempSync(join(tmpdir(), "backup-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const store = storeAt(folder);
  const run = <A, E>(work: Effect.Effect<A, E, Store>) =>
    promised(Effect.provideService(work, Store, store));
  return {
    save: (name: string, value: string) => run(store.save(name, value)),
    backUp: (folders: readonly string[]) => run(backUp(folders)),
  };
};

test("the first start of a new version copies the data, and the next one does not", async (t) => {
  const store = newStore(t);
  // As 0.2 left it, which wrote no version.
  await store.save("data/tables/tables.db", "before");
  await store.save("logs/kit.log", "nothing to keep");
  const copy = await store.backUp(["data", "not-there"]);
  assert.match(copy ?? "", /backups\/0\.2\.0-until-/);
  await store.save("data/tables/tables.db", "after");
  assert.equal(readFileSync(join(copy ?? "", "data/tables/tables.db"), "utf8"), "before");
  assert.equal(existsSync(join(copy ?? "", "logs")), false);
  assert.equal(await store.backUp(["data"]), undefined);
});

test("a new setup has nothing to copy", async (t) => {
  const store = newStore(t);
  assert.equal(await store.backUp(["data"]), undefined);
  await store.save("data/tables/tables.db", "new");
  assert.equal(await store.backUp(["data"]), undefined);
});
