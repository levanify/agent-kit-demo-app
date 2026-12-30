/** The setup that runs for a folder, as another start of this program finds it, stops it and changes it. */
import { spawn, spawnSync } from "node:child_process";
import { openSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { Who } from "./connect.ts";
import { Stop } from "./stop.ts";
import { openStore, type Store } from "./store.ts";

export const READY = "Everything is started.";
const storeOf = (folder: string) => openStore(join(folder, ".agent-kit"));
const ask = (pid: number, what: "args" | "lstart") =>
  spawnSync("ps", ["-p", String(pid), "-o", `${what}=`], { encoding: "utf8" }).stdout?.trim() ?? "";

/** With when it began, because the number can belong to another program later. */
export const rememberRunning = (store: Store) =>
  store.save("running", `${process.pid}\n${ask(process.pid, "lstart")}`);

export interface Running {
  pid: number;
  /** Before 0.3 it did not listen for changes, and would end. */
  canChange: boolean;
}
export function running(folder: string): Running | null {
  const [number, began] = (storeOf(folder).load("running") ?? "").split("\n");
  const pid = Number(number);
  if (!pid) return null;
  const isIt = began ? ask(pid, "lstart") === began : ask(pid, "args").includes(folder);
  return isIt ? { pid, canChange: began !== undefined } : null;
}

export async function startInBackground(
  folder: string,
  { who, from }: { who: Who; from: string | undefined },
): Promise<void> {
  const store = storeOf(folder);
  store.save("logs/kit.log", "");
  const log = openSync(join(store.folder, "logs/kit.log"), "a");
  const more = [
    ...(from ? ["--from", from] : []),
    ...(who.name ? ["--name", who.name] : []),
    ...(who.email ? ["--email", who.email] : []),
  ];
  const child = spawn(
    process.execPath,
    [...process.execArgv, process.argv[1] ?? "", folder, ...more],
    { detached: true, stdio: ["ignore", log, log] },
  );
  child.unref();
  let said = "";
  while (child.exitCode === null && !said.includes(READY)) {
    await wait(300);
    const now = store.load("logs/kit.log") ?? "";
    process.stdout.write(now.slice(said.length));
    said = now;
  }
  if (child.exitCode !== null) throw new Stop("It did not start.");
  console.log("It goes on running in the background. Stop it with --stop.");
}

export async function stopRunning(folder: string): Promise<void> {
  const it = running(folder);
  if (!it) return console.log("Nothing runs here.");
  process.kill(it.pid, "SIGTERM");
  // Every product ends what is under way first.
  for (let tries = 0; tries < 400 && running(folder); tries++) await wait(300);
  if (running(folder)) throw new Stop(`Process ${it.pid} does not stop.`);
  console.log("Stopped. Your data is still here.");
}

const CHANGE = "SIGUSR2";
type Answer = { says: string } | { problem: string };
export const onChange = (change: () => void) => process.on(CHANGE, change);
export const answerChange = (store: Store, answer: Answer) =>
  store.save("answer", JSON.stringify(answer));
/** Lets it read the file with what is chosen again, and waits until that is so. */
export async function changeRunning(folder: string, { pid, canChange }: Running): Promise<void> {
  if (!canChange)
    throw new Stop("It was started by an older version. Stop it with --stop, and start it again.");
  const store = storeOf(folder);
  store.save("answer", "");
  process.kill(pid, CHANGE);
  let said: string | undefined;
  while (!said) {
    await wait(200);
    if (!running(folder)) throw new Stop("It stopped meanwhile.");
    said = store.load("answer");
  }
  const answer = JSON.parse(said) as Answer;
  if ("problem" in answer) throw new Stop(answer.problem);
  console.log(answer.says);
}
