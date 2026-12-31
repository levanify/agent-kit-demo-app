/** Does what `update` asks for, and tells it what came of it. Nothing else of the page asks a server. */
import { api } from "./api.ts";
import { client } from "./client.ts";
import { instructions } from "./instructions.ts";
import type { Command, Message } from "./state.ts";
import type { Health, Me, ReadFile, Result } from "./types.ts";

type Tell = (message: Message) => void;
const words = (error: unknown) => (error instanceof Error ? error.message : String(error));
export const isNarrow = () => matchMedia("(max-width: 1180px)").matches;

/** `unplugged` is the name from before each person had their own. */
const unpluggedBy = (person: string) => {
  const kept = localStorage.getItem(`kit-disabled:${person}`) ?? localStorage.getItem("unplugged");
  return (kept ?? "[]") === "[]" ? [] : ["agent-kit"];
};
const look = (tell: Tell) =>
  Promise.all([
    api<Me>("/me").then((me) => tell({ type: "came", me, unplugged: unpluggedBy(me.person.id) })),
    api<Health[]>("/health").then((health) => tell({ type: "health", health })),
  ]).then(
    () => tell({ type: "looked" }),
    (error) => tell({ type: "looked", problem: words(error) }),
  );
async function refresh(tell: Tell) {
  const [conversations, { models }, keys, plugs] = await Promise.all([
    client.conversations(),
    client.models(),
    client.keys(),
    client.products(location.href),
  ]);
  tell({ type: "refreshed", all: { conversations, models, keys, plugs } });
}
const loadConnections = async (tell: Tell) =>
  tell({ type: "connections", connections: await client.connections() });

async function send(command: Extract<Command, { do: "send" }>, tell: Tell) {
  const { id, organization, connections, message, visit } = command;
  const target =
    id ??
    (
      await client.createConversation({
        ...{ instructions, organization, connections: [...connections] },
      })
    ).id;
  await client.send(target, message);
  tell({ type: "sent", visit });
  if (!id) tell({ type: "started", id: target, isNarrow: isNarrow() });
}
async function read({ files, visit }: Extract<Command, { do: "read" }>, tell: Tell) {
  for (const file of files) {
    tell({ type: "reading", visit, name: file.name });
    const body = new FormData();
    body.set("file", file);
    await api<ReadFile>("/read", "POST", body).then(
      (one) => tell({ type: "read", visit, file: one }),
      (error) => tell({ type: "unsent", visit, problem: words(error) }),
    );
  }
  tell({ type: "reading", visit, name: undefined });
}
async function work(command: Command, tell: Tell): Promise<void> {
  switch (command.do) {
    case "look":
      return look(tell);
    case "refresh":
      return refresh(tell);
    case "go":
      location.hash = command.hash;
      return;
    case "focus":
      // When it is drawn.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(command.on)?.focus());
      return;
    case "keep":
      localStorage.setItem(command.name, command.value);
      return;
    case "remove": {
      const { id, title } = command;
      if (!confirm(`Delete "${title}"? It cannot be brought back.`)) return;
      await client.deleteConversation(id);
      return tell({ type: "removed", id, isNarrow: isNarrow() });
    }
    case "send":
      return send(command, tell);
    case "read":
      return read(command, tell);
    case "load tour":
      return tell({ type: "tour", results: await api<Result[]>("/story") });
    case "restart":
      await api("/story/restart", "POST");
      return tell({ type: "restarted", steps: command.steps });
    case "take":
      return tell({ type: "step", result: await api<Result>(`/story/${command.step}`, "POST") });
    case "load connections":
      return loadConnections(tell);
    case "put key":
      await client.putKey({ type: command.of, apiKey: command.key });
      await Promise.all([loadConnections(tell), refresh(tell)]);
      return tell({ type: "saved key", of: command.of });
    case "remove key":
      await client.removeKey(command.of);
      await Promise.all([loadConnections(tell), refresh(tell)]);
  }
}
/** Where the page says that a command did not work. */
function failed(command: Command, problem: string): Message {
  switch (command.do) {
    case "send":
    case "read":
      return { type: "unsent", visit: command.visit, problem };
    case "load tour":
    case "restart":
    case "take":
      return { type: "tour broke", problem };
    case "load connections":
    case "put key":
    case "remove key":
      return { type: "kit broke", problem };
    default:
      return { type: "broke", problem };
  }
}
export function perform(command: Command, tell: Tell): void {
  work(command, tell).catch((error) => tell(failed(command, words(error))));
}
