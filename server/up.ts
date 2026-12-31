/** Whether something answers, whatever it says. */
import { Effect } from "effect";

export const isUp = (url: string): Effect.Effect<boolean> =>
  Effect.tryPromise({
    try: (signal) => fetch(url, { redirect: "manual", signal }),
    catch: () => "no answer" as const,
  }).pipe(
    Effect.timeout("2 seconds"),
    Effect.match({ onSuccess: ({ status }) => status < 500, onFailure: () => false }),
  );
