import { z } from "zod";
import type { Play } from "../stage.ts";
import { need } from "../types.ts";

const Fed = z.object({ receipts: z.tuple([z.object({ sourceId: z.string() })]) });
const Found = z.object({
  passages: z.array(z.object({ evidence: z.string(), citation: z.string() })),
});
export const brain: Play = async ({ brain, made, products, write }) => {
  const text = need(made.text, "Doc Parser");
  const id = need(brain, "pnpm start, with Brain running,");
  const { receipts } = await write(
    "brain",
    "feed",
    {
      brain: id,
      items: [
        {
          key: "report:nordvik-2025",
          kind: "document",
          title: "Nordvik Marine, annual report 2025",
          at: "2026-03-18",
          author: "Nordvik Marine",
          text,
        },
      ],
    },
    Fed,
  );
  made.source = { brain: id, id: receipts[0].sourceId };
  const query = "How much debt may Nordvik Marine have?";
  const { passages } = await products.tool("brain", "search", { brain: id, query }, Found);
  const found = passages.find(({ evidence }) => /may not exceed/i.test(evidence));
  return {
    says: "The firm now knows the report. Everybody in Halden Capital, and their agents, can ask about it.",
    ...(found && {
      show: {
        kind: "answer",
        question: query,
        passage: found.evidence,
        source: found.citation,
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
};

export const memory: Play = async ({ products, write }) => {
  const { id } = await write(
    "memory",
    "remember",
    { text: "Show figures in millions of euros, with downside first.", kind: "preference" },
    z.object({ id: z.string() }),
  );
  const { ids } = await products.tool(
    "memory",
    "recall",
    { id },
    z.object({ ids: z.array(z.string()) }),
  );
  return {
    says: "Verified a preference in personal Memory.",
    checks: [{ says: "Reopened privately", ok: ids.includes(id) }],
    open: { product: "memory", path: "/" },
  };
};
