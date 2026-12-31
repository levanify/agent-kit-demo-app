/** Starts everything, sets Agent Access up the first time, and serves the app. */
import { runProduct, serve } from "@agent-kit/product/effect/node";
import { Console, Effect, Layer, Redacted } from "effect";
import { app } from "./app.ts";
import { Demo } from "./demo.ts";
import { live } from "./runtime.ts";
import { Started } from "./started.ts";
import { startVite } from "./vite.ts";

const isDev = process.argv.includes("--dev");
const main = Effect.gen(function* () {
  const { appUrl, behindVite, port } = yield* Demo;
  yield* serve(app, { port: isDev ? behindVite : port });
  if (isDev) yield* startVite;
  const { ownerKey, prepared } = yield* Started;
  const { colleague } = prepared;
  yield* Console.log(`
Open ${appUrl}

  You       Mia Holm, who runs it. Choose "owner key" and enter:  ${Redacted.value(ownerKey)}
  Ben Aas   a colleague, in another browser:  ${colleague.email}  ${colleague.password}

Stop with Ctrl+C.`);
});
const greeting = Layer.effectDiscard(
  Console.log(
    "Starting Agent Access and the selected products. The first time takes about a minute.",
  ),
);
// Whoever runs it reads its output, so it may say everything. Each program has ten seconds to stop, and some wait for others.
runProduct(main, Layer.provideMerge(live, greeting), { longestStop: "1 minute", logs: "whole" });
