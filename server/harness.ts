/**
 * The chat: Agent Harness, in this program. Only this file knows its packages, which are made of promises.
 * A later version of them changes nothing else here.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { join } from "node:path";
import type { Pass } from "@agent-access/client";
import { Stopping, streamed } from "@agent-kit/product/effect";
import { createHarnessClient } from "@levanify/harness-client";
import { applyEvent, emptyView } from "@levanify/harness-core";
import { createHarnessServer, projectOf } from "@levanify/harness-server";
import { Context, Deferred, Effect, Layer, Redacted, Schema, Stream } from "effect";
import { Store } from "../kit/src/store.ts";
import { Demo } from "./demo.ts";
import { Registered } from "./people.ts";

export { projectOf };

type SharedKey = NonNullable<Parameters<typeof createHarnessServer>[0]["sharedKeys"]>[number];

/** The chat did not do what the tour asked of it. */
export class ChatFailed extends Schema.TaggedError<ChatFailed, { readonly brand: unique symbol }>()(
  "ChatFailed",
  { message: Schema.String },
) {}
const failed = (cause: unknown) =>
  new ChatFailed({ message: cause instanceof Error ? cause.message : String(cause) });

export interface Question {
  /** The session of the person who asks. */
  readonly cookie: string;
  readonly organization: string;
  readonly text: string;
}
export interface Answered {
  readonly model: string;
  readonly text: string;
  /** The products that the model worked in. */
  readonly used: readonly string[];
}
export interface Chatting {
  /** The kinds of models that this server pays for. */
  readonly sharedKeys: readonly string[];
  readonly answer: (request: Request) => Effect.Effect<Response, ChatFailed>;
  /** One turn, in a conversation of its own. Null when there is no key for any model. */
  readonly ask: (question: Question) => Effect.Effect<Answered | null, ChatFailed>;
}

/** Which keys can pay for the models of a lab. */
const keysFor = {
  claude: ["anthropic", "bedrock"],
  codex: ["openai"],
  antigravity: ["gemini"],
};

const open = Effect.gen(function* () {
  const { anthropic, anthropicUrl, openai, gemini, ...demo } = yield* Demo;
  const { people, freshPasses } = yield* Registered;
  const masterKey = Redacted.value(yield* (yield* Store).secret("harness-master-key"));
  const stopping = yield* Stopping;
  const sharedKeys: SharedKey[] = [
    ...(anthropic
      ? [
          {
            ...{ type: "anthropic" as const, apiKey: Redacted.value(anthropic) },
            ...(anthropicUrl && { baseUrl: anthropicUrl }),
          },
        ]
      : []),
    ...(openai ? [{ type: "openai" as const, apiKey: Redacted.value(openai) }] : []),
    ...(gemini ? [{ type: "gemini" as const, apiKey: Redacted.value(gemini) }] : []),
  ];

  /** The way to a pass that belongs to the request which is answered now. */
  const requests = new AsyncLocalStorage<(person: string) => Promise<Pass | null>>();
  const passes = people.passes && {
    ...people.passes,
    get: (person: string, resource: string) =>
      resource === demo.kitResource
        ? (requests.getStore() ?? freshPasses())(person)
        : Promise.resolve(null),
  };
  const harness = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () =>
        createHarnessServer({
          ...{ people: { ...people, passes }, kit: demo.kitResource, origin: demo.appUrl },
          ...{ masterKey, dataDir: join(demo.data, "harness"), sharedKeys },
          trustedHosts: [
            new URL(demo.kitResource).host,
            ...(anthropicUrl ? [new URL(anthropicUrl).host] : []),
          ],
        }),
      catch: failed,
    }),
    ({ close }) =>
      Effect.tryPromise({ try: () => close(), catch: failed }).pipe(Effect.ignore({ log: true })),
  );
  const request = (given: Request) =>
    requests.run(freshPasses(), () => Promise.resolve(harness.app.request(given)));

  const answer = Effect.fn("Chat.answer")(function* (given: Request) {
    const response = yield* Effect.tryPromise({ try: () => request(given), catch: failed });
    const { body, status, headers } = response;
    if (!body || !headers.get("content-type")?.startsWith("text/event-stream")) return response;
    // It has no end of its own, and must not keep the program from stopping.
    const parts = Stream.fromReadableStream({ evaluate: () => body, onError: failed }).pipe(
      Stream.catchTag("ChatFailed", () => Stream.empty),
      Stream.interruptWhen(Deferred.await(stopping)),
    );
    return yield* streamed(parts, { status, headers });
  });

  const ask = Effect.fn("Chat.ask")(function* (question: Question) {
    const client = createHarnessClient({
      baseUrl: demo.appUrl,
      fetch: (input, init) => {
        const asked = new Request(input, init);
        asked.headers.set("cookie", question.cookie);
        asked.headers.set("origin", demo.appUrl);
        return request(asked);
      },
    });
    const say = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: failed });
    const [{ models }, own] = yield* Effect.all([say(client.models), say(client.keys)], {
      concurrency: 2,
    });
    const keys = new Set<string>([...sharedKeys, ...own].map(({ type }) => type));
    const usable = models.filter(({ harness }) => keysFor[harness].some((type) => keys.has(type)));
    const model = usable.find(({ id }) => id.includes("haiku")) ?? usable[0];
    if (!model) return null;
    const { organization, text } = question;
    const { id } = yield* say(() =>
      client.createConversation({
        ...{ approval: "auto", title: "The tour", organization, connections: ["agent-kit"] },
      }),
    );
    const { turnId } = yield* say(() => client.send(id, { model: model.id, text }));
    const events = Effect.acquireRelease(
      Effect.sync(() => new AbortController()),
      (gone) => Effect.sync(() => gone.abort()),
    ).pipe(
      Effect.map(({ signal }) => Stream.fromAsyncIterable(client.events(id, { signal }), failed)),
    );
    const view = yield* Stream.unwrap(events).pipe(
      Stream.takeUntil((event) => event.type === "turn.ended" && event.turnId === turnId),
      Stream.runFold(() => emptyView, applyEvent),
      Effect.timeoutOrElse({
        duration: "170 seconds",
        orElse: () => new ChatFailed({ message: "The model did not finish." }),
      }),
    );
    const turn = view.turns.find((one) => one.id === turnId);
    if (turn?.result?.status !== "completed")
      return yield* new ChatFailed({
        message:
          turn?.result?.status === "failed" ? turn.result.message : "The model did not finish.",
      });
    const used = turn.items.flatMap((item) =>
      item.type === "tool" && item.server === "agent-kit" ? (item.name.split("_")[0] ?? []) : [],
    );
    const said = turn.items.flatMap((item) =>
      item.type === "message" && item.role === "assistant" ? [item.text] : [],
    );
    return { model: model.label, text: said.at(-1) ?? "", used: [...new Set(used)] };
  });
  return { sharedKeys: sharedKeys.map(({ type }) => type), answer, ask };
});
export class Chat extends Context.Service<Chat, Chatting>()("demo/Chat") {
  static readonly layer = Layer.effect(Chat, open);
}
