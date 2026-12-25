/** Runs the whole story against a running demo (`pnpm start`), as the person who runs it. */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { signInAsOperator, type Visitor } from "../../server/access.ts";
import { appUrl, kept } from "../../server/settings.ts";
import { type Result, steps } from "../../server/story.ts";

let mia: Visitor;
before(async () => {
  mia = await signInAsOperator(kept("owner-key"));
  await mia.open(`${appUrl}/access/signin?return=/api/me`);
  await mia.send(`${appUrl}/api/story/restart`, { method: "POST", headers: { origin: appUrl } });
});

for (const step of steps)
  test(`story: ${step}`, async (t) => {
    const response = await mia.send(`${appUrl}/api/story/${step}`, {
      method: "POST",
      headers: { origin: appUrl },
    });
    const result = (await response.json()) as Result;
    if (result.status === "skipped") return t.skip(result.says);
    const failed = result.checks.filter(({ ok }) => !ok).map(({ says }) => says);
    assert.equal(result.status, "done", `${result.says} ${failed.join("; ")}`);
  });
