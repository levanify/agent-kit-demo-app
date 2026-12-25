import { useCallback, useEffect, useState } from "react";
import { api, type Health, type Me, type ProductId } from "./api.ts";
import { Chat } from "./Chat.tsx";
import { Story } from "./Story.tsx";

type Place = "story" | ProductId;
export interface Goal {
  product: ProductId;
  path: string;
}

const about: Record<ProductId, string> = {
  tables: "Records, views and forms",
  office: "Spreadsheets, documents, slides",
  whiteboard: "Boards to draw on together",
  sites: "Small websites with data",
  brain: "What the company knows",
  memory: "What agents know about you",
};
const order: ProductId[] = ["tables", "office", "whiteboard", "sites", "brain", "memory"];

export function App() {
  const [me, setMe] = useState<Me>();
  const [health, setHealth] = useState<Health[]>([]);
  const [place, setPlace] = useState<Place>("story");
  /** What each frame shows. A product has a frame from its first visit on, so that nothing in it is lost. */
  const [frames, setFrames] = useState<Partial<Record<ProductId, { path: string; visit: number }>>>({});
  const [chatOpen, setChatOpen] = useState(
    // On a small screen it would cover the page.
    () => innerWidth > 1080 && localStorage.getItem("chat") !== "closed",
  );
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    const look = () =>
      Promise.all([api<Me>("/me").then(setMe), api<Health[]>("/health").then(setHealth)]).then(
        () => setProblem(undefined),
        (error: Error) => setProblem(error.message),
      );
    void look();
    const timer = setInterval(look, 15_000);
    return () => clearInterval(timer);
  }, []);

  const visit = useCallback((product: ProductId, path?: string) => {
    setPlace(product);
    setFrames((all) => {
      const now = all[product];
      if (now && path === undefined) return all;
      return { ...all, [product]: { path: path ?? "/", visit: (now?.visit ?? 0) + 1 } };
    });
  }, []);
  const toggleChat = () => {
    localStorage.setItem("chat", chatOpen ? "closed" : "open");
    setChatOpen(!chatOpen);
  };

  if (!me)
    return <p className="starting">{problem ?? "Opening…"}</p>;
  const isUp = (id: string) => health.find((one) => one.id === id)?.up ?? true;
  const missing = me.products.filter(({ allowed }) => !allowed);

  return (
    <div className="app" data-chat={chatOpen ? "open" : "closed"}>
      <nav aria-label="Products">
        <p className="brand">Agent Kit</p>
        <button
          type="button"
          aria-current={place === "story" ? "page" : undefined}
          onClick={() => setPlace("story")}
        >
          The story
          <small>One quote, nine SDKs</small>
        </button>
        <hr />
        {order.map((id) => {
          const product = me.products.find((one) => one.id === id);
          return (
            <button
              key={id}
              type="button"
              aria-current={place === id ? "page" : undefined}
              onClick={() => visit(id)}
            >
              <span>
                {product?.name}
                {!isUp(id) && <em>Not running</em>}
              </span>
              <small>{about[id]}</small>
            </button>
          );
        })}
        <div className="person">
          <b>{me.person.name}</b>
          <small>{me.organizations.map(({ name }) => name).join(", ")}</small>
          <a href={me.accessUrl} target="_blank" rel="noreferrer">
            People and agents
          </a>
          <form method="post" action="/access/signout">
            <button type="submit" className="plain">
              Sign out
            </button>
          </form>
        </div>
      </nav>

      <main>
        <header>
          <p>{place === "story" ? "The story" : me.products.find(({ id }) => id === place)?.name}</p>
          {place !== "story" && (
            <a href={me.products.find(({ id }) => id === place)?.url} target="_blank" rel="noreferrer">
              Open in a tab
            </a>
          )}
          <button type="button" className="quiet" aria-expanded={chatOpen} onClick={toggleChat}>
            {chatOpen ? "Hide chat" : "Show chat"}
          </button>
        </header>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {missing.length > 0 && (
          <section className="allow">
            <p>
              This app works in the other products as your agent, and only where you say yes. You can
              take it back under <i>People and agents</i>.
            </p>
            <ul>
              {missing.map(({ id, name, allowPage }) => (
                <li key={id}>{allowPage && <a href={allowPage}>Allow {name}</a>}</li>
              ))}
            </ul>
          </section>
        )}
        <div className="pane" hidden={place !== "story"}>
          <Story parserUp={isUp("doc-parser")} onOpen={({ product, path }) => visit(product, path)} />
        </div>
        {order.map((id) => {
          const frame = frames[id];
          const product = me.products.find((one) => one.id === id);
          if (!frame || !product) return null;
          // Through the product's sign-in: already signed in to Agent Access, nobody sees it.
          const address = `${product.url}/access/signin?return=${encodeURIComponent(frame.path)}`;
          return (
            <iframe
              key={`${id}-${frame.visit}`}
              title={product.name}
              src={address}
              hidden={place !== id}
              allow="clipboard-read; clipboard-write; fullscreen"
            />
          );
        })}
      </main>
      <aside aria-label="Chat" hidden={!chatOpen}>
        <Chat canChat={me.canChat} place={place} />
      </aside>
    </div>
  );
}
