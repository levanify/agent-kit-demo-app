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
/**
 * More than all steps together: a product, then Kit, then Agent Access have a minute each before they are ended by
 * force (`kit/src/processes.ts`), and Docker some seconds. Cut off before, a program that does not listen goes on alone.
 */
const longestStop = "5 minutes";
// Whoever runs it reads its output, so it may say everything.
runProduct(main, Layer.provideMerge(live, greeting), { longestStop, logs: "whole" });
