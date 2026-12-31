/**
 * The guided story: one annual report goes through all SDKs. Every step uses what an earlier one made,
 * reads its own work back, and checks it. So it shows the kit to people, and tests it.
 */
import type { Identity } from "@agent-access/client/effect";
import { Clock, Effect, Exit, Ref, Schema } from "effect";
import { Store } from "../../kit/src/store.ts";
import { Demo } from "../demo.ts";
import { Kit } from "../kit.ts";
import { Registered } from "../people.ts";
import { Started } from "../started.ts";
import { newRun, Stage, writer } from "./stage.ts";
import { plays } from "./steps/index.ts";
import {
  type Made,
  NotYet,
  nothingYet,
  type Result,
  readResult,
  State,
  type Step,
  steps,
} from "./types.ts";

/** One step at a time for each person. */
export class Busy extends Schema.TaggedError<Busy, { readonly brand: unique symbol }>()("Busy", {
  message: Schema.String,
}) {}
const inWork = new Set<string>();

const fileOf = (person: string) =>
  Effect.map(Registered, ({ organization }) => `story/${organization}/${person}.json`);
const StateText = Schema.fromJsonString(State);
const read = Effect.fnUntraced(function* (person: string) {
  const text = yield* (yield* Store).load(yield* fileOf(person));
  if (text === undefined) return nothingYet;
  return yield* Schema.decodeUnknownEffect(StateText)(text);
});
const write = Effect.fnUntraced(function* (person: string, state: State) {
  yield* (yield* Store).save(yield* fileOf(person), JSON.stringify(state));
});

export const resultsOf = Effect.fn("Tour.results")(function* (person: string) {
  const { results } = yield* read(person);
  return steps.flatMap((step) => readResult(results[step]));
});
export const restart = Effect.fn("Tour.restart")(function* (person: string) {
  if (inWork.has(person)) return yield* new Busy({ message: "Wait for this step to finish" });
  yield* write(person, nothingYet);
  return [];
});

const NEEDS_TABLES: readonly Step[] = ["office", "sites", "whiteboard"];
const skipped = Effect.fnUntraced(function* (step: Step) {
  const { made, products } = yield* Stage;
  if (step === "access" || step === "harness" || step === "doc-parser") return undefined;
  if (!(yield* products.grant))
    return yield* new NotYet({ message: "Allow Agent Kit for this organization first." });
  if (!(yield* Demo).products.some(({ id }) => id === step)) return "Product not installed.";
  if (NEEDS_TABLES.includes(step) && !(yield* made).base)
    return "This walkthrough step needs the Tables base.";
  if (!(yield* products.tools(step)).length)
    return "This product is unavailable for the current grant.";
  return undefined;
});
type Played = Omit<Result, "milliseconds">;
const notVerified = (step: Step, says: string): Played => ({
  ...{ step, status: "failed", says, checks: [] },
});
const UNVERIFIED = "Step could not be verified. Check permissions and product history.";
const play = (step: Step) =>
  Effect.gen(function* () {
    const reason = yield* skipped(step);
    if (reason) return { step, status: "skipped", says: reason, checks: [] } satisfies Played;
    const outcome = yield* plays[step];
    const ok = outcome.checks.every((check) => check.ok);
    const played: Played = {
      ...{ ...outcome, step, status: outcome.status ?? (ok ? "done" : "failed") },
    };
    return played;
  }).pipe(
    Effect.catchTag("NotYet", ({ message }) => Effect.succeed(notVerified(step, message))),
    Effect.tapCause((cause) => Effect.logError(`The tour, ${step}:`, cause)),
    Effect.exit,
    Effect.map((exit) => (Exit.isSuccess(exit) ? exit.value : notVerified(step, UNVERIFIED))),
  );

export const run = Effect.fn("Tour.run")(function* (step: Step, who: Identity, cookie: string) {
  const { id } = who.person;
  const work = Effect.gen(function* () {
    const { organization } = yield* Registered;
    const before = yield* read(id);
    const made = yield* Ref.make<Made>({ ...before.made, run: before.made.run ?? (yield* newRun) });
    const save = (results: State["results"]) =>
      Effect.flatMap(Ref.get(made), (now) => write(id, { made: now, results }));
    const learn = (more: Partial<Made>) => Ref.update(made, (now) => ({ ...now, ...more }));
    const store = yield* Effect.context<Store | Registered>();
    const products = yield* (yield* Kit).connect(id);
    const began = yield* Clock.currentTimeMillis;
    const stage: Stage["Service"] = {
      ...{ who, cookie, organization, brain: (yield* Started).brain, products, learn },
      ...{ run: (yield* Ref.get(made)).run ?? "", made: Ref.get(made) },
      write: writer(products, Ref.get(made), (more) =>
        learn(more).pipe(Effect.andThen(save(before.results)), Effect.provideContext(store)),
      ),
    };
    const finish = Effect.fnUntraced(function* (played: Played) {
      const milliseconds = (yield* Clock.currentTimeMillis) - began;
      const result: Result = { ...played, milliseconds };
      yield* save({ ...before.results, [step]: result });
      return result;
    });
    return yield* play(step).pipe(
      Effect.provideService(Stage, stage),
      // Whoever left the page in the middle sees later that this step has no end.
      Effect.onInterrupt(() =>
        finish(notVerified(step, UNVERIFIED)).pipe(Effect.ignore({ log: true })),
      ),
      Effect.flatMap(finish),
    );
  }).pipe(Effect.scoped);
  return yield* Effect.acquireUseRelease(
    Effect.suspend(() =>
      inWork.has(id)
        ? new Busy({ message: "Wait for the current step" })
        : Effect.sync(() => inWork.add(id)),
    ),
    () => work,
    () => Effect.sync(() => inWork.delete(id)),
  );
});
