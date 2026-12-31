import { Effect, Schema } from "effect";
import { pathOf } from "../report.ts";
import { siteFiles } from "../site.ts";
import { type Play, Stage } from "../stage.ts";
import { figuresIn, tasksIn } from "./tables.ts";

const Draft = Schema.Struct({
  draft_url: Schema.String,
  console_url: Schema.String,
  live_version: Schema.optionalKey(Schema.Unknown),
});
/** Sites marks what comes from visitors as untrusted. */
const Stored = Schema.Struct({
  documents: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  untrusted_documents: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
export const sites: Play = Effect.gen(function* () {
  const { products, write } = yield* Stage;
  const [tasks, years] = yield* Effect.all([tasksIn, figuresIn], { concurrency: 2 });
  const { slug: site } = yield* write(
    "sites",
    "create_site",
    { name: "Nordvik Marine", files: siteFiles },
    Schema.Struct({ slug: Schema.String }),
  );
  yield* write(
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
    Schema.Struct({}),
  );
  const draft = yield* products.tool("sites", "get_site", { site }, Draft);
  const preview = yield* products.tool(
    "sites",
    "preview_site",
    { site },
    Schema.Struct({ version: Schema.Finite }),
  );
  const { documents = [], untrusted_documents = [] } = yield* products.tool(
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
});
