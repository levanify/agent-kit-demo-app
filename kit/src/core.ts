/** What every setup has beside the products: Agent Access, and Kit in front of them. */
import { KIT_GATEWAY, type Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { Redacted } from "effect";
import { sdkFolder } from "./folders.ts";
import type { Program } from "./program.ts";

export const accessProgram = (
  { sdks, url, data }: { sdks: string; url: string; data: string },
  keys: { ownerKey: Redacted.Redacted; masterKey: Redacted.Redacted },
): Program => ({
  name: "access",
  command: process.execPath,
  args: [sdkFolder(sdks, "access", "targets/node/dist/main.js")],
  env: {
    PORT: new URL(url).port,
    APP_ORIGIN: url,
    DATA_DIR: data,
    OWNER_KEY: keys.ownerKey,
    MASTER_KEY: Redacted.make(
      Buffer.from(Redacted.value(keys.masterKey), "hex").toString("base64"),
    ),
  },
  // Agent Access 0.3.0 prints it on every computer that people reach as localhost, also when it did not make it.
  hidden: keys.ownerKey,
  health: `${url}/readyz`,
});

export const kitResource = (origin: string) => origin + KIT_GATEWAY.path;
export const gatewayProject = (origin: string): ProjectInput => ({
  name: KIT_GATEWAY.name,
  url: origin,
  callback: `${origin}/access/callback`,
  resource: kitResource(origin),
  scopes: [...KIT_GATEWAY.scopes],
  kind: KIT_GATEWAY.kind,
});

/** Kit is told nothing about products. It asks Agent Access for each call. */
export const gatewaySettings = (
  origin: string,
  people: Settings,
  referenceKeys: Redacted.Redacted,
) => ({
  ...people,
  KIT_ORIGIN: origin,
  KIT_REFERENCE_KEYS: Redacted.value(referenceKeys),
});
export const gatewayProgram = (
  sdks: string,
  settings: ReturnType<typeof gatewaySettings>,
): Program => ({
  name: "kit",
  command: process.execPath,
  args: [sdkFolder(sdks, "kit", "src/main.ts")],
  env: { ...settings, PORT: new URL(settings.KIT_ORIGIN).port },
  health: `${settings.KIT_ORIGIN}/healthz`,
});
