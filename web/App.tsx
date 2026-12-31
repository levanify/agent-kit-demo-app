import { useEffect } from "react";
import { Chat } from "./Chat.tsx";
import { isNarrow } from "./commands.ts";
import { Icon, Sign } from "./icons.tsx";
import { Kit } from "./Kit.tsx";
import { useProgram } from "./program.ts";
import { Story } from "./Story.tsx";
import { isUp } from "./state.ts";
import { Workspace } from "./Workspace.tsx";

export function App() {
  const [model, tell] = useProgram();
  const { conversations, isMenuOpen, me, place, problem, shown } = model;
  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") tell({ type: "menu", isOpen: false, byKey: true });
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isMenuOpen, tell]);

  if (!me) return <p className="starting">{problem ?? <Sign of="harness" />}</p>;
  const go = (page: "chat" | "tour" | "kit", id?: string) =>
    tell({ type: "go", page, ...(id && { id }), isNarrow: isNarrow() });

  return (
    <div className="app" data-workspace={shown !== undefined} data-menu={isMenuOpen}>
      {isMenuOpen && (
        <button
          className="shade"
          type="button"
          aria-label="Close menu"
          onClick={() => tell({ type: "menu", isOpen: false })}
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
        {me.products.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={shown === id}
            onClick={() => tell({ type: "visit", product: id })}
          >
            <Sign of={id} />
            {name}
            {!isUp(model, id) && <em>Not running</em>}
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
                onClick={() => tell({ type: "remove", id, title: title || "Untitled" })}
              >
                <Icon of="bin" />
              </button>
            </li>
          ))}
          {conversations.length === 0 && <li className="none">Your chats will be here.</li>}
        </ul>
        <div className="person">
          <span className="avatar">{me.person.name.replace(/(\w)\w*\s*/g, "$1").slice(0, 2)}</span>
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
          aria-expanded={isMenuOpen}
          onClick={() => tell({ type: "menu", isOpen: !isMenuOpen })}
        >
          <Icon of="menu" />
        </button>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {place.page === "chat" && (
          <Chat key={place.id ?? "new"} model={model} me={me} tell={tell} />
        )}
        {place.page === "kit" && <Kit model={model} me={me} tell={tell} />}
        {/* Stays, so that it goes on while somebody looks elsewhere. */}
        <div className="pane" hidden={place.page !== "tour"}>
          <Story model={model} tell={tell} />
        </div>
      </main>
      <Workspace model={model} me={me} tell={tell} />
    </div>
  );
}
