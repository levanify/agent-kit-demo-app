/**
 * A newer version of a product can change its database so that the older one no longer opens it. So everything is
 * copied before another version uses it for the first time. A copy counts when it is whole, and only then the new
 * version is noted: whoever is stopped before, at any moment, finds the copy made again at the next start.
 */
import {
  closeSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, relative } from "node:path";
import { DateTime, Effect } from "effect";
import manifest from "../package.json" with { type: "json" };
import { onFiles } from "./files.ts";
import { thereIs } from "./folder.ts";
import { Stop } from "./stop.ts";
import { Store } from "./store.ts";

/** In the name of what is not whole yet. Nobody needs it, and the next start makes it again. */
const PART = ".part";
/** Names the copy that the database of Office still has to be put in. */
const OFFICE_LEFT = "office-to-copy";

/** Every file with its size, and every folder. */
const contents = (path: string): string =>
  statSync(path).isDirectory()
    ? readdirSync(path, { recursive: true, withFileTypes: true })
        .map((one) => {
          const file = join(one.parentPath, one.name);
          return `${relative(path, file)} ${one.isFile() ? statSync(file).size : "no file"}`;
        })
        .sort()
        .join("\n")
    : String(statSync(path).size);

/** Gives what is not the same after it. */
function copy(from: string, to: string, names: readonly string[]) {
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const name of names) {
    cpSync(join(from, name), join(to, name), {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
    });
  }
  return names.filter((name) => contents(join(from, name)) !== contents(join(to, name)));
}

/**
 * Copies these folders of the store before another version uses them for the first time, and gives where
 * to. Nothing may run at the time. Where the disk can, a copy takes no space until something changes.
 * `office`: the folder of Office, if it was used. Its database is in Docker, so `copyOffice` copies that later.
 */
export const backUp = Effect.fn("backUp")(function* (folders: readonly string[], office: string) {
  const store = yield* Store;
  const there = folders.filter((name) => thereIs(join(store.folder, name)));
  // The first version that wrote down which one it was is 0.3.0.
  const before = (yield* store.load("version")) ?? (there.length ? "0.2.0" : manifest.version);
  if (before === manifest.version) {
    yield* store.save("version", manifest.version);
    return undefined;
  }
  const now = DateTime.formatIso(yield* DateTime.now);
  const all = join(store.folder, "backups");
  let name = `${before}-until-${now.slice(0, 19).replaceAll(":", "")}`;
  // A try before this one, in the same second, can have made a whole copy and broken off after it.
  while (existsSync(join(all, name))) name += "-again";
  const to = join(all, name);
  const dropParts = onFiles(() => {
    for (const one of existsSync(all) ? readdirSync(all) : [])
      if (one.endsWith(PART)) rmSync(join(all, one), { recursive: true });
  });
  yield* dropParts;
  yield* onFiles(() => copy(store.folder, to + PART, there)).pipe(
    Effect.filterOrFail(
      (others) => !others.length,
      (others) =>
        new Stop({
          ...{ reason: "file", message: `The copy of ${others.join(", ")} is not whole.` },
          next: "Does something else still write there? Stop it, and start again.",
        }),
    ),
    // On a full disk, what is not whole would keep it full.
    Effect.tapError(() => Effect.ignore(dropParts, { log: true })),
  );
  yield* onFiles(() => renameSync(to + PART, to));
  if (thereIs(join(store.folder, office))) yield* store.save(OFFICE_LEFT, name);
  // Last, so that a copy that broke off is made again.
  yield* store.save("version", manifest.version);
  return to;
});

/** `pg_dump` writes this when it has everything. Some versions write a line after it. */
function hasEnd(path: string) {
  const file = openSync(path, "r");
  const last = Buffer.alloc(1000);
  readSync(file, last, { position: Math.max(0, statSync(path).size - last.length) });
  closeSync(file);
  return last.includes("PostgreSQL database dump complete");
}
/**
 * Copies the database of Office, if that is still to be done. It has to run already, and Office may not. Until this
 * has worked once, no start gets past it, also not one that comes much later because Office was left out meanwhile.
 */
export const copyOffice = Effect.fn("copyOffice")(function* <E, R>(
  dump: (file: string) => Effect.Effect<void, E, R>,
) {
  const store = yield* Store;
  const name = yield* store.load(OFFICE_LEFT);
  if (!name) return;
  const folder = join(store.folder, "backups", name);
  const file = join(folder, "office.sql");
  yield* onFiles(() => mkdirSync(folder, { recursive: true, mode: 0o700 }));
  yield* dump(file + PART);
  if (!(yield* onFiles(() => hasEnd(file + PART))))
    return yield* new Stop({
      ...{ reason: "file", message: "The copy of the database of Office is not whole." },
      next: "Start it again. Office waits until there is one.",
    });
  yield* onFiles(() => {
    renameSync(file + PART, file);
    rmSync(join(store.folder, OFFICE_LEFT));
  });
});
