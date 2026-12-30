import type {
  ClientConversation,
  Model,
  Product,
  SavedKey,
} from "@levanify/harness-client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Health, type Me, type ProductId } from "./api.ts";
import { Chat } from "./Chat.tsx";
import { client } from "./client.ts";
import { Icon, Sign } from "./icons.tsx";
import { Kit } from "./Kit.tsx";
import { Story } from "./Story.tsx";
import { Workspace } from "./Workspace.tsx";

export interface Goal {
  product: ProductId;
  path: string;
}
type Page = "chat" | "tour" | "kit";
const order: ProductId[] = [
  "tables",
  "office",
  "whiteboard",
  "sites",
  "brain",
  "memory",
];
/** Which keys can pay for the models of a lab. */
const keysFor = {
  claude: ["anthropic", "bedrock"],
  codex: ["openai"],
  antigravity: ["gemini"],
};

const read = () => {
  const [page, id] = location.hash.slice(1).split("/");
  return {
    page: (page === "tour" || page === "kit" ? page : "chat") as Page,
    id: page === "chat" ? id : undefined,
  };
};

export function App() {
  const [me, setMe] = useState<Me>();
  const [health, setHealth] = useState<Health[]>([]);
  const [place, setPlace] = useState(read);
  const [conversations, setConversations] = useState<ClientConversation[]>([]);
  const [models, setModels] = useState<readonly Model[]>([]);
  const [keys, setKeys] = useState<SavedKey[]>([]);
  /** As Harness knows them, with the names that a conversation connects them by. */
  const [plugs, setPlugs] = useState<Product[]>([]);
  const [unplugged, setUnplugged] = useState<string[]>(["agent-kit"]);
  /** A product has a frame from its first visit on, so that nothing in it is lost. */
  const [frames, setFrames] = useState<
    Partial<Record<ProductId, { path: string; visit: number }>>
  >({});
  const [shown, setShown] = useState<ProductId>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    const look = () =>
      Promise.all([
        api<Me>("/me").then((user) => {
          setMe(user);
          const legacy = localStorage.getItem("unplugged");
          const key = "kit-disabled:" + user.person.id;
          const disabled = localStorage.getItem(key);
          setUnplugged(
            (disabled ?? legacy ?? "[]") === "[]" ? [] : ["agent-kit"],
          );
        }),
        api<Health[]>("/health").then(setHealth),
      ]).then(
        () => setProblem(undefined),
        (error: Error) => setProblem(error.message),
      );
    void look();
    const timer = setInterval(look, 15_000);
    const onHash = () => {
      setPlace(read());
      setMenuOpen(false);
      if (matchMedia("(max-width: 1180px)").matches) setShown(undefined);
    };
    addEventListener("hashchange", onHash);
    return () => {
      clearInterval(timer);
      removeEventListener("hashchange", onHash);
    };
  }, []);
  const refresh = useCallback(async () => {
    const [kept, offer, saved, products] = await Promise.all([
      client.conversations(),
      client.models(),
      client.keys(),
      client.products(location.href),
    ]);
    setConversations(kept);
    setModels(offer.models);
    setKeys(saved);
    // In the order of the menu.
    const at = ({ label }: Product) =>
      order.indexOf(label.toLowerCase() as ProductId);
    setPlugs(products.toSorted((a, b) => at(a) - at(b)));
  }, []);
  useEffect(
    () => void refresh().catch((error: Error) => setProblem(error.message)),
    [refresh],
  );

  const go = useCallback((page: Page, id?: string) => {
    if (matchMedia("(max-width: 1180px)").matches) setShown(undefined);
    location.hash = id ? `${page}/${id}` : page;
    setMenuOpen(false);
  }, []);
  const visit = useCallback((product: ProductId, path?: string) => {
    setShown(product);
    setMenuOpen(false);
    setFrames((all) => {
      const now = all[product];
      if (now && (path === undefined || path === now.path)) return all;
      return {
        ...all,
        [product]: { path: path ?? "/", visit: (now?.visit ?? 0) + 1 },
      };
    });
  }, []);
  const plug = (name: string, on: boolean) => {
    const next = on
      ? unplugged.filter((one) => one !== name)
      : [...unplugged, name];
    if (me)
      localStorage.setItem(
        "kit-disabled:" + me.person.id,
        JSON.stringify(next),
      );
    setUnplugged(next);
  };
  const usable = useMemo(() => {
    const types = new Set<string>([
      ...(me?.sharedKeys ?? []),
      ...keys.map(({ type }) => type),
    ]);
    return models.filter(({ harness }) =>
      keysFor[harness].some((type) => types.has(type)),
    );
  }, [me, keys, models]);

  if (!me)
    return <p className="starting">{problem ?? <Sign of="harness" />}</p>;
  const isUp = (id: string) => health.find((one) => one.id === id)?.up ?? true;
  const remove = async (id: string, title: string) => {
    if (!confirm(`Delete "${title}"? It cannot be brought back.`)) return;
    await client.deleteConversation(id);
    if (place.id === id) go("chat");
    await refresh();
  };

  return (
    <div
      className="app"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          document.querySelector<HTMLButtonElement>(".menu")?.focus();
        }
      }}
      data-workspace={shown !== undefined}
      data-menu={menuOpen}
    >
      {menuOpen && (
        <button
          className="shade"
          type="button"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <nav aria-label="Agent Kit">
        <p className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M4 4h11v11H4zM17 4h11v11H17zM4 17h11v11H4z" />
            <circle cx="22.5" cy="22.5" r="5.5" />
          </svg>
          Agent Kit
        </p>
        <button type="button" className="new" onClick={() => go("chat")}>
          <Icon of="new" /> New chat
        </button>
        <button
          type="button"
          aria-current={place.page === "tour" ? "page" : undefined}
          onClick={() => go("tour")}
        >
          <Icon of="tour" /> Take the tour
        </button>
        <button
          type="button"
          aria-current={place.page === "kit" ? "page" : undefined}
          onClick={() => go("kit")}
        >
          <Icon of="kit" /> Your kit
        </button>
        <h2>Products</h2>
        {me.products.map(({ id }) => (
          <button
            key={id}
            type="button"
            aria-pressed={shown === id}
            onClick={() => visit(id)}
          >
            <Sign of={id} />
            {me.products.find((one) => one.id === id)?.name}
            {!isUp(id) && <em>Not running</em>}
          </button>
        ))}
        <h2>Chats</h2>
        <ul className="chats">
          {conversations.map(({ id, title }) => (
            <li key={id}>
              <button
                type="button"
                aria-current={place.id === id ? "page" : undefined}
                onClick={() => go("chat", id)}
              >
                <span>{title || "Untitled"}</span>
              </button>
              <button
                type="button"
                className="bare"
                aria-label={`Delete ${title || "this chat"}`}
                onClick={() => remove(id, title || "Untitled")}
              >
                <Icon of="bin" />
              </button>
            </li>
          ))}
          {conversations.length === 0 && (
            <li className="none">Your chats will be here.</li>
          )}
        </ul>
        <div className="person">
          <span className="avatar">
            {me.person.name.replace(/(\w)\w*\s*/g, "$1").slice(0, 2)}
          </span>
          <p>
            <b>{me.person.name}</b>
            <a href={me.accessUrl} target="_blank" rel="noreferrer">
              {me.organizations[0]?.name ?? "Account"}
            </a>
          </p>
          <form method="post" action="/access/signout">
            <button type="submit" className="bare">
              Sign out
            </button>
          </form>
        </div>
      </nav>

      <main>
        <button
          type="button"
          className="bare menu"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => {
            setMenuOpen(!menuOpen);
            if (!menuOpen)
              requestAnimationFrame(() =>
                document.querySelector<HTMLButtonElement>("nav .new")?.focus(),
              );
          }}
        >
          <Icon of="menu" />
        </button>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {place.page === "chat" && (
          <Chat
            key={place.id ?? "new"}
            me={me}
            id={place.id}
            models={usable}
            plugs={plugs}
            unplugged={unplugged}
            shown={shown}
            onPlug={plug}
            onStarted={(id) => {
              go("chat", id);
              void refresh();
            }}
            onOpen={visit}
            onPage={go}
          />
        )}
        {place.page === "kit" && (
          <Kit
            me={me}
            health={health}
            keys={keys}
            plugs={plugs}
            unplugged={unplugged}
            onPlug={plug}
            onChanged={refresh}
            onOpen={visit}
          />
        )}
        {/* Stays, so that it goes on while somebody looks elsewhere. */}
        <div className="pane" hidden={place.page !== "tour"}>
          <Story
            parserUp={isUp("doc-parser")}
            onOpen={({ product, path }) => visit(product, path)}
            onKeys={() => go("kit")}
          />
        </div>
      </main>
      <Workspace
        products={me.products}
        frames={frames}
        shown={shown}
        onShow={visit}
        onClose={() => setShown(undefined)}
      />
    </div>
  );
}
