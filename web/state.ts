/** Everything that the page knows, what can happen to it, and what it can ask to be done. */
import type {
  ApiKey,
  ClientConversation,
  Model as Offered,
  Product,
  SavedConnection,
  SavedKey,
  Message as Sent,
} from "@levanify/harness-client";
import type { Health, Me, ProductId, ReadFile, Result, Step } from "./types.ts";

/** Whose keys the page takes. */
export type Lab = Exclude<ApiKey["type"], "bedrock">;
type Page = "chat" | "tour" | "kit";
export interface Place {
  readonly page: Page;
  /** Of a conversation. */
  readonly id: string | undefined;
}
export interface Goal {
  readonly product: ProductId;
  readonly path: string;
}
/** From an account's address bar. */
export function placeOf(hash: string): Place {
  const [page, id] = hash.slice(1).split("/");
  return {
    page: page === "tour" || page === "kit" ? page : "chat",
    id: page === "chat" ? id : undefined,
  };
}

/** What somebody writes. A new one for each visit of a chat, so an answer that comes late is for nobody. */
export interface Draft {
  readonly visit: number;
  readonly text: string;
  readonly files: readonly ReadFile[];
  /** The name of the file that Doc Parser has now. */
  readonly reading: string | undefined;
  readonly problem: string | undefined;
  /** To the questions of an agent, by the request and the question. */
  readonly answers: Readonly<Record<string, Readonly<Record<string, string[]>>>>;
}
export interface Tour {
  readonly results: Readonly<Partial<Record<Step, Result>>>;
  readonly running: Step | undefined;
  /** After the one that runs. */
  readonly next: readonly Step[];
  readonly isBusy: boolean;
  readonly chosen: Step;
  /** Whether each step is shown when it runs. Not after somebody chose one. */
  readonly follows: boolean;
  readonly problem: string | undefined;
}
export interface Model {
  readonly me: Me | undefined;
  readonly health: readonly Health[];
  readonly place: Place;
  readonly conversations: readonly ClientConversation[];
  readonly models: readonly Offered[];
  readonly keys: readonly SavedKey[];
  /** As Harness knows them, with the names that a conversation connects them by. */
  readonly plugs: readonly Product[];
  readonly unplugged: readonly string[];
  /** The model that somebody chose last. */
  readonly wanted: string;
  /** A product has a frame from its first visit on, so that nothing in it is lost. */
  readonly frames: Readonly<
    Partial<Record<ProductId, { readonly path: string; readonly visit: number }>>
  >;
  /** The frames that have loaded, by product and visit. */
  readonly loaded: readonly string[];
  readonly shown: ProductId | undefined;
  readonly isWide: boolean;
  readonly isMenuOpen: boolean;
  readonly problem: string | undefined;
  readonly draft: Draft;
  readonly tour: Tour;
  /** The page with keys and connections. */
  readonly kit: {
    readonly connections: readonly SavedConnection[];
    readonly problem: string | undefined;
    readonly typed: Readonly<Partial<Record<Lab, string>>>;
  };
}

export type Refreshed = Pick<Model, "conversations" | "models" | "keys" | "plugs">;
export type Message =
  | { readonly type: "came"; readonly me: Me; readonly unplugged: readonly string[] }
  | { readonly type: "health"; readonly health: readonly Health[] }
  | { readonly type: "looked"; readonly problem?: string }
  | { readonly type: "refreshed"; readonly all: Refreshed }
  | { readonly type: "broke"; readonly problem: string }
  /** `isNarrow`: the workspace covers the chat, so it closes. */
  | { readonly type: "moved"; readonly place: Place; readonly isNarrow: boolean }
  | { readonly type: "go"; readonly page: Page; readonly id?: string; readonly isNarrow: boolean }
  | { readonly type: "menu"; readonly isOpen: boolean; readonly byKey?: boolean }
  | { readonly type: "visit"; readonly product: ProductId; readonly path?: string }
  | { readonly type: "loaded"; readonly frame: string }
  | { readonly type: "wide"; readonly isWide: boolean }
  | { readonly type: "close" }
  | { readonly type: "plug"; readonly name: string; readonly isOn: boolean }
  | { readonly type: "remove"; readonly id: string; readonly title: string }
  | { readonly type: "removed"; readonly id: string; readonly isNarrow: boolean }
  // What somebody writes.
  | { readonly type: "wrote"; readonly text: string }
  | { readonly type: "idea"; readonly text: string }
  | { readonly type: "model"; readonly id: string }
  | { readonly type: "send" }
  | { readonly type: "sent"; readonly visit: number }
  | { readonly type: "started"; readonly id: string; readonly isNarrow: boolean }
  | { readonly type: "add"; readonly files: readonly File[] }
  | { readonly type: "reading"; readonly visit: number; readonly name: string | undefined }
  | { readonly type: "read"; readonly visit: number; readonly file: ReadFile }
  | { readonly type: "unsent"; readonly visit: number; readonly problem: string }
  | { readonly type: "drop"; readonly at: number }
  | {
      readonly type: "pick";
      readonly request: string;
      readonly question: string;
      readonly label: string;
    }
  // The tour.
  | { readonly type: "tour"; readonly results: readonly Result[] }
  | { readonly type: "choose"; readonly step: Step }
  | { readonly type: "take"; readonly steps: readonly Step[] }
  | { readonly type: "restarted"; readonly steps: readonly Step[] }
  | { readonly type: "step"; readonly result: Result }
  /** The pause after a step is over. */
  | { readonly type: "next" }
  | { readonly type: "tour broke"; readonly problem: string }
  // Keys.
  | { readonly type: "connections"; readonly connections: readonly SavedConnection[] }
  | { readonly type: "typed"; readonly of: Lab; readonly key: string }
  | { readonly type: "save key"; readonly of: Lab }
  | { readonly type: "remove key"; readonly of: Lab }
  | { readonly type: "saved key"; readonly of: Lab }
  | { readonly type: "kit broke"; readonly problem: string };

export type Command =
  /** Who this is, and what runs. */
  | { readonly do: "look" }
  /** Chats, models, keys and connections. */
  | { readonly do: "refresh" }
  | { readonly do: "go"; readonly hash: string }
  | { readonly do: "focus"; readonly on: string }
  | { readonly do: "keep"; readonly name: string; readonly value: string }
  | { readonly do: "remove"; readonly id: string; readonly title: string }
  | {
      readonly do: "send";
      readonly visit: number;
      /** Undefined for the first message of a new one. */
      readonly id: string | undefined;
      readonly organization: string;
      readonly connections: readonly string[];
      readonly message: Sent;
    }
  | { readonly do: "read"; readonly visit: number; readonly files: readonly File[] }
  | { readonly do: "load tour" }
  | { readonly do: "restart"; readonly steps: readonly Step[] }
  | { readonly do: "take"; readonly step: Step }
  | { readonly do: "load connections" }
  | { readonly do: "put key"; readonly of: Lab; readonly key: string }
  | { readonly do: "remove key"; readonly of: Lab };

export const newDraft = (visit: number): Draft => ({
  ...{ visit, text: "", files: [], reading: undefined, problem: undefined, answers: {} },
});
export const newKit: Model["kit"] = { connections: [], problem: undefined, typed: {} };
export const starting = (place: Place, wanted: string): Model => ({
  ...{ me: undefined, health: [], place, conversations: [], models: [], keys: [], plugs: [] },
  // Until it is known what this person chose, nothing is connected.
  ...{ unplugged: ["agent-kit"], wanted, frames: {}, loaded: [], shown: undefined },
  ...{ isWide: false, isMenuOpen: false, problem: undefined, draft: newDraft(0), kit: newKit },
  tour: {
    ...{ results: {}, running: undefined, next: [], isBusy: false },
    ...{ chosen: "doc-parser", follows: true, problem: undefined },
  },
});

/** Which keys can pay for the models of a lab. */
const keysFor = {
  claude: ["anthropic", "bedrock"],
  codex: ["openai"],
  antigravity: ["gemini"],
};
export function usableModels({ me, keys, models }: Model): readonly Offered[] {
  const types = new Set<string>([...(me?.sharedKeys ?? []), ...keys.map(({ type }) => type)]);
  return models.filter(({ harness }) => keysFor[harness].some((type) => types.has(type)));
}
export const chosenModel = (model: Model) => {
  const usable = usableModels(model);
  return usable.find(({ id }) => id === model.wanted) ?? usable[0];
};
/** Between two steps. */
export const isPausing = ({ tour }: Model) => tour.isBusy && !tour.running && tour.next.length > 0;
export const isUp = ({ health }: Model, id: string) =>
  health.find((one) => one.id === id)?.up ?? true;
