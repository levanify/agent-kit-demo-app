/** Runs a command that has something to do. Loaded only then, because Effect takes a moment to load. */

import { cancel } from "@clack/prompts";
import { Cause, Console, Effect, Exit } from "effect";
import { command } from "./command.ts";
import type { Values } from "./options.ts";
import { type Running, storeFolder } from "./running.ts";
import { isAsking, typedIn } from "./settings.ts";
import { textOf } from "./stop.ts";
import { Store } from "./store.ts";

const whole = (folder: string, values: Values, runs: Running | null) =>
  command(folder, values, runs, { typedIn, isAsking }).pipe(
    Effect.map((isAll) => (isAll ? 0 : 1)),
    Effect.catchTags({
      Stop: (stop) => Effect.as(Console.error(textOf(stop)), 1),
      Left: () =>
        Effect.as(
          Effect.sync(() => cancel("Stopped.")),
          130,
        ),
    }),
    Effect.provide(Store.at(storeFolder(folder))),
  );
/** It ends the program: what is left then, such as an open connection, keeps nobody waiting. */
export function start(folder: string, values: Values, runs: Running | null): void {
  Effect.runCallback(whole(folder, values, runs), {
    onExit(exit) {
      if (Exit.isSuccess(exit)) return process.exit(exit.value);
      // A mistake in this program, so all of it is said.
      const error = Cause.squash(exit.cause);
      process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
      process.exit(1);
    },
  });
}
