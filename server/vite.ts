/** While somebody works on the page: Vite stands in front of this app, and gives the page as it is written. */
import { join } from "node:path";
import { Effect } from "effect";
import { Stop } from "../kit/src/stop.ts";
import { Demo } from "./demo.ts";
import { root } from "./places.ts";

const failed = (cause: unknown) =>
  new Stop({ reason: "not started", message: `Vite did not start. ${String(cause)}` });
export const startVite = Effect.gen(function* () {
  const { behindVite, port } = yield* Demo;
  const { createServer } = yield* Effect.tryPromise({ try: () => import("vite"), catch: failed });
  const target = `http://127.0.0.1:${behindVite}`;
  const ours = ["/api", "/v1", "/access", "/.well-known"].map((path) => [
    `^${path.replace(".", "\\.")}(/|$)`,
    { target },
  ]);
  const vite = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () =>
        createServer({
          configFile: join(root, "vite.config.ts"),
          server: { host: "127.0.0.1", port, strictPort: true, proxy: Object.fromEntries(ours) },
        }),
      catch: failed,
    }),
    (server) =>
      Effect.tryPromise({ try: () => server.close(), catch: failed }).pipe(
        Effect.ignore({ log: true }),
      ),
  );
  yield* Effect.tryPromise({ try: () => vite.listen(), catch: failed });
});
