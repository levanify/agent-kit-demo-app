import { Effect } from "effect";
import { Stop } from "./stop.ts";

const why = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
/** Work on files at once. What the computer refuses names the file. */
export const onFiles = <A>(work: () => A): Effect.Effect<A, Stop> =>
  Effect.try({
    try: work,
    catch: (cause) =>
      new Stop({
        ...{ reason: "file", message: `${why(cause)}.` },
        next: "See who may read and write there, and whether the disk is full.",
      }),
  });
