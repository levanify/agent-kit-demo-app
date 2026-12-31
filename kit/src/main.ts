#!/usr/bin/env node
/**
 * Asks a few questions, then sets up Agent Access and the products somebody wants, and starts them. What can be
 * answered at once, such as `--help`, is answered here, before the rest is loaded.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { intro } from "@clack/prompts";
import { KIT } from "./folders.ts";
import { atOnce, readArguments } from "./options.ts";
import { running } from "./running.ts";
import { isAsking, typedIn } from "./settings.ts";

const tell = ({ says, isWrong }: { readonly says: string; readonly isWrong: boolean }) => {
  (isWrong ? process.stderr : process.stdout).write(`${says}\n`);
  process.exitCode = isWrong ? 1 : 0;
};
const typed = readArguments(process.argv.slice(2));
if ("says" in typed) tell(typed);
else {
  // In a folder that has one already, that one is meant.
  const isInside = typed.folder === undefined && existsSync(join(typedIn, KIT));
  const folder = resolve(typedIn, typed.folder ?? (isInside ? "." : "agent-kit"));
  if (isAsking) intro("Agent Kit");
  const runs = running(folder);
  const answer = atOnce(typed.values, runs);
  if (answer) tell(answer);
  else {
    const { start } = await import("./run.ts");
    start(folder, typed.values, runs);
  }
}
