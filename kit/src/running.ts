/** Who runs the setup of a folder. Without Effect, so that `--stop` and a second start are answered at once. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
export function running(folder: string): Running | null {
  const file = join(storeFolder(folder), "running");
  const [number, began] = (existsSync(file) ? readFileSync(file, "utf8") : "").split("\n");
  const pid = Number(number);
  if (!pid) return null;
  const isIt = began ? ask(pid, "lstart") === began : ask(pid, "args").includes(folder);
  return isIt ? { pid, canChange: began !== undefined } : null;
}
