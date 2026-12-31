/**
 * Fetches the pinned SDKs into `sdks/` and builds them. Run it again after an update.
 *
 *   pnpm run setup [sdk…] [--from <folder with checkouts of the SDKs>]
 */
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { NodeRuntime } from "@effect/platform-node";
import { Clock, Console, Effect } from "effect";
import type { SdkId } from "../kit/src/folders.ts";
import { PINS } from "../kit/src/pins.ts";
import { getSdks } from "../kit/src/sdks.ts";
import { Stop, textOf } from "../kit/src/stop.ts";
import { aboutDemo } from "../server/demo.ts";
import { root, sdks } from "../server/places.ts";

const isSdk = (id: string): id is SdkId => Object.hasOwn(PINS, id);
const setup = Effect.gen(function* () {
  const { values, positionals } = yield* Effect.try({
    try: () => parseArgs({ allowPositionals: true, options: { from: { type: "string" } } }),
    catch: (cause) => new Stop({ reason: "command", message: String(cause) }),
  });
  const unknown = positionals.find((id) => !isSdk(id));
  if (unknown)
    return yield* new Stop({
      reason: "command",
      message: `"${unknown}" is not one of ${Object.keys(PINS).join(", ")}.`,
    });
  const chosen = Effect.map(aboutDemo(), ({ products }) => [
    ...(["access", "kit", "harness", "doc-parser"] as const),
    ...products.map(({ id }) => id),
  ]);
  const ids = positionals.length ? positionals.filter(isSdk) : yield* chosen;
  const began = yield* Clock.currentTimeMillis;
  yield* getSdks(sdks, ids, {
    tools: join(root, "node_modules/.bin"),
    from: values.from && resolve(process.env.INIT_CWD ?? ".", values.from),
    onReady: (id) =>
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Console.log(`  ${id} is ready (${Math.round((now - began) / 1000)} s)`),
      ),
  });
  yield* Console.log("\nThe SDKs are ready. Start with: pnpm start");
});
NodeRuntime.runMain(
  setup.pipe(
    Effect.tapError((error) =>
      Console.error(error._tag === "Stop" ? textOf(error) : error.message),
    ),
  ),
  { disableErrorReporting: true },
);
