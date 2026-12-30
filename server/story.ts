/**
 * The guided story: one annual report goes through all nine SDKs. Every step uses what an earlier one
 * made, reads its own work back, and checks it. So it shows the kit to people, and tests it.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Identity } from "@agent-access/client";
import { docParser } from "@agent-doc-parser/client";
import { createHarnessClient, type ViewItem } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import type { Reach } from "./reach.ts";
import {
  headroomOf,
  leverageOf,
  percent,
  readReport,
  type Report,
  times,
  type Year,
} from "./report.ts";
import { docParser as parserSettings } from "./services.ts";
import {
  appUrl,
  load,
  type ProductId,
  root,
  save,
  products as installed,
} from "./settings.ts";
import { page, siteFiles } from "./site.ts";

export const steps = [
  "access",
  "doc-parser",
  "brain",
  "tables",
  "office",
  "whiteboard",
  "sites",
  "crm",
  "kanban",
  "video",
  "memory",
  "harness",
] as const;
export type Step = (typeof steps)[number];
export const isStep = (text: string): text is Step =>
  (steps as readonly string[]).includes(text);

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
  | {
      kind: "model";
      years: Year[];
      leverage: number[];
      limit: number;
      headroom: number;
    }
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
type Outcome = Omit<Result, "step" | "status" | "milliseconds"> & {
  status?: "skipped";
};

/** What later steps need of earlier ones. */
interface Made {
  run?: string;
  taskRecord?: string;
  source?: { brain: string; id: string };
  deal?: string;
  links?: string[];
  checkpoints?: Record<string, { digest: string; done?: object }>;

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
  records.map(
    ({ values: { Task: task = "", Due: due = "", Owner: owner = "" } }) => ({
      task,
      due,
      owner,
    }),
  );
function need<T>(value: T | undefined, step: string): T {
  if (value === undefined)
    throw new NotYet(`Run "${step}" first. This step uses what it made.`);
  return value;
}

/** Which keys can pay for the models of a lab. */
const keysFor = {
  claude: ["anthropic", "bedrock"],
  codex: ["openai"],
  antigravity: ["gemini"],
};

const plan = [
  {
    task: "Check the model",
    owner: "Ben Aas",
    due: "2027-01-11",
    stage: "To do",
  },
  {
    task: "Call with management",
    owner: "Mia Holm",
    due: "2027-01-14",
    stage: "To do",
  },
  { task: "Risk review", owner: "Lea Vik", due: "2027-01-19", stage: "To do" },
  {
    task: "Investment committee",
    owner: "Mia Holm",
    due: "2027-01-21",
    stage: "To do",
  },
];
/** As Tables gives them back. */
const yearsOf = (records: { values: Record<string, never> }[]): Year[] =>
  records.map(({ values }) => ({
    ...{
      year: values.Year ?? "",
      revenue: values.Revenue ?? 0,
      ebitda: values.EBITDA ?? 0,
    },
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
  const active = new Set<string>();
  const fileOf = (person: string) => `story/${organization}/${person}.json`;
  const read = (person: string): State =>
    JSON.parse(load(fileOf(person)) ?? '{"made":{},"results":{}}');
  const listed = ({ results }: State) =>
    steps.flatMap((step) => results[step] ?? []);

  async function work(
    step: Step,
    who: Identity,
    state: State,
    cookie: string,
    signal?: AbortSignal,
  ): Promise<Outcome> {
    const { made } = state;
    const products = reach(who.person.id, signal);
    const saveState = () => save(fileOf(who.person.id), JSON.stringify(state));
    const run = (made.run ??= randomUUID());
    const checkpoints = (made.checkpoints ??= {});
    const keyed = new Set([
      "crm_create_company",
      "crm_create_deal",
      "tables_edit_base",
      "kanban_commit",
      "office_create",
      "video_create_video",
    ]);
    async function write(id: ProductId, name: string, args: object) {
      if (!(await products.tools(id)).some((t) => t.name === id + "_" + name))
        throw new NotYet("Review Agent Kit permissions for " + id + ".");
      const key = id + "_" + name;
      const digest = createHash("sha256")
        .update(JSON.stringify(args))
        .digest("hex");
      const prior = checkpoints[key];
      if (prior && prior.digest !== digest)
        throw new NotYet(
          "The inputs changed. Review the previous step before starting another run.",
        );
      if (prior?.done) return prior.done as Record<string, any>;
      if (prior && !keyed.has(key))
        throw new NotYet(
          "The last " +
            key +
            " outcome is unknown. Inspect product history before starting a new run.",
        );
      checkpoints[key] = { digest };
      saveState();
      const reply = await products.tool(id, name, args);
      const safe = Object.fromEntries(
        Object.entries(reply).filter(
          ([field, v]) =>
            [
              "base",
              "revision",
              "address",
              "id",
              "url",
              "board",
              "slug",
              "value",
              "video",
              "project",
            ].includes(field) && typeof v !== "object",
        ),
      );
      if (key === "brain_feed" && reply.receipts?.[0]?.sourceId)
        safe.receipts = [{ sourceId: reply.receipts[0].sourceId }];
      if (reply.value?.id) safe.value = { id: reply.value.id };
      if (reply.project?.id) safe.project = { id: reply.project.id };
      checkpoints[key] = { digest, done: safe };
      saveState();
      return reply;
    }
    if (step !== "access" && step !== "harness" && step !== "doc-parser") {
      if (!(await products.grant()))
        throw new NotYet("Allow Agent Kit for this organization first.");
      if (["office", "sites", "whiteboard"].includes(step) && !made.base)
        return {
          status: "skipped",
          says: "This walkthrough step needs the Tables base.",
          checks: [],
        };
      if (!installed.some((p) => p.id === step))
        return {
          status: "skipped",
          says: "Product not installed.",
          checks: [],
        };
      if (!(await products.tools(step)).length)
        return {
          status: "skipped",
          says: "This product is unavailable for the current grant.",
          checks: [],
        };
    }
    switch (step) {
      case "access": {
        const allowed = await products.allowed();
        const mine = who.organizations.find(({ id }) => id === organization);
        return {
          says: `${who.person.name} signed in once. This app may work in ${allowed.length} products as an agent of ${who.person.name}.`,
          show: { kind: "access", person: who.person.name, products: allowed },
          checks: [
            {
              says: `Belongs to ${mine?.name ?? "the organization"}`,
              ok: mine !== undefined,
            },
            {
              says: "Agent Kit is connected to this organization",
              ok: !!(await products.grant()),
            },
          ],
        };
      }
      case "doc-parser": {
        const parser = docParser({ ...parserSettings, timeoutMs: 180_000 });
        const { text } = await parser.parse(
          "nordvik-report.pdf",
          new Uint8Array(await sample()),
          signal,
        );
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
            {
              says: `Found the lenders' limit, ${times(report.limit)}`,
              ok: report.limit > 0,
            },
          ],
        };
      }
      case "brain": {
        const text = need(made.text, "Doc Parser");
        const id = need(brain, "pnpm start, with Brain running,");
        const { receipts } = await write("brain", "feed", {
          brain: id,
          items: [
            {
              ...{
                key: "report:nordvik-2025",
                kind: "document",
                title: "Nordvik Marine, annual report 2025",
              },
              ...{ at: "2026-03-18", author: "Nordvik Marine", text },
            },
          ],
        });
        if (!receipts?.[0]?.sourceId) throw Error("No source receipt");
        made.source = { brain: id, id: receipts[0].sourceId };
        const query = "How much debt may Nordvik Marine have?";
        const { passages } = await products.tool("brain", "search", {
          brain: id,
          query,
        });
        const found = passages.find((one: { evidence: string }) =>
          /may not exceed/i.test(one.evidence),
        );
        return {
          says: "The firm now knows the report. Everybody in Halden Capital, and their agents, can ask about it.",
          ...(found && {
            show: {
              kind: "answer",
              question: query,
              passage: found.evidence,
              source: found.citation,
            },
          }),
          text:
            found &&
            `${query}\n\n${found.evidence}\n\nSource: ${found.citation}`,
          checks: [
            {
              says: `Asked "${query}", it finds the passage and names the source`,
              ok: found !== undefined,
            },
          ],
          open: { product: "brain", path: `/#/${id}` },
        };
      }
      case "tables": {
        const { years } = need(made.report, "Doc Parser");
        const { base, revision, address } = await write(
          "tables",
          "create_base",
          {
            title: "Nordvik Marine",
          },
        );
        await write("tables", "edit_base", {
          base,
          operationKey: run,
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
                {
                  name: "Net debt to EBITDA",
                  kind: "formula",
                  formula: "{Net debt} / {EBITDA}",
                  decimals: 2,
                },
              ],
            },
            {
              ...{ edit: "addRecords", table: "Figures" },
              records: years.map(({ year, revenue, ebitda, cash, debt }) => ({
                values: {
                  Year: year,
                  Revenue: revenue,
                  EBITDA: ebitda,
                  "Free cash flow": cash,
                  "Net debt": debt,
                },
              })),
            },
            {
              ...{ edit: "addTable", id: "t_plan", name: "Plan" },
              fields: [
                { name: "Task", kind: "text" },
                { name: "Owner", kind: "text" },
                { name: "Due", kind: "date" },
                {
                  name: "Stage",
                  kind: "choice",
                  options: ["To do", "Doing", "Done"],
                },
              ],
            },
            {
              edit: "addView",
              table: "Plan",
              name: "Board",
              kind: "kanban",
              group: "Stage",
            },
            {
              ...{ edit: "addRecords", table: "Plan" },
              records: plan.map(({ task, owner, due, stage }) => ({
                values: { Task: task, Owner: owner, Due: due, Stage: stage },
              })),
            },
          ],
        });
        made.base = base;
        made.taskRecord = (
          await products.tool("tables", "read_records", { base, table: "Plan" })
        ).records[0]?.id;
        const { records, count } = await products.tool(
          "tables",
          "read_records",
          { base, table: "Figures" },
        );
        const isSame = records.every(
          ({ values }: { values: Record<string, number> }, at: number) => {
            const year = years[at];
            return (
              year !== undefined &&
              same(values["Net debt to EBITDA"] ?? 0, leverageOf(year))
            );
          },
        );
        return {
          says: `Made a base with ${count} years of figures, and ${plan.length} tasks until the decision.`,
          show: { kind: "tables", years: yearsOf(records), tasks: plan.length },
          checks: [
            {
              says: "Its own formula gives the same leverage for every year",
              ok: isSame,
            },
          ],
          open: { product: "tables", path: pathOf(address) },
        };
      }
      case "office": {
        const { limit, leverage } = need(made.report, "Doc Parser");
        const { records } = await products.tool("tables", "read_records", {
          base: need(made.base, "Tables"),
          table: "Figures",
        });
        const years = yearsOf(records);
        const changeId = (action: string) => `g1-${action}-${run}`;
        const { id, url } = await write("office", "create", {
          ...{
            type: "spreadsheet",
            title: "Nordvik Marine model",
            changeId: changeId("create"),
          },
        });
        const seen = await products.tool("office", "fetch", {
          id,
          what: "content",
        });
        const columns = years.map((_, at) => String.fromCharCode(66 + at));
        const end = columns.at(-1) ?? "B";
        const row = (
          name: string,
          cell: (column: string, year: Year, at: number) => string | number,
        ) => [
          name,
          ...years.map((year, at) => cell(columns[at] ?? "", year, at)),
        ];
        await write("office", "edit", {
          ...{ id, changeId: changeId("edit"), baseRevision: seen.revision },
          ...{ request: seen.request, seen: [seen.seen] },
          edits: [
            {
              ...{ edit: "setCells", at: "A1" },
              values: [
                row("€ million", (_, { year }) => Number(year)),
                row("Revenue", (_, { revenue }) => revenue),
                row("Growth", (column, _, at) =>
                  at ? `=${column}2/${columns[at - 1]}2-1` : "",
                ),
                row("EBITDA", (_, { ebitda }) => ebitda),
                row("Margin", (column) => `=${column}4/${column}2`),
                row("Free cash flow", (_, { cash }) => cash),
                row("Net debt", (_, { debt }) => debt),
                row("Net debt to EBITDA", (column) => `=${column}7/${column}4`),
                row("Most that lenders allow", () => limit),
                row(
                  "EBITDA can fall by",
                  (column) => `=1-${column}7/${column}9/${column}4`,
                ),
              ],
            },
            { edit: "setStyle", range: `B2:${end}9`, numberFormat: "#,##0.0" },
            ...[3, 5, 10].map((at) => ({
              ...{
                edit: "setStyle",
                range: `B${at}:${end}${at}`,
                numberFormat: "0.0%",
              },
            })),
            ...[8, 9].map((at) => ({
              ...{
                edit: "setStyle",
                range: `B${at}:${end}${at}`,
                numberFormat: '0.0"x"',
              },
            })),
            ...[1, 8, 10].map((at) => ({
              ...{
                edit: "setStyle",
                range: `A${at}:${end}${at}`,
                font: { bold: true },
              },
            })),
            // In points. "fit" is too narrow for what is written in the same request.
            { edit: "setSize", columns: "Sheet1!A:A", size: 140 },
          ],
        });
        made.file = id;
        const { cells } = await products.tool("office", "fetch", {
          ...{ id, what: "content", place: `Sheet1!B8:${end}10` },
        });
        const [ratios, , falls] = cells.map((line: { value: number }[]) =>
          line.map(({ value }) => value),
        );
        const headroom = falls.at(-1);
        const last = years.at(-1);
        return {
          says: `Built a model from the records in Tables. EBITDA can fall by ${percent(headroom)} before the loan is in breach.`,
          show: {
            ...{ kind: "model", years, limit, headroom },
            leverage: ratios,
          },
          checks: [
            {
              says: "Office works out the same leverage as Tables and the report",
              ok: same(ratios.at(-1), leverage),
            },
            {
              says: `The headroom of ${percent(headroom)} is right`,
              ok:
                last !== undefined &&
                Math.abs(headroomOf(last, limit) - headroom) < 0.0005,
            },
          ],
          open: { product: "office", path: pathOf(url) },
        };
      }
      case "whiteboard": {
        const { records } = await products.tool("tables", "read_records", {
          base: need(made.base, "Tables"),
          table: "Plan",
        });
        const { board, revision, address } = await write(
          "whiteboard",
          "create_board",
          {
            title: "Nordvik Marine, path to committee",
          },
        );
        const boxes = records.map(
          ({ values }: { values: Record<string, string> }, at: number) =>
            `t${at}["${values.Task}<br/>${values.Due}<br/>${values.Owner}"]`,
        );
        await write("whiteboard", "edit_board", {
          board,
          changeId: run,
          revision,
          says: "Draw the path to committee from Tables",
          edits: [
            {
              edit: "importDiagram",
              source: `flowchart LR\n${boxes.join(" --> ")}`,
              x: 0,
              y: 0,
            },
          ],
        });
        const [drawn, { count }] = await Promise.all([
          products.tool("whiteboard", "read_board", { board }),
          products.tool("whiteboard", "check_board", { board }),
        ]);
        return {
          says: `Drew the plan in Tables as ${drawn.frames.length} boxes and ${drawn.connectors.length} arrows.`,
          show: { kind: "plan", tasks: tasksOf(records) },
          checks: [
            {
              says: "One box for each task",
              ok: drawn.frames.length === records.length,
            },
            {
              says: "The board's own check finds nothing cut off or overlapping",
              ok: count === 0,
            },
          ],
          open: { product: "whiteboard", path: pathOf(address) },
        };
      }
      case "sites": {
        const base = need(made.base, "Tables");
        const [{ records }, figures] = await Promise.all([
          products.tool("tables", "read_records", { base, table: "Plan" }),
          products.tool("tables", "read_records", { base, table: "Figures" }),
        ]);
        const [tasks, years] = [tasksOf(records), yearsOf(figures.records)];
        const site = await write("sites", "create_site", {
          name: "Nordvik Marine",
          files: siteFiles,
        });
        await write("sites", "write_data", {
          site: site.slug,
          writes: [
            ...tasks.map((data) => ({
              op: "create",
              collection: "steps",
              data,
            })),
            ...years.map(({ year, revenue, ebitda, debt }) => ({
              ...{
                op: "create",
                collection: "figures",
                data: { year, revenue, ebitda, debt },
              },
            })),
          ],
        });
        const draft = await products.tool("sites", "get_site", {
          site: site.slug,
        });
        const preview = await products.tool("sites", "preview_site", {
          site: site.slug,
        });
        const stored = await products.tool("sites", "query_data", {
          ...{ site: site.slug, collection: "steps" },
        });
        const count =
          (stored.documents?.length ?? 0) +
          (stored.untrusted_documents?.length ?? 0);
        return {
          says: "Prepared a draft for the committee, with the figures and dates in its own database.",
          show: { kind: "site", url: draft.draft_url, years, tasks },
          text: page(draft.draft_url),
          checks: [
            { says: "Previewed a draft", ok: preview.version >= 1 },
            {
              says: `It holds the ${tasks.length} dates until the decision`,
              ok: count === records.length,
            },
            { says: "No live site was published", ok: !draft.live_version },
          ],
          open: { product: "sites", path: pathOf(draft.console_url) },
        };
      }
      case "crm": {
        const { value: company } = await write("crm", "create_company", {
          key: run + "-org",
          data: { name: "Nordvik Marine" },
        });
        const { value: deal } = await write("crm", "create_deal", {
          key: run + "-case",
          data: {
            name: "Investment review",
            companyId: company.id,
            pipeline: "Sales",
            stage: "Discovery",
            team: [],
          },
        });
        made.deal = deal.id;
        const current = await products.tool("crm", "get", {
          kind: "deals",
          id: deal.id,
        });
        return {
          says: "Registered a private deal for the investment review.",
          checks: [
            {
              says: "Read back the deal",
              ok: current.value?.id === deal.id || current.id === deal.id,
            },
          ],
        };
      }
      case "kanban": {
        const project = "N" + run.slice(0, 8).toUpperCase();
        const references: string[] = [];
        if (made.taskRecord && made.base) {
          const link = await products.tool("kit", "reference", {
            tool: "tables_read_record",
            locator: {
              base: made.base,
              table: "t_plan",
              record: made.taskRecord,
            },
          });
          references.push(link.reference);
        }
        if (made.source) {
          const link = await products.tool("kit", "reference", {
            tool: "brain_open",
            locator: made.source,
          });
          references.push(link.reference);
        }
        if (made.deal) {
          const link = await products.tool("kit", "reference", {
            tool: "crm_get",
            locator: { kind: "deals", id: made.deal },
          });
          references.push(link.reference);
        }
        const old = state.made.checkpoints?.kanban_commit;
        const refs = (made.links ??= references);
        if (!old?.done)
          await write("kanban", "commit", {
            project,
            expectedRevision: 0,
            requestId: run,
            edits: [
              { type: "createProject", name: "Nordvik Marine" },
              {
                type: "create",
                fields: { title: "Check the model", references: refs },
              },
            ],
          });
        const { task } = await products.tool("kanban", "task", {
          project,
          task: project + "-1",
        });
        for (const reference of task.references ?? [])
          await products.tool("kit", "resolve", { reference });
        return {
          says: "Created a review task with access-checked links.",
          checks: [
            {
              says: "Opened the task and followed its links",
              ok:
                JSON.stringify(task.references ?? []) === JSON.stringify(refs),
            },
          ],
        };
      }
      case "video": {
        const project = await write("video", "create_video", {
          operationKey: run,
          title: "Nordvik Marine review",
        });
        const id = project.id ?? project.project?.id;
        const { project: read, url } = await products.tool(
          "video",
          "open_video",
          { video: id },
        );
        return {
          says: "Started a private video timeline.",
          checks: [{ says: "Reopened the same project", ok: read.id === id }],
          open: { product: "video", path: pathOf(url) },
        };
      }
      case "memory": {
        const { id } = await products.tool("memory", "remember", {
          text: "Show figures in millions of euros, with downside first.",
          kind: "preference",
        });
        const { ids } = await products.tool("memory", "recall", { id });
        return {
          says: "Verified a preference in personal Memory.",
          checks: [{ says: "Reopened privately", ok: ids.includes(id) }],
          open: { product: "memory", path: "/" },
        };
      }
      case "harness": {
        return ask(cookie, need(made.report, "Doc Parser"));
      }
    }
  }

  /** One turn with a real harness, which reaches the products by itself. */
  async function ask(
    cookie: string,
    { limit, leverage }: Report,
  ): Promise<Outcome> {
    const client = createHarnessClient({
      baseUrl: appUrl,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        request.headers.set("cookie", cookie);
        request.headers.set("origin", appUrl);
        return harness.request(request);
      },
    });
    const [{ models }, own] = await Promise.all([
      client.models(),
      client.keys(),
    ]);
    const keys = new Set<string>([
      ...sharedKeys,
      ...own.map(({ type }) => type),
    ]);
    const usable = models.filter(({ harness: lab }) =>
      keysFor[lab].some((type) => keys.has(type)),
    );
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
    const stop = AbortSignal.timeout(170_000);
    for await (const event of client.events(id, { signal: stop })) {
      view = applyEvent(view, event);
      if (event.type === "turn.ended" && event.turnId === turnId) break;
    }
    const turn = view.turns.find((one) => one.id === turnId);
    if (turn?.result?.status !== "completed")
      throw new Error(
        turn?.result?.status === "failed"
          ? turn.result.message
          : "The model did not finish.",
      );
    const tools = turn.items.filter(
      (item): item is Extract<ViewItem, { type: "tool" }> =>
        item.type === "tool",
    );
    const used = [
      ...new Set(
        tools.flatMap(({ server, name }) =>
          server === "agent-kit" ? (name.split("_")[0] ?? []) : [],
        ),
      ),
    ];
    const answer = turn.items.findLast(
      (item) => item.type === "message" && item.role === "assistant",
    );
    const text = answer?.type === "message" ? answer.text : "";
    return {
      says: `${model.label} worked in ${used.join(" and ") || "no product"} by itself.`,
      show: { kind: "chat", question, answer: text, model: model.label },
      text,
      checks: [
        {
          says: "It used Brain and Tables",
          ok: used.includes("brain") && used.includes("tables"),
        },
        {
          says: `It gives ${times(limit)} and ${times(leverage)}`,
          ok:
            text.includes(limit.toFixed(1)) &&
            text.includes(leverage.toFixed(1)),
        },
      ],
    };
  }

  return {
    of: (person: string) => listed(read(person)),
    restart(person: string) {
      if (active.has(person)) throw Error("Wait for this step to finish");
      save(fileOf(person), JSON.stringify({ made: {}, results: {} }));
      return [];
    },
    async run(
      step: Step,
      who: Identity,
      cookie: string,
      signal?: AbortSignal,
    ): Promise<Result> {
      if (!who.organizations.some((o) => o.id === organization))
        throw Error("Organization unavailable");
      if (active.has(who.person.id)) throw Error("Wait for the current step");
      active.add(who.person.id);
      try {
        const state = read(who.person.id);
        const began = Date.now();
        let result: Result;
        try {
          const outcome = await work(step, who, state, cookie, signal);
          const ok = outcome.checks.every((check) => check.ok);
          result = {
            ...outcome,
            ...{ step, status: outcome.status ?? (ok ? "done" : "failed") },
            milliseconds: Date.now() - began,
          };
        } catch (error) {
          result = {
            ...{
              step,
              status: "failed",
              says:
                error instanceof NotYet
                  ? error.message
                  : "Step could not be verified. Check permissions and product history.",
              checks: [],
            },
            milliseconds: Date.now() - began,
          };
        }
        state.results[step] = result;
        save(fileOf(who.person.id), JSON.stringify(state));
        return result;
      } finally {
        active.delete(who.person.id);
      }
    },
  };
}
