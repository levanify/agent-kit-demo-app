import {
  type Answer,
  createHarnessClient,
  type Model,
  type Request as Asked,
  type ViewItem,
} from "@levanify/harness-client";
import { useConversation } from "@levanify/harness-client/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

const client = createHarnessClient({ baseUrl: location.origin });
const instructions = `You work beside the user in one window, at a small company, Halden Bikes. The products there show your changes at once, so say briefly what you did.
- brain: what the company knows. Look here before you answer questions about the company, and name the source.
- tables: bases with records. office: spreadsheets, documents and slides. whiteboard: boards. sites: small websites.
- memory: what you know about this user.`;
const ideas = [
  "Which lines of the Voltra quote cost the most? Add a chart to the Fjord budget.",
  "Put the terms of the Voltra quote on the launch board as sticky notes.",
  "Until when is the quote valid, and who decides?",
];

export function Chat({ canChat, place }: { canChat: boolean; place: string }) {
  const [models, setModels] = useState<readonly Model[]>([]);
  const [model, setModel] = useState("");
  const [id, setId] = useState(() => localStorage.getItem("conversation") ?? undefined);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string>();
  const chat = useConversation(client, id);
  const thread = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canChat) return;
    client.models().then(
      (offer) => {
        setModels(offer.models);
        setModel((now) => now || offer.models[0]?.id || "");
      },
      (error: Error) => setProblem(error.message),
    );
  }, [canChat]);
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [chat.view]);

  async function send(words: string) {
    if (!words.trim()) return;
    setProblem(undefined);
    try {
      const target = id ?? (await client.createConversation({ instructions })).id;
      const context = place === "story" ? undefined : `The user is looking at ${place}.`;
      await client.send(target, { model, text: words, ...(context && { context }) });
      setText("");
      localStorage.setItem("conversation", target);
      setId(target);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }
  const startOver = () => {
    localStorage.removeItem("conversation");
    setId(undefined);
  };
  const answer = (request: string, given: Answer) =>
    chat.answer(request, given).catch((error: Error) => setProblem(error.message));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(text);
  };

  if (!canChat)
    return (
      <div className="nochat">
        <h2>Chat needs a model</h2>
        <p>
          Put a key in <code>.env</code> and start again:
        </p>
        <pre>ANTHROPIC_API_KEY=…</pre>
        <p>
          <code>OPENAI_API_KEY</code> and <code>GEMINI_API_KEY</code> work too. With several, you can
          switch models in the middle of a conversation.
        </p>
        <p>The story runs without one, up to its last step.</p>
      </div>
    );
  return (
    <div className="chat">
      <div className="thread" ref={thread}>
        {chat.view.turns.length === 0 && (
          <ul className="ideas">
            {ideas.map((idea) => (
              <li key={idea}>
                <button type="button" onClick={() => send(idea)}>
                  {idea}
                </button>
              </li>
            ))}
          </ul>
        )}
        {chat.view.turns.map((turn) => (
          <section key={turn.id}>
            {turn.items.map((item) => (
              <Item key={item.id} item={item} />
            ))}
            {turn.requests.map((request) => (
              <Ask key={request.id} request={request} onAnswer={(given) => answer(request.id, given)} />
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
      {(problem ?? chat.error) && (
        <p className="problem" role="alert">
          {problem ?? chat.error?.message}
        </p>
      )}
      <form onSubmit={submit}>
        <textarea
          aria-label="Message"
          placeholder="Ask for something across your products"
          rows={3}
          value={text}
          onChange={({ target }) => setText(target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
          }}
        />
        <div className="actions">
          <select aria-label="Model" value={model} onChange={({ target }) => setModel(target.value)}>
            {models.map(({ id: one, label }) => (
              <option key={one} value={one}>
                {label}
              </option>
            ))}
          </select>
          {id && (
            <button type="button" className="quiet" onClick={startOver}>
              New chat
            </button>
          )}
          {chat.running ? (
            <button type="button" onClick={() => chat.interrupt()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="main" disabled={!text.trim()}>
              Send
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function Item({ item }: { item: ViewItem }) {
  if (item.type === "message")
    return item.role === "user" ? (
      <p className="asked">{item.text}</p>
    ) : (
      <div className="said">
        <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
      </div>
    );
  if (item.type !== "tool") return null;
  return (
    <details className="tool">
      <summary>
        {item.server ? `${item.server}: ` : ""}
        {item.name}
        {item.status === "running" ? " …" : item.status === "completed" ? "" : ` (${item.status})`}
      </summary>
      <pre>{JSON.stringify(item.input, null, 2)}</pre>
      {item.output && <pre>{item.output}</pre>}
    </details>
  );
}

function Ask({ request, onAnswer }: { request: Asked; onAnswer(answer: Answer): void }) {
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
        <button type="button" onClick={() => onAnswer({ type: "question", answers: chosen })}>
          Answer
        </button>
      </div>
    );
  const { server, name, input } = request;
  const decide = (decision: "allow" | "allow_always" | "deny") => onAnswer({ type: "approval", decision });
  return (
    <div className="ask">
      <p>
        Use <b>{name}</b>
        {server && ` in ${server}`}?
      </p>
      <details>
        <summary>With what</summary>
        <pre>{JSON.stringify(input, null, 2)}</pre>
      </details>
      <div className="actions">
        <button type="button" className="main" onClick={() => decide("allow")}>
          Allow
        </button>
        <button type="button" onClick={() => decide("allow_always")}>
          Always in this chat
        </button>
        <button type="button" onClick={() => decide("deny")}>
          No
        </button>
      </div>
    </div>
  );
}
