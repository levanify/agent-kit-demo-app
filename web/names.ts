import type { Step } from "./api.ts";

export const names: Record<Step, string> = {
  access: "Access",
  "doc-parser": "Doc Parser",
  brain: "Brain",
  tables: "Tables",
  office: "Office",
  whiteboard: "Whiteboard",
  sites: "Sites",
  memory: "Memory",
  harness: "Harness",
};
export const steps = Object.keys(names) as Step[];
