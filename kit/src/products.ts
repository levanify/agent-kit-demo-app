/**
 * The one list of products. `PRODUCTS` of Agent Access has their names, ports and scopes. This adds what
 * each is for, and how it is built and started.
 */
import { join } from "node:path";
import { PRODUCTS, type ProductId, type Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { sdkFolder } from "./folders.ts";
import type { Runner, Service } from "./processes.ts";

export type { ProductId };
export interface Models {
  anthropic?: string | undefined;
  openai?: string | undefined;
  gemini?: string | undefined;
}
export interface Running {
  runner: Runner;
  /** Where the SDKs are. */
  sdks: string;
  /** The address people open. */
  url: string;
  /** Where the server itself listens. Another one than in `url` when something stands in front. */
  port: number;
  /** A folder of its own. */
  data: string;
  people: Settings;
  models: Models;
  /** The MCP address of Kit. */
  kit: string;
  bun: string;
  /** A secret made once and kept. */
  secret(name: string): string;
  /** A Postgres of its own. */
  postgres(): Promise<{ address: string; password: string }>;
}
export type Step = readonly [command: string, ...args: string[]];
export interface Product {
  /** What it is for, in a few words. */
  hint: string;
  /** The setting in which it is told its own address. */
  address: string;
  /** From a fresh checkout to something that starts. */
  build: readonly Step[];
  start(at: Running): Promise<void>;
  /** It listens here, or on the next free port, because its page is served from in front of it. */
  behind?: number;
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
  more: (at: Running) => Record<string, string>,
  { cwd = "", health = "/healthz" } = {},
): Product {
  return {
    hint,
    address,
    build: pnpm,
    start: (at) =>
      at.runner.start({
        name: id,
        command: process.execPath,
        args: [...args],
        cwd: sdkFolder(at.sdks, id, cwd),
        env: { ...at.people, PORT: String(at.port), [address]: at.url, ...more(at) },
        health: `http://127.0.0.1:${at.port}${health}`,
      }),
  };
}
/** Brain and Memory use a small model to sort what they are given. */
const small = (key: string | undefined, setting: string): Record<string, string> =>
  key ? { ANTHROPIC_API_KEY: key, [setting]: "anthropic/claude-haiku-5-5" } : {};

/** In the order in which people see them. The demo counts its ports in this order too, so add at the end. */
export const products: Record<ProductId, Product> = {
  office: {
    hint: "spreadsheets, documents and slides. Needs Docker",
    address: "OFFICE_ADDRESS",
    build: [
      ["bun", "install", "--frozen-lockfile"],
      ["bun", "--bun", "run", "--filter", "@office/app", "build"],
    ],
    async start({ runner, sdks, url, port, data, people, bun, postgres }) {
      const database = await postgres();
      await runner.start({
        name: "office",
        command: bun,
        args: ["--no-env-file", "--no-install", "app/src/server/serve.ts"],
        cwd: sdkFolder(sdks, "office"),
        env: {
          ...people,
          OFFICE_ADDRESS: url,
          OFFICE_PORT: String(port),
          OFFICE_FILES: join(data, "files"),
          OFFICE_DATABASE: database.address,
          OFFICE_DATABASE_PASSWORD: database.password,
        },
        health: `http://127.0.0.1:${port}/`,
      });
    },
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
    /** The server, and the example chat in front of it, which is what people open. */
    async start({ runner, sdks, url, port, data, people, models, kit, secret }) {
      const server: Service = {
        name: "harness",
        command: process.execPath,
        args: ["packages/server/src/main.ts"],
        cwd: sdkFolder(sdks, "harness"),
        env: {
          ...people,
          PORT: String(port),
          ORIGIN: url,
          HARNESS_DATA_DIR: data,
          HARNESS_MASTER_KEY: secret("harness-master-key"),
          KIT_MCP: kit,
          // It reaches only public addresses otherwise, and leaves the others out without a word.
          HARNESS_TRUSTED_HOSTS: new URL(kit).host,
          HARNESS_SHARED_ANTHROPIC_KEY: models.anthropic,
          HARNESS_SHARED_OPENAI_KEY: models.openai,
          HARNESS_SHARED_GEMINI_KEY: models.gemini,
        },
        health: `http://127.0.0.1:${port}/`,
      };
      const chat = sdkFolder(sdks, "harness", "examples/chat");
      await runner.start(server);
      await runner.start({
        name: "harness-chat",
        command: process.execPath,
        args: [join(chat, "node_modules/vite/bin/vite.js")],
        cwd: chat,
        env: { ORIGIN: url, HARNESS_URL: `http://127.0.0.1:${port}` },
        health: `${url}/`,
      });
    },
  },
};
export const productIds = Object.keys(products) as ProductId[];
export const isProduct = (text: string): text is ProductId => Object.hasOwn(products, text);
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
