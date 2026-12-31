/** The database of Office: a Postgres in Docker. */
import { closeSync, fsyncSync, openSync } from "node:fs";
import { Effect, Redacted, Schedule } from "effect";
import { onFiles } from "./files.ts";
import { docker, run } from "./processes.ts";
import type { Database } from "./program.ts";
import { Stop } from "./stop.ts";

/** Its data stays between runs. It stops with the scope. */
export const startPostgres = Effect.fn("startPostgres")(function* (database: Database) {
  const { name, port, password } = database;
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
});

/** Writes all that is in it to a file. */
export const dumpPostgres = Effect.fn("dumpPostgres")(function* (name: string, to: string) {
  const { isDone, output } = yield* Effect.acquireUseRelease(
    onFiles(() => openSync(to, "w", 0o600)),
    (file) =>
      run("docker", ["exec", name, "pg_dump", "-U", "office_owner", "office"], {
        stdio: ["ignore", file, "pipe"],
      }).pipe(Effect.tap(() => onFiles(() => fsyncSync(file)))),
    (file) => Effect.sync(() => closeSync(file)),
  );
  if (!isDone)
    return yield* new Stop({
      ...{ reason: "file", message: `The database of Office could not be copied. ${output}` },
    });
});
