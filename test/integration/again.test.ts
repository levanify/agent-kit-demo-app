/** `pnpm test:demo` stops the demo, and starts it again with `--dev` for this. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Result } from "../../server/story/types.ts";
import { demo, signInAsMia } from "./running.ts";

const { appUrl, products } = demo;

test("the second start has what was made before, and pnpm dev serves the page from its source", async () => {
  const mia = await signInAsMia();
  await mia.open(`${appUrl}/access/signin?return=/`);
  const page = await (await mia.send(appUrl)).text();
  assert.match(page, /@vite\/client/);
  const results = (await (await mia.send(`${appUrl}/api/story`)).json()) as Result[];
  const made = results.filter(({ status }) => status === "done").map(({ step }) => step);
  for (const { id } of products) if (id !== "memory") assert.ok(made.includes(id), id);
});
