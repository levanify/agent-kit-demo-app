/** Each product of Agent Kit: what it is for, what Agent Access has to know, and how it starts. */
import { spawn } from "node:child_process";
import { join } from "node:path";
import type { ProjectInput } from "@agent-access/client";
import { PRODUCTS, type ProductId, type Settings } from "@agent-access/cli";
import { sdkFolder } from "./folders.ts";
import type { Service } from "./processes.ts";

export type { ProductId };
export const productIds = Object.keys(PRODUCTS) as ProductId[];

export const HINTS: Record<ProductId, string> = {
  video: "video timelines, review and rendering",
  kanban: "projects and tasks",
  crm: "people, companies, deals and follow-ups",
  tables: "records, views, forms and workflows",
  office: "spreadsheets, documents and slides. Needs Docker",
  whiteboard: "boards to draw on together",
  sites: "small websites with their own data",
  brain: "what your team knows, with sources",
  memory: "what agents should remember about each person",
  harness: "a chat with Claude, GPT or Gemini that can use the others",
};

/** The setting in which each is told its own address. */
export const ADDRESS_SETTING: Record<ProductId, string> = {
  video: "ORIGIN",
  kanban: "ORIGIN",
  crm: "CRM_ORIGIN",
  tables: "ORIGIN",
  office: "OFFICE_ADDRESS",
  whiteboard: "ORIGIN",
  sites: "APP_ORIGIN",
  brain: "AGENT_BRAIN_ORIGIN",
  memory: "AGENT_MEMORY_ORIGIN",
  harness: "ORIGIN",
};

/** What Agent Access is told about a product at this address. */
export function projectFor(id: ProductId, url: string): ProjectInput {
  const { name, path, scopes } = PRODUCTS[id];
  return {
    ...{
      name,
      url,
      callback: `${url}/access/callback`,
      resource: `${url}${path}`,
    },
    scopes: [...scopes],
  };
}

export interface Models {
  anthropic?: string | undefined;
  openai?: string | undefined;
  gemini?: string | undefined;
}
export interface Place {
  /** Where the SDKs are. */
  sdks: string;
  /** The address people open. */
  url: string;
  /** Where the server itself listens. Another one than in `url` when something stands in front. */
  port: number;
  /** A folder of its own. */
  data: string;
}
export interface Running extends Place {
  people: Settings;
  models: Models;
  organization?: string;
}

export const accessService = (
  { sdks, url, port, data }: Place,
  keys: { ownerKey: string; masterKey: string },
): Service => ({
  name: "access",
  command: process.execPath,
  args: [sdkFolder(sdks, "access", "targets/node/dist/main.js")],
  env: {
    ...{
      PORT: String(port),
      APP_ORIGIN: url,
      DATA_DIR: data,
      OWNER_KEY: keys.ownerKey,
    },
    MASTER_KEY: Buffer.from(keys.masterKey, "hex").toString("base64"),
  },
  health: `${url}/readyz`,
});

/** Brain and Memory use a small model to sort what they are given. */
const small = (key: string | undefined, setting: string) =>
  key
    ? { ANTHROPIC_API_KEY: key, [setting]: "anthropic/claude-haiku-5-5" }
    : {};

export const services: Record<
  Exclude<ProductId, "office" | "harness">,
  (at: Running) => Service
> = {
  video: ({ sdks, url, port, data, people }) => ({
    name: "video",
    command: process.execPath,
    args: [sdkFolder(sdks, "video", "src/main.ts")],
    env: {
      ...people,
      PORT: String(port),
      ORIGIN: url,
      DATABASE: join(data, "video.sqlite"),
    },
    health: `http://127.0.0.1:${port}/healthz`,
  }),
  kanban: ({ sdks, url, port, data, people }) => ({
    name: "kanban",
    command: process.execPath,
    args: [sdkFolder(sdks, "kanban", "dist/server.js")],
    env: {
      ...people,
      PORT: String(port),
      ORIGIN: url,
      KANBAN_MANAGED: "1",
      KANBAN_DB: join(data, "kanban.sqlite"),
    },
    health: `http://127.0.0.1:${port}/`,
  }),
  crm: ({ sdks, url, port, data, people, organization }) => ({
    name: "crm",
    command: process.execPath,
    args: [sdkFolder(sdks, "crm", "dist/src/server.js")],
    env: {
      ...people,
      PORT: String(port),
      CRM_ORIGIN: url,
      CRM_ACCESS_ORGANIZATION: organization,
      CRM_DB: join(data, "crm.sqlite"),
    },
    health: `http://127.0.0.1:${port}/health`,
  }),
  sites: ({ sdks, url, port, data, people }) => ({
    name: "sites",
    command: process.execPath,
    args: [sdkFolder(sdks, "sites", "targets/node/dist/main.js")],
    env: {
      ...people,
      ...{
        PORT: String(port),
        APP_ORIGIN: url,
        SITES_HOST: new URL(url).host,
        DATA_DIR: data,
      },
    },
    health: `http://127.0.0.1:${port}/healthz`,
  }),
  tables: (at) => standalone("tables", at),
  whiteboard: (at) => standalone("whiteboard", at),
  brain: ({ sdks, url, port, data, people, models }) => ({
    name: "brain",
    command: process.execPath,
    args: [sdkFolder(sdks, "brain", "dist/cli.js"), "serve"],
    env: {
      ...people,
      ...{
        PORT: String(port),
        AGENT_BRAIN_HOME: data,
        AGENT_BRAIN_ORIGIN: url,
      },
      ...small(models.anthropic, "AGENT_BRAIN_LLM"),
    },
    health: `http://127.0.0.1:${port}/healthz`,
  }),
  memory: ({ sdks, url, port, data, people, models }) => ({
    name: "memory",
    command: process.execPath,
    args: [sdkFolder(sdks, "memory", "dist/cli.js"), "serve"],
    env: {
      ...people,
      ...{
        PORT: String(port),
        AGENT_MEMORY_HOME: data,
        AGENT_MEMORY_ORIGIN: url,
      },
      ...small(models.anthropic, "AGENT_MEMORY_LLM"),
    },
    health: `http://127.0.0.1:${port}/healthz`,
  }),
};
/** Tables and Whiteboard are started in the same way. */
const standalone = (
  id: "tables" | "whiteboard",
  { sdks, url, port, data, people }: Running,
): Service => ({
  name: id,
  command: process.execPath,
  args: ["src/main.ts"],
  cwd: sdkFolder(sdks, id, "app"),
  env: {
    ...people,
    ...{ NODE_ENV: "production", PORT: String(port), ORIGIN: url },
    DATABASE: join(data, `${id}.db`),
  },
  health: `http://127.0.0.1:${port}/healthz`,
});

export const officeService = (
  { sdks, url, port, data, people }: Running,
  {
    bun,
    database,
    password,
  }: { bun: string; database: string; password: string },
): Service => ({
  name: "office",
  command: bun,
  args: ["--no-env-file", "--no-install", "app/src/server/serve.ts"],
  cwd: sdkFolder(sdks, "office"),
  env: {
    ...people,
    ...{
      OFFICE_ADDRESS: url,
      OFFICE_PORT: String(port),
      OFFICE_FILES: join(data, "files"),
    },
    ...{ OFFICE_DATABASE: database, OFFICE_DATABASE_PASSWORD: password },
  },
  health: `http://127.0.0.1:${port}/`,
});

/** The server, and the example chat in front of it, which is what people open. */
export function harnessServices(
  { sdks, url, port, data, people, models }: Running,
  {
    masterKey,
    trusted,
    kit,
  }: { masterKey: string; trusted: readonly string[]; kit?: string },
): [Service, Service] {
  const chat = sdkFolder(sdks, "harness", "examples/chat");
  return [
    {
      name: "harness",
      command: process.execPath,
      args: ["packages/server/src/main.ts"],
      cwd: sdkFolder(sdks, "harness"),
      env: {
        ...people,
        ...{ PORT: String(port), ORIGIN: url, HARNESS_DATA_DIR: data },
        HARNESS_MASTER_KEY: masterKey,
        KIT_MCP: kit,
        // It reaches only public addresses otherwise, and leaves the others out without a word.
        HARNESS_TRUSTED_HOSTS: trusted.join(","),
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
}

/** Its own compose file, as its README says. The first time it downloads several gigabytes. */
export function startDocParser(
  sdks: string,
  { project, port, key }: { project: string; port: number; key: string },
): Promise<string | null> {
  return new Promise((done) => {
    let said = "";
    const child = spawn(
      "docker",
      [
        ...["compose", "--project-name", project],
        ...[
          "--file",
          sdkFolder(sdks, "doc-parser", "compose.yaml"),
          "up",
          "--detach",
        ],
      ],
      { env: { ...process.env, DOC_PARSER_KEY: key, PORT: String(port) } },
    );
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (text) => {
        said += text;
      });
    // A download that is still running would otherwise start it after everything else has stopped.
    process.once("exit", () => child.kill());
    child.once("error", () => done("Docker is not installed."));
    child.once("exit", (code) =>
      done(
        code === 0
          ? null
          : (said.trim().split("\n").at(-1) ?? "Docker is not running."),
      ),
    );
  });
}
