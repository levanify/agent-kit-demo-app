/** Agent Access, Kit and the products, on the ports of this demo and with a proxy in front of each product. */
import { join } from "node:path";
import {
  Cause,
  Console,
  Context,
  Effect,
  Exit,
  Layer,
  Option,
  type Redacted,
  Ref,
  Scope,
} from "effect";
import { backUp, copyOffice } from "../kit/src/backup.ts";
import { accessProgram, gatewayProgram, gatewaySettings } from "../kit/src/core.ts";
import { startDocParser } from "../kit/src/doc-parser.ts";
import { newFolder } from "../kit/src/folder.ts";
import { productIds } from "../kit/src/folders.ts";
import { Operator, operatorAt } from "../kit/src/operator.ts";
import { dumpPostgres, startPostgres } from "../kit/src/postgres.ts";
import { startProgram } from "../kit/src/processes.ts";
import { startProduct } from "../kit/src/product.ts";
import { type Stop, textOf } from "../kit/src/stop.ts";
import { Store } from "../kit/src/store.ts";
import { Demo } from "./demo.ts";
import { type Product, root, sdks } from "./places.ts";
import { notComplete, type Prepared, prepare, prepareBrain } from "./prepare.ts";
import { startProxy } from "./proxy.ts";

type Problems = Readonly<Record<string, string>>;
export interface Running {
  readonly ownerKey: Redacted.Redacted;
  readonly prepared: Prepared;
  /** The brain of the company, if Brain runs. */
  readonly brain: string | undefined;
  /** One product that is down should not keep the others from being seen. */
  readonly problems: Effect.Effect<Problems>;
}
const whyOf = (cause: Cause.Cause<Stop>) =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => Cause.pretty(cause),
    onSome: textOf,
  });

/** All of it stops with the scope: the products first, and Agent Access last, because they tell it what agents did. */
const start = Effect.fn("startEverything")(function* () {
  const demo = yield* Demo;
  const store = yield* Store;
  const all = yield* Scope.Scope;
  const logs = join(demo.data, "logs");
  const access = yield* Scope.fork(all);
  const gateway = yield* Scope.fork(all);
  const products = yield* Scope.fork(all, "parallel");

  const ownerKey = yield* store.secret("owner-key");
  /** Where the data of the version before is, if this is the first start of a new one. */
  const backup = yield* backUp(
    ["access", "harness", "story", "prepared.json", ...productIds],
    "office",
  );
  if (backup)
    yield* Console.log(`This is a new version. A copy of your data from before is in ${backup}`);
  const masterKey = yield* store.secret("access-master-key");
  yield* startProgram(
    logs,
    accessProgram(
      { sdks, url: demo.accessUrl, data: join(demo.data, "access") },
      { ownerKey, masterKey },
    ),
  ).pipe(Scope.provide(access));
  const prepared = yield* prepare(ownerKey).pipe(
    Effect.provideService(Operator, yield* operatorAt(demo.accessUrl, ownerKey)),
  );

  const registered = prepared.projects.kit;
  if (!registered) return yield* notComplete;
  yield* startProgram(
    logs,
    gatewayProgram(
      sdks,
      gatewaySettings(demo.kitOrigin, registered, yield* store.secret("references")),
    ),
  ).pipe(Scope.provide(gateway));

  const database = Effect.gen(function* () {
    const password = demo.officePassword ?? (yield* store.secret("office-password"));
    if (demo.officeDatabase) return { address: demo.officeDatabase, password };
    const port = demo.officeDatabasePort;
    const name = `agent-kit-demo-db-${port}`;
    yield* startPostgres({ name, port, password });
    yield* copyOffice((file) => dumpPostgres(name, file));
    return { address: `postgres://office_owner@localhost:${port}/office`, password };
  });
  const startOne = Effect.fnUntraced(function* ({ id, url, port, inside }: Product) {
    const people = prepared.projects[id];
    if (!people) return yield* notComplete;
    yield* startProxy(port, inside, demo.appUrl).pipe(Scope.provide(products));
    const data = join(demo.data, id);
    yield* newFolder(data);
    const place = {
      ...{ sdks, url, port: inside, data, people, kit: demo.kitResource },
      // A gateway (ANTHROPIC_URL) is for the chat only: Brain and Memory know no such setting.
      models: { anthropic: demo.anthropicUrl ? undefined : demo.anthropic },
      bun: join(root, "node_modules/bun/bin/bun.exe"),
    };
    // In a scope of its own, so that a product ends before its database, while the others end too.
    const own = yield* Scope.fork(products);
    yield* startProduct(id, logs, place, database).pipe(Scope.provide(own));
  });

  const problems = yield* Ref.make<Problems>({});
  const noted = Effect.fnUntraced(function* (id: string, said: string, problem: string) {
    yield* Ref.update(problems, (before) => ({ ...before, [id]: problem }));
    yield* Console.error(`! ${said}`);
  });
  const exits = yield* Effect.forEach(demo.products, (one) => Effect.exit(startOne(one)), {
    concurrency: "unbounded",
  });
  for (const [at, exit] of exits.entries()) {
    const id = demo.products[at]?.id;
    if (id && Exit.isFailure(exit)) yield* noted(id, whyOf(exit.cause), whyOf(exit.cause));
  }
  // It can take minutes, so nothing waits for it.
  if (!demo.docParserUrl)
    yield* startDocParser(sdks, {
      ...{ project: demo.docParserProject, port: demo.docParserPort },
      key: yield* store.secret("doc-parser-key"),
    }).pipe(
      Effect.flatMap((problem) =>
        problem ? noted("doc-parser", `Doc Parser: ${problem}`, problem) : Effect.void,
      ),
      Effect.forkIn(products),
    );

  const place = demo.products.find(({ id }) => id === "brain");
  const hasBrain = place && !(yield* Ref.get(problems)).brain;
  const brain = hasBrain
    ? yield* prepareBrain(place.url, ownerKey, prepared.organization).pipe(
        Effect.catchTag("Stop", (stop) =>
          Effect.as(noted("brain", textOf(stop), textOf(stop)), undefined),
        ),
      )
    : undefined;
  const running: Running = { ownerKey, prepared, brain, problems: Ref.get(problems) };
  return running;
});

export class Started extends Context.Service<Started, Running>()("demo/Started") {
  static readonly layer = Layer.effect(Started, start());
}
