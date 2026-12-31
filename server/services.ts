/** The products of the kit, on the ports of this demo and with a proxy in front of each. */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Settings } from "@agent-access/cli";
import { backUp } from "../kit/src/backup.ts";
import { accessService, gatewayService, gatewaySettings } from "../kit/src/core.ts";
import * as parser from "../kit/src/doc-parser.ts";
import { createRunner } from "../kit/src/processes.ts";
import { products } from "../kit/src/products.ts";
import {
  accessUrl,
  data,
  docParserPort,
  docParserProject,
  env,
  kept,
  kitOrigin,
  kitResource,
  officeDatabasePort,
  type ProductId,
  productOf,
  root,
  sdks,
  store,
} from "./settings.ts";

const newRunner = () => createRunner(join(data, "logs"));
const core = { access: newRunner(), kit: newRunner() };
const runners = new Set([core.kit]);
/** Agent Access last, because the others tell it what agents did. */
export async function stopAll(): Promise<void> {
  await Promise.all([...runners].map((runner) => runner.stop()));
  await core.access.stop();
}

/** Where the data of the version before is, if this is the first start of a new one. */
let backup: string | undefined;
/** Returns the owner key. */
export async function startAccess(): Promise<string> {
  const ownerKey = kept("owner-key");
  const folders = ["access", "harness", "story", "prepared.json", ...Object.keys(products)];
  backup = backUp(store, folders);
  if (backup) console.log(`This is a new version. A copy of your data from before is in ${backup}`);
  await core.access.start(
    accessService(
      { sdks, url: accessUrl, data: join(data, "access") },
      { ownerKey, masterKey: kept("access-master-key") },
    ),
  );
  return ownerKey;
}
export const startKit = (people: Settings) =>
  core.kit.start(gatewayService(sdks, gatewaySettings(kitOrigin, people, kept("references"))));

export async function startProduct(id: ProductId, people: Settings): Promise<void> {
  const { url, inside } = productOf(id);
  const folder = join(data, id);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const runner = newRunner();
  runners.add(runner);
  await products[id].start({
    ...{ runner, sdks, url, port: inside, data: folder, people, kit: kitResource, secret: kept },
    // A gateway (ANTHROPIC_URL) is for the chat only: Brain and Memory know no such setting.
    models: { anthropic: env.anthropicUrl ? undefined : env.anthropic },
    bun: join(root, "node_modules/bun/bin/bun.exe"),
    async postgres() {
      const password = env.officePassword ?? kept("office-password");
      if (env.officeDatabase) return { address: env.officeDatabase, password };
      const port = officeDatabasePort;
      await runner.postgres({
        ...{ name: `agent-kit-demo-db-${port}`, port, password },
        copyTo: backup && join(backup, "office.sql"),
      });
      return { address: `postgres://office_owner@localhost:${port}/office`, password };
    },
  });
}

/** It can take minutes, so nothing waits for it. Says what went wrong. */
export const startDocParser = async (): Promise<string | null> =>
  env.docParserUrl
    ? null
    : parser.startDocParser(sdks, {
        project: docParserProject,
        port: docParserPort,
        key: kept("doc-parser-key"),
      });
