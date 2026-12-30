/** A folder with what must stay between two starts, readable by this user only. */
import { randomUUID, randomBytes } from "node:crypto";
import {
  renameSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

export interface Store {
  readonly folder: string;
  save(name: string, value: string): void;
  load(name: string): string | undefined;
  /** A secret made once and kept. */
  secret(name: string): string;
}
export function openStore(folder: string): Store {
  const load = (name: string) => {
    const file = join(folder, name);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  };
  const save = (name: string, value: string) => {
    const file = join(folder, name);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + "." + randomUUID();
    writeFileSync(temp, value, { mode: 0o600, flag: "wx", flush: true });
    renameSync(temp, file);
  };
  return {
    folder,
    save,
    load,
    secret(name) {
      const known = load(`secrets/${name}`);
      if (known) return known;
      const value = randomBytes(32).toString("hex");
      save(`secrets/${name}`, value);
      return value;
    },
  };
}
