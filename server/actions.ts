/** What the page asks, and what a request may do here. */
import { type Identity, People } from "@agent-access/client/effect";
import { DocParser } from "@agent-doc-parser/client/effect";
import { refusal } from "@agent-kit/product/effect";
import { Effect, Exit } from "effect";
import type { Health, Me, ReadFile } from "./api.ts";
import { Demo } from "./demo.ts";
import { Chat } from "./harness.ts";
import { Kit } from "./kit.ts";
import { Pages } from "./pages.ts";
import { Registered } from "./people.ts";
import { Started } from "./started.ts";
import { sample } from "./story/stage.ts";
import * as tour from "./story/tour.ts";
import { isStep } from "./story/types.ts";
import { isUp } from "./up.ts";

class SignedOut extends refusal<SignedOut>()("SignedOut", { status: 401, code: "signed_out" }) {}
class NotYours extends refusal<NotYours>()("NotYours", { status: 403, code: "not_allowed" }) {}
class NoSuchStep extends refusal<NoSuchStep>()("NoSuchStep", { status: 404, code: "not_found" }) {}
/** Something that this app needs did not do its part. */
class NotDone extends refusal<NotDone>()("NotDone", { status: 502, code: "unavailable" }) {}
const orNotDone = <A, E extends Error, R>(work: Effect.Effect<A, E, R>) =>
  work.pipe(
    Effect.tapError(({ message }) => Effect.logError(message)),
    Effect.mapError(({ message }) => new NotDone({ message })),
  );

/** The pages for signing in, and what agents are told. Null for anything else. */
export const accessPages = (request: Request) =>
  Effect.flatMap(People, ({ handle }) => handle(request));

/**
 * What came, without its cookie when it names another address than ours. No browser sends our cookie there, so whoever
 * does is a program that only says it is one.
 */
const cookieHere = Effect.fn("cookieHere")(function* (request: Request) {
  const { appUrl } = yield* Demo;
  if (!request.headers.has("cookie") || new URL(request.url).host === new URL(appUrl).host)
    return request;
  const without = new Request(request);
  without.headers.delete("cookie");
  return without;
});

/** Who sent this. Another site can make a browser send its cookie, but not name our address. */
export const whoAsks = Effect.fn("whoAsks")(function* (request: Request) {
  const who = yield* orNotDone((yield* People).who(yield* cookieHere(request)));
  if (!who) return yield* new SignedOut({ message: "Sign in first." });
  if (request.method !== "GET" && request.headers.get("origin") !== (yield* Demo).appUrl)
    return yield* new NotYours({ message: "This request came from another site." });
  return who;
});

/** The page itself is for who is signed in. The other files have nothing of anybody. */
export const pageAt = Effect.fn("pageAt")(function* (request: Request) {
  const { pathname } = new URL(request.url);
  const people = yield* People;
  if (pathname === "/" && !(yield* orNotDone(people.who(yield* cookieHere(request)))))
    return people.ask(request);
  return yield* (yield* Pages).at(pathname);
});

export const chat = Effect.fn("chat")(function* (request: Request) {
  return yield* orNotDone((yield* Chat).answer(yield* cookieHere(request)));
});

export const me = Effect.fn("me")(function* ({ person, organizations }: Identity) {
  const { accessUrl, appUrl, kitResource, products } = yield* Demo;
  const connection = yield* (yield* Kit).connect(person.id);
  const allowed = yield* orNotDone(connection.grant);
  // Without Kit, no product is allowed now. The page shows that it is down.
  const names = allowed ? yield* Effect.exit(connection.allowed) : Exit.succeed([]);
  const available = Exit.isSuccess(names) ? names.value : [];
  const allowPage = (yield* People).passes?.page(kitResource, `${appUrl}/`) ?? null;
  const said: Me = {
    person: { id: person.id, name: person.name, email: person.email },
    organizations: organizations.map(({ id, name, role }) => ({ id, name, role })),
    accessUrl,
    organization: (yield* Registered).organization,
    kit: { resource: kitResource, allowPage, allowed: !!allowed },
    sharedKeys: (yield* Chat).sharedKeys,
    products: products.map(({ id, name, url }) => ({
      ...{ id, name, url },
      allowed: available.includes(name) ? (allowed?.scopes ?? null) : null,
      allowPage,
    })),
  };
  return said;
}, Effect.scoped);

export const health = Effect.gen(function* () {
  const { accessUrl, docParserAt, kitOrigin, products } = yield* Demo;
  const problems = yield* (yield* Started).problems;
  const asked = [
    { id: "kit", url: `${kitOrigin}/healthz` },
    { id: "access", url: `${accessUrl}/readyz` },
    ...products.map(({ id, inside }) => ({ id, url: `http://127.0.0.1:${inside}/` })),
    { id: "doc-parser", url: `${docParserAt}/ready` },
  ];
  const said: Health = yield* Effect.forEach(
    asked,
    ({ id, url }) => Effect.map(isUp(url), (up) => ({ id, up, problem: problems[id] ?? null })),
    { concurrency: "unbounded" },
  );
  return said;
});

export const samplePdf = orNotDone(sample);
/** What somebody adds to a message. Nothing of it is kept here: the text goes back to the page. */
export const readFile = Effect.fn("readFile")(function* (name: string, bytes: Uint8Array) {
  const { text } = yield* orNotDone((yield* DocParser).parse(name, bytes));
  const said: ReadFile = { name, text };
  return said;
});

export const tourOf = ({ person }: Identity) => orNotDone(tour.resultsOf(person.id));
export const restartTour = ({ person }: Identity) => orNotDone(tour.restart(person.id));
export const takeStep = Effect.fn("takeStep")(function* (
  step: string,
  who: Identity,
  cookie: string,
) {
  if (!isStep(step)) return yield* new NoSuchStep({ message: "There is no such step." });
  const { organization } = yield* Registered;
  if (!who.organizations.some(({ id }) => id === organization))
    return yield* new NotYours({ message: "You are not in the organization of this demo." });
  return yield* orNotDone(tour.run(step, who, cookie));
});
