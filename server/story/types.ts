import type { ProductId } from "../settings.ts";
import type { Report, Year } from "./report.ts";

/** In the order of the tour. */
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
export const isStep = (text: string): text is Step => (steps as readonly string[]).includes(text);

export interface Check {
  says: string;
  ok: boolean;
}
export interface Task {
  task: string;
  due: string;
  owner: string;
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
  | { kind: "chat"; question: string; answer: string; model: string };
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
export type Outcome = Omit<Result, "step" | "status" | "milliseconds"> & { status?: "skipped" };

/** What later steps need of earlier ones. */
export interface Made {
  run?: string;
  taskRecord?: string;
  source?: { brain: string; id: string };
  deal?: string;
  links?: string[];
  /** What was asked for, and the ids that came back. Without `done`, nobody knows if it happened. */
  checkpoints?: Record<string, { digest: string; done?: unknown }>;
  text?: string;
  report?: Report;
  base?: string;
}
export interface State {
  made: Made;
  results: Partial<Record<Step, Result>>;
}
/** What is missing, in words for the person who takes the tour. */
export class NotYet extends Error {}
export function need<T>(value: T | undefined, step: string): T {
  if (value === undefined) throw new NotYet(`Run "${step}" first. This step uses what it made.`);
  return value;
}
