/**
 * The one list of products. `PRODUCTS` of Agent Access has their names, ports and scopes. This adds what
 * each is for, and how it is built and started.
 */
import { join } from "node:path";
import { PRODUCTS, type Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import type { Redacted } from "effect";
import { type ProductId, sdkFolder } from "./folders.ts";
import type { Program, Reached } from "./program.ts";

export interface Models {
  readonly anthropic?: Redacted.Redacted | undefined;
  readonly openai?: Redacted.Redacted | undefined;
  readonly gemini?: Redacted.Redacted | undefined;
}
export interface Place {
  /** Where the SDKs are. */
  readonly sdks: string;
  /** The address people open. */
  readonly url: string;
  /** Where the server itself listens. Another one than in `url` when something stands in front. */
  readonly port: number;
  /** A folder of its own. */
  readonly data: string;
  readonly people: Settings;
  readonly models: Models;
  /** The MCP address of Kit. */
  readonly kit: string;
  readonly bun: string;
}
/** With what only some of them need. */
export interface At extends Place {
  readonly secret?: Redacted.Redacted;
  readonly database?: Reached;
}
export type Step = readonly [command: string, ...args: string[]];
export interface Product {
  /** What it is for, in a few words. */
  readonly hint: string;
  /** The setting in which it is told its own address. */
  readonly address: string;
  /** From a fresh checkout to something that starts. */
  readonly build: readonly Step[];
  /** What runs, each after the one before answers. */
  readonly programs: (at: At) => readonly Program[];
  /** It listens here, or on the next free port, because its page is served from in front of it. */
  readonly behind?: number;
  /** A secret of its own, made once and kept under this name. */
  readonly secret?: string;
  /** It needs a Postgres of its own. */
  readonly hasDatabase?: true;
}

const pnpm: readonly Step[] = [
  ["pnpm", "install", "--frozen-lockfile"],
  ["pnpm", "run", "build"],
];
/** A product that is one Node program, told everything in its environment. */
function node(
  id: ProductId,
  hint: string,
  address: string,
  args: readonly [entry: string, ...args: string[]],
  more: (at: At) => Program["env"],
  { cwd = "", health = "/healthz" } = {},
): Product {
  return {
    hint,
    address,
    build: pnpm,
    programs: (at) => [
      {
        name: id,
        command: process.execPath,
        args,
        cwd: sdkFolder(at.sdks, id, cwd),
        env: { ...at.people, PORT: String(at.port), [address]: at.url, ...more(at) },
        health: `http://127.0.0.1:${at.port}${health}`,
      },
    ],
  };
}
/** Brain and Memory use a small model to sort what they are given. */
const small = (key: Redacted.Redacted | undefined, setting: string): Program["env"] =>
  key ? { ANTHROPIC_API_KEY: key, [setting]: "anthropic/claude-haiku-5-5" } : {};

/** `productIds` in folders.ts has their order. */
export const products: Record<ProductId, Product> = {
  office: {
    hint: "spreadsheets, documents and slides. Needs Docker",
    address: "OFFICE_ADDRESS",
    build: [
      ["bun", "install", "--frozen-lockfile"],
      ["bun", "--bun", "run", "--filter", "@office/app", "build"],
    ],
    hasDatabase: true,
    programs: ({ sdks, url, port, data, people, bun, database }) => [
      {
        name: "office",
        command: bun,
        args: ["--no-env-file", "--no-install", "app/src/server/serve.ts"],
        cwd: sdkFolder(sdks, "office"),
        env: {
          ...people,
          OFFICE_ADDRESS: url,
          OFFICE_PORT: String(port),
          OFFICE_FILES: join(data, "files"),
          OFFICE_DATABASE: database?.address,
          OFFICE_DATABASE_PASSWORD: database?.password,
        },
        health: `http://127.0.0.1:${port}/`,
      },
    ],
  },
  sites: node(
    "sites",
    "small websites with their own data",
    "APP_ORIGIN",
    ["targets/node/dist/main.js"],
    ({ url, data }) => ({ SITES_HOST: new URL(url).host, DATA_DIR: data }),
  ),
  tables: node(
    "tables",
    "records, views, forms and workflows",
    "ORIGIN",
    ["src/main.ts"],
    ({ data }) => ({ NODE_ENV: "production", DATABASE: join(data, "tables.db") }),
    { cwd: "app" },
  ),
  whiteboard: node(
    "whiteboard",
    "boards to draw on together",
    "ORIGIN",
    ["src/main.ts"],
    ({ data }) => ({ NODE_ENV: "production", DATABASE: join(data, "whiteboard.db") }),
    { cwd: "app" },
  ),
  brain: node(
    "brain",
    "what your team knows, with sources",
    "AGENT_BRAIN_ORIGIN",
    ["dist/cli.js", "serve"],
    ({ data, models }) => ({
      AGENT_BRAIN_HOME: data,
      ...small(models.anthropic, "AGENT_BRAIN_LLM"),
    }),
  ),
  memory: node(
    "memory",
    "what agents should remember about each person",
    "AGENT_MEMORY_ORIGIN",
    ["dist/cli.js", "serve"],
    ({ data, models }) => ({
      AGENT_MEMORY_HOME: data,
      ...small(models.anthropic, "AGENT_MEMORY_LLM"),
    }),
  ),
  video: node(
    "video",
    "video timelines, review and rendering",
    "ORIGIN",
    ["src/main.ts"],
    ({ data }) => ({ DATABASE: join(data, "video.sqlite") }),
  ),
  kanban: node(
    "kanban",
    "projects and tasks",
    "ORIGIN",
    ["dist/server.js"],
    ({ data }) => ({ KANBAN_MANAGED: "1", KANBAN_DB: join(data, "kanban.sqlite") }),
    { health: "/" },
  ),
  crm: node(
    "crm",
    "people, companies, deals and follow-ups",
    "CRM_ORIGIN",
    ["dist/src/server.js"],
    ({ data }) => ({ CRM_DB: join(data, "crm.sqlite") }),
    { health: "/health" },
  ),
  harness: {
    hint: "a chat with Claude, GPT or Gemini that can use the others",
    address: "ORIGIN",
    build: [["pnpm", "install", "--frozen-lockfile"]],
    behind: 4700,
    secret: "harness-master-key",
    /** The server, and the example chat in front of it, which is what people open. */
    programs({ sdks, url, port, data, people, models, kit, secret }) {
      const chat = sdkFolder(sdks, "harness", "examples/chat");
      return [
        {
          name: "harness",
          command: process.execPath,
          args: ["packages/server/src/main.ts"],
          cwd: sdkFolder(sdks, "harness"),
          env: {
            ...people,
            PORT: String(port),
            ORIGIN: url,
            HARNESS_DATA_DIR: data,
            HARNESS_MASTER_KEY: secret,
            KIT_MCP: kit,
            // It reaches only public addresses otherwise, and leaves the others out without a word.
            HARNESS_TRUSTED_HOSTS: new URL(kit).host,
            HARNESS_SHARED_ANTHROPIC_KEY: models.anthropic,
            HARNESS_SHARED_OPENAI_KEY: models.openai,
            HARNESS_SHARED_GEMINI_KEY: models.gemini,
          },
          health: `http://127.0.0.1:${port}/`,
        },
        {
          name: "harness-chat",
          command: process.execPath,
          args: [join(chat, "node_modules/vite/bin/vite.js")],
          cwd: chat,
          env: { ORIGIN: url, HARNESS_URL: `http://127.0.0.1:${port}` },
          health: `${url}/`,
        },
      ];
    },
  },
};
export const labelOf = (id: ProductId) => (id === "harness" ? "AI chat" : PRODUCTS[id].name);
export const USUAL_PORTS = { access: 8788, docParser: 5001 };
export const usualPort = (id: ProductId) => Number(new URL(PRODUCTS[id].url).port);
/** Harness is an app that uses Kit. The others are used through it. */
export const isInKit = (id: ProductId) => id !== "harness";

/** What Agent Access is told about a product at this address. */
export function projectFor(id: ProductId, url: string): ProjectInput {
  const { name, path, scopes, kind } = PRODUCTS[id];
  return {
    name,
    url,
    callback: `${url}/access/callback`,
    resource: url + path,
    scopes: [...scopes],
    kind,
    handle: id,
  };
}

/** What a product on a server of its own is told, beside its registration. */
export const settingsElsewhere = (id: ProductId, url: string, kit: string | undefined) => ({
  [products[id].address]: url,
  ...(id === "kanban" && { KANBAN_MANAGED: "1" }),
  ...(id === "harness" && kit && { KIT_MCP: kit }),
});
