/** Works in the products for a person, through Kit and with what they allowed. */
import {
  type CallToolResult,
  Client,
  StreamableHTTPClientTransport,
  type Tool,
} from "@modelcontextprotocol/client";
import { Context, Effect, Layer, Option, Schema, Scope } from "effect";
import type { ProductId } from "./api.ts";
import { Demo } from "./demo.ts";
import { Registered } from "./people.ts";

/** `reason` "not allowed": the person can change that. */
export class KitFailed extends Schema.TaggedError<KitFailed, { readonly brand: unique symbol }>()(
  "KitFailed",
  {
    reason: Schema.Literals(["not allowed", "not confirmed", "not understood", "not reached"]),
    message: Schema.String,
  },
) {}
interface Grant {
  readonly organization: string | null;
  readonly scopes: readonly string[];
}
type Answer<A> = Effect.Effect<A, KitFailed>;
/** For one request of a browser, or one step of the tour. */
export interface Connection {
  /** What the person allowed this app, for the organization of the demo. */
  readonly grant: Answer<Grant | null>;
  /** The names of the tools of a product that this grant gives. */
  readonly tools: (id: ProductId) => Answer<readonly string[]>;
  /** The names of the products that it may work in. */
  readonly allowed: Answer<readonly string[]>;
  /** `Said` names what is needed of the answer. Anything else in it is dropped. */
  readonly tool: <A>(
    id: ProductId | "kit",
    action: string,
    input: Readonly<Record<string, unknown>>,
    Said: Schema.ConstraintDecoder<A>,
  ) => Answer<A>;
}
export class Kit extends Context.Service<
  Kit,
  { readonly connect: (person: string) => Effect.Effect<Connection, never, Scope.Scope> }
>()("demo/Kit") {}

const Visibility = Schema.Struct({
  ui: Schema.Struct({ visibility: Schema.Array(Schema.String) }),
});
/** Others are for the panels of the products. */
const isForModels = ({ _meta }: Tool) =>
  Option.match(Schema.decodeUnknownOption(Visibility)(_meta), {
    onNone: () => true,
    onSome: ({ ui }) => ui.visibility.includes("model"),
  });
const fromJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
/** As data where a product gives it, and otherwise the JSON in its text. */
function contentOf({ structuredContent, content }: CallToolResult): unknown {
  if (structuredContent) return structuredContent;
  const [first] = content;
  return first?.type === "text" ? Option.getOrUndefined(fromJson(first.text)) : undefined;
}
const failed = (reason: KitFailed["reason"]) => (cause: unknown) =>
  cause instanceof KitFailed
    ? cause
    : new KitFailed({ reason, message: cause instanceof Error ? cause.message : String(cause) });

const NOT_ALLOWED = new KitFailed({
  ...{ reason: "not allowed", message: "Allow Agent Kit for the demo organization first." },
});

export const KitLive = Layer.effect(
  Kit,
  Effect.gen(function* () {
    const { kitResource, products } = yield* Demo;
    const { people, organization, freshPasses } = yield* Registered;

    const connect = Effect.fn("Kit.connect")(function* (person: string) {
      const askPass = freshPasses();
      const askGrant = () =>
        (people.passes?.reachable(person) ?? Promise.resolve([])).then((reachable) => {
          const allowed = reachable.find(({ resource }) => resource === kitResource)?.allowed;
          return allowed?.organization === organization ? allowed : null;
        });
      const grant = Effect.tryPromise({ try: askGrant, catch: failed("not reached") });
      /** For each request, because the grant can end while this works. */
      const token = () =>
        askPass(person).then((pass) =>
          askGrant().then((allowed) =>
            pass && allowed ? pass.token : Promise.reject(NOT_ALLOWED),
          ),
        );
      const open = Effect.gen(function* () {
        const client = yield* Effect.acquireRelease(
          Effect.sync(() => new Client({ name: "agent-kit-tour", version: "0.4.1" })),
          (one) =>
            Effect.tryPromise({ try: () => one.close(), catch: failed("not reached") }).pipe(
              Effect.ignore({ log: true }),
            ),
        );
        const transport = new StreamableHTTPClientTransport(new URL(kitResource), {
          requestInit: { redirect: "error" },
          authProvider: { token },
        });
        const catalog = yield* Effect.tryPromise({
          try: (signal) =>
            client
              .connect(transport, { signal })
              .then(() => client.listTools(undefined, { signal })),
          catch: failed("not reached"),
        }).pipe(
          Effect.timeoutOrElse({
            duration: "55 seconds",
            orElse: () =>
              new KitFailed({ reason: "not reached", message: "Agent Kit does not answer." }),
          }),
        );
        return { client, names: catalog.tools.filter(isForModels).map(({ name }) => name) };
      });
      /** Once, and only if something needs it. */
      const opened = yield* Effect.cached(Scope.provide(yield* Effect.scope)(open));

      const connection: Connection = {
        grant,
        tools: (id) =>
          Effect.map(opened, ({ names }) => names.filter((name) => name.startsWith(`${id}_`))),
        allowed: Effect.map(opened, ({ names }) =>
          products
            .filter(({ id }) => names.some((name) => name.startsWith(`${id}_`)))
            .map(({ name }) => name),
        ),
        tool: Effect.fn("Kit.tool")(function* (id, action, input, Said) {
          const name = `${id}_${action}`;
          const { client, names } = yield* opened;
          if (!names.includes(name))
            return yield* new KitFailed({
              ...{ reason: "not allowed", message: `${name} is unavailable for this grant.` },
            });
          const result = yield* Effect.tryPromise({
            try: (signal) =>
              client.callTool({ name, arguments: input }, { signal, timeout: 30_000 }),
            catch: failed("not reached"),
          });
          if (result.isError)
            return yield* new KitFailed({
              reason: "not confirmed",
              message: `${name} could not be confirmed. Check the product history before retrying.`,
            });
          return yield* Schema.decodeUnknownEffect(Said)(contentOf(result)).pipe(
            Effect.mapError(
              ({ message }) =>
                new KitFailed({
                  ...{
                    reason: "not understood",
                    message: `${name} returned something else.\n${message}`,
                  },
                }),
            ),
          );
        }),
      };
      return connection;
    });
    return { connect };
  }),
);
