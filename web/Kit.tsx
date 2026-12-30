import type {
  ApiKey,
  Product,
  SavedConnection,
  SavedKey,
} from "@levanify/harness-client";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Health, Me, ProductId, Step } from "./api.ts";
import { client } from "./client.ts";
import { Sign } from "./icons.tsx";
import { names } from "./names.ts";

const docs = "https://levanify.github.io/agent-kit-docs";
const adds: Record<Step, string> = {
  tables: "Bases with records, views, forms and workflows",
  office: "Spreadsheets, documents and slides",
  whiteboard: "Boards to draw on together, and diagrams",
  sites: "Small websites with their own data",
  brain: "What your company knows, with sources",
  video: "Timelines, comments and renders",
  crm: "Accounts, deals and follow-ups",
  kanban: "Projects and tasks",
  memory: "What agents remember about you",
  access: "Signs people in, and decides what agents may do",
  harness: "Runs this chat, with Claude, GPT or Gemini",
  "doc-parser": "Reads the files that you add to a message",
};
const products: ProductId[] = [
  "tables",
  "office",
  "whiteboard",
  "sites",
  "brain",
  "memory",
];
const engine: Step[] = ["harness", "access", "doc-parser"];
const labs = [
  { type: "anthropic", name: "Claude", by: "Anthropic" },
  { type: "openai", name: "GPT", by: "OpenAI" },
  { type: "gemini", name: "Gemini", by: "Google" },
] as const;

/** Everything that the platform is made of. Each part can be taken out, and used alone. */
export function Kit(props: {
  me: Me;
  health: Health[];
  keys: SavedKey[];
  plugs: Product[];
  unplugged: string[];
  onPlug(name: string, on: boolean): void;
  onChanged(): Promise<void>;
  onOpen(product: ProductId): void;
}) {
  const { me, health, keys, plugs, unplugged, onPlug, onChanged, onOpen } =
    props;
  const [connections, setConnections] = useState<SavedConnection[]>([]);
  const [problem, setProblem] = useState<string>();
  const load = useCallback(
    async () => setConnections(await client.connections()),
    [],
  );
  const change = useCallback(
    async (work: () => Promise<unknown>) => {
      setProblem(undefined);
      try {
        await work();
        await Promise.all([load(), onChanged()]);
        return true;
      } catch (error) {
        setProblem((error as Error).message);
        return false;
      }
    },
    [load, onChanged],
  );
  useEffect(
    () => void load().catch((error: Error) => setProblem(error.message)),
    [load],
  );

  const isUp = (id: string) => health.find((one) => one.id === id)?.up ?? true;
  const saveKey = (event: FormEvent<HTMLFormElement>, type: ApiKey["type"]) => {
    event.preventDefault();
    const form = event.currentTarget;
    const apiKey = String(new FormData(form).get("key"));
    void change(() => client.putKey({ type, apiKey } as ApiKey)).then(
      (saved) => saved && form.reset(),
    );
  };

  return (
    <div className="pane kit">
      <header>
        <h1>Your kit</h1>
        <p>
          Choose the products to connect through Agent Kit. You can also install
          each SDK independently.
        </p>
      </header>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <h2>Agent Kit in new chats</h2>
      <p>
        One connection for this organization. Select products and review
        personal Memory separately in Access.
      </p>
      {me.kit.allowPage && (
        <a href={me.kit.allowPage} className="button">
          {me.kit.allowed ? "Review permissions" : "Connect Agent Kit"}
        </a>
      )}
      {me.kit.allowed && (
        <button
          type="button"
          aria-pressed={!unplugged.includes("agent-kit")}
          onClick={() => onPlug("agent-kit", unplugged.includes("agent-kit"))}
        >
          {unplugged.includes("agent-kit")
            ? "Enable in new chats"
            : "Disable in new chats"}
        </button>
      )}
      <ul className="plugs">
        {me.products.map(({ id, allowed }) => {
          const isOn = allowed !== null && !unplugged.includes("agent-kit");
          return (
            <li key={id} data-sdk={id} data-on={isOn}>
              <Sign of={id} />
              <div>
                <h3>{names[id]}</h3>
                <p>{adds[id]}</p>
              </div>
              <small>{isOn ? "Connected" : "Unavailable in chat"}</small>
              <p className="links">
                <button
                  type="button"
                  className="plain"
                  onClick={() => onOpen(id)}
                >
                  Open
                </button>
                <Links id={id} />
                {!isUp(id) && <em>Not running</em>}
              </p>
            </li>
          );
        })}
      </ul>

      <h2>What it runs on</h2>
      <ul className="plugs">
        {engine.map((id) => (
          <li key={id} data-sdk={id} data-on="true">
            <Sign of={id} />
            <div>
              <h3>{names[id]}</h3>
              <p>{adds[id]}</p>
            </div>
            <small>{isUp(id) ? "Running" : "Starting"}</small>
            <p className="links">
              <Links id={id} />
            </p>
          </li>
        ))}
      </ul>

      <h2>Models</h2>
      <p>
        Bring your own keys, and change the model in the middle of a chat. Keys
        are encrypted, and never shown again.
      </p>
      <ul className="labs">
        {labs.map(({ type, name, by }) => {
          const saved = keys.find((key) => key.type === type);
          const isShared = me.sharedKeys.includes(type);
          return (
            <li key={type} data-on={Boolean(saved) || isShared}>
              <h3>
                {name} <small>{by}</small>
              </h3>
              {saved ? (
                <p>
                  Your key ends in {saved.hint}{" "}
                  <button
                    type="button"
                    className="plain"
                    onClick={() => change(() => client.removeKey(type))}
                  >
                    Remove
                  </button>
                </p>
              ) : (
                <>
                  {isShared && <p>Ready, with the key of this server</p>}
                  <form onSubmit={(event) => saveKey(event, type)}>
                    <input
                      name="key"
                      type="password"
                      autoComplete="off"
                      required
                      aria-label={`Key for ${name}`}
                      placeholder={isShared ? "Use my own key" : "API key"}
                    />
                    <button type="submit">Save</button>
                  </form>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <h2>Managed connections</h2>
      <p>
        New chats use the Agent Kit endpoint. Earlier chats retain their
        original connection choices. Start a new chat to use the managed
        connection.
      </p>
      {connections.length > 0 && (
        <p>Saved personal connections are inactive in this workspace.</p>
      )}
    </div>
  );
}

const Links = ({ id }: { id: Step }) => (
  <>
    <a href={`${docs}/sdks/${id}`} target="_blank" rel="noreferrer">
      Guide
    </a>
    <a
      href={`https://github.com/levanify/agent-${id}-sdk`}
      target="_blank"
      rel="noreferrer"
    >
      Source
    </a>
  </>
);
