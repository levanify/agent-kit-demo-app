/** Starts other programs, waits for them, and ends them with the scope that they were started in. */
import { type ChildProcess, type StdioOptions, spawn } from "node:child_process";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { type Duration, Effect, Option, Redacted, Schedule } from "effect";
import { onFiles } from "./files.ts";
import type { Database, Program, Value } from "./program.ts";
import { environment, passedOn } from "./settings.ts";
import { Stop } from "./stop.ts";

/** Whatever happens to this program, nothing of it goes on without it. */
const everything = new Set<ChildProcess>();
process.once("exit", () => {
  for (const child of everything) child.kill("SIGTERM");
});
/** Longer than Kit takes to finish the calls under way. The demo waits for all of them: `longestStop` in server/main.ts. */
const PATIENCE = "60 seconds";
/** One that could not be started has no number. */
const hasEnded = ({ pid, exitCode, signalCode }: ChildProcess) =>
  pid === undefined || exitCode !== null || signalCode !== null;

const ended = (child: ChildProcess) =>
  Effect.callback<void>((resume) => {
    const done = () => resume(Effect.void);
    if (hasEnded(child)) return done();
    child.once("exit", done);
    return Effect.sync(() => child.off("exit", done));
  });
/** The programs that this one started, and those that they did, by their numbers. */
const startedBy = Effect.fnUntraced(function* (first: number | undefined) {
  const { stdout } = yield* run("ps", ["-A", "-o", "pid=,ppid="]);
  const all = stdout.split("\n").map((line) => line.trim().split(/\s+/).map(Number));
  const found = [first];
  for (const parent of found)
    for (const [pid, its] of all) if (pid && its === parent) found.push(pid);
  return found.slice(1).flatMap((pid) => pid ?? []);
});
const signal = (pid: number, name: "SIGKILL" | 0) =>
  Effect.sync(() => {
    try {
      return process.kill(pid, name);
    } catch {
      // It is gone.
      return false;
    }
  });
/** Until it is really gone, which takes a moment. */
const killOther = Effect.fnUntraced(function* (pid: number) {
  yield* signal(pid, "SIGKILL");
  yield* Effect.repeat(signal(pid, 0), {
    ...{ until: (isThere) => !isThere, times: 100, schedule: Schedule.spaced("50 millis") },
  });
});
const end: (child: ChildProcess, patience: Duration.Input) => Effect.Effect<void> =
  Effect.fnUntraced(function* (child: ChildProcess, patience: Duration.Input) {
    if (hasEnded(child)) return;
    child.kill("SIGTERM");
    if (Option.isSome(yield* Effect.timeoutOption(ended(child), patience))) return;
    // What it has started itself would go on without it, with its files and ports.
    const family = yield* startedBy(child.pid);
    child.kill("SIGKILL");
    yield* ended(child);
    yield* Effect.forEach(family, killOther, { concurrency: "unbounded", discard: true });
  });
/** Ends when nothing runs any more that was started here. */
export const allEnded: Effect.Effect<void> = Effect.sync(() => everything.size === 0).pipe(
  Effect.repeat({ until: (isEmpty) => isEmpty, schedule: Schedule.spaced("1 second") }),
  Effect.asVoid,
);

export interface Said {
  readonly isDone: boolean;
  /** There is no such command here. */
  readonly isMissing: boolean;
  readonly stdout: string;
  /** With what it said about mistakes, in the order in which it came. */
  readonly output: string;
}
/** Runs a tool of ours to its end. It has your whole environment, so never use it for a product. */
export const run = (
  command: string,
  args: readonly string[],
  more: {
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string>>;
    readonly stdio?: StdioOptions;
  } = {},
): Effect.Effect<Said> =>
  Effect.callback<Said>((resume) => {
    const { cwd, env, stdio = ["ignore", "pipe", "pipe"] } = more;
    const child = spawn(command, args, {
      ...{ env: { ...environment, ...env }, stdio, ...(cwd && { cwd }) },
    });
    everything.add(child);
    const [stdout, output]: [Buffer[], Buffer[]] = [[], []];
    child.stdout?.on("data", (part: Buffer) => stdout.push(part));
    for (const stream of [child.stdout, child.stderr])
      stream?.on("data", (part: Buffer) => output.push(part));
    const textOf = (parts: Buffer[]) => Buffer.concat(parts).toString().trim();
    child.once("error", ({ message }) => {
      everything.delete(child);
      resume(Effect.succeed({ isDone: false, isMissing: true, stdout: "", output: message }));
    });
    child.once("close", (code) => {
      everything.delete(child);
      const said = { stdout: textOf(stdout), output: textOf(output) };
      resume(Effect.succeed({ isDone: code === 0, isMissing: false, ...said }));
    });
    return end(child, "5 seconds");
  });
export const docker = (env: Readonly<Record<string, string>>, ...args: string[]) =>
  run("docker", args, { env });

const answers = (address: string) =>
  Effect.tryPromise({
    try: (signal) =>
      fetch(address, { redirect: "manual", signal }).then(({ status, body }) =>
        (body?.cancel() ?? Promise.resolve()).then(() => status),
      ),
    catch: () => new Stop({ reason: "not started", message: `Nothing answers at ${address}.` }),
  }).pipe(Effect.timeoutOption("5 seconds"), Effect.result);

const plain = (value: Exclude<Value, undefined>) =>
  Redacted.isRedacted(value) ? Redacted.value(value) : value;
const environmentOf = (env: Program["env"]) => ({
  ...passedOn,
  ...Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, plain(value)]],
    ),
  ),
});

/** Somebody can remove the folder of the logs meanwhile, or fill the disk. That is no reason to stop a product. */
function write(file: string, text: string) {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    appendFileSync(file, text);
  } catch (error) {
    process.stderr.write(`${file}: ${String(error)}\n`);
  }
}
/** What it prints goes to the file, without the secret that it prints. */
function begin(file: string, { command, args, cwd, env, hidden }: Program): ChildProcess {
  const secret = hidden && Redacted.value(hidden);
  const clean = (text: string) => (secret ? text.replaceAll(secret, "(hidden)") : text);
  // Up to 0.3.0 it was kept.
  if (secret && existsSync(file)) writeFileSync(file, clean(readFileSync(file, "utf8")));
  const log = openSync(file, "a", 0o600);
  const output = secret ? "pipe" : log;
  const child = spawn(command, args, {
    ...{ env: environmentOf(env), stdio: ["ignore", output, output], ...(cwd && { cwd }) },
  });
  closeSync(log);
  for (const input of [child.stdout, child.stderr])
    if (input) createInterface({ input }).on("line", (line) => write(file, `${clean(line)}\n`));
  everything.add(child);
  child.once("exit", () => everything.delete(child));
  child.once("error", () => everything.delete(child));
  return child;
}

/** Starts a server and waits until it answers. It ends with the scope. */
export const startProgram = Effect.fn("startProgram")(function* (logs: string, program: Program) {
  const { name, health } = program;
  const first = yield* answers(health);
  if (first._tag === "Success" && Option.isSome(first.success))
    return yield* new Stop({
      ...{ reason: "port", message: `Something else already answers at ${health}.` },
      next: "Is this open twice, or does another program use that port?",
    });
  const file = join(logs, `${name}.log`);
  const child = yield* Effect.acquireRelease(
    onFiles(() => {
      mkdirSync(logs, { recursive: true, mode: 0o700 });
      return begin(file, program);
    }),
    (child) => end(child, PATIENCE),
  );
  const isReady = Effect.map(
    answers(health),
    (said) => said._tag === "Success" && Option.isSome(said.success) && said.success.value < 500,
  );
  const ready = Effect.repeat(isReady, {
    until: (is) => is,
    schedule: Schedule.spaced("200 millis"),
  });
  const started = yield* Effect.raceFirst(ready, Effect.as(ended(child), false)).pipe(
    Effect.timeoutOption("90 seconds"),
  );
  if (Option.getOrElse(started, () => false)) return;
  return yield* new Stop({
    ...{ reason: "not started", message: `${name} did not start.`, next: `See ${file}` },
  });
});

/** A Postgres in Docker, whose data stays between runs. It stops with the scope. */
export const startPostgres = Effect.fn("startPostgres")(function* (database: Database) {
  const { name, port, password, copyTo } = database;
  // First, so that nothing is left behind when somebody stops it in the middle.
  yield* Effect.addFinalizer(() => docker({}, "stop", "--time", "5", name));
  if (!(yield* docker({}, "start", name)).isDone) {
    const made = yield* docker(
      { POSTGRES_PASSWORD: Redacted.value(password) },
      ...["run", "--detach", "--name", name, "--publish", `127.0.0.1:${port}:5432`],
      ...["--env", "POSTGRES_USER=office_owner", "--env", "POSTGRES_DB=office"],
      ...["--env", "POSTGRES_PASSWORD", "postgres:16"],
    );
    if (!made.isDone)
      return yield* new Stop({
        ...{ reason: "needed", message: `Office needs Docker for its database. ${made.output}` },
      });
  }
  // Over TCP: while it sets itself up, Postgres answers on its socket only.
  const isReady = docker({}, "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "office_owner");
  const last = yield* Effect.repeat(isReady, {
    ...{ until: ({ isDone }) => isDone, times: 150, schedule: Schedule.spaced("200 millis") },
  });
  if (!last.isDone)
    return yield* new Stop({
      ...{ reason: "not started", message: "The database for Office did not start." },
    });
  if (!copyTo) return;
  const copied = yield* Effect.acquireUseRelease(
    onFiles(() => openSync(copyTo, "w", 0o600)),
    (file) =>
      run("docker", ["exec", name, "pg_dump", "-U", "office_owner", "office"], {
        stdio: ["ignore", file, "pipe"],
      }),
    (file) => Effect.sync(() => closeSync(file)),
  );
  if (!copied.isDone)
    return yield* new Stop({
      ...{
        reason: "file",
        message: `The database of Office could not be copied. ${copied.output}`,
      },
    });
});
