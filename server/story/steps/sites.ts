import { z } from "zod";
import { siteFiles } from "../site.ts";
import { type Play, pathOf } from "../stage.ts";
import { figuresIn, tasksIn } from "./tables.ts";

const Draft = z.object({
  draft_url: z.string(),
  console_url: z.string(),
  live_version: z.unknown().optional(),
});
/** Sites marks what comes from visitors as untrusted. */
const Stored = z.object({
  documents: z.array(z.unknown()).default([]),
  untrusted_documents: z.array(z.unknown()).default([]),
});
export const sites: Play = async (stage) => {
  const { products, write } = stage;
  const [tasks, years] = await Promise.all([tasksIn(stage), figuresIn(stage)]);
  const { slug: site } = await write(
    "sites",
    "create_site",
    { name: "Nordvik Marine", files: siteFiles },
    z.object({ slug: z.string() }),
  );
  await write(
    "sites",
    "write_data",
    {
      site,
      writes: [
        ...tasks.map(({ task, due, owner }) => ({
          ...{ op: "create", collection: "steps", data: { task, due, owner } },
        })),
        ...years.map(({ year, revenue, ebitda, debt }) => ({
          ...{ op: "create", collection: "figures", data: { year, revenue, ebitda, debt } },
        })),
      ],
    },
    z.object({}),
  );
  const draft = await products.tool("sites", "get_site", { site }, Draft);
  const preview = await products.tool(
    "sites",
    "preview_site",
    { site },
    z.object({ version: z.number() }),
  );
  const { documents, untrusted_documents } = await products.tool(
    "sites",
    "query_data",
    { site, collection: "steps" },
    Stored,
  );
  return {
    says: "Prepared a draft for the committee, with the figures and dates in its own database.",
    show: { kind: "site", url: draft.draft_url, years, tasks },
    text: `Draft at ${draft.draft_url}`,
    checks: [
      { says: "Previewed a draft", ok: preview.version >= 1 },
      {
        says: `It holds the ${tasks.length} dates until the decision`,
        ok: documents.length + untrusted_documents.length === tasks.length,
      },
      { says: "No live site was published", ok: !draft.live_version },
    ],
    open: { product: "sites", path: pathOf(draft.console_url) },
  };
};
