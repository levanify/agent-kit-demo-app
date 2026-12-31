import { z } from "zod";
import { leverageOf, type Year } from "../report.ts";
import { type Play, pathOf, type Stage, same } from "../stage.ts";
import { need, type Task } from "../types.ts";

const plan = [
  { Task: "Check the model", Owner: "Ben Aas", Due: "2027-01-11", Stage: "To do" },
  { Task: "Call with management", Owner: "Mia Holm", Due: "2027-01-14", Stage: "To do" },
  { Task: "Risk review", Owner: "Lea Vik", Due: "2027-01-19", Stage: "To do" },
  { Task: "Investment committee", Owner: "Mia Holm", Due: "2027-01-21", Stage: "To do" },
];
/** How Tables shows money, in millions. */
const euro = { format: "money", symbol: "€", decimals: 1 };

const Figure = z.object({
  values: z.object({
    Year: z.string(),
    Revenue: z.number(),
    EBITDA: z.number(),
    "Free cash flow": z.number(),
    "Net debt": z.number(),
    "Net debt to EBITDA": z.number(),
  }),
});
const Planned = z.object({
  id: z.string(),
  values: z.object({ Task: z.string(), Due: z.string(), Owner: z.string() }),
});
const recordsOf = <T extends z.ZodType>(record: T) => z.object({ records: z.array(record) });

/** What the steps after this one take from Tables. */
export async function figuresIn({ made, products }: Stage) {
  const { records } = await products.tool(
    "tables",
    "read_records",
    { base: need(made.base, "Tables"), table: "Figures" },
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
}
export async function tasksIn({ made, products }: Stage): Promise<(Task & { id: string })[]> {
  const { records } = await products.tool(
    "tables",
    "read_records",
    { base: need(made.base, "Tables"), table: "Plan" },
    recordsOf(Planned),
  );
  return records.map(({ id, values: { Task: task, Due: due, Owner: owner } }) => ({
    ...{ id, task, due, owner },
  }));
}

const edits = (years: Year[]) => [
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

export const tables: Play = async (stage) => {
  const { made, run, write } = stage;
  const { years } = need(made.report, "Doc Parser");
  const { base, revision, address } = await write(
    "tables",
    "create_base",
    { title: "Nordvik Marine" },
    z.object({ base: z.string(), revision: z.number(), address: z.string() }),
  );
  await write(
    "tables",
    "edit_base",
    {
      ...{ base, revision, operationKey: run, edits: edits(years) },
      says: "Set up the case from the annual report",
    },
    z.object({ revision: z.number() }),
  );
  made.base = base;
  const tasks = await tasksIn(stage);
  const taskRecord = tasks[0]?.id;
  if (taskRecord) made.taskRecord = taskRecord;
  const kept = await figuresIn(stage);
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
};
