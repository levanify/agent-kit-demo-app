import { Effect, Schema } from "effect";
import { headroomOf, pathOf, percent, same } from "../report.ts";
import { type Play, Stage } from "../stage.ts";
import { need, type Year } from "../types.ts";
import { figuresIn } from "./tables.ts";

const Opened = Schema.Struct({
  ...{ revision: Schema.Unknown, request: Schema.Unknown, seen: Schema.Unknown },
});
const Results = Schema.Struct({
  cells: Schema.Array(Schema.Array(Schema.Struct({ value: Schema.Finite }))),
});

function edits(years: readonly Year[], limit: number, columns: readonly string[], end: string) {
  const row = (name: string, cell: (column: string, year: Year, at: number) => string | number) => [
    name,
    ...years.map((year, at) => cell(columns[at] ?? "", year, at)),
  ];
  const format = (at: number, numberFormat: string) => ({
    ...{ edit: "setStyle", range: `B${at}:${end}${at}`, numberFormat },
  });
  return [
    {
      edit: "setCells",
      at: "A1",
      values: [
        row("€ million", (_, { year }) => Number(year)),
        row("Revenue", (_, { revenue }) => revenue),
        row("Growth", (column, _, at) => (at ? `=${column}2/${columns[at - 1]}2-1` : "")),
        row("EBITDA", (_, { ebitda }) => ebitda),
        row("Margin", (column) => `=${column}4/${column}2`),
        row("Free cash flow", (_, { cash }) => cash),
        row("Net debt", (_, { debt }) => debt),
        row("Net debt to EBITDA", (column) => `=${column}7/${column}4`),
        row("Most that lenders allow", () => limit),
        row("EBITDA can fall by", (column) => `=1-${column}7/${column}9/${column}4`),
      ],
    },
    { edit: "setStyle", range: `B2:${end}9`, numberFormat: "#,##0.0" },
    ...[3, 5, 10].map((at) => format(at, "0.0%")),
    ...[8, 9].map((at) => format(at, '0.0"x"')),
    ...[1, 8, 10].map((at) => ({
      ...{ edit: "setStyle", range: `A${at}:${end}${at}`, font: { bold: true } },
    })),
    // In points. "fit" is too narrow for what is written in the same request.
    { edit: "setSize", columns: "Sheet1!A:A", size: 140 },
  ];
}

export const office: Play = Effect.gen(function* () {
  const { made, run, products, write } = yield* Stage;
  const { limit, leverage } = yield* need((yield* made).report, "Doc Parser");
  const years = yield* figuresIn;
  const { id, url } = yield* write(
    "office",
    "create",
    { type: "spreadsheet", title: "Nordvik Marine model", changeId: `g1-create-${run}` },
    Schema.Struct({ id: Schema.String, url: Schema.String }),
  );
  const { revision, request, seen } = yield* products.tool(
    "office",
    "fetch",
    { id, what: "content" },
    Opened,
  );
  const columns = years.map((_, at) => String.fromCharCode(66 + at));
  const end = columns.at(-1) ?? "B";
  yield* write(
    "office",
    "edit",
    {
      ...{ id, changeId: `g1-edit-${run}`, baseRevision: revision, request, seen: [seen] },
      edits: edits(years, limit, columns, end),
    },
    Schema.Struct({}),
  );
  const { cells } = yield* products.tool(
    "office",
    "fetch",
    { id, what: "content", place: `Sheet1!B8:${end}10` },
    Results,
  );
  const [ratios = [], , falls = []] = cells.map((line) => line.map(({ value }) => value));
  const headroom = falls.at(-1) ?? Number.NaN;
  const last = years.at(-1);
  return {
    says: `Built a model from the records in Tables. EBITDA can fall by ${percent(headroom)} before the loan is in breach.`,
    show: { kind: "model", years, limit, headroom, leverage: ratios },
    checks: [
      {
        says: "Office works out the same leverage as Tables and the report",
        ok: same(ratios.at(-1) ?? 0, leverage),
      },
      {
        says: `The headroom of ${percent(headroom)} is right`,
        ok: last !== undefined && Math.abs(headroomOf(last, limit) - headroom) < 0.0005,
      },
    ],
    open: { product: "office", path: pathOf(url) },
  };
});
