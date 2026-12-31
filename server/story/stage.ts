/** What a step of the tour works with. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Identity } from "@agent-access/client";
import type { z } from "zod";
import type { Connection } from "../reach.ts";
import { type ProductId, root } from "../settings.ts";
import { type Made, NotYet, type Outcome } from "./types.ts";

export interface Stage {
  who: Identity;
  organization: string;
  /** The brain of the company, if Brain runs. */
  brain: string | undefined;
  made: Made;
  /** The same for everything that one run of the tour makes. */
  run: string;
  products: Connection;
  write: ReturnType<typeof writer>;
  /** Asks the chat, with the session of this person. */
  chat(input: Request): Promise<Response>;
  /** Of the models that this server pays for. */
  sharedKeys: readonly string[];
  signal: AbortSignal | undefined;
}
export type Play = (stage: Stage) => Promise<Outcome>;

/** These take a key for the operation, so that the same call again changes nothing. */
const REPEATABLE = new Set([
  "crm_create_company",
  "crm_create_deal",
  "tables_edit_base",
  "kanban_commit",
  "office_create",
  "video_create_video",
]);
/**
 * Makes each thing once in a run, also when the tour is interrupted. `Answer` should only have ids and
 * addresses, because it is kept.
 */
export const writer =
  (products: Connection, made: Made, save: () => void) =>
  async <T>(
    id: ProductId,
    action: string,
    input: Record<string, unknown>,
    Answer: z.ZodType<T>,
  ): Promise<T> => {
    const key = `${id}_${action}`;
    if (!(await products.tools(id)).some(({ name }) => name === key))
      throw new NotYet(`Review Agent Kit permissions for ${id}.`);
    made.checkpoints ??= {};
    const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const prior = made.checkpoints[key];
    if (prior && prior.digest !== digest)
      throw new NotYet("The inputs changed. Review the previous step before starting another run.");
    if (prior?.done) return Answer.parse(prior.done);
    if (prior && !REPEATABLE.has(key))
      throw new NotYet(
        `The last ${key} outcome is unknown. Inspect product history before starting a new run.`,
      );
    made.checkpoints[key] = { digest };
    save();
    const done = await products.tool(id, action, input, Answer);
    made.checkpoints[key] = { digest, done };
    save();
    return done;
  };

export const sample = () => readFile(join(root, "samples/nordvik-report.pdf"));
export const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
export const pathOf = (address: string) => {
  const { pathname, search, hash } = new URL(address);
  return pathname + search + hash;
};
