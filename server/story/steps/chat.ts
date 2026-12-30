import { createHarnessClient } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import { appUrl } from "../../settings.ts";
import { times } from "../report.ts";
import type { Play } from "../stage.ts";
import { need } from "../types.ts";

/** Which keys can pay for the models of a lab. */
const keysFor = {
  claude: ["anthropic", "bedrock"],
  codex: ["openai"],
  antigravity: ["gemini"],
};

/** One turn with a real harness, which reaches the products by itself. */
export const harness: Play = async ({ made, chat, sharedKeys, organization }) => {
  const { limit, leverage } = need(made.report, "Doc Parser");
  const client = createHarnessClient({
    baseUrl: appUrl,
    fetch: (input, init) => chat(new Request(input, init)),
  });
  const [{ models }, own] = await Promise.all([client.models(), client.keys()]);
  const keys = new Set<string>([...sharedKeys, ...own.map(({ type }) => type)]);
  const usable = models.filter(({ harness }) => keysFor[harness].some((type) => keys.has(type)));
  const model = usable.find(({ id }) => id.includes("haiku")) ?? usable[0];
  if (!model)
    return {
      status: "skipped",
      says: "Add a key for Claude, GPT or Gemini under Your kit, then try this step again.",
      checks: [],
    };
  const { id } = await client.createConversation({
    approval: "auto",
    title: "The tour",
    organization,
    connections: ["agent-kit"],
  });
  const question =
    "How much debt may Nordvik Marine have, and how much does it have now, as a multiple of EBITDA?";
  const { turnId } = await client.send(id, {
    model: model.id,
    text: `${question} Find the first in Brain with search, then open the matching source IDs using ids to read the evidence. Look up the second in Tables. Answer in one sentence.`,
  });
  let view = emptyView;
  for await (const event of client.events(id, { signal: AbortSignal.timeout(170_000) })) {
    view = applyEvent(view, event);
    if (event.type === "turn.ended" && event.turnId === turnId) break;
  }
  const turn = view.turns.find((one) => one.id === turnId);
  if (turn?.result?.status !== "completed")
    throw new Error(
      turn?.result?.status === "failed" ? turn.result.message : "The model did not finish.",
    );
  const used = new Set(
    turn.items.flatMap((item) =>
      item.type === "tool" && item.server === "agent-kit" ? (item.name.split("_")[0] ?? []) : [],
    ),
  );
  const text = turn.items.reduce(
    (last, item) => (item.type === "message" && item.role === "assistant" ? item.text : last),
    "",
  );
  return {
    says: `${model.label} worked in ${[...used].join(" and ") || "no product"} by itself.`,
    show: { kind: "chat", question, answer: text, model: model.label },
    text,
    checks: [
      { says: "It used Brain and Tables", ok: used.has("brain") && used.has("tables") },
      {
        says: `It gives ${times(limit)} and ${times(leverage)}`,
        ok: text.includes(limit.toFixed(1)) && text.includes(leverage.toFixed(1)),
      },
    ],
  };
};
