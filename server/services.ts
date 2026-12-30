/** The products of the kit, on the ports of this demo and with a proxy in front of each. */
import { mkdirSync } from "node:fs";
import type { Prepared } from "./access.ts";
import { products, kitOrigin } from "./settings.ts";
import { managedPlan, gatewayService, prepareCRM } from "../kit/src/managed.ts";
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

export async function startAccess(
  policy: Record<string, string> = {},
): Promise<string> {
  const ownerKey = kept("owner-key");
  const access = kit.accessService(
    { sdks, url: accessUrl, port: accessPort, data: join(data, "access") },
    { ownerKey, masterKey: kept("access-master-key") },
  );
  await runner.start({ ...access, env: { ...access.env, ...policy } });
  return ownerKey;
}

export async function activate(prepared: Prepared) {
  const plan = managedPlan(
    kitOrigin,
    prepared.organization,
    products,
    (id) => (id === "harness" ? undefined : prepared.projects[id]),
    kept("references"),
  );
  await runner.stop("access");
  await startAccess(plan.access);
  await runner.start(gatewayService(sdks, plan));
}

export async function startProduct(
  id: ProductId,
  people: Settings,
  { organization, demoOwner }: Prepared,
): Promise<void> {
  mkdirSync(join(data, id), { recursive: true, mode: 0o700 });
  if (id === "crm")
    prepareCRM(sdks, join(data, id), people, organization, demoOwner);
  const { url, inside } = productOf(id);
  const running: kit.Running = {
    ...{ organization, sdks, url, port: inside, data: join(data, id), people },
    // A gateway (ANTHROPIC_URL) is for the chat only: Brain and Memory know no such setting.
    models: { anthropic: env.anthropicUrl ? undefined : env.anthropic },
  };
  if (id !== "office") return runner.start(kit.services[id](running));
  const password = env.officePassword ?? kept("office-password");
  const port = officeDatabasePort;
  if (!env.officeDatabase)
    await runner.postgres({
      name: `agent-kit-demo-db-${port}`,
      port,
      password,
    });
  const database =
    env.officeDatabase ?? `postgres://office_owner@localhost:${port}/office`;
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
        ...{
          project: "agent-kit-demo-parser",
          port: docParserPort,
          key: docParser.key ?? "",
        },
      });
