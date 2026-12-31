/** What this app answers over HTTP: its page, the API of the page, and the chat. */

import type { Identity } from "@agent-access/client/effect";
import {
  type Ask,
  httpApp,
  Invalid,
  type Refusals,
  route,
  TooLarge,
  usualRefusals,
  within,
} from "@agent-kit/product/effect";
import { Context, Effect } from "effect";
import * as actions from "./actions.ts";

/** Who asks. */
class Asker extends Context.Service<Asker, Identity>()("demo/Asker") {}
const signedIn = ({ request }: Ask) =>
  Effect.map(actions.whoAsks(request), (who) => Context.make(Asker, who));

const ALL = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
const json = Effect.map((data: object) => Response.json(data));
const notFound = () =>
  Effect.succeed(
    new Response("404 Not Found", {
      ...{ status: 404, headers: { "content-type": "text/plain; charset=UTF-8" } },
    }),
  );

const readFile = Effect.fn("readFile")(function* ({ form }: Ask) {
  const choose = new Invalid({ message: "Choose a file." });
  const sent = yield* Effect.mapError(form, (no) => (no.status === 413 ? no : choose));
  const file = sent.get("file");
  if (!(file instanceof File)) return yield* choose;
  const bytes = yield* Effect.tryPromise({ try: () => file.bytes(), catch: () => choose });
  return yield* actions.readFile(file.name, bytes);
});

/** The page shows only the message. */
const refusals: Refusals = {
  ...usualRefusals,
  tooLarge: new TooLarge({ message: "This is too large. A file may have 25 MB." }),
  broken: {
    ...{ _tag: "Broken", status: 502, code: "internal" },
    message: "That did not work. The log of the demo says why.",
  },
  json: ({ message }) => ({ error: { message } }),
};

/** The chat holds each request to a limit of its own. */
const chat = { maxBytes: Number.POSITIVE_INFINITY };
const answerChat = ({ request }: Ask) => actions.chat(request);

const page = Effect.fnUntraced(function* ({ request }: Ask) {
  const isRead = request.method === "GET" || request.method === "HEAD";
  return (isRead && (yield* actions.pageAt(request))) || (yield* notFound());
});

export const app = httpApp({
  refusals,
  before: ({ request }) => actions.accessPages(request),
  routes: [
    route("GET", "/", page),
    ...within("", signedIn, [
      route("GET", "/api/me", () => json(Effect.flatMap(Asker, actions.me))),
      route("GET", "/api/health", () => json(actions.health)),
      route("GET", "/api/sample.pdf", () =>
        Effect.map(
          actions.samplePdf,
          (bytes) =>
            new Response(new Uint8Array(bytes), { headers: { "content-type": "application/pdf" } }),
        ),
      ),
      route("POST", "/api/read", (ask) => json(readFile(ask)), { maxBytes: 25_000_000 }),
      route("GET", "/api/story", () => json(Effect.flatMap(Asker, actions.tourOf))),
      route("POST", "/api/story/restart", () => json(Effect.flatMap(Asker, actions.restartTour))),
      route("POST", "/api/story/:step", ({ params, header }) =>
        json(
          Effect.flatMap(Asker, (who) =>
            actions.takeStep(params.step ?? "", who, header("cookie") ?? ""),
          ),
        ),
      ),
      route(ALL, "/api", notFound),
      route(ALL, "/api/*", notFound),
    ]),
    route(ALL, "/health", answerChat, chat),
    route(ALL, "/healthz", answerChat, chat),
    route(ALL, "/v1", answerChat, chat),
    route(ALL, "/v1/*", answerChat, chat),
  ],
  missing: page,
});
