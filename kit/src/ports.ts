/** Finds ports that nothing uses. */
import { createServer } from "node:net";
import { Effect } from "effect";
import { Stop } from "./stop.ts";
import { Store } from "./store.ts";

const canListen = (port: number, host: string) =>
  Effect.callback<boolean>((resume) => {
    const probe = createServer();
    // A computer without IPv6 has nothing there that could be in the way.
    probe.once("error", ({ code }: NodeJS.ErrnoException) =>
      resume(Effect.succeed(code !== "EADDRINUSE" && code !== "EACCES")),
    );
    probe.listen(port, host, () => probe.close(() => resume(Effect.succeed(true))));
  });
const isFree = Effect.fnUntraced(function* (port: number) {
  return (yield* canListen(port, "127.0.0.1")) && (yield* canListen(port, "::1"));
});

/** The usual port, or the next one that nothing uses. `taken` grows with what it gives. */
export const freePort = Effect.fn("freePort")(function* (usual: number, taken: Set<number>) {
  for (let port = usual; port < usual + 1000; port++) {
    if (taken.has(port) || !(yield* isFree(port))) continue;
    taken.add(port);
    return port;
  }
  return yield* new Stop({
    ...{ reason: "port", message: `No port from ${usual} on is free.` },
    next: "Stop a program that uses one.",
  });
});

/** Kept, because people and containers know the port. */
export const keptPort = Effect.fn("keptPort")(function* (
  name: string,
  usual: number,
  taken: Set<number>,
) {
  const store = yield* Store;
  const known = Number(yield* store.load(`ports/${name}`));
  if (known) return known;
  const port = yield* freePort(usual, taken);
  yield* store.save(`ports/${name}`, String(port));
  return port;
});
