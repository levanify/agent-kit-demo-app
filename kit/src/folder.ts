/** The files of a setup that somebody reads and changes: what they chose, and what git leaves out. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEnv, readSettings, type Settings, writeEnv, writeSettings } from "@agent-access/cli";
import { Effect, Result } from "effect";
import { ignoring, kitFile, kitText, readKit } from "./chosen.ts";
import { onFiles } from "./files.ts";
import type { Kit } from "./kit.ts";
import { Stop } from "./stop.ts";

const textIn = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : undefined);

/** Undefined when nothing was chosen in this folder yet. */
export const chosenIn = Effect.fn("chosenIn")(function* (folder: string) {
  const file = kitFile(folder);
  const text = yield* onFiles(() => textIn(file));
  if (text === undefined) return undefined;
  const kit = readKit(text);
  if (Result.isSuccess(kit)) return kit.success;
  return yield* new Stop({ reason: "command", message: `${file}: ${kit.failure}` });
});

/** Keeps what was chosen, and the keys for models that somebody typed. */
export const keepChosen = (
  folder: string,
  kit: Kit,
  keys: Readonly<Record<string, string>>,
): Effect.Effect<void, Stop> =>
  onFiles(() => {
    mkdirSync(folder, { recursive: true });
    const file = join(folder, ".gitignore");
    const ignored = ignoring(textIn(file) ?? "");
    if (ignored) writeFileSync(file, ignored);
    if (Object.keys(keys).length) writeEnv(join(folder, ".env"), { ...keys });
    writeFileSync(kitFile(folder), kitText(kit));
  });

/** Files with settings, which Node, Docker and shells can read. For their owner only. */
export const settingsIn = (file: string): Effect.Effect<Settings | null, Stop> =>
  onFiles(() => readSettings(file));
export const keepSettings = (file: string, settings: Settings) =>
  onFiles(() => writeSettings(file, settings));
export const allIn = (file: string) => onFiles(() => readEnv(file));
export const addTo = (file: string, values: Readonly<Record<string, string>>) =>
  onFiles(() => writeEnv(file, { ...values }));
export const newFolder = (folder: string) =>
  onFiles(() => mkdirSync(folder, { recursive: true, mode: 0o700 }));
export const thereIs = (file: string) => existsSync(file);
