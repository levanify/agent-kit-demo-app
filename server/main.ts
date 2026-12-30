/** Starts everything, sets Agent Access up the first time, and serves the app. */
import http from "node:http";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.ts";
import { prepare, prepareBrain } from "./access.ts";
import { startProxy } from "./proxy.ts";
import { appUrl, kept, products, root } from "./settings.ts";
import {
  activate,
  startAccess,
  startDocParser,
  startProduct,
  stopAll,
} from "./services.ts";

const isDev = process.argv.includes("--dev");
const stop = () => {
  stopAll();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
process.once("exit", stopAll);

console.log(
  "Starting Agent Access and the selected products. The first time takes about a minute.",
);
const ownerKey = await startAccess();
const prepared = await prepare(
  ownerKey,
  kept("colleague-password").slice(0, 16),
  activate,
);
const started = await Promise.allSettled(
  products.map(async ({ id, port, inside }) => {
    const people = prepared.projects[id];
    if (!people)
      throw new Error(`${id} is not in data/prepared.json. Run pnpm reset.`);
    await startProxy(port, inside, appUrl);
    await startProduct(id, people, prepared);
  }),
);
/** One product that is down should not keep the others from being seen. */
const problems: Record<string, string> = {};
started.forEach((one, at) => {
  const id = products[at]?.id;
  if (one.status !== "rejected" || !id) return;
  problems[id] = (one.reason as Error).message;
  console.error(`! ${problems[id]}`);
});
void startDocParser().then((problem) => {
  if (!problem) return;
  problems["doc-parser"] = problem;
  console.error(`! Doc Parser: ${problem}`);
});

const brain =
  !products.some((p) => p.id === "brain") || problems.brain
    ? undefined
    : await prepareBrain(ownerKey, prepared.organization).catch(
        (error: Error) => {
          problems.brain = error.message;
          console.error(`! ${error.message}`);
          return undefined;
        },
      );

const { app } = await createApp(prepared, brain, problems);
if (!isDev) app.get("*", serveStatic({ root: join(root, "dist") }));
const answer = getRequestListener(app.fetch);
const vite = isDev
  ? await (
      await import("vite")
    ).createServer({
      configFile: join(root, "vite.config.ts"),
      server: {
        middlewareMode: true,
        hmr: { port: Number(new URL(appUrl).port) + 30 },
      },
    })
  : undefined;
http
  .createServer((request, response) => {
    if (
      !vite ||
      /^\/(api|v1|access|\.well-known)(\/|$)/.test(request.url ?? "")
    )
      return void answer(request, response);
    vite.middlewares(request, response);
  })
  .listen(Number(new URL(appUrl).port), "127.0.0.1", () => {
    const { colleague } = prepared;
    console.log(`
Open ${appUrl}

  You       Mia Holm, who runs it. Choose "owner key" and enter:  ${ownerKey}
  Ben Aas   a colleague, in another browser:  ${colleague.email}  ${colleague.password}

Stop with Ctrl+C.`);
  });
