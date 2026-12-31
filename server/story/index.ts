/**
 * The guided story: one annual report goes through all SDKs. Every step uses what an earlier one made,
 * reads its own work back, and checks it. So it shows the kit to people, and tests it.
 */
import { randomUUID } from "node:crypto";
import type { Identity } from "@agent-access/client";
import type { Reach } from "../reach.ts";
import { products as installed, load, save } from "../settings.ts";
import { type Stage, writer } from "./stage.ts";
import { plays } from "./steps/index.ts";
import { NotYet, type Outcome, type Result, type State, type Step, steps } from "./types.ts";

export function createStory(options: {
  reach: Reach;
  harness: { request(input: Request): Response | Promise<Response> };
  origin: string;
  organization: string;
  brain: string | undefined;
  sharedKeys: readonly string[];
}) {
  const { reach, harness, origin, organization, brain, sharedKeys } = options;
  const active = new Set<string>();
  const fileOf = (person: string) => `story/${organization}/${person}.json`;
  const read = (person: string): State =>
    JSON.parse(load(fileOf(person)) ?? '{"made":{},"results":{}}') as State;

  async function skipped(step: Step, { products, made }: Stage): Promise<string | undefined> {
    if (step === "access" || step === "harness" || step === "doc-parser") return undefined;
    if (!(await products.grant())) throw new NotYet("Allow Agent Kit for this organization first.");
    if (!installed.some(({ id }) => id === step)) return "Product not installed.";
    if ((step === "office" || step === "sites" || step === "whiteboard") && !made.base)
      return "This walkthrough step needs the Tables base.";
    if (!(await products.tools(step)).length)
      return "This product is unavailable for the current grant.";
    return undefined;
  }
  async function play(step: Step, stage: Stage): Promise<Omit<Result, "milliseconds">> {
    try {
      const reason = await skipped(step, stage);
      if (reason) return { step, status: "skipped", says: reason, checks: [] };
      const outcome: Outcome = await plays[step](stage);
      const ok = outcome.checks.every((check) => check.ok);
      return { ...outcome, step, status: outcome.status ?? (ok ? "done" : "failed") };
    } catch (error) {
      if (!(error instanceof NotYet)) console.error(`The tour, ${step}:`, error);
      const says =
        error instanceof NotYet
          ? error.message
          : "Step could not be verified. Check permissions and product history.";
      return { step, status: "failed", says, checks: [] };
    }
  }

  return {
    of(person: string): Result[] {
      const { results } = read(person);
      return steps.flatMap((step) => results[step] ?? []);
    },
    restart(person: string): Result[] {
      if (active.has(person)) throw new Error("Wait for this step to finish");
      save(fileOf(person), JSON.stringify({ made: {}, results: {} } satisfies State));
      return [];
    },
    async run(step: Step, who: Identity, cookie: string, signal?: AbortSignal): Promise<Result> {
      const { id } = who.person;
      if (active.has(id)) throw new Error("Wait for the current step");
      active.add(id);
      try {
        const state = read(id);
        const { made } = state;
        const keep = () => save(fileOf(id), JSON.stringify(state));
        const products = reach(id, signal);
        const began = Date.now();
        made.run ??= randomUUID();
        const result: Result = {
          ...(await play(step, {
            ...{ who, organization, brain, made, products, sharedKeys, signal },
            run: made.run,
            write: writer(products, made, keep),
            async chat(request) {
              request.headers.set("cookie", cookie);
              request.headers.set("origin", origin);
              return harness.request(request);
            },
          })),
          milliseconds: Date.now() - began,
        };
        state.results[step] = result;
        keep();
        return result;
      } finally {
        active.delete(id);
      }
    },
  };
}
