import { Effect, Schema } from "effect";
import { pathOf } from "../report.ts";
import { type Play, Stage } from "../stage.ts";

const Id = Schema.Struct({ id: Schema.String });
const Saved = Schema.Struct({ value: Id });

export const crm: Play = Effect.gen(function* () {
  const { run, learn, products, write } = yield* Stage;
  const company = yield* write(
    "crm",
    "create_company",
    { key: `${run}-org`, data: { name: "Nordvik Marine" } },
    Saved,
  );
  const deal = yield* write(
    "crm",
    "create_deal",
    {
      key: `${run}-case`,
      data: {
        name: "Investment review",
        companyId: company.value.id,
        pipeline: "Sales",
        stage: "Discovery",
        team: [],
      },
    },
    Saved,
  );
  const { id } = deal.value;
  yield* learn({ deal: id });
  const read = yield* products.tool("crm", "get", { kind: "deals", id }, Schema.Union([Saved, Id]));
  return {
    says: "Registered a private deal for the investment review.",
    checks: [{ says: "Read back the deal", ok: ("value" in read ? read.value : read).id === id }],
  };
});

/** Links that open only for whoever may see what they point at. */
const newLinks = Effect.gen(function* () {
  const { made, products } = yield* Stage;
  const { base, deal, source, taskRecord } = yield* made;
  const targets = [
    taskRecord &&
      base && {
        tool: "tables_read_record",
        locator: { base, table: "t_plan", record: taskRecord },
      },
    source && { tool: "brain_open", locator: source },
    deal && { tool: "crm_get", locator: { kind: "deals", id: deal } },
  ].flatMap((target) => (target ? [target] : []));
  const Referred = Schema.Struct({ reference: Schema.String });
  return yield* Effect.forEach(
    targets,
    (target) =>
      Effect.map(products.tool("kit", "reference", target, Referred), ({ reference }) => reference),
    { concurrency: 1 },
  );
});

const Task = Schema.Struct({
  task: Schema.Struct({ references: Schema.optionalKey(Schema.Array(Schema.String)) }),
});
export const kanban: Play = Effect.gen(function* () {
  const { run, made, learn, products, write } = yield* Stage;
  const project = `N${run.slice(0, 8).toUpperCase()}`;
  const links = (yield* made).links ?? (yield* newLinks);
  yield* learn({ links });
  yield* write(
    "kanban",
    "commit",
    {
      ...{ project, expectedRevision: 0, requestId: run },
      edits: [
        { type: "createProject", name: "Nordvik Marine" },
        { type: "create", fields: { title: "Check the model", references: links } },
      ],
    },
    Schema.Struct({}),
  );
  const { task } = yield* products.tool("kanban", "task", { project, task: `${project}-1` }, Task);
  const { references = [] } = task;
  yield* Effect.forEach(
    references,
    (reference) => products.tool("kit", "resolve", { reference }, Schema.Unknown),
    { concurrency: 1, discard: true },
  );
  return {
    says: "Created a review task with access-checked links.",
    checks: [
      {
        says: "Opened the task and followed its links",
        ok: JSON.stringify(references) === JSON.stringify(links),
      },
    ],
  };
});

export const video: Play = Effect.gen(function* () {
  const { run, products, write } = yield* Stage;
  const made = yield* write(
    "video",
    "create_video",
    { operationKey: run, title: "Nordvik Marine review" },
    Schema.Union([Schema.Struct({ project: Id }), Id]),
  );
  const { id } = "project" in made ? made.project : made;
  const { project, url } = yield* products.tool(
    "video",
    "open_video",
    { video: id },
    Schema.Struct({ project: Id, url: Schema.String }),
  );
  return {
    says: "Started a private video timeline.",
    checks: [{ says: "Reopened the same project", ok: project.id === id }],
    open: { product: "video", path: pathOf(url) },
  };
});
