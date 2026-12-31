/** What a step of the tour works with. */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Identity } from "@agent-access/client/effect";
import type { DocParserFailure } from "@agent-doc-parser/client/effect";
import { Context, Effect, Schema } from "effect";
import { Stop } from "../../kit/src/stop.ts";
import type { ProductId } from "../api.ts";
import type { ChatFailed, Question } from "../harness.ts";
import type { Connection, KitFailed } from "../kit.ts";
import { root } from "../places.ts";
import { type Made, type NoFigures, NotYet, type Outcome } from "./types.ts";

/** All but `NotYet` go to the log, and the person hears that the step could not be verified. */
export type StepFailed = NotYet | KitFailed | ChatFailed | DocParserFailure | NoFigures | Stop;

export interface Standing {
  readonly who: Identity;
  /** Of the browser of this person. */
  readonly cookie: Question["cookie"];
  readonly organization: string;
  /** The brain of the company, if Brain runs. */
  readonly brain: string | undefined;
  /** The same for everything that one run of the tour makes. */
  readonly run: string;
  readonly made: Effect.Effect<Made>;
  /** For the steps after this one. It is written down with the result, or before something is made. */
  readonly learn: (more: Partial<Made>) => Effect.Effect<void>;
  readonly products: Connection;
  readonly write: ReturnType<typeof writer>;
}
export class Stage extends Context.Service<Stage, Standing>()("demo/Stage") {}
export type Play<R = never> = Effect.Effect<Outcome, StepFailed, Stage | R>;

/** These take a key for the operation, so that the same call again changes nothing. */
const REPEATABLE = new Set([
  "crm_create_company",
  "crm_create_deal",
  "tables_edit_base",
  "kanban_commit",
  "office_create",
  "video_create_video",
]);
/** Makes each thing once in a run, also when the tour is interrupted. `keep` writes down what is known now. */
export const writer = (
  products: Connection,
  made: Effect.Effect<Made>,
  keep: (more: Partial<Made>) => Effect.Effect<void, Stop>,
) =>
  /** `Said` should only have ids and addresses, because it is kept. */
  Effect.fn("Stage.write")(function* <A>(
    id: ProductId,
    action: string,
    input: Readonly<Record<string, unknown>>,
    Said: Schema.ConstraintDecoder<A>,
  ) {
    const key = `${id}_${action}`;
    if (!(yield* products.tools(id)).includes(key))
      return yield* new NotYet({ message: `Review Agent Kit permissions for ${id}.` });
    const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const { checkpoints = {} } = yield* made;
    const prior = checkpoints[key];
    if (prior && prior.digest !== digest)
      return yield* new NotYet({
        message: "The inputs changed. Review the previous step before starting another run.",
      });
    if (prior?.done)
      return yield* Schema.decodeUnknownEffect(Said)(prior.done).pipe(
        Effect.mapError(
          ({ message }) =>
            new Stop({
              reason: "file",
              message: `What ${key} made is not in the file. ${message}`,
            }),
        ),
      );
    if (prior && !REPEATABLE.has(key))
      return yield* new NotYet({
        message: `The last ${key} outcome is unknown. Inspect product history before starting a new run.`,
      });
    yield* keep({ checkpoints: { ...checkpoints, [key]: { digest } } });
    const done = yield* products.tool(id, action, input, Said);
    yield* keep({ checkpoints: { ...checkpoints, [key]: { digest, done } } });
    return done;
  });

/** A name for one run of the tour. */
export const newRun = Effect.sync(() => randomUUID());
export const sample = Effect.tryPromise({
  try: () => readFile(join(root, "samples/nordvik-report.pdf")),
  catch: () => new Stop({ reason: "file", message: "samples/nordvik-report.pdf cannot be read." }),
});
