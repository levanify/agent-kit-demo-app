import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  readEnv,
  writeEnv,
  KIT_GATEWAY,
  PRODUCTS,
  type ProductId,
  type Settings,
} from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import type { Service } from "./processes.ts";
import { sdkFolder } from "./folders.ts";

export const gatewayProject = (origin: string): ProjectInput => ({
  name: KIT_GATEWAY.name,
  url: origin,
  callback: origin + "/access/callback",
  resource: origin + KIT_GATEWAY.path,
  scopes: [...KIT_GATEWAY.scopes],
});

export function managedPlan(
  origin: string,
  organization: string,
  items: readonly { id: ProductId; url: string }[],
  get: (id: ProductId | "kit") => Settings | undefined | null,
  referenceKey: string,
) {
  const valid = (address: string) => {
    if (!URL.canParse(address)) return false;
    const url = new URL(address);
    return (
      url.origin === address &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    );
  };
  const gateway = get("kit");
  if (
    !organization ||
    !valid(origin) ||
    !gateway?.AGENT_ACCESS_SECRET ||
    !gateway.AGENT_ACCESS_ID ||
    !valid(gateway.AGENT_ACCESS_URL) ||
    !/^[a-f0-9]{64}$/i.test(referenceKey)
  )
    throw Error(
      "Kit needs a registered gateway, organization and reference key",
    );
  const targets: Record<string, string> = {};
  const personal: string[] = [];
  const grants = [];
  const enabled = new Set<ProductId>();
  const ids = new Set([gateway.AGENT_ACCESS_ID]);
  const urls = new Set([origin]);
  for (const { id, url } of items) {
    if (id === "harness") continue;
    if (enabled.has(id)) throw Error("Duplicate product " + id);
    enabled.add(id);
    const value = get(id);
    if (
      !value?.AGENT_ACCESS_SECRET ||
      !value.AGENT_ACCESS_ID ||
      value.AGENT_ACCESS_URL !== gateway.AGENT_ACCESS_URL ||
      ids.has(value.AGENT_ACCESS_ID) ||
      urls.has(url) ||
      !valid(url)
    )
      throw Error("Check the registration and address of " + id);
    ids.add(value.AGENT_ACCESS_ID);
    urls.add(url);
    targets[id.toUpperCase() + "_MCP"] = url + PRODUCTS[id].path;
    if (id === "memory") personal.push(value.AGENT_ACCESS_ID);
    grants.push({
      target: value.AGENT_ACCESS_ID,
      principals: ["organization:" + organization],
      scopes: ["read", "write"],
    });
  }
  if (!grants.length) throw Error("Select a product before starting Kit");
  return {
    access: {
      KIT_POLICY: JSON.stringify({
        gateway: gateway.AGENT_ACCESS_ID,
        personal,
        grants,
      }),
    },
    env: {
      ...gateway,
      ...targets,
      KIT_ORIGIN: origin,
      KIT_REFERENCE_KEYS: referenceKey,
    },
    resource: origin + KIT_GATEWAY.path,
  };
}

export function writeManagedSettings(
  file: string,
  policy: string,
  plan: ReturnType<typeof managedPlan>,
) {
  const previous = readEnv(file);
  const cleared: Record<string, string> = {};
  for (const id of Object.keys(PRODUCTS)) {
    const key = id.toUpperCase() + "_MCP";
    if (previous[key] && !Object.hasOwn(plan.env, key)) cleared[key] = "";
  }
  writeEnv(file, { ...cleared, ...plan.env });
  const json = plan.access.KIT_POLICY.replaceAll("'", "\\u0027");
  writeEnv(policy, { KIT_POLICY: "'" + json + "'" });
}

export function gatewayService(
  sdks: string,
  plan: ReturnType<typeof managedPlan>,
): Service {
  const { env } = plan;
  return {
    name: "kit",
    command: process.execPath,
    args: [sdkFolder(sdks, "kit", "src/main.ts")],
    env: { ...env, PORT: new URL(env.KIT_ORIGIN).port },
    health: env.KIT_ORIGIN + "/healthz",
  };
}

/** Only a new empty workspace can be bound without review. No automatic local credentials. */
export function prepareCRM(
  sdks: string,
  folder: string,
  settings: Settings,
  organization: string,
  syntheticOwner?: string,
) {
  const db = join(folder, "crm.sqlite");
  if (existsSync(db)) return;
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const member = (...args: string[]) =>
    execFileSync(
      process.execPath,
      [sdkFolder(sdks, "crm", "dist/src/member.js"), ...args],
      {
        env: { ...settings, CRM_DB: db, CRM_ACCESS_ORGANIZATION: organization },
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
      },
    );
  if (syntheticOwner) member("provision", syntheticOwner, "Demo operator");
  else member("bind");
}
