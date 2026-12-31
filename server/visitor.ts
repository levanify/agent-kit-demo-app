/** A person in front of a browser, for what only a person can do. */
import { Effect, Redacted, Schema } from "effect";
import { Stop } from "../kit/src/stop.ts";

type Form = Readonly<Record<string, string | readonly string[]>>;
type Answer<A> = Effect.Effect<A, Stop>;
/** A browser that only knows cookies and forms. */
export interface Visitor {
  readonly send: (address: string, init?: RequestInit) => Answer<Response>;
  /** Follows redirects, on any of our servers. Cookies of localhost are shared by all ports. */
  readonly open: (address: string) => Answer<Response>;
  readonly submit: (path: string, form: Form) => Answer<Response>;
}
const refused = (message: string) => new Stop({ reason: "access", message });
export const textOf = (response: Response) =>
  Effect.tryPromise({
    try: () => response.text(),
    catch: () => refused(`${response.url || "Agent Access"} broke off.`),
  });

/** To a program, Agent Access names the next address in JSON. */
const Next = Schema.fromJsonString(
  Schema.Struct({ redirect: Schema.Literal(true), url: Schema.String }),
);
const nextOf = Effect.fnUntraced(function* (response: Response) {
  const location = response.headers.get("location");
  if (location !== null) return location;
  if (!response.headers.get("content-type")?.startsWith("application/json")) return undefined;
  const said = Schema.decodeUnknownOption(Next)(yield* textOf(response.clone()));
  return said._tag === "Some" ? said.value.url : undefined;
});

/** `access`: the Agent Access where this person signs in. */
export function visitorOf(access: string): Visitor {
  const cookies = new Map<string, string>();
  const send = Effect.fn("Visitor.send")(function* (address: string, init: RequestInit = {}) {
    const url = new URL(address, access);
    const headers = new Headers(init.headers);
    headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
    const response = yield* Effect.tryPromise({
      try: (signal) => fetch(url, { ...init, headers, redirect: "manual", signal }),
      catch: () => refused(`${url.origin} does not answer.`),
    });
    for (const line of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (/max-age=0/i.test(line)) cookies.delete(name);
      else cookies.set(name, value);
    }
    return response;
  });
  const open = Effect.fn("Visitor.open")(function* (address: string) {
    let url = new URL(address, access);
    for (let step = 0; step < 10; step++) {
      const response = yield* send(url.href);
      const next = yield* nextOf(response);
      if (!next) return response;
      url = new URL(next, url);
    }
    return yield* refused(`${address} leads in circles.`);
  });
  const submit = Effect.fn("Visitor.submit")(function* (path: string, form: Form) {
    const pairs = Object.entries(form).flatMap(([name, value]) =>
      [value].flat().map((one): [string, string] => [name, one]),
    );
    const body = new URLSearchParams(pairs);
    const response = yield* send(path, { method: "POST", body, headers: { origin: access } });
    if (response.status < 400) return response;
    const why = /class="failed"[^>]*>([^<]+)</.exec(yield* textOf(response))?.[1];
    return yield* refused(`Agent Access refused ${path}: ${why ?? response.status}`);
  });
  return { send, open, submit };
}

export const signInAsOperator = Effect.fn("signInAsOperator")(function* (
  access: string,
  ownerKey: Redacted.Redacted,
  who?: { readonly name: string; readonly email: string },
) {
  const visitor = visitorOf(access);
  const key = Redacted.value(ownerKey);
  yield* visitor.submit("/signin", { with: "owner-key", key, return: "/", ...who });
  return visitor;
});
