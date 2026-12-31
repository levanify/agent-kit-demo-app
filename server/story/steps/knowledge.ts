import { Effect, Schema } from "effect";
import { type Play, Stage } from "../stage.ts";
import { need } from "../types.ts";

const Fed = Schema.Struct({
  receipts: Schema.NonEmptyArray(Schema.Struct({ sourceId: Schema.String })),
});
const Found = Schema.Struct({
  passages: Schema.Array(Schema.Struct({ evidence: Schema.String, citation: Schema.String })),
});
export const brain: Play = Effect.gen(function* () {
  const stage = yield* Stage;
  const { learn, products, write } = stage;
  const text = yield* need((yield* stage.made).text, "Doc Parser");
  const id = yield* need(stage.brain, "pnpm start, with Brain running,");
  const report = {
    key: "report:nordvik-2025",
    kind: "document",
    title: "Nordvik Marine, annual report 2025",
    at: "2026-03-18",
    author: "Nordvik Marine",
    text,
  };
  const { receipts } = yield* write("brain", "feed", { brain: id, items: [report] }, Fed);
  yield* learn({ source: { brain: id, id: receipts[0].sourceId } });
  const query = "How much debt may Nordvik Marine have?";
  const { passages } = yield* products.tool("brain", "search", { brain: id, query }, Found);
  const found = passages.find(({ evidence }) => /may not exceed/i.test(evidence));
  return {
    says: "The firm now knows the report. Everybody in Halden Capital, and their agents, can ask about it.",
    ...(found && {
      show: {
        ...{ kind: "answer", question: query },
        ...{ passage: found.evidence, source: found.citation },
      },
      text: `${query}\n\n${found.evidence}\n\nSource: ${found.citation}`,
    }),
    checks: [
      {
        says: `Asked "${query}", it finds the passage and names the source`,
        ok: found !== undefined,
      },
    ],
    open: { product: "brain", path: `/#/${id}` },
  };
});

export const memory: Play = Effect.gen(function* () {
  const { products, write } = yield* Stage;
  const { id } = yield* write(
    "memory",
    "remember",
    { text: "Show figures in millions of euros, with downside first.", kind: "preference" },
    Schema.Struct({ id: Schema.String }),
  );
  const { ids } = yield* products.tool(
    "memory",
    "recall",
    { id },
    Schema.Struct({ ids: Schema.Array(Schema.String) }),
  );
  return {
    says: "Verified a preference in personal Memory.",
    checks: [{ says: "Reopened privately", ok: ids.includes(id) }],
    open: { product: "memory", path: "/" },
  };
});
