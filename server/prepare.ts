/**
 * Sets up Agent Access: an organization, and this app and every product as a project. What only a person
 * can do, it does once as the two made-up people of the demo: one allows this app to work in each product
 * for them, and the other accepts an invitation.
 */
import { PRODUCTS, type Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { Effect, Redacted, Schema } from "effect";
import { gatewayProject } from "../kit/src/core.ts";
import { Operator } from "../kit/src/operator.ts";
import { projectFor } from "../kit/src/products.ts";
import { permittedIn, setUp } from "../kit/src/setup.ts";
import { Stop } from "../kit/src/stop.ts";
import { Store } from "../kit/src/store.ts";
import type { ProductId } from "./api.ts";
import { Demo } from "./demo.ts";
import { signInAsOperator, textOf, visitorOf } from "./visitor.ts";

type Key = ProductId | "app" | "kit";
const Registered = Schema.Struct({
  AGENT_ACCESS_URL: Schema.String,
  AGENT_ACCESS_ID: Schema.String,
  AGENT_ACCESS_SECRET: Schema.String,
});
export const Prepared = Schema.Struct({
  organization: Schema.String,
  projects: Schema.Record(Schema.String, Registered),
  colleague: Schema.Struct({
    ...{ name: Schema.String, email: Schema.String, password: Schema.String },
  }),
});
export interface Prepared {
  readonly organization: string;
  readonly projects: Readonly<Partial<Record<Key, Settings>>>;
  readonly colleague: {
    readonly name: string;
    readonly email: string;
    readonly password: string;
  };
}

export const company = "Halden Capital";
const operator = { name: "Mia Holm", email: "mia@halden.example" };
const colleague = { name: "Ben Aas", email: "ben@halden.example" };

/** What the first start wrote down, or null before that. */
export const readPrepared = Effect.gen(function* () {
  const text = yield* (yield* Store).load("prepared.json");
  if (text === undefined) return null;
  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Prepared))(text).pipe(
    Effect.mapError(() => notComplete),
  );
});
export const notComplete = new Stop({
  ...{ reason: "file", message: "data/prepared.json is not complete.", next: "Run pnpm reset." },
});

export const prepare = Effect.fn("prepare")(function* (ownerKey: Redacted.Redacted) {
  const { accessUrl, appUrl, kitOrigin, kitResource, products } = yield* Demo;
  const store = yield* Store;
  const access = yield* Operator;
  const known: Prepared | null = yield* readPrepared;
  const password = Redacted.value(yield* store.secret("colleague-password")).slice(0, 16);
  const projects: Partial<Record<Key, Settings>> = { ...known?.projects };
  yield* access.call("begin", operator);
  const app: ProjectInput = {
    name: "Agent Kit Demo",
    url: appUrl,
    callback: `${appUrl}/access/callback`,
    resource: `${appUrl}/v1`,
    scopes: ["read", "write"],
  };
  // Each time, so that a product that is new in this version is connected too.
  const { organization } = yield* setUp<Key, never>(
    {
      organization: { id: known?.organization, name: company },
      projects: [
        ["kit", gatewayProject(kitOrigin)],
        ["app", app],
        ...products.map(({ id, url }) => [id, projectFor(id, url)] as const),
      ],
      inKit: products.map(({ id }) => id),
    },
    {
      settings: (key) => Effect.succeed(projects[key] ?? null),
      keep: (key, settings) =>
        Effect.sync(() => {
          projects[key] = settings;
        }),
      replaceSecret: () => Effect.succeed(true),
      permitted: permittedIn(store),
    },
  );
  if (!known) {
    // The person you sign in as has said yes already. Ben has not, and is asked in the app.
    const mia = yield* signInAsOperator(accessUrl, ownerKey, operator);
    const work = products.flatMap(({ id }) => {
      const project = projects[id]?.AGENT_ACCESS_ID;
      return project && PRODUCTS[id].kind === "work" ? [project] : [];
    });
    if (work.length) {
      const query = new URLSearchParams({
        project: projects.app?.AGENT_ACCESS_ID ?? "",
        resource: kitResource,
        return: `${appUrl}/`,
      });
      yield* mia.submit(`/agents/allow?${query}`, {
        do: "allow",
        organization,
        scope: ["read", "write"],
        product: work,
        // Also what is added later.
        allProducts: "yes",
      });
    }
    const { email, name } = colleague;
    const { url } = yield* access.call("invite", { organization, email, role: "member" });
    // Null when they are in already, which nobody can be before the first start.
    if (url) yield* visitorOf(accessUrl).submit(url, { name, password });
  }
  const prepared: Prepared = {
    organization,
    projects,
    colleague: known?.colleague ?? { ...colleague, password },
  };
  yield* store.save("prepared.json", JSON.stringify(prepared, null, 2));
  return prepared;
});

const Made = Schema.fromJsonString(
  Schema.Struct({ brain: Schema.Struct({ id: Schema.NonEmptyString }) }),
);
/**
 * The company's one brain, open to everybody in the organization. Brain lets only a person make or share
 * one, never an agent, so this signs in to it as the operator would. `url` is where Brain is.
 */
export const prepareBrain = Effect.fn("prepareBrain")(function* (
  url: string,
  ownerKey: Redacted.Redacted,
  organization: string,
) {
  const store = yield* Store;
  const known = yield* store.load("brain-id");
  if (known) return known;
  const { accessUrl } = yield* Demo;
  const mia = yield* signInAsOperator(accessUrl, ownerKey, operator);
  yield* mia.open(`${url}/access/signin?return=/`);
  const send = Effect.fnUntraced(function* (path: string, body: object) {
    const response = yield* mia.send(`${url}/v1/brains${path}`, {
      method: "POST",
      headers: { origin: url, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const said = yield* textOf(response);
    if (response.ok) return said;
    return yield* new Stop({
      ...{ reason: "not started", message: `Brain answered ${response.status}: ${said}` },
    });
  });
  const made = yield* send("", { name: company, organization });
  const { brain } = yield* Schema.decodeUnknownEffect(Made)(made).pipe(
    Effect.mapError(
      () => new Stop({ reason: "not started", message: `Brain answered something else: ${made}` }),
    ),
  );
  yield* send(`/${brain.id}/sharing`, {
    principal: `organization:${organization}`,
    role: "editor",
  });
  yield* store.save("brain-id", brain.id);
  return brain.id;
});
