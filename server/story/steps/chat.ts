import { Effect } from "effect";
import { Chat } from "../../harness.ts";
import { times } from "../report.ts";
import { type Play, Stage } from "../stage.ts";
import { need } from "../types.ts";

/** One turn with a real harness, which reaches the products by itself. */
export const harness: Play<Chat> = Effect.gen(function* () {
  const { made, cookie, organization } = yield* Stage;
  const { limit, leverage } = yield* need((yield* made).report, "Doc Parser");
  const question =
    "How much debt may Nordvik Marine have, and how much does it have now, as a multiple of EBITDA?";
  const answered = yield* (yield* Chat).ask({
    ...{ cookie, organization },
    text: `${question} Find the first in Brain with search, then open the matching source IDs using ids to read the evidence. Look up the second in Tables. Answer in one sentence.`,
  });
  if (!answered)
    return {
      status: "skipped",
      says: "Add a key for Claude, GPT or Gemini under Your kit, then try this step again.",
      checks: [],
    };
  const { model, text, used } = answered;
  return {
    says: `${model} worked in ${used.join(" and ") || "no product"} by itself.`,
    show: { kind: "chat", question, answer: text, model },
    text,
    checks: [
      { says: "It used Brain and Tables", ok: used.includes("brain") && used.includes("tables") },
      {
        says: `It gives ${times(limit)} and ${times(leverage)}`,
        ok: text.includes(limit.toFixed(1)) && text.includes(leverage.toFixed(1)),
      },
    ],
  };
});
