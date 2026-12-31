import type { Step } from "./types.ts";

export const names: Record<Step, string> = {
  access: "Access",
  "doc-parser": "Doc Parser",
  brain: "Brain",
  tables: "Tables",
  office: "Office",
  whiteboard: "Whiteboard",
  sites: "Sites",
  video: "Video",
  crm: "CRM",
  kanban: "Kanban",
  memory: "Memory",
  harness: "Harness",
};
export const steps = Object.keys(names) as Step[];
