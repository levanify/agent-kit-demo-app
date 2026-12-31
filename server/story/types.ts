/** What a tour is made of, and how it is kept. */
import { Effect, Option, Schema } from "effect";
import { ProductId } from "../api.ts";

/** In the order of the tour. */
export const steps = [
  "access",
  "doc-parser",
  "brain",
  "tables",
  "office",
  "whiteboard",
  "sites",
  "crm",
  "kanban",
  "video",
  "memory",
  "harness",
] as const;
export const Step = Schema.Literals(steps);
export type Step = typeof Step.Type;
export const isStep = Schema.is(Step);

export const Year = Schema.Struct({
  year: Schema.String,
  revenue: Schema.Finite,
  ebitda: Schema.Finite,
  cash: Schema.Finite,
  debt: Schema.Finite,
});
export type Year = typeof Year.Type;
export const Report = Schema.Struct({
  /** In millions of euros, the oldest first. */
  years: Schema.Array(Year),
  /** Net debt to EBITDA, as the company wrote it, to compare with what we work out ourselves. */
  leverage: Schema.Finite,
  /** The most that its lenders allow. */
  limit: Schema.Finite,
});
export type Report = typeof Report.Type;
const Check = Schema.Struct({ says: Schema.String, ok: Schema.Boolean });
const Task = Schema.Struct({ task: Schema.String, due: Schema.String, owner: Schema.String });
export type Task = typeof Task.Type;

const { String: Text, Finite, Array: List } = Schema;
/** What a step made, for a small picture of it. */
export const Show = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("access"), person: Text, products: List(Text) }),
  Schema.Struct({ kind: Schema.Literal("report"), report: Report }),
  Schema.Struct({ kind: Schema.Literal("answer"), question: Text, passage: Text, source: Text }),
  Schema.Struct({ kind: Schema.Literal("tables"), years: List(Year), tasks: Finite }),
  Schema.Struct({
    ...{ kind: Schema.Literal("model"), years: List(Year), leverage: List(Finite) },
    ...{ limit: Finite, headroom: Finite },
  }),
  Schema.Struct({ kind: Schema.Literal("plan"), tasks: List(Task) }),
  Schema.Struct({
    ...{ kind: Schema.Literal("site"), url: Text, years: List(Year), tasks: List(Task) },
  }),
  Schema.Struct({ kind: Schema.Literal("chat"), question: Text, answer: Text, model: Text }),
]);
export type Show = typeof Show.Type;

/** What a step says when it is over. */
export interface Outcome {
  /** One sentence on what happened. */
  readonly says: string;
  readonly checks: readonly (typeof Check.Type)[];
  readonly show?: Show;
  /** Something to look at, as text. */
  readonly text?: string;
  readonly open?: { readonly product: ProductId; readonly path: string };
  readonly status?: "skipped";
}
export const Result = Schema.Struct({
  says: Schema.String,
  show: Schema.optionalKey(Show),
  text: Schema.optionalKey(Schema.String),
  checks: Schema.Array(Check),
  open: Schema.optionalKey(Schema.Struct({ product: ProductId, path: Schema.String })),
  step: Step,
  status: Schema.Literals(["done", "failed", "skipped"]),
  milliseconds: Schema.Finite,
});
export type Result = typeof Result.Type;
/** Without a picture that this version does not know, from a file that another one wrote. */
export const readResult = (from: unknown): readonly Result[] => {
  const whole = Schema.decodeUnknownOption(Result)(from);
  if (Option.isSome(whole)) return [whole.value];
  const { show: _, ...fields } = Result.fields;
  return Option.toArray(Schema.decodeUnknownOption(Schema.Struct(fields))(from));
};

/** What later steps need of earlier ones. */
export const Made = Schema.Struct({
  run: Schema.optionalKey(Schema.String),
  taskRecord: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Schema.Struct({ brain: Schema.String, id: Schema.String })),
  deal: Schema.optionalKey(Schema.String),
  links: Schema.optionalKey(Schema.Array(Schema.String)),
  /** What was asked for, and the ids that came back. Without `done`, nobody knows if it happened. */
  checkpoints: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({ digest: Schema.String, done: Schema.optionalKey(Schema.Unknown) }),
    ),
  ),
  text: Schema.optionalKey(Schema.String),
  report: Schema.optionalKey(Report),
  base: Schema.optionalKey(Schema.String),
});
export type Made = typeof Made.Type;
/** A tour, as it is in its file. */
export const State = Schema.Struct({
  made: Made,
  /** By step. Each is read when somebody looks, with `readResult`. */
  results: Schema.Record(Schema.String, Schema.Unknown),
});
export type State = typeof State.Type;
const { report: _, ...others } = Made.fields;
const StateText = Schema.fromJsonString(State);
const WithoutReport = Schema.fromJsonString(
  Schema.Struct({ ...State.fields, made: Schema.Struct(others) }),
);
/** Without a report whose figures are not all there, as an earlier version could keep one. Doc Parser reads it again. */
export const readState = (text: string): Effect.Effect<State, Schema.SchemaError> =>
  Schema.decodeUnknownEffect(StateText)(text).pipe(
    Effect.catchTag("SchemaError", () => Schema.decodeUnknownEffect(WithoutReport)(text)),
  );
/** What is missing, in words for the person who takes the tour. */
export class NotYet extends Schema.TaggedError<NotYet, { readonly brand: unique symbol }>()(
  "NotYet",
  { message: Schema.String },
) {}
/** A report without the table that this tour is about. */
export class NoFigures extends Schema.TaggedError<NoFigures, { readonly brand: unique symbol }>()(
  "NoFigures",
  { message: Schema.String },
) {}
export const need = <T>(value: T | undefined, step: string) =>
  value === undefined
    ? Effect.fail(new NotYet({ message: `Run "${step}" first. This step uses what it made.` }))
    : Effect.succeed(value);
export const nothingYet: State = { made: {}, results: {} };
