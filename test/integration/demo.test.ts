/** `pnpm test:demo` starts the demo for this. Two people use it: Mia, who runs it, and Ben, a colleague. */
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { createHarnessClient, type HarnessClient } from "@levanify/harness-client";
import { applyEvent, emptyView, type HarnessEvent } from "@levanify/harness-core";
import type { Me, ProductId } from "../../server/api.ts";
import type { Prepared } from "../../server/prepare.ts";
import { sample } from "../../server/story/stage.ts";
import { type Result, type State, steps } from "../../server/story/types.ts";
import { connectAgent } from "../installed/agent.ts";
import { type Person, somebody } from "../person.ts";
import { promised } from "../promised.ts";
import { demo, load, signInAsMia } from "./running.ts";

const { accessUrl, appUrl, products } = demo;
const urlOf = (id: ProductId) => products.find((one) => one.id === id)?.url ?? "";
const prepared = JSON.parse((await load("prepared.json")) ?? "{}") as Prepared;
let mia: Person;
const ben = somebody(accessUrl);
const results = new Map<string, Result>();
/** Every step but the products runs always. */
const isThere = (step: string) =>
  step === "access" || step === "doc-parser" || products.some(({ id }) => id === step);
const me = async (who: Person) => (await (await who.send(`${appUrl}/api/me`)).json()) as Me;
const allowPageOf = ({ kit }: Me) => {
  assert.ok(kit.allowPage);
  return kit.allowPage;
};
const allowedIn = async (who: Person, id: string) =>
  (await me(who)).products.find((one) => one.id === id)?.allowed;

const post = (who: Person, url: string, body?: object) =>
  who.send(url, {
    method: "POST",
    headers: {
      origin: new URL(url).origin,
      "content-type": "application/json",
    },
    ...(body && { body: JSON.stringify(body) }),
  });
const signIn = (who: Person, url: string) => who.open(`${url}/access/signin?return=/`);

before(async () => {
  mia = await signInAsMia();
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
      const failed = result.checks.filter(({ ok }) => !ok).map(({ says }) => says);
      assert.equal(
        result.status,
        // What is personal needs a yes of its own.
        step !== "memory" && isThere(step) ? "done" : "skipped",
        `${result.says} ${failed.join("; ")}`,
      );
    });
});

describe("a colleague", () => {
  test("is known in every product after one sign-in, and lets the app do nothing at first", async () => {
    const { person, products: his } = await me(ben);
    assert.equal(person.name, "Ben Aas");
    assert.ok(his.every(({ allowed }) => allowed === null));
    for (const { url } of products) {
      const page = await signIn(ben, url);
      assert.equal(page.status, 200, url);
      assert.ok(page.url.startsWith(url), `${page.url} is not in ${url}`);
    }
  });

  test("is told what is missing when a step needs a product they have not allowed", async () => {
    await post(ben, `${appUrl}/api/story/doc-parser`);
    const result = (await (await post(ben, `${appUrl}/api/story/tables`)).json()) as Result;
    assert.equal(result.status, "failed");
    assert.match(result.says, /Allow Agent Kit/);
  });

  test("allows a product, uses it, and takes it back", async () => {
    const path = allowPageOf(await me(ben)).slice(accessUrl.length);
    const { organization } = prepared;
    await ben.submit(path, {
      do: "allow",
      organization,
      product: [prepared.projects.tables?.AGENT_ACCESS_ID ?? ""],
      scope: ["read", "write"],
    });
    assert.deepEqual(await allowedIn(ben, "tables"), ["read", "write"]);
    const result = (await (await post(ben, `${appUrl}/api/story/tables`)).json()) as Result;
    assert.equal(result.status, "done", result.says);

    const list = await (await ben.open(`${accessUrl}/agents`)).text();
    const id = /name="id" value="([^"]+)"/.exec(list)?.[1];
    assert.ok(id, "Agent Access lists what Ben allowed");
    await ben.submit("/agents", { do: "remove", id });
    assert.equal(await allowedIn(ben, "tables"), null);
    const refused = (await (await post(ben, `${appUrl}/api/story/tables`)).json()) as Result;
    assert.equal(refused.status, "failed");
  });

  test("connects an agent, which can do nothing more from when they take it back", {
    timeout: 60_000,
  }, async () => {
    const { organization } = prepared;
    const [his, hers] = [
      await connectAgent(ben, demo.kitResource, organization),
      await connectAgent(mia, demo.kitResource, organization),
    ];
    const list = (agent: typeof his) => agent.call("tables_list_bases");
    assert.match(await list(hers), /Nordvik Marine/);
    await list(his);
    // It is at work, with a call on its way all the time.
    const refused = new AbortController();
    const works = (async () => {
      while (!refused.signal.aborted) await list(his).catch(() => refused.abort());
    })();
    const page = await (await ben.open(`${accessUrl}/agents`)).text();
    const id = /name="id" value="([^"]+)"/.exec(page)?.[1];
    assert.ok(id, "Agent Access lists the agent that Ben connected");
    await ben.submit("/agents", { do: "remove", id });
    await works;
    await assert.rejects(list(his));
    assert.match(await list(hers), /Nordvik Marine/);
    await Promise.all([his.close(), hers.close()]);
  });

  test("sees what the company knows, and nothing of Mia's own", async () => {
    const brain = `${urlOf("brain")}/v1/brains/${await load("brain-id")}/search`;
    const found = await (await post(ben, brain, { query: "Nordvik Marine" })).json();
    assert.equal(found.passages[0]?.title, "Nordvik Marine, annual report 2025");

    const { organization } = prepared;
    const facts = `${urlOf("memory")}/v1/facts?organization=${organization}`;
    await signIn(mia, urlOf("memory"));
    assert.equal((await (await mia.send(facts)).json()).total, 0);
    assert.equal((await (await ben.send(facts)).json()).total, 0);
  });

  test("reaches a base only while it is shared with them", async () => {
    const tables = urlOf("tables");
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
  const read = (who: Person, name: string, content: BlobPart) => {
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
      await read(ben, "report.pdf", new Uint8Array(await promised(sample)))
    ).json();
    assert.equal(answer.name, "report.pdf");
    assert.match(answer.text, /159\.4/);
  });
  test("is only read for somebody who is signed in", async () => {
    assert.equal((await read(somebody(accessUrl), "a.txt", "Hello")).status, 401);
  });
});

describe("the chat", () => {
  const clientOf = (who: Person) =>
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
  /** Without `meet`, nobody is asked before a tool. */
  async function turn(
    who: Person,
    text: string,
    meet?: (client: HarnessClient, id: string, event: HarnessEvent) => Promise<void>,
  ) {
    const client = clientOf(who);
    const { models } = await client.models();
    const { id } = await client.createConversation({ approval: meet ? "ask" : "auto" });
    await client.send(id, { model: models[0]?.id ?? "", text });
    let view = emptyView;
    for await (const event of client.events(id, {
      signal: AbortSignal.timeout(50_000),
    })) {
      view = applyEvent(view, event);
      await meet?.(client, id, event);
      if (event.type === "turn.ended") break;
    }
    return { id, turn: view.turns[0] };
  }

  for (const [product, tool, input, expected] of [
    ["tables", "list_bases", "{}", "Nordvik Marine"],
  ] as const)
    test(`uses ${product} as the person who asks`, { timeout: 55_000 }, async () => {
      const { turn: done } = await turn(mia, `mcp agent-kit/${product}_${tool} ${input}`);
      const used = done?.items.find((item) => item.type === "tool");
      assert.equal(used?.type === "tool" && used.server, "agent-kit", JSON.stringify(done));
      assert.ok(used?.type === "tool" && used.output?.includes(expected), JSON.stringify(used));
    });

  for (const [decision, status] of [
    ["allow", "completed"],
    ["deny", "declined"],
  ] as const)
    test(`asks before it uses a tool, and ${decision} counts`, { timeout: 55_000 }, async () => {
      const asked: string[] = [];
      const { turn: done } = await turn(
        mia,
        "mcp agent-kit/tables_list_bases {}",
        async (client, id, event) => {
          if (event.type !== "request.opened") return;
          asked.push(event.request.type);
          await client.answer(id, event.request.id, { type: "approval", decision });
        },
      );
      assert.deepEqual(asked, ["approval"]);
      const used = done?.items.find((item) => item.type === "tool");
      assert.equal(used?.status, status, JSON.stringify(done));
      const isShown = used?.type === "tool" && used.output?.includes("Nordvik Marine");
      assert.equal(Boolean(isShown), decision === "allow", JSON.stringify(used));
    });

  test("can be stopped while it answers", { timeout: 55_000 }, async () => {
    let isStopped = false;
    const { turn: done } = await turn(mia, "slow", async (client, id, event) => {
      if (event.type !== "item.delta" || isStopped) return;
      isStopped = true;
      await client.interrupt(id);
    });
    assert.deepEqual(done?.result, { status: "interrupted" });
  });

  test("opens ranked Brain sources to check the original text", { timeout: 110_000 }, async () => {
    // The harness surfaces structured MCP results. Search lists source IDs.
    // Batch open returns their evidence, including when only one matched.
    const call = async (name: string, input: object) => {
      const { turn: done } = await turn(
        mia,
        `mcp agent-kit/brain_${name} ${JSON.stringify(input)}`,
      );
      const item = done?.items.find((one) => one.type === "tool");
      assert.ok(item?.type === "tool" && item.server === "agent-kit" && item.output);
      return JSON.parse(item.output);
    };
    const { sources } = await call("search", {
      query: "Nordvik debt may not exceed",
    });
    assert.ok(sources[0]?.sourceId);
    const { items } = await call("open", { ids: [sources[0].sourceId] });
    assert.match(items[0].evidence, /3\.0 times EBITDA/);
  });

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
  const mine = await me(mia);
  const { person } = mine;
  const allowPage = allowPageOf(mine);
  const { organization } = prepared;
  const idOf = (id: "memory" | (typeof products)[number]["id"]) =>
    prepared.projects[id]?.AGENT_ACCESS_ID ?? "";
  const others = products.filter(({ id }) => id !== "memory").map(({ id }) => idOf(id));
  const consent = (product: string[]) =>
    mia.submit(allowPage.slice(accessUrl.length), {
      ...{ do: "allow", organization, product, scope: ["read", "write"] },
    });
  const remember = async () =>
    (await (await post(mia, `${appUrl}/api/story/memory`)).json()) as Result;
  const checkpoint = async () => {
    const file = await load(`story/${organization}/${person.id}.json`);
    const state = JSON.parse(file ?? "{}") as State;
    return state.made.checkpoints?.memory_remember;
  };
  assert.equal(await checkpoint(), undefined);
  await consent([...others, idOf("memory")]);
  try {
    const first = await remember();
    assert.equal(first.status, "done", first.says);
    const saved = await checkpoint();
    assert.deepEqual(Object.keys(saved?.done ?? {}), ["id"]);
    const next = await remember();
    assert.equal(next.status, "done", next.says);
    assert.deepEqual(await checkpoint(), saved);
  } finally {
    await consent(others);
  }
  assert.equal((await remember()).status, "skipped");
});
