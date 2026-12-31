import { Icon, Sign } from "./icons.tsx";
import type { Tell } from "./program.ts";
import type { Model } from "./state.ts";
import type { Me } from "./types.ts";

/** The products beside the chat, one tab for each that was opened. */
export function Workspace({ model, me, tell }: { model: Model; me: Me; tell: Tell }) {
  const { frames, isWide, loaded, shown } = model;
  const { products } = me;
  const opened = products.filter(({ id }) => frames[id]);
  const current = products.find(({ id }) => id === shown);
  return (
    <section className="workspace" aria-label="Workspace" hidden={!shown} data-wide={isWide}>
      <header>
        <div role="tablist">
          {opened.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === shown}
              onClick={() => tell({ type: "visit", product: id })}
            >
              <Sign of={id} />
              {name}
            </button>
          ))}
        </div>
        {current && (
          <a
            className="bare"
            href={current.url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${current.name} in a tab`}
          >
            <Icon of="out" />
          </a>
        )}
        <button
          type="button"
          className="bare"
          aria-label={isWide ? "Beside the chat" : "Full width"}
          aria-pressed={isWide}
          onClick={() => tell({ type: "wide", isWide: !isWide })}
        >
          <Icon of="wide" />
        </button>
        <button
          type="button"
          className="bare"
          aria-label="Close"
          onClick={() => tell({ type: "close" })}
        >
          <Icon of="close" />
        </button>
      </header>
      <div className="frames">
        {opened.map(({ id, name, url }) => {
          const frame = frames[id];
          if (!frame) return null;
          const key = `${id}-${frame.visit}`;
          return (
            <div key={key} hidden={id !== shown}>
              {!loaded.includes(key) && (
                <p className="opening">
                  <Sign of={id} />
                  Opening {name}…
                </p>
              )}
              <iframe
                title={name}
                // Through the product's sign-in: already signed in to Agent Access, nobody sees it.
                src={`${url}/access/signin?return=${encodeURIComponent(frame.path)}`}
                onLoad={() => tell({ type: "loaded", frame: key })}
                allow="clipboard-read; clipboard-write; fullscreen"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
