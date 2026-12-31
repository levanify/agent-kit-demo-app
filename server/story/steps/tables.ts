import { Effect, Schema } from "effect";
import { leverageOf, pathOf, same } from "../report.ts";
import { type Play, Stage } from "../stage.ts";
import { need, type Year } from "../types.ts";

const plan = [
  { Task: "Check the model", Owner: "Ben Aas", Due: "2027-01-11", Stage: "To do" },
  { Task: "Call with management", Owner: "Mia Holm", Due: "2027-01-14", Stage: "To do" },
  { Task: "Risk review", Owner: "Lea Vik", Due: "2027-01-19", Stage: "To do" },
  { Task: "Investment committee", Owner: "Mia Holm", Due: "2027-01-21", Stage: "To do" },
];
/** How Tables shows money, in millions. */
const euro = { format: "money", symbol: "€", decimals: 1 };

const Figure = Schema.Struct({
  values: Schema.Struct({
    Year: Schema.String,
    Revenue: Schema.Finite,
    EBITDA: Schema.Finite,
    "Free cash flow": Schema.Finite,
    "Net debt": Schema.Finite,
    "Net debt to EBITDA": Schema.Finite,
  }),
});
const Planned = Schema.Struct({
  id: Schema.String,
  values: Schema.Struct({ Task: Schema.String, Due: Schema.String, Owner: Schema.String }),
});
const recordsOf = <S extends Schema.Constraint>(record: S) =>
  Schema.Struct({ records: Schema.Array(record) });

/** What the steps after this one take from Tables. */
export const figuresIn = Effect.gen(function* () {
  const { made, products } = yield* Stage;
  const base = yield* need((yield* made).base, "Tables");
  const { records } = yield* products.tool(
    "tables",
    "read_records",
    { base, table: "Figures" },
    recordsOf(Figure),
  );
  return records.map(({ values }) => ({
    year: values.Year,
    revenue: values.Revenue,
    ebitda: values.EBITDA,
    cash: values["Free cash flow"],
    debt: values["Net debt"],
    leverage: values["Net debt to EBITDA"],
  }));
});
export const tasksIn = Effect.gen(function* () {
  const { made, products } = yield* Stage;
  const base = yield* need((yield* made).base, "Tables");
  const { records } = yield* products.tool(
    "tables",
    "read_records",
    { base, table: "Plan" },
    recordsOf(Planned),
  );
  return records.map(({ id, values: { Task: task, Due: due, Owner: owner } }) => ({
    ...{ id, task, due, owner },
  }));
});

const edits = (years: readonly Year[]) => [
  {
    edit: "addTable",
    name: "Figures",
    fields: [
      { name: "Year", kind: "text" },
      { name: "Revenue", kind: "number", ...euro },
      { name: "EBITDA", kind: "number", ...euro },
      { name: "Free cash flow", kind: "number", ...euro },
      { name: "Net debt", kind: "number", ...euro },
      {
        name: "Net debt to EBITDA",
        kind: "formula",
        formula: "{Net debt} / {EBITDA}",
        decimals: 2,
      },
    ],
  },
  {
    edit: "addRecords",
    table: "Figures",
    records: years.map(({ year, revenue, ebitda, cash, debt }) => ({
      values: {
        Year: year,
        Revenue: revenue,
        EBITDA: ebitda,
        "Free cash flow": cash,
        "Net debt": debt,
      },
    })),
  },
  {
    edit: "addTable",
    id: "t_plan",
    name: "Plan",
    fields: [
      { name: "Task", kind: "text" },
      { name: "Owner", kind: "text" },
      { name: "Due", kind: "date" },
      { name: "Stage", kind: "choice", options: ["To do", "Doing", "Done"] },
    ],
  },
  { edit: "addView", table: "Plan", name: "Board", kind: "kanban", group: "Stage" },
  { edit: "addRecords", table: "Plan", records: plan.map((values) => ({ values })) },
];

export const tables: Play = Effect.gen(function* () {
  const { made, learn, run, write } = yield* Stage;
  const { years } = yield* need((yield* made).report, "Doc Parser");
  const { base, revision, address } = yield* write(
    "tables",
    "create_base",
    { title: "Nordvik Marine" },
    Schema.Struct({ base: Schema.String, revision: Schema.Finite, address: Schema.String }),
  );
  yield* write(
    "tables",
    "edit_base",
    {
      ...{ base, revision, operationKey: run, edits: edits(years) },
      says: "Set up the case from the annual report",
    },
    Schema.Struct({ revision: Schema.Finite }),
  );
  yield* learn({ base });
  const tasks = yield* tasksIn;
  const taskRecord = tasks[0]?.id;
  if (taskRecord) yield* learn({ taskRecord });
  const kept = yield* figuresIn;
  return {
    says: `Made a base with ${kept.length} years of figures, and ${tasks.length} tasks until the decision.`,
    show: { kind: "tables", years: kept, tasks: tasks.length },
    checks: [
      {
        says: "Its own formula gives the same leverage for every year",
        ok:
          kept.length === years.length &&
          years.every((year, at) => same(kept[at]?.leverage ?? 0, leverageOf(year))),
      },
    ],
    open: { product: "tables", path: pathOf(address) },
  };
});
