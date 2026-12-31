/** A newer version of a product can change its database so that the older one no longer opens it. */
import { constants, cpSync } from "node:fs";
import { join } from "node:path";
import { DateTime, Effect } from "effect";
import manifest from "../package.json" with { type: "json" };
import { onFiles } from "./files.ts";
import { thereIs } from "./folder.ts";
import { Store } from "./store.ts";

/**
 * Copies these folders of the store before another version uses them for the first time, and gives where
 * to. Nothing may run at the time. Where the disk can, a copy takes no space until something changes.
 */
export const backUp = Effect.fn("backUp")(function* (folders: readonly string[]) {
  const store = yield* Store;
  const there = folders.filter((name) => thereIs(join(store.folder, name)));
  // The first version that wrote down which one it was is 0.3.0.
  const before = (yield* store.load("version")) ?? (there.length ? "0.2.0" : manifest.version);
  if (before === manifest.version) {
    yield* store.save("version", manifest.version);
    return undefined;
  }
  const now = DateTime.formatIso(yield* DateTime.now);
  const to = join(
    store.folder,
    "backups",
    `${before}-until-${now.slice(0, 19).replaceAll(":", "")}`,
  );
  yield* onFiles(() => {
    for (const name of there)
      cpSync(join(store.folder, name), join(to, name), {
        recursive: true,
        mode: constants.COPYFILE_FICLONE,
      });
  });
  // Last, so that a copy that broke off is made again.
  yield* store.save("version", manifest.version);
  return to;
});
