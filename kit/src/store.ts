/** A folder with what must stay between two starts, readable by this user only. */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Context, type Effect, Layer, Redacted } from "effect";
import { onFiles } from "./files.ts";
import type { Stop } from "./stop.ts";

export interface Kept {
  readonly folder: string;
  readonly save: (name: string, value: string) => Effect.Effect<void, Stop>;
  readonly load: (name: string) => Effect.Effect<string | undefined, Stop>;
  /** A secret made once and kept. */
  readonly secret: (name: string) => Effect.Effect<Redacted.Redacted, Stop>;
}
export function storeAt(folder: string): Kept {
  const load = (name: string) => {
    const file = join(folder, name);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  };
  const save = (name: string, value: string) => {
    const file = join(folder, name);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    // Whoever reads it at this moment has the whole of the old one or of the new one.
    const temp = `${file}.${randomBytes(8).toString("hex")}`;
    writeFileSync(temp, value, { mode: 0o600, flag: "wx", flush: true });
    renameSync(temp, file);
  };
  return {
    folder,
    save: (name, value) => onFiles(() => save(name, value)),
    load: (name) => onFiles(() => load(name)),
    // In one step, so that two who ask at the same time get the same.
    secret: (name) =>
      onFiles(() => {
        const known = load(`secrets/${name}`);
        if (known) return Redacted.make(known);
        const value = randomBytes(32).toString("hex");
        save(`secrets/${name}`, value);
        return Redacted.make(value);
      }),
  };
}
export class Store extends Context.Service<Store, Kept>()("create-agent-kit/Store") {
  static readonly at = (folder: string) => Layer.succeed(Store, storeAt(folder));
}
