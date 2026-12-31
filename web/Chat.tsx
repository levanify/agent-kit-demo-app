/** A chat: what was said, and what somebody writes now. */
import type { Answer } from "@levanify/harness-client";
import { useConversation } from "@levanify/harness-client/react";
import { type FormEvent, useCallback, useEffect, useRef } from "react";
import { client } from "./client.ts";
import { isNarrow } from "./commands.ts";
import { Home } from "./Home.tsx";
import { Ask, Item, madeIn } from "./Items.tsx";
import { Icon, Sign } from "./icons.tsx";
import type { Tell } from "./program.ts";
import { chosenModel, type Model, usableModels } from "./state.ts";
import type { Me } from "./types.ts";

export function Chat({ model, me, tell }: { model: Model; me: Me; tell: Tell }) {
  const { draft, plugs, unplugged } = model;
  const { id } = model.place;
  const { files, problem, reading, text, visit } = draft;
  const chat = useConversation(client, id);
  const thread = useRef<HTMLDivElement>(null);
  const chosen = chosenModel(model);
  /** Product by the name that a tool call has. */
  const productOf = useCallback(
    (server: string | undefined, name?: string) =>
      server === "agent-kit" ? me.products.find((p) => name?.startsWith(`${p.id}_`)) : undefined,
    [me],
  );

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [chat.view]);
  // Shows what the agent makes, while it works.
  const made = chat.running ? madeIn(chat.view.turns.at(-1)?.items ?? [], productOf) : undefined;
  const { product: madeWith, path: madeAt } = made ?? {};
  useEffect(() => {
    if (madeWith && madeAt) tell({ type: "visit", product: madeWith, path: madeAt });
  }, [madeWith, madeAt, tell]);

  const answer = (request: string, given: Answer) =>
    chat
      .answer(request, given)
      .catch((error: Error) => tell({ type: "unsent", visit, problem: error.message }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    tell({ type: "send" });
  };

  const composer = (
    <form className="composer" onSubmit={submit}>
      {(files.length > 0 || reading) && (
        <ul className="files">
          {files.map(({ name }, at) => (
            <li key={`${name}-${at}`}>
              <Sign of="doc-parser" />
              {name}
              <button
                type="button"
                className="bare"
                aria-label={`Remove ${name}`}
                onClick={() => tell({ type: "drop", at })}
              >
                <Icon of="close" />
              </button>
            </li>
          ))}
          {reading && (
            <li className="now">
              <Sign of="doc-parser" />
              Reading {reading}…
            </li>
          )}
        </ul>
      )}
      <textarea
        aria-label="Message"
        placeholder={
          id
            ? "Reply, or ask for something else"
            : "Ask your agent to research, build or update something…"
        }
        rows={id ? 1 : 2}
        value={text}
        onChange={({ target }) => tell({ type: "wrote", text: target.value })}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing)
            submit(event);
        }}
      />
      <div>
        <label className="bare" title="Add a file. Doc Parser reads it">
          <Icon of="attach" />
          <input
            type="file"
            aria-label="Add a file"
            multiple
            onChange={({ target }) => {
              tell({ type: "add", files: [...(target.files ?? [])] });
              target.value = "";
            }}
          />
        </label>
        {!id && (
          <fieldset aria-label="Products in this chat">
            {plugs.map(({ name, label, allowed, page }) => {
              if (name !== "agent-kit") return null;
              const isOn = allowed !== null && !unplugged.includes(name);
              return allowed ? (
                <button
                  key={name}
                  type="button"
                  aria-pressed={isOn}
                  title={`${label} is ${isOn ? "on" : "off"}`}
                  aria-label={label}
                  onClick={() => tell({ type: "plug", name, isOn: !isOn })}
                >
                  <Icon of="kit" />
                </button>
              ) : (
                <a key={name} href={page} title={`Allow ${label}`} aria-label={`Allow ${label}`}>
                  <Icon of="kit" />
                </a>
              );
            })}
          </fieldset>
        )}
        <span className="space" />
        {chosen ? (
          <select
            aria-label="Model"
            value={chosen.id}
            onChange={({ target }) => tell({ type: "model", id: target.value })}
          >
            {usableModels(model).map(({ id: one, label }) => (
              <option key={one} value={one}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            className="plain"
            onClick={() => tell({ type: "go", page: "kit", isNarrow: isNarrow() })}
          >
            Add a model key
          </button>
        )}
        {chat.running ? (
          <button type="button" className="send" aria-label="Stop" onClick={() => chat.interrupt()}>
            <Icon of="stop" />
          </button>
        ) : (
          <button
            type="submit"
            className="send"
            aria-label="Send"
            disabled={(!text.trim() && !files.length) || reading !== undefined}
          >
            <Icon of="send" />
          </button>
        )}
      </div>
    </form>
  );
  const failure = (problem ?? chat.error) && (
    <p className="problem" role="alert">
      {problem ?? chat.error?.message}
    </p>
  );

  if (!id)
    return (
      <Home
        me={me}
        onIdea={(idea) => tell({ type: "idea", text: idea })}
        onTour={() => tell({ type: "go", page: "tour", isNarrow: isNarrow() })}
      >
        {composer}
        {failure}
      </Home>
    );
  return (
    <div className="chat">
      <div className="thread" ref={thread}>
        {chat.view.turns.map((turn) => (
          <section key={turn.id}>
            {turn.items.map((item) => (
              <Item
                key={item.id}
                item={item}
                product={item.type === "tool" ? productOf(item.server, item.name) : undefined}
              />
            ))}
            {[
              ...new Map(
                turn.items
                  .flatMap((item) => madeIn([item], productOf) ?? [])
                  .map((one) => [one.product, one]),
              ).values(),
            ].map(({ product, path }) => (
              <button
                key={product}
                type="button"
                className="made"
                onClick={() => tell({ type: "visit", product, path })}
              >
                <Sign of={product} />
                <span>
                  <b>{me.products.find((one) => one.id === product)?.name}</b>
                  Open in workspace
                </span>
              </button>
            ))}
            {turn.requests.map((request) => (
              <Ask
                key={request.id}
                request={request}
                product={request.type === "question" ? undefined : productOf(request.server)}
                chosen={draft.answers[request.id] ?? {}}
                onChoose={(question, label) =>
                  tell({ type: "pick", request: request.id, question, label })
                }
                onAnswer={(given) => answer(request.id, given)}
              />
            ))}
            {!turn.result && turn.requests.length === 0 && <p className="now">Working…</p>}
            {turn.result?.status === "failed" && (
              <p className="problem" role="alert">
                {turn.result.message}
              </p>
            )}
          </section>
        ))}
      </div>
      {failure}
      {composer}
    </div>
  );
}
