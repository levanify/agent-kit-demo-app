/** A newer version of a product can change its database so that the older one no longer opens it. */
import { constants, cpSync, existsSync } from "node:fs";
import { join } from "node:path";
import manifest from "../package.json" with { type: "json" };
import type { Store } from "./store.ts";

/**
 * Copies these folders of the store before another version uses them for the first time, and returns where
 * to. Nothing may run at the time. Where the disk can, a copy takes no space until something changes.
 */
export function backUp(store: Store, folders: readonly string[]): string | undefined {
  const there = folders.filter((name) => existsSync(join(store.folder, name)));
  // The first version that wrote down which one it was is 0.3.0.
  const before = store.load("version") ?? (there.length ? "0.2.0" : manifest.version);
  if (before === manifest.version) {
    store.save("version", manifest.version);
    return undefined;
  }
  const to = join(
    store.folder,
    "backups",
    `${before}-until-${new Date().toISOString().slice(0, 19).replaceAll(":", "")}`,
  );
  for (const name of there)
    cpSync(join(store.folder, name), join(to, name), {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
    });
  store.save("version", manifest.version);
  return to;
}
