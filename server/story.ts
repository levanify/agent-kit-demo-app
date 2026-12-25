/**
 * The guided story: one supplier's quote goes through all nine SDKs. Every step uses what an earlier one
 * made, reads its own work back, and checks it. So it shows the kit to people, and tests it.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Identity } from "@agent-access/client";
import { docParser } from "@agent-doc-parser/client";
import { createHarnessClient, type ViewItem } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import { euros, type Quote, readQuote, totalOf } from "./quote.ts";
import type { Reach } from "./reach.ts";
import { docParser as parserSettings } from "./services.ts";
import { appUrl, load, type ProductId, root, save } from "./settings.ts";
import { page, siteFiles } from "./site.ts";

export const steps = [
  "access",
  "doc-parser",
  "brain",
  "tables",
  "office",
  "whiteboard",
  "sites",
  "memory",
  "harness",
] as const;
export type Step = (typeof steps)[number];
export const isStep = (text: string): text is Step => (steps as readonly string[]).includes(text);

export interface Check {
  says: string;
  ok: boolean;
}
export interface Result {
  step: Step;
  status: "done" | "failed" | "skipped";
  /** One sentence on what happened. */
  says: string;
  checks: Check[];
  /** Something to look at, as text. */
  text?: string;
  open?: { product: ProductId; path: string };
  milliseconds: number;
}
type Outcome = Omit<Result, "step" | "status" | "milliseconds"> & { status?: "skipped" };

/** What later steps need of earlier ones. */
interface Made {
  text?: string;
  quote?: Quote;
  base?: string;
  file?: string;
}
interface State {
  made: Made;
  results: Partial<Record<Step, Result>>;
}

export const sample = () => readFile(join(root, "samples/voltra-quote.pdf"));
/** How Tables shows money. Without decimals it would show 118.50 as 119. */
const euro = { format: "money", symbol: "€", decimals: 2 };
const same = (a: number, b: number) => Math.abs(a - b) < 0.005;
const pathOf = (address: string) => {
  const { pathname, search, hash } = new URL(address);
  return pathname + search + hash;
};
class NotYet extends Error {}
function need<T>(value: T | undefined, step: string): T {
  if (value === undefined) throw new NotYet(`Run "${step}" first. This step uses what it made.`);
  return value;
}

const plan = [
  { task: "Order parts", owner: "Mia Holm", due: "2027-01-14", stage: "To do" },
  { task: "Parts arrive", owner: "Voltra", due: "2027-02-25", stage: "To do" },
  { task: "Assemble 120 bikes", owner: "Ben Aas", due: "2027-03-12", stage: "To do" },
  { task: "Launch the Fjord", owner: "Mia Holm", due: "2027-03-20", stage: "To do" },
];

export function createStory(options: {
  reach: Reach;
  harness: { request(input: Request): Response | Promise<Response> };
  organization: string;
  brain: string | undefined;
  canChat: boolean;
}) {
  const { reach, harness, organization, brain, canChat } = options;
  const fileOf = (person: string) => `story/${person}.json`;
  const read = (person: string): State =>
    JSON.parse(load(fileOf(person)) ?? '{"made":{},"results":{}}');
  const listed = ({ results }: State) => steps.flatMap((step) => results[step] ?? []);

  async function work(step: Step, who: Identity, made: Made, cookie: string): Promise<Outcome> {
    const products = reach(who.person.id);
    switch (step) {
      case "access": {
        const allowed = await products.allowed();
        const mine = who.organizations.find(({ id }) => id === organization);
        return {
          says: `${who.person.name} signed in once. This app may work in ${allowed.length} products as an agent of ${who.person.name}.`,
          checks: [
            { says: `Belongs to ${mine?.name ?? "the organization"}`, ok: mine !== undefined },
            { says: "All six products have been allowed", ok: allowed.length === 6 },
          ],
        };
      }
      case "doc-parser": {
        const parser = docParser({ ...parserSettings, timeoutMs: 180_000 });
        const { text } = await parser.parse("voltra-quote.pdf", new Uint8Array(await sample()));
        const quote = readQuote(text);
        made.text = text;
        made.quote = quote;
        return {
          says: `Read a PDF into text, with its table as a table: ${quote.lines.length} lines.`,
          text,
          checks: [
            { says: `The lines add up to the supplier's total, ${euros(quote.total)}`, ok: same(totalOf(quote.lines), quote.total) },
            { says: `Valid until ${quote.validUntil}`, ok: quote.validUntil !== "" },
          ],
        };
      }
      case "brain": {
        const text = need(made.text, "Doc Parser");
        const id = need(brain, "pnpm start, with Brain running,");
        await products.http("brain", `/brains/${id}/feed`, {
          ...{ key: "quote:Q-2027-014", kind: "document", title: "Voltra quote Q-2027-014" },
          ...{ at: "2026-12-08", author: "Priya Nair", text },
        });
        const query = "How long is the Voltra quote valid?";
        const { passages } = await products.http("brain", `/brains/${id}/search`, { query });
        const found = passages.find((one: { text: string }) => /valid until/i.test(one.text));
        return {
          says: "The company now knows the quote. Everybody in Halden Bikes, and their agents, can ask about it.",
          text: found && `${query}\n\n${found.text}\n\nSource: ${found.title}`,
          checks: [{ says: `Asked "${query}", it finds the passage and names the source`, ok: found !== undefined }],
          open: { product: "brain", path: `/#/${id}` },
        };
      }
      case "tables": {
        const quote = need(made.quote, "Doc Parser");
        const { base, revision, address } = await products.http("tables", "/bases", {
          title: "Fjord launch",
        });
        await products.http("tables", `/bases/${base}/edits`, {
          revision,
          says: "Set up the launch from the Voltra quote",
          edits: [
            {
              ...{ edit: "addTable", name: "Parts" },
              fields: [
                { name: "Item", kind: "text" },
                { name: "Quantity", kind: "number" },
                { name: "Unit price", kind: "number", ...euro },
                { name: "Amount", kind: "formula", formula: "{Quantity} * {Unit price}", ...euro },
              ],
            },
            {
              ...{ edit: "addRecords", table: "Parts" },
              records: quote.lines.map(({ item, quantity, price }) => ({
                values: { Item: item, Quantity: quantity, "Unit price": price },
              })),
            },
            {
              ...{ edit: "addTable", name: "Plan" },
              fields: [
                { name: "Task", kind: "text" },
                { name: "Owner", kind: "text" },
                { name: "Due", kind: "date" },
                { name: "Stage", kind: "choice", options: ["To do", "Doing", "Done"] },
              ],
            },
            { edit: "addView", table: "Plan", name: "Board", kind: "kanban", group: "Stage" },
            {
              ...{ edit: "addRecords", table: "Plan" },
              records: plan.map(({ task, owner, due, stage }) => ({
                values: { Task: task, Owner: owner, Due: due, Stage: stage },
              })),
            },
          ],
        });
        made.base = base;
        const { records, count } = await products.http("tables", `/bases/${base}/records?table=Parts`);
        const sum = records.reduce((all: number, { values }: { values: { Amount: number } }) => all + values.Amount, 0);
        return {
          says: `Made a base with ${count} parts and a launch plan of ${plan.length} tasks.`,
          checks: [{ says: `Its Amount formula adds up to ${euros(sum)}, the same as the PDF`, ok: same(sum, quote.total) }],
          open: { product: "tables", path: pathOf(address) },
        };
      }
      case "office": {
        const quote = need(made.quote, "Doc Parser");
        const { records } = await products.http(
          "tables",
          `/bases/${need(made.base, "Tables")}/records?table=Parts`,
        );
        const changeId = () => `g1-${randomUUID()}`;
        const { id, url } = await products.http("office", "/create", {
          ...{ type: "spreadsheet", title: "Fjord budget", changeId: changeId() },
        });
        const seen = await products.http("office", "/fetch", { id, what: "content" });
        const end = records.length + 1;
        const rows = records.map(({ values }: { values: Record<string, unknown> }, at: number) => [
          values.Item,
          values.Quantity,
          values["Unit price"],
          `=B${at + 2}*C${at + 2}`,
        ]);
        await products.http("office", "/edit", {
          ...{ id, changeId: changeId(), baseRevision: seen.revision },
          ...{ request: seen.request, seen: [seen.seen] },
          edits: [
            {
              ...{ edit: "setCells", at: "A1" },
              values: [
                ["Item", "Quantity", "Unit price", "Amount"],
                ...rows,
                ["Total", "", "", `=SUM(D2:D${end})`],
                ["Per bike", "", "", `=D${end + 1}/120`],
              ],
            },
            { edit: "setStyle", range: `C2:D${end + 2}`, numberFormat: "€#,##0.00" },
            { edit: "setStyle", range: "A1:D1", font: { bold: true } },
            { edit: "setStyle", range: `A${end + 1}:D${end + 1}`, font: { bold: true } },
            { edit: "setSize", columns: "Sheet1!A:C", size: "fit" },
            // In points. "fit" is too narrow for formulas that are written in the same request.
            { edit: "setSize", columns: "Sheet1!D:D", size: 80 },
          ],
        });
        made.file = id;
        const place = `Sheet1!D${end + 1}:D${end + 2}`;
        const { cells } = await products.http("office", "/fetch", { id, what: "content", place });
        const [total, perBike] = cells.map(([cell]: [{ value: number }]) => cell.value);
        return {
          says: `Made a budget from the records in Tables: ${euros(total)}, or ${euros(perBike)} for each bike.`,
          checks: [{ says: "Office works out the same total as Tables and the PDF", ok: same(total, quote.total) }],
          open: { product: "office", path: pathOf(url) },
        };
      }
      case "whiteboard": {
        const { records } = await products.http(
          "tables",
          `/bases/${need(made.base, "Tables")}/records?table=Plan`,
        );
        const { board, revision, address } = await products.http("whiteboard", "/boards", {
          title: "Fjord launch plan",
        });
        const boxes = records.map(
          ({ values }: { values: Record<string, string> }, at: number) =>
            `t${at}["${values.Task}<br/>${values.Due}<br/>${values.Owner}"]`,
        );
        await products.http("whiteboard", `/boards/${board}/edits`, {
          revision,
          says: "Draw the launch plan from Tables",
          edits: [{ edit: "importDiagram", source: `flowchart LR\n${boxes.join(" --> ")}`, x: 0, y: 0 }],
        });
        const [drawn, { count }] = await Promise.all([
          products.http("whiteboard", `/boards/${board}`),
          products.http("whiteboard", `/boards/${board}/check`),
        ]);
        return {
          says: `Drew the plan in Tables as ${drawn.frames.length} boxes and ${drawn.connectors.length} arrows.`,
          checks: [
            { says: "One box for each task", ok: drawn.frames.length === records.length },
            { says: "The board's own check finds nothing cut off or overlapping", ok: count === 0 },
          ],
          open: { product: "whiteboard", path: pathOf(address) },
        };
      }
      case "sites": {
        const { records } = await products.http(
          "tables",
          `/bases/${need(made.base, "Tables")}/records?table=Plan`,
        );
        const site = await products.tool("sites", "create_site", {
          name: "Fjord launch",
          files: siteFiles,
        });
        await products.tool("sites", "write_data", {
          site: site.slug,
          writes: records.map(({ values }: { values: Record<string, string> }) => ({
            ...{ op: "create", collection: "milestones" },
            data: { task: values.Task, due: values.Due },
          })),
        });
        const live = await products.tool("sites", "publish_site", { site: site.slug });
        const stored = await products.tool("sites", "query_data", {
          ...{ site: site.slug, collection: "milestones" },
        });
        const count = (stored.documents?.length ?? 0) + (stored.untrusted_documents?.length ?? 0);
        return {
          says: "Published a site for the team, with the dates from Tables in its own database.",
          text: page(live.url),
          checks: [
            { says: `Version ${live.version} is live`, ok: live.version >= 1 },
            { says: `It holds the ${records.length} dates of the plan`, ok: count === records.length },
            { says: "Only people it is shared with can open it", ok: live.visibility === "private" },
          ],
          open: { product: "sites", path: pathOf(live.console_url) },
        };
      }
      case "memory": {
        const { fact } = await products.http("memory", "/facts", {
          text: `${who.person.name} wants totals in euros, and the answer first.`,
          kind: "preference",
        });
        const recalled = await products.http("memory", "/recall", {
          ...{ query: "How should totals be written?", mode: "search" },
        });
        return {
          says: `Remembered how ${who.person.name} likes answers. It is in the memory for Halden Bikes: choose that at the top right of Memory.`,
          text: recalled.text,
          checks: [
            {
              says: "Asked about something related, it finds it",
              ok: recalled.items.some(({ id }: { id: string }) => id === fact.id),
            },
          ],
          open: { product: "memory", path: "/" },
        };
      }
      case "harness": {
        if (!canChat)
          return {
            status: "skipped",
            says: "Needs a model. Put ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY in .env, and start again.",
            checks: [],
          };
        return ask(cookie, need(made.quote, "Doc Parser"));
      }
    }
  }

  /** One turn with a real harness, which reaches the products by itself. */
  async function ask(cookie: string, quote: Quote): Promise<Outcome> {
    const client = createHarnessClient({
      baseUrl: appUrl,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        request.headers.set("cookie", cookie);
        request.headers.set("origin", appUrl);
        return harness.request(request);
      },
    });
    const { models } = await client.models();
    const model = models.find(({ id }) => id.includes("haiku")) ?? models[0];
    if (!model) throw new Error("No model is offered.");
    const { id } = await client.createConversation({ approval: "auto", title: "The story" });
    const { turnId } = await client.send(id, {
      model: model.id,
      text: "Until when is the Voltra quote valid, and what do its parts cost in total? Look up the first in Brain and the second in Tables. Answer in one sentence.",
    });
    let view = emptyView;
    const stop = AbortSignal.timeout(170_000);
    for await (const event of client.events(id, { signal: stop })) {
      view = applyEvent(view, event);
      if (event.type === "turn.ended" && event.turnId === turnId) break;
    }
    const turn = view.turns.find((one) => one.id === turnId);
    if (turn?.result?.status !== "completed")
      throw new Error(
        turn?.result?.status === "failed" ? turn.result.message : "The model did not finish.",
      );
    const tools = turn.items.filter((item): item is Extract<ViewItem, { type: "tool" }> => item.type === "tool");
    const used = [...new Set(tools.flatMap(({ server }) => server ?? []))];
    const answer = turn.items.findLast((item) => item.type === "message" && item.role === "assistant");
    const text = answer?.type === "message" ? answer.text : "";
    return {
      says: `${model.label} worked in ${used.join(" and ") || "no product"} by itself.`,
      text,
      checks: [
        { says: "It used Brain and Tables", ok: used.includes("brain") && used.includes("tables") },
        {
          says: `It gives the date and ${euros(quote.total)}`,
          ok: /15/.test(text) && /54[.,\s]?720/.test(text),
        },
      ],
    };
  }

  return {
    of: (person: string) => listed(read(person)),
    restart(person: string) {
      save(fileOf(person), JSON.stringify({ made: {}, results: {} }));
      return [];
    },
    async run(step: Step, who: Identity, cookie: string): Promise<Result> {
      const state = read(who.person.id);
      const began = Date.now();
      let result: Result;
      try {
        const outcome = await work(step, who, state.made, cookie);
        const ok = outcome.checks.every((check) => check.ok);
        result = {
          ...outcome,
          ...{ step, status: outcome.status ?? (ok ? "done" : "failed") },
          milliseconds: Date.now() - began,
        };
      } catch (error) {
        if (!(error instanceof NotYet)) console.error(`Story, ${step}:`, error);
        result = {
          ...{ step, status: "failed", says: (error as Error).message, checks: [] },
          milliseconds: Date.now() - began,
        };
      }
      state.results[step] = result;
      save(fileOf(who.person.id), JSON.stringify(state));
      return result;
    },
  };
}
