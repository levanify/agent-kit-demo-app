/** What a conversation has: messages, what tools did, and what an agent asks. */
import type { Answer, Request as Asking, ViewItem } from "@levanify/harness-client";
import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Me } from "./api.ts";
import { Icon, Sign } from "./icons.tsx";

type Found = Me["products"][number] | undefined;
/** The last thing with an address of its own that a tool gave back. */
export function madeIn(
  items: readonly ViewItem[],
  productOf: (server: string | undefined, name: string) => Found,
) {
  for (const item of items.toReversed()) {
    if (item.type !== "tool" || item.status !== "completed" || !item.output) continue;
    const product = productOf(item.server, item.name);
    const at = product ? item.output.indexOf(`${product.url}/`) : -1;
    if (!product || at < 0) continue;
    const [address = ""] = item.output.slice(at).split(/["'\s\\<>)]/);
    const path = address.slice(product.url.length);
    if (path.length > 1) return { product: product.id, path };
  }
  return undefined;
}

/** What the user wrote, with the files that they added below it. */
function Asked({ text }: { text: string }) {
  const files = [...text.matchAll(/\n\[File: (.+)\]/g)].flatMap(([, name]) => name ?? []);
  return (
    <div className="asked">
      {text.replace(/\n\[File: .+\]/g, "")}
      {files.length > 0 && (
        <ul className="files">
          {files.map((name) => (
            <li key={name}>
              <Sign of="doc-parser" />
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const words = (name: string) =>
  name.replaceAll("_", " ").replace(/^\w/, (first) => first.toUpperCase());
export function Item({ item, product }: { item: ViewItem; product: Found }) {
  if (item.type === "message")
    return item.role === "user" ? (
      <Asked text={item.text} />
    ) : (
      <div className="said">
        <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
      </div>
    );
  if (item.type !== "tool") return null;
  return (
    <details className="tool" data-status={item.status}>
      <summary>
        {product ? <Sign of={product.id} /> : <Icon of="kit" />}
        {product && <b>{product.name}</b>}
        {words(item.name)}
        <small>
          {item.status === "running"
            ? "Working…"
            : item.status === "completed"
              ? "Done"
              : item.status}
        </small>
      </summary>
      <pre>{JSON.stringify(item.input, null, 2)}</pre>
      {item.output && <pre>{item.output}</pre>}
    </details>
  );
}

export function Ask({
  request,
  product,
  onAnswer,
}: {
  request: Asking;
  product: Found;
  onAnswer(answer: Answer): void;
}) {
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  if (request.type === "question")
    return (
      <div className="ask">
        {request.questions.map(({ id, text, options }) => (
          <fieldset key={id}>
            <legend>{text}</legend>
            {options.map(({ label }) => (
              <label key={label}>
                <input
                  type="radio"
                  name={id}
                  onChange={() => setChosen((all) => ({ ...all, [id]: [label] }))}
                />
                {label}
              </label>
            ))}
          </fieldset>
        ))}
        <button
          type="button"
          className="main"
          onClick={() => onAnswer({ type: "question", answers: chosen })}
        >
          Answer
        </button>
      </div>
    );
  const { server, name, input } = request;
  const decide = (decision: "allow" | "allow_always" | "deny") =>
    onAnswer({ type: "approval", decision });
  return (
    <div className="ask">
      <div className="eyebrow">Approval required</div>
      <p>
        {product && <Sign of={product.id} />}
        <span>
          <b>{words(name)}</b>
          {(product || server) && ` in ${product?.name ?? server}`}?
        </span>
      </p>
      <details>
        <summary>Review inputs</summary>
        <pre>{JSON.stringify(input, null, 2)}</pre>
      </details>
      <div className="actions">
        <button type="button" className="main" onClick={() => decide("allow")}>
          Allow once
        </button>
        <button type="button" onClick={() => decide("allow_always")}>
          Always in this chat
        </button>
        <button type="button" onClick={() => decide("deny")}>
          Deny
        </button>
      </div>
    </div>
  );
}
