/** What a released version printed or gave to others. `UPDATE_RELEASED=1` writes it, which only a change on purpose does. */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function sameAsReleased(name: string, now: unknown): void {
  const file = join(import.meta.dirname, "released", `${name}.json`);
  if (process.env.UPDATE_RELEASED) writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(now)), JSON.parse(readFileSync(file, "utf8")));
}
