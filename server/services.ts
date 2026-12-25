import { join } from "node:path";
import type { Settings } from "./access.ts";
import { docker, postgres, type Service, start } from "./processes.ts";
import {
  accessPort,
  accessUrl,
  data,
  docParserPort,
  env,
  kept,
  officeDatabasePort,
  type ProductId,
  productOf,
  root,
  sdk,
} from "./settings.ts";

export async function startAccess(): Promise<string> {
  const ownerKey = kept("owner-key");
  await start({
    name: "access",
    command: process.execPath,
    args: [sdk("access", "targets/node/dist/main.js")],
    env: {
      PORT: String(accessPort),
      APP_ORIGIN: accessUrl,
      DATA_DIR: join(data, "access"),
      OWNER_KEY: ownerKey,
      MASTER_KEY: Buffer.from(kept("access-master-key"), "hex").toString("base64"),
    },
    health: `${accessUrl}/readyz`,
  });
  return ownerKey;
}

/** The model that Brain and Memory use to sort what they are given. */
// A gateway (ANTHROPIC_URL) is for the chat only: these two know no such setting.
const smallModel = env.anthropic && !env.anthropicUrl
  ? { ANTHROPIC_API_KEY: env.anthropic, model: "anthropic/claude-haiku-5-5" }
  : undefined;

async function office(people: Settings): Promise<Service> {
  const { url, inside } = productOf("office");
  const password = env.officePassword ?? kept("office-password");
  if (!env.officeDatabase)
    await postgres(`agent-kit-demo-db-${officeDatabasePort}`, officeDatabasePort, password);
  return {
    name: "office",
    // Not the launcher in `.bin`: that one takes the signal to stop, and leaves Bun running.
    command: join(root, "node_modules/bun/bin/bun.exe"),
    args: ["--no-env-file", "--no-install", "app/src/server/serve.ts"],
    cwd: sdk("office"),
    env: {
      ...people,
      OFFICE_ADDRESS: url,
      OFFICE_PORT: String(inside),
      OFFICE_FILES: join(data, "office/files"),
      OFFICE_DATABASE:
        env.officeDatabase ?? `postgres://office_owner@localhost:${officeDatabasePort}/office`,
      OFFICE_DATABASE_PASSWORD: password,
    },
    health: `http://127.0.0.1:${inside}/`,
  };
}

const others: Record<Exclude<ProductId, "office">, (people: Settings) => Service> = {
  sites: (people) => {
    const { url, inside } = productOf("sites");
    return {
      name: "sites",
      command: process.execPath,
      args: [sdk("sites", "targets/node/dist/main.js")],
      env: {
        ...people,
        PORT: String(inside),
        APP_ORIGIN: url,
        SITES_HOST: new URL(url).host,
        DATA_DIR: join(data, "sites"),
      },
      health: `http://127.0.0.1:${inside}/healthz`,
    };
  },
  tables: (people) => standalone("tables", people),
  whiteboard: (people) => standalone("whiteboard", people),
  brain: (people) => {
    const { url, inside } = productOf("brain");
    return {
      name: "brain",
      command: process.execPath,
      args: [sdk("brain", "dist/cli.js"), "serve"],
      env: {
        ...people,
        PORT: String(inside),
        AGENT_BRAIN_HOME: join(data, "brain"),
        AGENT_BRAIN_ORIGIN: url,
        ANTHROPIC_API_KEY: smallModel?.ANTHROPIC_API_KEY,
        AGENT_BRAIN_LLM: smallModel?.model,
      },
      health: `http://127.0.0.1:${inside}/healthz`,
    };
  },
  memory: (people) => {
    const { url, inside } = productOf("memory");
    return {
      name: "memory",
      command: process.execPath,
      args: [sdk("memory", "dist/cli.js"), "serve"],
      env: {
        ...people,
        PORT: String(inside),
        AGENT_MEMORY_HOME: join(data, "memory"),
        AGENT_MEMORY_ORIGIN: url,
        ANTHROPIC_API_KEY: smallModel?.ANTHROPIC_API_KEY,
        AGENT_MEMORY_LLM: smallModel?.model,
      },
      health: `http://127.0.0.1:${inside}/healthz`,
    };
  },
};

/** Tables and Whiteboard are started in the same way. */
function standalone(id: "tables" | "whiteboard", people: Settings): Service {
  const { url, inside } = productOf(id);
  return {
    name: id,
    command: process.execPath,
    args: ["src/main.ts"],
    cwd: sdk(id, "app"),
    env: {
      ...people,
      NODE_ENV: "production",
      PORT: String(inside),
      ORIGIN: url,
      DATABASE: join(data, id, `${id}.db`),
    },
    health: `http://127.0.0.1:${inside}/healthz`,
  };
}

export const startProduct = async (id: ProductId, people: Settings) =>
  start(id === "office" ? await office(people) : others[id](people));

/** Where files are read. One that runs already is used as it is. */
export const docParser = {
  url: env.docParserUrl ?? `http://localhost:${docParserPort}`,
  key: env.docParserUrl ? env.docParserKey : kept("doc-parser-key"),
};

/** Its own compose file, as its README says. It can take minutes, so nothing waits for it. */
export function startDocParser(): string | null {
  if (env.docParserUrl) return null;
  const settings = {
    DOC_PARSER_KEY: docParser.key ?? "",
    PORT: String(docParserPort),
  };
  const { ok, output } = docker(
    settings,
    ...["compose", "--project-name", "agent-kit-demo-parser"],
    ...["--file", sdk("doc-parser", "compose.yaml"), "up", "--detach"],
  );
  return ok ? null : output.split("\n").at(-1) ?? "Docker is not running.";
}
