import type { ApiKey, Product, SavedConnection, SavedKey } from "@levanify/harness-client";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Health, Me, ProductId, Step } from "./api.ts";
import { client } from "./client.ts";
import { Sign } from "./icons.tsx";
import { names } from "./names.ts";

const docs = "https://levanify.github.io/agent-kit-demo-app";
const adds: Record<Step, string> = {
  tables: "Bases with records, views, forms and workflows",
  office: "Spreadsheets, documents and slides",
  whiteboard: "Boards to draw on together, and diagrams",
  sites: "Small websites with their own data",
  brain: "What your company knows, with sources",
  memory: "What agents remember about you",
  access: "Signs people in, and decides what agents may do",
  harness: "Runs this chat, with Claude, GPT or Gemini",
  "doc-parser": "Reads the files that you add to a message",
};
const products: ProductId[] = ["tables", "office", "whiteboard", "sites", "brain", "memory"];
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
  const { me, health, keys, plugs, unplugged, onPlug, onChanged, onOpen } = props;
  const [connections, setConnections] = useState<SavedConnection[]>([]);
  const [problem, setProblem] = useState<string>();
  const load = useCallback(async () => setConnections(await client.connections()), []);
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
  useEffect(() => void load().catch((error: Error) => setProblem(error.message)), [load]);

  const isUp = (id: string) => health.find((one) => one.id === id)?.up ?? true;
  const saveKey = (event: FormEvent<HTMLFormElement>, type: ApiKey["type"]) => {
    event.preventDefault();
    const form = event.currentTarget;
    const apiKey = String(new FormData(form).get("key"));
    void change(() => client.putKey({ type, apiKey } as ApiKey)).then((saved) => saved && form.reset());
  };
  const saveConnection = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const token = String(data.get("token")).trim();
    void change(() =>
      client.putConnection(String(data.get("name")), {
        url: String(data.get("url")),
        ...(token && { headers: { Authorization: `Bearer ${token}` } }),
      }),
    ).then((saved) => saved && form.reset());
  };

  return (
    <div className="pane kit">
      <header>
        <h1>Your kit</h1>
        <p>
          This platform is nine open-source SDKs, plugged together. Take one out, put your own in, or use any
          of them alone in your app.
        </p>
      </header>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <h2>Products in new chats</h2>
      <ul className="plugs">
        {products.map((id) => {
          const mine = me.products.find((one) => one.id === id);
          const known = plugs.find(({ url }) => mine && url.startsWith(mine.url));
          const isOn = known?.allowed != null && !unplugged.includes(known.name);
          return (
            <li key={id} data-sdk={id} data-on={isOn}>
              <Sign of={id} />
              <div>
                <h3>{names[id]}</h3>
                <p>{adds[id]}</p>
              </div>
              {known && !known.allowed ? (
                <a className="button" href={known.page}>
                  Allow
                </a>
              ) : (
                <button
                  type="button"
                  className="switch"
                  role="switch"
                  aria-checked={isOn}
                  aria-label={`${names[id]} in new chats`}
                  disabled={!known}
                  onClick={() => known && onPlug(known.name, !isOn)}
                />
              )}
              <p className="links">
                <button type="button" className="plain" onClick={() => onOpen(id)}>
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
      <p>Bring your own keys, and change the model in the middle of a chat. Keys are encrypted, and never shown again.</p>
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
                  <button type="button" className="plain" onClick={() => change(() => client.removeKey(type))}>
                    Remove
                  </button>
                </p>
              ) : (
                <>
                  {isShared && <p>Ready, with the key of this server</p>}
                  <form onSubmit={(event) => saveKey(event, type)}>
                    <input name="key" type="password" autoComplete="off" required aria-label={`Key for ${name}`} placeholder={isShared ? "Use my own key" : "API key"} />
                    <button type="submit">Save</button>
                  </form>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <h2>Plug in anything else</h2>
      <p>Any MCP server works in the same chats, whichever model you choose.</p>
      <ul className="own">
        {connections.map(({ name, url }) => (
          <li key={name}>
            <b>{name}</b>
            <span>{url}</span>
            <button type="button" className="plain" onClick={() => change(() => client.removeConnection(name))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form className="connect" onSubmit={saveConnection}>
        <input name="name" required pattern="[a-z0-9\-]+" title="Small letters, digits and dashes" aria-label="Name" placeholder="name" />
        <input name="url" type="url" required aria-label="Address" placeholder="https://example.com/mcp" />
        <input name="token" type="password" autoComplete="off" aria-label="Token" placeholder="Token, if it needs one" />
        <button type="submit" className="main">
          Plug in
        </button>
      </form>
    </div>
  );
}

const Links = ({ id }: { id: Step }) => (
  <>
    <a href={`${docs}/sdks/${id}`} target="_blank" rel="noreferrer">
      Guide
    </a>
    <a href={`https://github.com/levanify/agent-${id}-sdk`} target="_blank" rel="noreferrer">
      Source
    </a>
  </>
);
