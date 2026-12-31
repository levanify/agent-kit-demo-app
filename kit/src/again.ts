import { Effect, Schedule } from "effect";

/** A download that breaks off must not end somebody's first start. It is tried three times. */
export const again = <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.retry(work, { times: 2, schedule: Schedule.spaced("2 seconds") });
