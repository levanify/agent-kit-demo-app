/** Who runs the setup of a folder. Without Effect, so that `--stop` and a second start are answered at once. */
import { spawnSync } from "node:child_process";
import { existsSync, linkSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment } from "./settings.ts";

/** Where a setup keeps everything, in the folder of somebody. */
export const storeFolder = (folder: string) => join(folder, ".agent-kit");

/** In one language always: `ps` writes dates in that of the shell, and another shell may stop it. */
const ask = (pid: number, what: "args" | "lstart") =>
  spawnSync("ps", ["-p", String(pid), "-o", `${what}=`], {
    ...{ encoding: "utf8", env: { ...environment, LC_ALL: "C.UTF-8" } },
  }).stdout?.trim() ?? "";

/** With when it began, because the number can belong to another program later. */
export const ownMark = () => `${process.pid}\n${ask(process.pid, "lstart")}`;

export interface Running {
  readonly pid: number;
  /** Before 0.3 it did not listen for changes, and would end. */
  readonly canChange: boolean;
}
const markFile = (folder: string) => join(storeFolder(folder), "running");
const markIn = (folder: string) =>
  existsSync(markFile(folder)) ? readFileSync(markFile(folder), "utf8") : "";
export function running(folder: string): Running | null {
  const [number, began] = markIn(folder).split("\n");
  const pid = Number(number);
  if (!pid) return null;
  const isIt = began ? ask(pid, "lstart") === began : ask(pid, "args").includes(folder);
  return isIt ? { pid, canChange: began !== undefined } : null;
}
/** Takes away the mark of one that ended without a word. Another start may have put its own there meanwhile. */
function dropDead(file: string, dead: string) {
  const aside = `${file}.${process.pid}.old`;
  try {
    renameSync(file, aside);
    if (readFileSync(aside, "utf8") !== dead) linkSync(aside, file);
  } catch {
    // Another start was faster. Whose mark is there now is looked at next.
  }
  rmSync(aside, { force: true });
}
/** Notes that this program runs the folder, or says which one does. Of two at the same moment, only one gets it. */
export function claim(folder: string): Running | null {
  const file = markFile(folder);
  const own = `${file}.${process.pid}`;
  writeFileSync(own, ownMark(), { mode: 0o600 });
  try {
    for (;;) {
      const before = markIn(folder);
      const other = running(folder);
      if (other) return other;
      if (before) dropDead(file, before);
      try {
        linkSync(own, file);
        return null;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        // Not every disk can link.
        renameSync(own, file);
        return null;
      }
    }
  } finally {
    rmSync(own, { force: true });
  }
}
