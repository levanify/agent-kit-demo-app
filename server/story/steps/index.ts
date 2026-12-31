/** What each step of the tour does. The compiler asks for a new one here. */
import type { DocParser } from "@agent-doc-parser/client/effect";
import type { Chat } from "../../harness.ts";
import type { Play } from "../stage.ts";
import type { Step } from "../types.ts";
import { harness } from "./chat.ts";
import { crm, kanban, video } from "./follow-up.ts";
import { brain, memory } from "./knowledge.ts";
import { office } from "./office.ts";
import { access, docParserStep } from "./report.ts";
import { sites } from "./sites.ts";
import { tables } from "./tables.ts";
import { whiteboard } from "./whiteboard.ts";

export const plays: Record<Step, Play<Chat | DocParser>> = {
  access,
  "doc-parser": docParserStep,
  brain,
  tables,
  office,
  whiteboard,
  sites,
  crm,
  kanban,
  video,
  memory,
  harness,
};
