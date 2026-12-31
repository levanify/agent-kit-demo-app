/** The app with people that are pretended, and with nothing else running. */
import { type Pretend, pretendPeople } from "@agent-access/client/testing";
import { serve } from "@agent-kit/product/effect/node";
import { Effect, Exit, Layer, Redacted, Scope } from "effect";
import { freePort } from "../kit/src/ports.ts";
import { app } from "../server/app.ts";
import { aboutDemo, Demo, StoreLive } from "../server/demo.ts";
import { projectOf } from "../server/harness.ts";
import { Registered } from "../server/people.ts";
import { answering } from "../server/runtime.ts";
import { Started } from "../server/started.ts";

export interface Served {
  readonly port: number;
  readonly kitPort: number;
  readonly parserPort: number;
  readonly kitResource: string;
  readonly people: Pretend;
  readonly organization: string;
  readonly close: () => Promise<void>;
}
interface Wanted {
  readonly data: string;
  readonly pages: string;
  /** Each test file has a hundred ports of its own, because they run at once. */
  readonly from: number;
}
/** Two products, of which one did not start. */
export const serveDemo = ({ data, from, pages }: Wanted): Promise<Served> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const taken = new Set<number>();
      const parserPort = yield* freePort(from, taken);
      const port = yield* freePort(from + 20, taken);
      const about = yield* aboutDemo({
        ...{ DEMO_DATA: data, DEMO_PORT: String(port), DEMO_PRODUCTS: "tables,memory" },
        ...{ DOC_PARSER_URL: `http://127.0.0.1:${parserPort}`, DOC_PARSER_KEY: "parser-key" },
      });
      const { appUrl, kitOrigin, kitResource } = about;
      const people = pretendPeople(projectOf(appUrl));
      const organization = people.organization("Halden Capital");
      people.project("Agent Kit", kitResource);
      const freshPasses = () => (person: string) =>
        people.passes?.get(person, kitResource) ?? Promise.resolve(null);
      const colleague = { name: "Ben Aas", email: "ben@halden.example", password: "none" };
      const started = Started.of({
        ownerKey: Redacted.make("none"),
        prepared: { organization, projects: {}, colleague },
        brain: undefined,
        problems: Effect.succeed({ memory: "It did not start." }),
      });
      const layer = answering(pages).pipe(
        Layer.provideMerge(Layer.succeed(Registered, { people, organization, freshPasses })),
        Layer.provideMerge(Layer.succeed(Started, started)),
        Layer.provideMerge(StoreLive),
        Layer.provideMerge(Layer.succeed(Demo, about)),
      );
      const scope = yield* Scope.make();
      yield* Layer.buildWithScope(layer, scope).pipe(
        Effect.flatMap((context) =>
          serve(app, { port }).pipe(Effect.provideContext(context), Scope.provide(scope)),
        ),
        // Else what has started keeps the test from ending.
        Effect.onError(() => Scope.close(scope, Exit.void)),
      );
      const close = () => Effect.runPromise(Scope.close(scope, Exit.void));
      const kitPort = Number(new URL(kitOrigin).port);
      return { port, kitPort, parserPort, kitResource, people, organization, close };
    }),
  );
