import { z } from "zod";
import { type Play, pathOf, type Stage } from "../stage.ts";

const Id = z.object({ id: z.string() });
const Saved = z.object({ value: Id });

export const crm: Play = async ({ run, made, products, write }) => {
  const company = await write(
    "crm",
    "create_company",
    { key: `${run}-org`, data: { name: "Nordvik Marine" } },
    Saved,
  );
  const deal = await write(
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
  made.deal = id;
  const read = await products.tool("crm", "get", { kind: "deals", id }, z.union([Saved, Id]));
  return {
    says: "Registered a private deal for the investment review.",
    checks: [{ says: "Read back the deal", ok: ("value" in read ? read.value : read).id === id }],
  };
};

/** Links that open only for whoever may see what they point at. */
async function links({ made, products }: Stage): Promise<string[]> {
  const targets = [
    made.taskRecord &&
      made.base && {
        tool: "tables_read_record",
        locator: { base: made.base, table: "t_plan", record: made.taskRecord },
      },
    made.source && { tool: "brain_open", locator: made.source },
    made.deal && { tool: "crm_get", locator: { kind: "deals", id: made.deal } },
  ];
  const references = [];
  for (const target of targets)
    if (target)
      references.push(
        (await products.tool("kit", "reference", target, z.object({ reference: z.string() })))
          .reference,
      );
  return references;
}

export const kanban: Play = async (stage) => {
  const { run, made, products, write } = stage;
  const project = `N${run.slice(0, 8).toUpperCase()}`;
  made.links ??= await links(stage);
  await write(
    "kanban",
    "commit",
    {
      ...{ project, expectedRevision: 0, requestId: run },
      edits: [
        { type: "createProject", name: "Nordvik Marine" },
        { type: "create", fields: { title: "Check the model", references: made.links } },
      ],
    },
    z.object({}),
  );
  const { task } = await products.tool(
    "kanban",
    "task",
    { project, task: `${project}-1` },
    z.object({ task: z.object({ references: z.array(z.string()).default([]) }) }),
  );
  for (const reference of task.references)
    await products.tool("kit", "resolve", { reference }, z.unknown());
  return {
    says: "Created a review task with access-checked links.",
    checks: [
      {
        says: "Opened the task and followed its links",
        ok: JSON.stringify(task.references) === JSON.stringify(made.links),
      },
    ],
  };
};

export const video: Play = async ({ run, products, write }) => {
  const made = await write(
    "video",
    "create_video",
    { operationKey: run, title: "Nordvik Marine review" },
    z.union([z.object({ project: Id }), Id]),
  );
  const { id } = "project" in made ? made.project : made;
  const { project, url } = await products.tool(
    "video",
    "open_video",
    { video: id },
    z.object({ project: Id, url: z.string() }),
  );
  return {
    says: "Started a private video timeline.",
    checks: [{ says: "Reopened the same project", ok: project.id === id }],
    open: { product: "video", path: pathOf(url) },
  };
};
