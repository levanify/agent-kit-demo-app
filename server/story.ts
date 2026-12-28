/**
 * The guided story: one annual report goes through all nine SDKs. Every step uses what an earlier one
 * made, reads its own work back, and checks it. So it shows the kit to people, and tests it.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Identity } from "@agent-access/client";
import { docParser } from "@agent-doc-parser/client";
import { createHarnessClient, type ViewItem } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import type { Reach } from "./reach.ts";
import { headroomOf, leverageOf, percent, readReport, type Report, times, type Year } from "./report.ts";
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
/** What a step made, for a small picture of it. */
export type Show =
  | { kind: "access"; person: string; products: string[] }
  | { kind: "report"; report: Report }
  | { kind: "answer"; question: string; passage: string; source: string }
  | { kind: "tables"; years: Year[]; tasks: number }
  | { kind: "model"; years: Year[]; leverage: number[]; limit: number; headroom: number }
  | { kind: "plan"; tasks: Task[] }
  | { kind: "site"; url: string; years: Year[]; tasks: Task[] }
  | { kind: "memory"; text: string }
  | { kind: "chat"; question: string; answer: string; model: string };
export interface Task {
  task: string;
  due: string;
  owner: string;
}
export interface Result {
  step: Step;
  status: "done" | "failed" | "skipped";
  /** One sentence on what happened. */
  says: string;
  checks: Check[];
  show?: Show;
  /** Something to look at, as text. */
  text?: string;
  open?: { product: ProductId; path: string };
  milliseconds: number;
}
type Outcome = Omit<Result, "step" | "status" | "milliseconds"> & { status?: "skipped" };

/** What later steps need of earlier ones. */
interface Made {
  text?: string;
  report?: Report;
  base?: string;
  file?: string;
}
interface State {
  made: Made;
  results: Partial<Record<Step, Result>>;
}

export const sample = () => readFile(join(root, "samples/nordvik-report.pdf"));
/** How Tables shows money, in millions. */
const euro = { format: "money", symbol: "€", decimals: 1 };
const same = (a: number, b: number) => Math.abs(a - b) < 0.05;
const pathOf = (address: string) => {
  const { pathname, search, hash } = new URL(address);
  return pathname + search + hash;
};
class NotYet extends Error {}
const tasksOf = (records: { values: Record<string, string> }[]): Task[] =>
  records.map(({ values: { Task: task = "", Due: due = "", Owner: owner = "" } }) => ({ task, due, owner }));
function need<T>(value: T | undefined, step: string): T {
  if (value === undefined) throw new NotYet(`Run "${step}" first. This step uses what it made.`);
  return value;
}

/** Which keys can pay for the models of a lab. */
const keysFor = { claude: ["anthropic", "bedrock"], codex: ["openai"], antigravity: ["gemini"] };

const plan = [
  { task: "Check the model", owner: "Ben Aas", due: "2027-01-11", stage: "To do" },
  { task: "Call with management", owner: "Mia Holm", due: "2027-01-14", stage: "To do" },
  { task: "Risk review", owner: "Lea Vik", due: "2027-01-19", stage: "To do" },
  { task: "Investment committee", owner: "Mia Holm", due: "2027-01-21", stage: "To do" },
];
/** As Tables gives them back. */
const yearsOf = (records: { values: Record<string, never> }[]): Year[] =>
  records.map(({ values }) => ({
    ...{ year: values.Year ?? "", revenue: values.Revenue ?? 0, ebitda: values.EBITDA ?? 0 },
    ...{ cash: values["Free cash flow"] ?? 0, debt: values["Net debt"] ?? 0 },
  }));

export function createStory(options: {
  reach: Reach;
  harness: { request(input: Request): Response | Promise<Response> };
  organization: string;
  brain: string | undefined;
  /** Of the models that this server pays for. People can add keys of their own. */
  sharedKeys: readonly string[];
}) {
  const { reach, harness, organization, brain, sharedKeys } = options;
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
          show: { kind: "access", person: who.person.name, products: allowed },
          checks: [
            { says: `Belongs to ${mine?.name ?? "the organization"}`, ok: mine !== undefined },
            { says: "All six products have been allowed", ok: allowed.length === 6 },
          ],
        };
      }
      case "doc-parser": {
        const parser = docParser({ ...parserSettings, timeoutMs: 180_000 });
        const { text } = await parser.parse("nordvik-report.pdf", new Uint8Array(await sample()));
        const report = readReport(text);
        const last = report.years.at(-1);
        made.text = text;
        made.report = report;
        return {
          says: `Read the report into text, with its key figures as a table: ${report.years.length} years.`,
          show: { kind: "report", report },
          text,
          checks: [
            {
              says: `Net debt to EBITDA works out at ${times(report.leverage)}, as the report says`,
              ok: last !== undefined && same(leverageOf(last), report.leverage),
            },
            { says: `Found the lenders' limit, ${times(report.limit)}`, ok: report.limit > 0 },
          ],
        };
      }
      case "brain": {
        const text = need(made.text, "Doc Parser");
        const id = need(brain, "pnpm start, with Brain running,");
        await products.http("brain", `/brains/${id}/feed`, {
          ...{ key: "report:nordvik-2025", kind: "document", title: "Nordvik Marine, annual report 2025" },
          ...{ at: "2026-03-18", author: "Nordvik Marine", text },
        });
        const query = "How much debt may Nordvik Marine have?";
        const { passages } = await products.http("brain", `/brains/${id}/search`, { query });
        const found = passages.find((one: { text: string }) => /may not exceed/i.test(one.text));
        return {
          says: "The firm now knows the report. Everybody in Halden Capital, and their agents, can ask about it.",
          ...(found && {
            show: { kind: "answer", question: query, passage: found.text, source: found.title },
          }),
          text: found && `${query}\n\n${found.text}\n\nSource: ${found.title}`,
          checks: [{ says: `Asked "${query}", it finds the passage and names the source`, ok: found !== undefined }],
          open: { product: "brain", path: `/#/${id}` },
        };
      }
      case "tables": {
        const { years } = need(made.report, "Doc Parser");
        const { base, revision, address } = await products.http("tables", "/bases", {
          title: "Nordvik Marine",
        });
        await products.http("tables", `/bases/${base}/edits`, {
          revision,
          says: "Set up the case from the annual report",
          edits: [
            {
              ...{ edit: "addTable", name: "Figures" },
              fields: [
                { name: "Year", kind: "text" },
                { name: "Revenue", kind: "number", ...euro },
                { name: "EBITDA", kind: "number", ...euro },
                { name: "Free cash flow", kind: "number", ...euro },
                { name: "Net debt", kind: "number", ...euro },
                { name: "Net debt to EBITDA", kind: "formula", formula: "{Net debt} / {EBITDA}", decimals: 2 },
              ],
            },
            {
              ...{ edit: "addRecords", table: "Figures" },
              records: years.map(({ year, revenue, ebitda, cash, debt }) => ({
                values: { Year: year, Revenue: revenue, EBITDA: ebitda, "Free cash flow": cash, "Net debt": debt },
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
        const { records, count } = await products.http("tables", `/bases/${base}/records?table=Figures`);
        const isSame = records.every(({ values }: { values: Record<string, number> }, at: number) => {
          const year = years[at];
          return year !== undefined && same(values["Net debt to EBITDA"] ?? 0, leverageOf(year));
        });
        return {
          says: `Made a base with ${count} years of figures, and ${plan.length} tasks until the decision.`,
          show: { kind: "tables", years: yearsOf(records), tasks: plan.length },
          checks: [{ says: "Its own formula gives the same leverage for every year", ok: isSame }],
          open: { product: "tables", path: pathOf(address) },
        };
      }
      case "office": {
        const { limit, leverage } = need(made.report, "Doc Parser");
        const { records } = await products.http(
          "tables",
          `/bases/${need(made.base, "Tables")}/records?table=Figures`,
        );
        const years = yearsOf(records);
        const changeId = () => `g1-${randomUUID()}`;
        const { id, url } = await products.http("office", "/create", {
          ...{ type: "spreadsheet", title: "Nordvik Marine model", changeId: changeId() },
        });
        const seen = await products.http("office", "/fetch", { id, what: "content" });
        const columns = years.map((_, at) => String.fromCharCode(66 + at));
        const end = columns.at(-1) ?? "B";
        const row = (name: string, cell: (column: string, year: Year, at: number) => string | number) => [
          name,
          ...years.map((year, at) => cell(columns[at] ?? "", year, at)),
        ];
        await products.http("office", "/edit", {
          ...{ id, changeId: changeId(), baseRevision: seen.revision },
          ...{ request: seen.request, seen: [seen.seen] },
          edits: [
            {
              ...{ edit: "setCells", at: "A1" },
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
            ...[3, 5, 10].map((at) => ({
              ...{ edit: "setStyle", range: `B${at}:${end}${at}`, numberFormat: "0.0%" },
            })),
            ...[8, 9].map((at) => ({
              ...{ edit: "setStyle", range: `B${at}:${end}${at}`, numberFormat: '0.0"x"' },
            })),
            ...[1, 8, 10].map((at) => ({
              ...{ edit: "setStyle", range: `A${at}:${end}${at}`, font: { bold: true } },
            })),
            // In points. "fit" is too narrow for what is written in the same request.
            { edit: "setSize", columns: "Sheet1!A:A", size: 140 },
          ],
        });
        made.file = id;
        const { cells } = await products.http("office", "/fetch", {
          ...{ id, what: "content", place: `Sheet1!B8:${end}10` },
        });
        const [ratios, , falls] = cells.map((line: { value: number }[]) => line.map(({ value }) => value));
        const headroom = falls.at(-1);
        const last = years.at(-1);
        return {
          says: `Built a model from the records in Tables. EBITDA can fall by ${percent(headroom)} before the loan is in breach.`,
          show: { ...{ kind: "model", years, limit, headroom }, leverage: ratios },
          checks: [
            { says: "Office works out the same leverage as Tables and the report", ok: same(ratios.at(-1), leverage) },
            {
              says: `The headroom of ${percent(headroom)} is right`,
              ok: last !== undefined && Math.abs(headroomOf(last, limit) - headroom) < 0.0005,
            },
          ],
          open: { product: "office", path: pathOf(url) },
        };
      }
      case "whiteboard": {
        const { records } = await products.http(
          "tables",
          `/bases/${need(made.base, "Tables")}/records?table=Plan`,
        );
        const { board, revision, address } = await products.http("whiteboard", "/boards", {
          title: "Nordvik Marine, path to committee",
        });
        const boxes = records.map(
          ({ values }: { values: Record<string, string> }, at: number) =>
            `t${at}["${values.Task}<br/>${values.Due}<br/>${values.Owner}"]`,
        );
        await products.http("whiteboard", `/boards/${board}/edits`, {
          revision,
          says: "Draw the path to committee from Tables",
          edits: [{ edit: "importDiagram", source: `flowchart LR\n${boxes.join(" --> ")}`, x: 0, y: 0 }],
        });
        const [drawn, { count }] = await Promise.all([
          products.http("whiteboard", `/boards/${board}`),
          products.http("whiteboard", `/boards/${board}/check`),
        ]);
        return {
          says: `Drew the plan in Tables as ${drawn.frames.length} boxes and ${drawn.connectors.length} arrows.`,
          show: { kind: "plan", tasks: tasksOf(records) },
          checks: [
            { says: "One box for each task", ok: drawn.frames.length === records.length },
            { says: "The board's own check finds nothing cut off or overlapping", ok: count === 0 },
          ],
          open: { product: "whiteboard", path: pathOf(address) },
        };
      }
      case "sites": {
        const base = need(made.base, "Tables");
        const [{ records }, figures] = await Promise.all([
          products.http("tables", `/bases/${base}/records?table=Plan`),
          products.http("tables", `/bases/${base}/records?table=Figures`),
        ]);
        const [tasks, years] = [tasksOf(records), yearsOf(figures.records)];
        const site = await products.tool("sites", "create_site", {
          name: "Nordvik Marine",
          files: siteFiles,
        });
        await products.tool("sites", "write_data", {
          site: site.slug,
          writes: [
            ...tasks.map((data) => ({ op: "create", collection: "steps", data })),
            ...years.map(({ year, revenue, ebitda, debt }) => ({
              ...{ op: "create", collection: "figures", data: { year, revenue, ebitda, debt } },
            })),
          ],
        });
        const live = await products.tool("sites", "publish_site", { site: site.slug });
        const stored = await products.tool("sites", "query_data", {
          ...{ site: site.slug, collection: "steps" },
        });
        const count = (stored.documents?.length ?? 0) + (stored.untrusted_documents?.length ?? 0);
        return {
          says: "Published a page for the committee, with the figures and dates in its own database.",
          show: { kind: "site", url: live.url, years, tasks },
          text: page(live.url),
          checks: [
            { says: `Version ${live.version} is live`, ok: live.version >= 1 },
            { says: `It holds the ${tasks.length} dates until the decision`, ok: count === records.length },
            { says: "Only people it is shared with can open it", ok: live.visibility === "private" },
          ],
          open: { product: "sites", path: pathOf(live.console_url) },
        };
      }
      case "memory": {
        const { fact } = await products.http("memory", "/facts", {
          text: `${who.person.name} wants figures in millions of euros, and the downside first.`,
          kind: "preference",
        });
        const recalled = await products.http("memory", "/recall", {
          ...{ query: "How should figures be written?", mode: "search" },
        });
        return {
          says: `Remembered how ${who.person.name} likes answers. It is in the memory for Halden Capital: choose that at the top right of Memory.`,
          show: { kind: "memory", text: `${who.person.name} wants figures in millions of euros, and the downside first.` },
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
        return ask(cookie, need(made.report, "Doc Parser"));
      }
    }
  }

  /** One turn with a real harness, which reaches the products by itself. */
  async function ask(cookie: string, { limit, leverage }: Report): Promise<Outcome> {
    const client = createHarnessClient({
      baseUrl: appUrl,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        request.headers.set("cookie", cookie);
        request.headers.set("origin", appUrl);
        return harness.request(request);
      },
    });
    const [{ models }, own] = await Promise.all([client.models(), client.keys()]);
    const keys = new Set<string>([...sharedKeys, ...own.map(({ type }) => type)]);
    const usable = models.filter(({ harness: lab }) => keysFor[lab].some((type) => keys.has(type)));
    const model = usable.find(({ id }) => id.includes("haiku")) ?? usable[0];
    if (!model)
      return {
        status: "skipped",
        says: "Add a key for Claude, GPT or Gemini under Your kit, then try this step again.",
        checks: [],
      };
    const { id } = await client.createConversation({ approval: "auto", title: "The tour" });
    const question = "How much debt may Nordvik Marine have, and how much does it have now, as a multiple of EBITDA?";
    const { turnId } = await client.send(id, {
      model: model.id,
      text: `${question} Find the first in Brain with search, then open the matching source IDs using ids to read the evidence. Look up the second in Tables. Answer in one sentence.`,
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
      show: { kind: "chat", question, answer: text, model: model.label },
      text,
      checks: [
        { says: "It used Brain and Tables", ok: used.includes("brain") && used.includes("tables") },
        {
          says: `It gives ${times(limit)} and ${times(leverage)}`,
          ok: text.includes(limit.toFixed(1)) && text.includes(leverage.toFixed(1)),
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
