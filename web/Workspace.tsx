import { useState } from "react";
import type { Me, ProductId } from "./api.ts";
import { Icon, Sign } from "./icons.tsx";

/** The products beside the chat, one tab for each that was opened. */
export function Workspace(props: {
  products: Me["products"];
  frames: Partial<Record<ProductId, { path: string; visit: number }>>;
  shown: ProductId | undefined;
  onShow(product: ProductId): void;
  onClose(): void;
}) {
  const { products, frames, shown, onShow, onClose } = props;
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [isWide, setWide] = useState(false);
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
              onClick={() => onShow(id)}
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
          onClick={() => setWide(!isWide)}
        >
          <Icon of="wide" />
        </button>
        <button type="button" className="bare" aria-label="Close" onClick={onClose}>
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
              {!ready[key] && (
                <p className="opening">
                  <Sign of={id} />
                  Opening {name}…
                </p>
              )}
              <iframe
                title={name}
                // Through the product's sign-in: already signed in to Agent Access, nobody sees it.
                src={`${url}/access/signin?return=${encodeURIComponent(frame.path)}`}
                onLoad={() => setReady((all) => ({ ...all, [key]: true }))}
                allow="clipboard-read; clipboard-write; fullscreen"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
