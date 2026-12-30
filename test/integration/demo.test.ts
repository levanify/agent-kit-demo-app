/** `pnpm test:integration` starts the demo for this. Two people use it: Mia, who runs it, and Ben, a colleague. */
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { createHarnessClient } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import {
  type Prepared,
  signInAsOperator,
  Visitor,
} from "../../server/access.ts";
import {
  accessUrl,
  appUrl,
  kept,
  load,
  productOf,
  products,
} from "../../server/settings.ts";
import { type Result, sample, steps } from "../../server/story.ts";

const prepared = JSON.parse(load("prepared.json") ?? "{}") as Prepared;
let mia: Visitor;
const ben = new Visitor();
const results = new Map<string, Result>();

const post = (who: Visitor, url: string, body?: object) =>
  who.send(url, {
    method: "POST",
    headers: {
      origin: new URL(url).origin,
      "content-type": "application/json",
    },
    ...(body && { body: JSON.stringify(body) }),
  });
const signIn = (who: Visitor, url: string) =>
  who.open(`${url}/access/signin?return=/`);

before(async () => {
  mia = await signInAsOperator(kept("owner-key"));
  await signIn(mia, appUrl);
  const { email, password } = prepared.colleague;
  await ben.submit("/signin", { email, password });
  await signIn(ben, appUrl);
});

describe("the story", () => {
  for (const step of steps.filter((one) => one !== "harness"))
    test(step, async () => {
      const response = await post(mia, `${appUrl}/api/story/${step}`);
      const result = (await response.json()) as Result;
      results.set(step, result);
      const failed = result.checks
        .filter(({ ok }) => !ok)
        .map(({ says }) => says);
      assert.equal(
        result.status,
        step === "memory" ||
          (step === "crm" && !products.some((p) => p.id === "crm"))
          ? "skipped"
          : "done",
        `${result.says} ${failed.join("; ")}`,
      );
    });
});

describe("a colleague", () => {
  const me = async (who: Visitor) =>
    (await who.send(`${appUrl}/api/me`)).json();

  test("is known in every product after one sign-in, and lets the app do nothing at first", async () => {
    const { person, products: his } = await me(ben);
    assert.equal(person.name, "Ben Aas");
    assert.ok(
      his.every(({ allowed }: { allowed: unknown }) => allowed === null),
    );
    for (const { url, id } of products) {
      if (["crm", "kanban"].includes(id)) continue;
      const page = await signIn(ben, url);
      assert.equal(page.status, 200, url);
      assert.ok(page.url.startsWith(url), `${page.url} is not in ${url}`);
    }
  });

  test("is told what is missing when a step needs a product they have not allowed", async () => {
    await post(ben, `${appUrl}/api/story/doc-parser`);
    const result = (await (
      await post(ben, `${appUrl}/api/story/tables`)
    ).json()) as Result;
    assert.equal(result.status, "failed");
    assert.match(result.says, /Allow Agent Kit/);
  });

  test("allows a product, uses it, and takes it back", async () => {
    const page = (await me(ben)).products.find(
      ({ id }: { id: string }) => id === "tables",
    ).allowPage;
    const path = page.slice(accessUrl.length);
    const { organization } = prepared;
    await ben.submit(path, {
      do: "allow",
      organization,
      product: [prepared.projects.tables?.AGENT_ACCESS_ID ?? ""],
      scope: ["read", "write"],
    });
    const after = (await me(ben)).products.find(
      ({ id }: { id: string }) => id === "tables",
    );
    assert.deepEqual(after.allowed, ["read", "write"]);
    const result = (await (
      await post(ben, `${appUrl}/api/story/tables`)
    ).json()) as Result;
    assert.equal(result.status, "done", result.says);

    const list = await (await ben.open(`${accessUrl}/agents`)).text();
    const id = /name="id" value="([^"]+)"/.exec(list)?.[1];
    assert.ok(id, "Agent Access lists what Ben allowed");
    await ben.submit("/agents", { do: "remove", id });
    const now = (await me(ben)).products.find(
      ({ id }: { id: string }) => id === "tables",
    );
    assert.equal(now.allowed, null);
    const refused = (await (
      await post(ben, `${appUrl}/api/story/tables`)
    ).json()) as Result;
    assert.equal(refused.status, "failed");
  });

  test("sees what the company knows, and nothing of Mia's own", async () => {
    const brain = `${productOf("brain").url}/v1/brains/${load("brain-id")}/search`;
    const found = await (
      await post(ben, brain, { query: "Nordvik Marine" })
    ).json();
    assert.equal(
      found.passages[0]?.title,
      "Nordvik Marine, annual report 2025",
    );

    const { organization } = prepared;
    const facts = `${productOf("memory").url}/v1/facts?organization=${organization}`;
    await signIn(mia, productOf("memory").url);
    assert.equal((await (await mia.send(facts)).json()).total, 0);
    assert.equal((await (await ben.send(facts)).json()).total, 0);
  });

  test("reaches a base only while it is shared with them", async () => {
    const tables = productOf("tables").url;
    const base = results.get("tables")?.open?.path.split("#")[1];
    const address = `${tables}/api/bases/${base}`;
    await signIn(mia, tables);
    const { shares } = await (await mia.send(`${address}/sharing`)).json();
    assert.equal(shares.length, 1);
    assert.equal((await ben.send(address)).status, 404);

    const shared = await post(mia, `${address}/sharing`, {
      email: prepared.colleague.email,
      role: "viewer",
    });
    assert.equal(shared.status, 200, await shared.clone().text());
    const { share } = await shared.json();
    assert.equal((await ben.send(address)).status, 200);

    const removed = await mia.send(`${address}/sharing`, {
      method: "DELETE",
      headers: { origin: tables, "content-type": "application/json" },
      body: JSON.stringify({ principal: share.principal }),
    });
    assert.ok(removed.ok, String(removed.status));
    assert.equal((await ben.send(address)).status, 404);
  });
});

describe("a file for the chat", () => {
  const read = (who: Visitor, name: string, content: BlobPart) => {
    const body = new FormData();
    body.set("file", new File([content], name));
    return who.send(`${appUrl}/api/read`, {
      method: "POST",
      headers: { origin: appUrl },
      body,
    });
  };
  test("comes back as text", async () => {
    const answer = await (
      await read(ben, "report.pdf", new Uint8Array(await sample()))
    ).json();
    assert.equal(answer.name, "report.pdf");
    assert.match(answer.text, /159\.4/);
  });
  test("is only read for somebody who is signed in", async () => {
    assert.equal((await read(new Visitor(), "a.txt", "Hello")).status, 401);
  });
});

describe("the chat", () => {
  const clientOf = (who: Visitor) =>
    createHarnessClient({
      baseUrl: appUrl,
      fetch: (input, init) => {
        const request = new Request(input, init);
        const headers = {
          ...Object.fromEntries(request.headers),
          origin: appUrl,
        };
        return who.send(request.url, { ...init, headers });
      },
    });
  async function turn(who: Visitor, text: string) {
    const client = clientOf(who);
    const { models } = await client.models();
    const { id } = await client.createConversation({ approval: "auto" });
    await client.send(id, { model: models[0]?.id ?? "", text });
    let view = emptyView;
    for await (const event of client.events(id, {
      signal: AbortSignal.timeout(50_000),
    })) {
      view = applyEvent(view, event);
      if (event.type === "turn.ended") break;
    }
    return { id, turn: view.turns[0] };
  }

  for (const [product, tool, input, expected] of [
    ["tables", "list_bases", "{}", "Nordvik Marine"],
  ] as const)
    test(
      `uses ${product} as the person who asks`,
      { timeout: 55_000 },
      async () => {
        const { turn: done } = await turn(
          mia,
          `mcp agent-kit/${product}_${tool} ${input}`,
        );
        const used = done?.items.find((item) => item.type === "tool");
        assert.equal(
          used?.type === "tool" && used.server,
          "agent-kit",
          JSON.stringify(done),
        );
        assert.ok(
          used?.type === "tool" && used.output?.includes(expected),
          JSON.stringify(used),
        );
      },
    );

  test(
    "opens ranked Brain sources to check the original text",
    { timeout: 110_000 },
    async () => {
      // The harness surfaces structured MCP results. Search lists source IDs.
      // Batch open returns their evidence, including when only one matched.
      const call = async (name: string, input: object) => {
        const { turn: done } = await turn(
          mia,
          `mcp agent-kit/brain_${name} ${JSON.stringify(input)}`,
        );
        const item = done?.items.find((one) => one.type === "tool");
        assert.ok(
          item?.type === "tool" && item.server === "agent-kit" && item.output,
        );
        return JSON.parse(item.output);
      };
      const { sources } = await call("search", {
        query: "Nordvik debt may not exceed",
      });
      assert.ok(sources[0]?.sourceId);
      const { items } = await call("open", { ids: [sources[0].sourceId] });
      assert.match(items[0].evidence, /3\.0 times EBITDA/);
    },
  );

  test("belongs to one person", async () => {
    const { id } = await turn(mia, "say hello");
    await assert.rejects(clientOf(ben).conversation(id), { status: 404 });
  });

  test("answers 401 and not 500 to somebody who is not signed in", async () => {
    assert.equal((await fetch(`${appUrl}/v1/conversations`)).status, 401);
  });
});

test("Memory needs explicit consent and a replay reads the existing preference", async () => {
  assert.equal(results.get("memory")?.status, "skipped");
  const me = async () => (await mia.send(appUrl + "/api/me")).json();
  const before = await me();
  const { organization } = prepared;
  const page = before.kit.allowPage.slice(accessUrl.length);
  const others = products
    .filter(({ id }) => id !== "memory")
    .map(({ id }) => prepared.projects[id]!.AGENT_ACCESS_ID);
  const consent = (product: string[]) =>
    mia.submit(page, {
      do: "allow",
      organization,
      product,
      scope: ["read", "write"],
    });
  const remember = async () =>
    (await (await post(mia, appUrl + "/api/story/memory")).json()) as Result;
  const checkpoint = () =>
    JSON.parse(
      load("story/" + organization + "/" + before.person.id + ".json")!,
    ).made.checkpoints.memory_remember;
  assert.equal(checkpoint(), undefined);
  await consent([...others, prepared.projects.memory!.AGENT_ACCESS_ID]);
  try {
    const first = await remember();
    assert.equal(first.status, "done", first.says);
    const saved = checkpoint();
    assert.ok(saved.done.id);
    assert.deepEqual(Object.keys(saved.done), ["id"]);
    const next = await remember();
    assert.equal(next.status, "done", next.says);
    assert.deepEqual(checkpoint(), saved);
  } finally {
    await consent(others);
  }
  assert.equal((await remember()).status, "skipped");
});
