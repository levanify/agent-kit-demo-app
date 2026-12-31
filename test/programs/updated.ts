/**
 * The first start of another version, as `backup.test.ts` breaks it off. Before the change to a file with the number
 * `at`, it is killed, or the disk is full from there on. In between, a copy has half of what it should have.
 */
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const [folder = "", how = "", at = "0"] = process.argv.slice(2);
let count = 0;
/** Until the work begins, Node opens files to load programs. */
let isIn = true;
const breaks = () => {
  if (isIn || ++count < Number(at) || at === "0") return;
  if (how === "kill") process.kill(process.pid, "SIGKILL");
  throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });
};
const { cpSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } = fs;
/** What a change does inside of itself is no change of its own. */
const whole = <Of extends unknown[], A>(change: (...of: Of) => A) => {
  return (...of: Of): A => {
    breaks();
    const before = isIn;
    isIn = true;
    try {
      return change(...of);
    } finally {
      isIn = before;
    }
  };
};
Object.assign(fs, {
  mkdirSync: whole(mkdirSync),
  openSync: whole(openSync),
  renameSync: whole(renameSync),
  rmSync: whole(rmSync),
  writeFileSync: whole(writeFileSync),
  cpSync: whole((from: string, to: string, options: fs.CopySyncOptions) => {
    cpSync(join(from, "tables"), join(to, "tables"), options);
    isIn = false;
    breaks();
    isIn = true;
    cpSync(from, to, options);
  }),
});
syncBuiltinESMExports();

const { Effect } = await import("effect");
const { backUp, copyOffice } = await import("../../kit/src/backup.ts");
const { onFiles } = await import("../../kit/src/files.ts");
const { Store, storeAt } = await import("../../kit/src/store.ts");
const database = join(folder, "database");
const work = Effect.gen(function* () {
  isIn = false;
  yield* backUp(["data"], "data/office");
  // The new Tables opens its data.
  yield* onFiles(() => fs.appendFileSync(join(folder, "data/tables/tables.db"), " after"));
  yield* copyOffice((file) =>
    onFiles(() => {
      fs.writeFileSync(file, fs.readFileSync(database));
      breaks();
      fs.appendFileSync(file, "\n-- PostgreSQL database dump complete\n");
    }),
  );
  // And so does the new Office.
  yield* onFiles(() => fs.appendFileSync(database, " after"));
});
Effect.runPromise(Effect.provideService(work, Store, storeAt(folder))).then(
  () => console.log(count),
  (error: unknown) => {
    console.error(String(error));
    process.exitCode = 1;
  },
);
