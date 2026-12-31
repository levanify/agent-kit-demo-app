/** The setup that runs for a folder, as another start of this program starts it, stops it and changes it. */
import { spawn } from "node:child_process";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { Console, Effect, Queue, Schedule, Schema } from "effect";
import { onFiles } from "./files.ts";
import type { Who } from "./kit.ts";
import { type Running, running } from "./running.ts";
import { Stop } from "./stop.ts";
import { Store } from "./store.ts";

const READY = "Everything is started.";
/** The last line of a start, by which the one that waits for it knows that it is over. */
export const ending = (failed: readonly string[]) =>
  failed.length ? `Started, except ${failed.join(", ")}.` : READY;
const hasEnding = (said: string) => /^(Everything is started|Started, except .+)\.$/m.test(said);

/** Says whether all of it was started. */
export const startInBackground = Effect.fn("startInBackground")(function* (
  folder: string,
  { who, from }: { who: Who; from: string | undefined },
) {
  const store = yield* Store;
  yield* store.save("logs/kit.log", "");
  // Held open: another start at the same moment puts a file of its own there.
  const log = yield* Effect.acquireRelease(
    onFiles(() => openSync(join(store.folder, "logs/kit.log"), "r")),
    (file) => Effect.sync(() => closeSync(file)),
  );
  const logged = onFiles(() => {
    const all = Buffer.alloc(fstatSync(log).size);
    readSync(log, all, { position: 0 });
    return all.toString();
  });
  const more = [
    ...(from ? ["--from", from] : []),
    ...(who.name ? ["--name", who.name] : []),
    ...(who.email ? ["--email", who.email] : []),
  ];
  // It is no part of this program: whoever stops waiting for it leaves it running.
  const child = yield* onFiles(() => {
    const output = openSync(join(store.folder, "logs/kit.log"), "a");
    const main = process.argv[1] ?? "";
    const started = spawn(process.execPath, [...process.execArgv, main, folder, ...more], {
      ...{ detached: true, stdio: ["ignore", output, output] },
    });
    started.unref();
    return started;
  });
  // Also when the computer ended it, because it had no memory left.
  const hasEnded = () => child.exitCode !== null || child.signalCode !== null;
  let said = "";
  while (!hasEnded() && !hasEnding(said)) {
    yield* Effect.sleep("300 millis");
    const now = yield* logged;
    process.stdout.write(now.slice(said.length));
    said = now;
  }
  if (hasEnded()) return yield* new Stop({ reason: "not started", message: "It did not start." });
  yield* Console.log("It goes on running in the background. Stop it with --stop.");
  return said.includes(READY);
}, Effect.scoped);

export const stopRunning = Effect.fn("stopRunning")(function* (folder: string, { pid }: Running) {
  const send = (signal: NodeJS.Signals) => Effect.sync(() => process.kill(pid, signal));
  yield* send("SIGTERM");
  // Every product ends what is under way first, and one that does not listen is ended after a minute. Longer than all.
  const still = yield* Effect.sync(() => running(folder)).pipe(
    Effect.repeat({
      ...{ until: (it) => !it, times: 1_000, schedule: Schedule.spaced("300 millis") },
    }),
  );
  if (still)
    return yield* new Stop({ reason: "running", message: `Process ${pid} does not stop.` });
  yield* Console.log("Stopped. Your data is still here.");
});

const CHANGE = "SIGUSR2";
/** `failed` names what did not start. 0.3.0, which can still run, does not say it. */
const Answer = Schema.Union([
  Schema.Struct({ says: Schema.String, failed: Schema.optionalKey(Schema.Array(Schema.String)) }),
  Schema.Struct({ problem: Schema.String }),
]);
type Answer = typeof Answer.Type;
/** Gets something each time that another start wants this one to read its file again. */
export const wishes = Effect.gen(function* () {
  const queue = yield* Queue.unbounded<"change">();
  const wish = () => void Queue.offerUnsafe(queue, "change");
  yield* Effect.acquireRelease(
    Effect.sync(() => process.on(CHANGE, wish)),
    () => Effect.sync(() => process.off(CHANGE, wish)),
  );
  return queue;
});
export const answerChange = Effect.fn("answerChange")(function* (answer: Answer) {
  yield* (yield* Store).save("answer", JSON.stringify(answer));
});
/** Lets it read the file with what is chosen again, waits, and says whether all of it runs. */
export const changeRunning = Effect.fn("changeRunning")(function* (
  folder: string,
  { pid }: Running,
) {
  const store = yield* Store;
  yield* store.save("answer", "");
  yield* Effect.sync(() => process.kill(pid, CHANGE));
  let said: string | undefined;
  while (!said) {
    yield* Effect.sleep("200 millis");
    if (!running(folder))
      return yield* new Stop({ reason: "running", message: "It stopped meanwhile." });
    said = yield* store.load("answer");
  }
  const answer = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Answer))(said).pipe(
    Effect.catchTag("SchemaError", () =>
      Effect.succeed<Answer>({ problem: "It answers something else. Stop it with --stop." }),
    ),
  );
  if ("problem" in answer) return yield* new Stop({ reason: "running", message: answer.problem });
  yield* Console.log(answer.says);
  return !answer.failed?.length;
});
