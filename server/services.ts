/** The products of the kit, on the ports of this demo and with a proxy in front of each. */
import { join } from "node:path";
import type { Settings } from "@agent-access/cli";
import { createRunner } from "../kit/src/processes.ts";
import * as kit from "../kit/src/products.ts";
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
  sdks,
} from "./settings.ts";

const runner = createRunner(join(data, "logs"));
export const { stopAll } = runner;

export async function startAccess(): Promise<string> {
  const ownerKey = kept("owner-key");
  await runner.start(
    kit.accessService(
      { sdks, url: accessUrl, port: accessPort, data: join(data, "access") },
      { ownerKey, masterKey: kept("access-master-key") },
    ),
  );
  return ownerKey;
}

export async function startProduct(id: ProductId, people: Settings): Promise<void> {
  const { url, inside } = productOf(id);
  const running: kit.Running = {
    ...{ sdks, url, port: inside, data: join(data, id), people },
    // A gateway (ANTHROPIC_URL) is for the chat only: Brain and Memory know no such setting.
    models: { anthropic: env.anthropicUrl ? undefined : env.anthropic },
  };
  if (id !== "office") return runner.start(kit.services[id](running));
  const password = env.officePassword ?? kept("office-password");
  const port = officeDatabasePort;
  if (!env.officeDatabase)
    await runner.postgres({ name: `agent-kit-demo-db-${port}`, port, password });
  const database = env.officeDatabase ?? `postgres://office_owner@localhost:${port}/office`;
  const bun = join(root, "node_modules/bun/bin/bun.exe");
  return runner.start(kit.officeService(running, { bun, database, password }));
}

/** Where files are read. One that runs already is used as it is. */
export const docParser = {
  url: env.docParserUrl ?? `http://localhost:${docParserPort}`,
  key: env.docParserUrl ? env.docParserKey : kept("doc-parser-key"),
};
/** It can take minutes, so nothing waits for it. Says what went wrong. */
export const startDocParser = async (): Promise<string | null> =>
  env.docParserUrl
    ? null
    : kit.startDocParser(sdks, {
        ...{ project: "agent-kit-demo-parser", port: docParserPort, key: docParser.key ?? "" },
      });
