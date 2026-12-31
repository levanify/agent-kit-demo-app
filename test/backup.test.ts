import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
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
    backUp: (folders: readonly string[]) => run(backUp(folders, "data/office")),
  };
};

test("the first start of a new version copies the data, and the next one does not", async (t) => {
  const store = newStore(t);
  // As 0.2 left it, which wrote no version.
  await store.save("data/tables/tables.db", "before");
  await store.save("logs/kit.log", "nothing to keep");
  const copy = await store.backUp(["data", "not-there"]);
  assert.match(copy ?? "", /backups\/0\.2\.0-until-/);
  for (const folder of [copy ?? "", join(copy ?? "", "..")])
    assert.equal(statSync(folder).mode & 0o777, 0o700);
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

test("a second try in the same second makes a copy of its own", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-01T10:00:00Z") });
  const store = newStore(t);
  await store.save("data/tables/tables.db", "before");
  const first = await store.backUp(["data"]);
  await store.save("version", "0.3.1");
  const names = [first, await store.backUp(["data"])];
  await store.save("version", "0.3.1");
  names.push(await store.backUp(["data"]));
  assert.equal(new Set(names).size, 3, names.join());
});

/** As the version before left it: Tables with its data, and Office with its database. */
function leftBefore() {
  const folder = mkdtempSync(join(tmpdir(), "updated-"));
  for (const name of ["data/tables", "data/office"])
    mkdirSync(join(folder, name), { recursive: true });
  writeFileSync(join(folder, "version"), "0.3.1");
  writeFileSync(join(folder, "data/tables/tables.db"), "before");
  writeFileSync(join(folder, "data/office/file"), "before");
  writeFileSync(join(folder, "database"), "before");
  const update = (how: string, at: number) =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, "programs/updated.ts"), folder, how, String(at)],
      { encoding: "utf8" },
    );
  const text = (...name: string[]) => readFileSync(join(folder, ...name), "utf8");
  const copies = () =>
    existsSync(join(folder, "backups")) ? readdirSync(join(folder, "backups")) : [];
  return { folder, update, text, copies };
}
for (const how of ["kill", "full disk"])
  test(`an update that breaks off anywhere (${how}) never costs what was there before`, async (t) => {
    const whole = leftBefore();
    t.after(() => rmSync(whole.folder, { recursive: true }));
    const changes = Number(whole.update(how, 0).stdout);
    assert.ok(changes > 8, String(changes));
    const tried = Array.from({ length: changes }, (_, index) => index + 1);
    for (const at of tried) {
      const { folder, update, text, copies } = leftBefore();
      t.after(() => rmSync(folder, { recursive: true }));
      const where = `before change ${at} of ${changes}`;
      const broken = update(how, at);
      assert.notEqual(broken.status, 0, where);
      if (how !== "kill") assert.match(broken.stderr, /ENOSPC/, where);
      // Nothing new has opened Tables before a whole copy of it was there.
      const wholeCopies = () => copies().filter((name) => !name.endsWith(".part"));
      const hasTables = (name: string) => text("backups", name, "data/tables/tables.db");
      if (text("data/tables/tables.db") !== "before")
        assert.ok(
          wholeCopies().some((name) => hasTables(name) === "before"),
          where,
        );
      assert.equal(text("database"), "before", where);

      const again = update(how, 0);
      assert.equal(again.status, 0, `${where}: ${again.stderr}`);
      assert.equal(copies().length, wholeCopies().length, where);
      assert.ok(
        wholeCopies().some((name) => hasTables(name) === "before"),
        where,
      );
      const dumps = wholeCopies().filter((name) =>
        existsSync(join(folder, "backups", name, "office.sql")),
      );
      assert.equal(dumps.length, 1, where);
      assert.match(
        text("backups", dumps[0] ?? "", "office.sql"),
        /^before\n-- .* complete\n$/,
        where,
      );
      assert.equal(text("database"), "before after", where);
      assert.equal(existsSync(join(folder, "office-to-copy")), false, where);
    }
  });
