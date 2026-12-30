import test from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS, type ProductId } from "@agent-access/cli";
import { gatewayProject, managedPlan } from "../kit/src/managed.ts";

const origin = "https://kit.example.test";
const settings = (id: string) => ({
  AGENT_ACCESS_ID: "app_" + id,
  AGENT_ACCESS_URL: "https://access.example.test",
  AGENT_ACCESS_SECRET: "secret_" + id,
});
const item = (id: ProductId) => ({ id, url: PRODUCTS[id].url });
const key = "71".repeat(32);
test("Every product selection gets one gateway and exactly its own grants", () => {
  const ids = Object.keys(PRODUCTS).filter(
    (id) => id !== "harness",
  ) as ProductId[];
  assert.equal(ids.length, 9);
  for (let mask = 1; mask < 2 ** ids.length; mask++) {
    const selected = ids.filter((_, i) => mask & (1 << i));
    const plan = managedPlan(
      origin,
      "org_a",
      selected.map(item).concat(item("harness")),
      settings,
      key,
    );
    const { grants, personal, gateway } = JSON.parse(plan.access.KIT_POLICY);
    assert.equal(plan.resource, gatewayProject(origin).resource);
    assert.equal(gateway, settings("kit").AGENT_ACCESS_ID);
    assert.deepEqual(
      personal,
      selected.includes("memory") ? ["app_memory"] : [],
    );
    assert.deepEqual(
      grants,
      selected.map((id) => ({
        target: "app_" + id,
        principals: ["organization:org_a"],
        scopes: ["read", "write"],
      })),
    );
    const env: Record<string, string> = plan.env;
    for (const id of ids) {
      const path = id === "crm" ? "/kit/mcp" : "/mcp";
      assert.equal(
        env[id.toUpperCase() + "_MCP"],
        selected.includes(id) ? PRODUCTS[id].url + path : undefined,
      );
      assert(!JSON.stringify(plan).includes("secret_" + id));
    }
  }
});
test("The launcher refuses duplicate targets, wrong issuers, exposed HTTP and incomplete settings", () => {
  const table = item("tables");
  for (const list of [
    [],
    [item("harness")],
    [table, table],
    [{ ...table, url: origin }],
    [{ ...table, url: "http://example.org" }],
  ])
    assert.throws(() => managedPlan(origin, "org_a", list, settings, key));
  for (const patch of [
    { AGENT_ACCESS_ID: "app_kit" },
    { AGENT_ACCESS_URL: "https://elsewhere.test" },
    { AGENT_ACCESS_SECRET: "" },
  ]) {
    assert.throws(() =>
      managedPlan(
        origin,
        "org_a",
        [table],
        (id) => (id === "kit" ? settings(id) : { ...settings(id), ...patch }),
        key,
      ),
    );
  }
  assert.throws(() =>
    managedPlan(origin, "org_a", [table], settings, "missing"),
  );
});

import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { parseEnv } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeEnv } from "@agent-access/cli";
import { selected, setupIds } from "../kit/src/selection.ts";
import { writeManagedSettings } from "../kit/src/managed.ts";

test("setup and startup select the same products before fetching any code", () => {
  assert.deepEqual(setupIds("tables"), [
    "access",
    "harness",
    "kit",
    "doc-parser",
    "tables",
  ]);
  assert.deepEqual(setupIds(" kanban ,tables").slice(4), ["tables", "kanban"]);
  assert.equal(selected("all").length, 9);
  assert.deepEqual(setupIds("crm").slice(4), ["crm"]);
  for (const input of ["", "all,crm", "harness", "kanban,kanban", "../other"])
    assert.throws(() => setupIds(input));
});

test("reconfiguration removes disabled targets and preserves operator settings", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "managed-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "kit.env"),
    policy = join(dir, "access-policy.env");
  writeEnv(file, {
    KIT_TIMELINE_DB: "audit.sqlite",
    VIDEO_MCP: PRODUCTS.video.url + "/mcp",
  });
  const plan = managedPlan(origin, "org_a", [item("tables")], settings, key);
  writeManagedSettings(file, policy, plan);
  const env = parseEnv(readFileSync(file, "utf8"));
  assert.equal(env.KIT_TIMELINE_DB, "audit.sqlite");
  assert.equal(env.VIDEO_MCP, "");
  assert.equal(env.TABLES_MCP, PRODUCTS.tables.url + "/mcp");
  assert.equal(
    parseEnv(readFileSync(policy, "utf8")).KIT_POLICY,
    plan.access.KIT_POLICY,
  );
  for (const path of [file, policy])
    assert.equal(statSync(path).mode & 0o777, 0o600);
});
