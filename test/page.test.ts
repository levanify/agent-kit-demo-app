import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Command,
  isPausing,
  type Message,
  type Model,
  placeOf,
  starting,
} from "../web/state.ts";
import type { Me, Result, Step } from "../web/types.ts";
import { update } from "../web/update.ts";

const me: Me = {
  person: { id: "mia", name: "Mia Chen", email: "mia@example.com" },
  organizations: [{ id: "nordvik", name: "Nordvik", role: "owner" }],
  organization: "nordvik",
  accessUrl: "http://localhost:8788",
  kit: { resource: "http://localhost:8800/mcp", allowPage: null, allowed: true },
  sharedKeys: ["anthropic"],
  products: [],
};
const kit = { name: "agent-kit", label: "Agent Kit", url: "http://localhost:8800", page: "/allow" };
const claude = { id: "claude", label: "Claude", harness: "claude", efforts: [] } as const;
const gpt = { id: "gpt", label: "GPT", harness: "codex", efforts: [] } as const;
/** What follows from all of these, and everything that has to be done. */
function after(model: Model, ...messages: Message[]) {
  const commands: Command[] = [];
  let now = model;
  for (const message of messages) {
    const [next, more] = update(now, message);
    now = next;
    commands.push(...more);
  }
  return { model: now, commands };
}
const at = (hash: string) =>
  after(
    starting(placeOf(hash), ""),
    { type: "came", me, unplugged: [] },
    {
      type: "refreshed",
      all: {
        ...{ conversations: [], keys: [], models: [gpt, claude] },
        plugs: [{ ...kit, allowed: { organization: "nordvik" } }],
      },
    },
  ).model;
const move = (hash: string, isNarrow = false): Message => ({
  ...{ type: "moved", place: placeOf(hash), isNarrow },
});
const made = (step: Step, status: Result["status"] = "done"): Result => ({
  ...{ step, status, says: "Done", checks: [], milliseconds: 100, at: "2027-01-01" },
});

test("the address says which page, and which chat", () => {
  assert.deepEqual(placeOf("#tour"), { page: "tour", id: undefined });
  assert.deepEqual(placeOf("#chat/c1"), { page: "chat", id: "c1" });
  assert.deepEqual(placeOf("#kit/c1"), { page: "kit", id: undefined });
  assert.deepEqual(placeOf("#elsewhere"), { page: "chat", id: undefined });
});

test("the first message starts a chat with Kit, the files and what is open", () => {
  const { model, commands } = after(
    at(""),
    { type: "visit", product: "tables" },
    { type: "wrote", text: "Compare them" },
    { type: "read", visit: 0, file: { name: "a.pdf", text: "Revenue 12" } },
    { type: "send" },
  );
  assert.deepEqual(commands, [
    {
      ...{ do: "send", visit: 0, id: undefined, organization: "nordvik" },
      connections: ["agent-kit"],
      message: {
        // The only model that somebody pays for.
        ...{ model: "claude", text: "Compare them\n[File: a.pdf]" },
        context: "The user is looking at tables.\n\nThe file a.pdf, as text:\nRevenue 12",
      },
    },
  ]);
  assert.equal(model.draft.text, "Compare them", "it stays until it is sent");
  const sent = after(
    model,
    { type: "sent", visit: 0 },
    { type: "started", id: "c1", isNarrow: false },
  );
  assert.deepEqual([sent.model.draft.text, sent.model.draft.files], ["", []]);
  assert.deepEqual(sent.commands, [{ do: "go", hash: "chat/c1" }, { do: "refresh" }]);
});

test("nothing is sent without words, without a key, or to a Kit that is off", () => {
  const start = at("");
  assert.deepEqual(after(start, { type: "wrote", text: "  " }, { type: "send" }).commands, []);
  const poor = { ...start, me: { ...me, sharedKeys: [] } };
  const refused = after(poor, { type: "wrote", text: "Hello" }, { type: "send" });
  assert.deepEqual(refused.commands, []);
  assert.match(refused.model.draft.problem ?? "", /^Add a key/);
  const off = after(
    start,
    { type: "plug", name: "agent-kit", isOn: false },
    { type: "wrote", text: "Hello" },
    { type: "send" },
  );
  const [keep, send] = off.commands;
  assert.deepEqual(keep, { do: "keep", name: "kit-disabled:mia", value: '["agent-kit"]' });
  assert.ok(send?.do === "send");
  assert.deepEqual(send.connections, []);
});

test("what comes late for a chat that somebody left changes nothing", () => {
  const { model } = after(
    at("#chat/c1"),
    { type: "wrote", text: "To the first" },
    move("#chat/c2"),
  );
  assert.equal(model.draft.text, "", "another chat starts with an empty message");
  const late = after(
    model,
    { type: "wrote", text: "To the second" },
    { type: "sent", visit: 0 },
    { type: "read", visit: 0, file: { name: "a.pdf", text: "" } },
    { type: "unsent", visit: 0, problem: "No answer" },
  ).model.draft;
  assert.deepEqual([late.text, late.files, late.problem], ["To the second", [], undefined]);
});

test("the tour runs one step after the other, with a pause between them", () => {
  const steps: Step[] = ["doc-parser", "tables", "office"];
  const begun = after(at("#tour"), { type: "take", steps });
  assert.deepEqual(begun.commands, [{ do: "restart", steps }]);
  assert.equal(isPausing(begun.model), false, "nothing starts before the old tour is gone");
  const first = after(begun.model, { type: "restarted", steps });
  assert.deepEqual(first.commands, [{ do: "take", step: "doc-parser" }]);
  const paused = after(first.model, { type: "step", result: made("doc-parser") });
  assert.deepEqual([paused.commands, isPausing(paused.model)], [[], true]);
  // Who looks at another step keeps looking at it.
  const second = after(paused.model, { type: "choose", step: "crm" }, { type: "next" });
  assert.deepEqual(second.commands, [{ do: "take", step: "tables" }]);
  assert.equal(second.model.tour.chosen, "crm");
  const failed = after(second.model, { type: "step", result: made("tables", "failed") }).model;
  assert.deepEqual([failed.tour.isBusy, isPausing(failed)], [false, false], "a failure ends it");
  const again = after(failed, { type: "take", steps: ["tables"] });
  assert.deepEqual(again.commands, [{ do: "take", step: "tables" }], "one step restarts nothing");
  const done = after(again.model, { type: "step", result: made("tables") }).model.tour;
  assert.deepEqual([done.isBusy, Object.keys(done.results)], [false, ["doc-parser", "tables"]]);
});

test("a product keeps its frame, and gets a new one only for another address", () => {
  const once = after(at(""), { type: "visit", product: "office", path: "/a" }).model;
  assert.deepEqual(once.frames.office, { path: "/a", visit: 1 });
  const again = after(once, { type: "close" }, { type: "visit", product: "office" }).model;
  assert.deepEqual([again.shown, again.frames.office], ["office", { path: "/a", visit: 1 }]);
  const other = after(again, { type: "visit", product: "office", path: "/b" }).model;
  assert.deepEqual(other.frames.office, { path: "/b", visit: 2 });
  assert.equal(after(other, move("#chat/c1", true)).model.shown, undefined, "it covers the chat");
});

test("a key is kept until it is saved, and forgotten with the page", () => {
  const typed = after(at("#kit"), { type: "typed", of: "openai", key: "a key" });
  const saved = after(typed.model, { type: "save key", of: "openai" });
  assert.deepEqual(saved.commands, [{ do: "put key", of: "openai", key: "a key" }]);
  const refused = after(saved.model, { type: "kit broke", problem: "Not a key" }).model.kit;
  assert.deepEqual([refused.typed.openai, refused.problem], ["a key", "Not a key"]);
  assert.deepEqual(after(saved.model, { type: "saved key", of: "openai" }).model.kit.typed, {});
  assert.deepEqual(after(typed.model, move("#tour")).model.kit.typed, {});
  assert.deepEqual(after(at("#tour"), move("#kit")).commands, [{ do: "load connections" }]);
});

test("a deleted chat is left, and another one is only taken from the list", () => {
  const removed: Message = { type: "removed", id: "c1", isNarrow: false };
  assert.deepEqual(after(at("#chat/c1"), removed).commands, [
    { do: "go", hash: "chat" },
    { do: "refresh" },
  ]);
  assert.deepEqual(after(at("#chat/c2"), removed).commands, [{ do: "refresh" }]);
});
