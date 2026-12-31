import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { Effect } from "effect";
import { settingsFile } from "../kit/src/chosen.ts";
import { connect } from "../kit/src/connect.ts";
import type { ProductId } from "../kit/src/folders.ts";
import type { Kit } from "../kit/src/kit.ts";
import { asked, Operator } from "../kit/src/operator.ts";
import { Store } from "../kit/src/store.ts";
import { pretendAccess } from "./access.ts";
import { promised } from "./promised.ts";

const gateway = "http://localhost:4600";
async function start(t: TestContext, more?: { isOld: boolean }) {
  const access = await pretendAccess(more);
  const folder = mkdtempSync(join(tmpdir(), "setup-"));
  t.after(() => {
    access.close();
    rmSync(folder, { recursive: true });
  });
  const kitWith = (...ids: ProductId[]): Kit => ({
    ...{ organization: "Acme", runs: "here", access: access.operator.address },
    products: Object.fromEntries(ids.map((id, at) => [id, `http://localhost:${4500 + at}`])),
  });
  const set = (kit: Kit, replacesSecrets = true) =>
    promised(
      connect(folder, kit, { replacesSecrets, gateway }).pipe(
        Effect.provideService(Operator, asked(access.operator)),
        Effect.provide(Store.at(join(folder, ".agent-kit"))),
      ),
    );
  return {
    ...{ access, folder, kitWith, set },
    organization: () => access.operator.call("server", {}).then((it) => it.organizations[0]?.id),
  };
}

test("Kit is the gateway, and each product is told by its handle and kind", async (t) => {
  const { access, set, kitWith } = await start(t);
  await set(kitWith("tables", "memory", "harness"));
  assert.deepEqual(access.projects(), [
    { id: "app_gateway", kind: "gateway", handle: undefined },
    { id: "app_tables", kind: "work", handle: "tables" },
    { id: "app_memory", kind: "personal", handle: "memory" },
    { id: "app_harness", kind: "work", handle: "harness" },
  ]);
  // The chat uses Kit. Publishing is for an admin to allow.
  assert.deepEqual(access.permits(), ["app_memory read,write", "app_tables read,write"]);
});

test("a product that is removed loses its permit, and gets it again when it is added", async (t) => {
  const { access, set, kitWith } = await start(t);
  await set(kitWith("tables", "crm"));
  await set(kitWith("crm"));
  assert.deepEqual(access.permits(), ["app_crm read,write"]);
  await set(kitWith("tables", "crm"));
  assert.deepEqual(access.permits(), ["app_crm read,write", "app_tables read,write"]);
});

test("what an admin changed on the page Products stays through a new start", async (t) => {
  const { access, set, kitWith, organization } = await start(t);
  await set(kitWith("tables", "crm", "office"));
  const principal = `organization:${await organization()}` as const;
  const permit = (project: string, scopes: ("read" | "write")[]) =>
    access.operator.call("permit", { project, principal, scopes });
  await permit("app_tables", []);
  await permit("app_crm", ["read"]);
  await set(kitWith("tables", "crm", "office", "video"));
  assert.deepEqual(access.permits(), [
    "app_crm read",
    "app_office read,write",
    "app_video read,write",
  ]);
});

test("an Agent Access from before 0.3 is refused before anything changes", async (t) => {
  const { access, set, kitWith } = await start(t, { isOld: true });
  await assert.rejects(set(kitWith("tables")), /older than 0\.3.*KIT_POLICY/);
  assert.deepEqual(access.projects(), []);
});

test("a lost secret is replaced only when that is allowed", async (t) => {
  const { access, folder, set, kitWith } = await start(t);
  const kit = kitWith("tables");
  await set(kit);
  rmSync(settingsFile(folder, kit, "tables"));
  const { skipped } = await set(kit, false);
  assert.deepEqual(skipped, ["tables"]);
  // What it may be used for is as before.
  assert.deepEqual(access.permits(), ["app_tables read,write"]);
  const { replaced } = await set(kit);
  assert.deepEqual([...replaced], ["tables"]);
});
