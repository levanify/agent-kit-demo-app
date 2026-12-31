/** Starts Agent Access, Kit and the chosen products on this computer, and changes them while they run. */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { Cause, Console, Effect, Exit, Queue, Redacted, Scope } from "effect";
import { answerChange, ending, wishes } from "./background.ts";
import { backUp, copyOffice } from "./backup.ts";
import { chosen, portsOf, settingsFile } from "./chosen.ts";
import { begin, connect } from "./connect.ts";
import { accessProgram, gatewayProgram, gatewaySettings, kitResource } from "./core.ts";
import { startDocParser, stopDocParser } from "./doc-parser.ts";
import { onFiles } from "./files.ts";
import { allIn, chosenIn, newFolder, settingsIn } from "./folder.ts";
import { type ProductId, type SdkId, sdkFolder } from "./folders.ts";
import type { Kit, Who } from "./kit.ts";
import { Operator, operatorAt } from "./operator.ts";
import { keptPort } from "./ports.ts";
import { dumpPostgres, startPostgres } from "./postgres.ts";
import { allEnded, docker, run, startProgram } from "./processes.ts";
import { startProduct } from "./product.ts";
import { labelOf, products } from "./products.ts";
import { claim } from "./running.ts";
import { getSdks, getTools } from "./sdks.ts";
import { isAsking } from "./settings.ts";
import { type Left, Stop, textOf } from "./stop.ts";
import { Store } from "./store.ts";

/** What is not here, all at once and before anything is downloaded. */
const check = Effect.fn("check")(function* (kit: Kit) {
  const { office } = kit.products;
  const isMissing = (command: string) =>
    Effect.map(run(command, ["--version"]), ({ isDone }) => !isDone);
  const missing: string[] = [];
  if (Number(process.versions.node.split(".")[0]) < 26)
    missing.push(`Node 26 or later, and this is ${process.versions.node}: https://nodejs.org`);
  if (yield* isMissing("git")) missing.push("Git: https://git-scm.com");
  if (office && (yield* isMissing("tar"))) missing.push("tar to unpack the Office engine");
  const needDocker = [...(office ? ["Office"] : []), ...(kit.docParser ? ["Doc Parser"] : [])];
  if (needDocker.length && !(yield* docker({}, "info")).isDone)
    missing.push(
      `Docker, running, for ${needDocker.join(" and ")}: https://docs.docker.com/get-docker`,
    );
  if (missing.length)
    return yield* new Stop({
      ...{ reason: "needed", message: `This is needed first:\n  ${missing.join("\n  ")}` },
    });
});

export interface Options {
  readonly who: Who;
  readonly from?: string | undefined;
  readonly onlySetup: boolean;
}
interface Changed {
  readonly says: readonly string[];
  readonly failed: readonly string[];
}

/** Everything that one start holds. It is stopped in the other order, so Agent Access is last. */
const work = Effect.fn("runHere")(function* (folder: string, first: Kit, options: Options) {
  yield* check(first);
  const store = yield* Store;
  // Before others can know that this runs, because the signal would end it.
  const asked = yield* wishes;
  if (yield* onFiles(() => claim(folder)))
    return yield* new Stop({
      ...{
        reason: "running",
        message: "It was started here at the same moment, and that one runs.",
      },
      next: "Stop it with --stop.",
    });
  const sdks = join(store.folder, "sdks");
  const logs = join(store.folder, "logs");
  const env = yield* allIn(join(folder, ".env"));
  /** One of blanks is none. */
  const keyOf = (name: string) => {
    const key = env[name]?.trim();
    return key ? Redacted.make(key) : undefined;
  };
  const dataOf = (id: string) => join(store.folder, "data", id);
  // Two kits can be on one computer.
  const mark = createHash("sha256").update(folder).digest("hex").slice(0, 8);
  const parser = `agent-kit-${mark}-parser`;

  const all = yield* Scope.Scope;
  const scopes = {
    parser: yield* Scope.fork(all),
    access: yield* Scope.fork(all),
    kit: yield* Scope.fork(all),
    products: yield* Scope.fork(all, "parallel"),
  };
  const running = new Map<ProductId, { readonly url: string; readonly scope: Scope.Closeable }>();
  const now: { docParser?: Scope.Closeable | undefined; hasGateway: boolean } = {
    hasGateway: false,
  };

  const getThem = Effect.fnUntraced(function* (ids: readonly SdkId[]) {
    const tools = yield* getTools(join(store.folder, "tools"), ids.includes("office"));
    yield* getSdks(sdks, ids, {
      ...{ tools: tools.bin, from: options.from, onReady: (id) => Console.log(`  ${id}`) },
    });
    if (keyOf("GEMINI_API_KEY") && ids.includes("harness")) {
      // Gemini runs in a program of its own, which the SDK downloads on demand.
      const script = sdkFolder(sdks, "harness", "packages/harnesses/src/install-antigravity.ts");
      if (!(yield* run(process.execPath, [script])).isDone)
        yield* Console.error("! The program for Gemini could not be downloaded.");
    }
    return tools.bun;
  });

  yield* Console.log("Getting the products. The first time takes a minute or two.");
  yield* getThem(["access", "kit"]);
  const backup = yield* backUp(["data"], "data/office");
  if (backup)
    yield* Console.log(`This is a new version. A copy of your data from before is in ${backup}`);

  yield* Console.log("Starting.");
  const ownerKey = yield* store.secret("owner-key");
  const masterKey = yield* store.secret("access-master-key");
  const at = { sdks, url: first.access, data: dataOf("access") };
  yield* startProgram(logs, accessProgram(at, { ownerKey, masterKey })).pipe(
    Scope.provide(scopes.access),
  );
  const withOperator = Effect.provideService(Operator, yield* operatorAt(first.access, ownerKey));
  yield* withOperator(begin(options.who));
  const gateway = `http://localhost:${yield* keptPort("kit", 4600, portsOf(first))}`;

  const start = Effect.fnUntraced(function* (id: ProductId, url: string, kit: Kit, bun: string) {
    const people = yield* settingsIn(settingsFile(folder, kit, id));
    if (!people)
      return yield* new Stop({ reason: "file", message: "Its settings are not complete." });
    const { behind } = products[id];
    const data = dataOf(id);
    yield* newFolder(data);
    const port = behind
      ? yield* keptPort(`${id}Server`, behind, portsOf(kit))
      : Number(new URL(url).port);
    const place = {
      ...{ sdks, url, port, data, people, bun, kit: kitResource(gateway) },
      models: {
        anthropic: keyOf("ANTHROPIC_API_KEY"),
        openai: keyOf("OPENAI_API_KEY"),
        gemini: keyOf("GEMINI_API_KEY"),
      },
    };
    const database = Effect.gen(function* () {
      const at = yield* keptPort(`${id}Database`, 55432, portsOf(kit));
      const password = yield* store.secret(`${id}-password`);
      const name = `agent-kit-${mark}-${id}`;
      yield* startPostgres({ name, port: at, password });
      yield* copyOffice((file) => dumpPostgres(name, file));
      return { address: `postgres://office_owner@localhost:${at}/office`, password };
    });
    yield* startProduct(id, logs, place, database);
  });
  /** In a scope of its own, so that one product can stop while the others run. */
  const startOne = Effect.fnUntraced(function* (id: ProductId, url: string, kit: Kit, bun: string) {
    const scope = yield* Scope.fork(scopes.products);
    yield* start(id, url, kit, bun).pipe(
      Scope.provide(scope),
      Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
    );
    running.set(id, { url, scope });
  });

  const startParser = Effect.fnUntraced(function* (address: string) {
    const scope = yield* Scope.fork(scopes.parser);
    now.docParser = scope;
    yield* Console.log(
      `Doc Parser is starting at ${address}. The first time downloads several gigabytes.\n  Its key is in ${join(store.folder, "secrets/doc-parser-key")}`,
    );
    const key = yield* store.secret("doc-parser-key");
    yield* Scope.addFinalizer(scope, stopDocParser(parser));
    // It can take minutes, so nothing waits for it.
    yield* startDocParser(sdks, { project: parser, port: Number(new URL(address).port), key }).pipe(
      Effect.flatMap((problem) =>
        Console.log(problem ? `! Doc Parser: ${problem}` : "Doc Parser is started."),
      ),
      Effect.forkIn(scope),
    );
  });

  /** Brings everything to what is chosen. Agent Access, Kit and what stays the same go on running. */
  const apply = Effect.fn("apply")(function* (
    kit: Kit,
  ): Effect.fn.Return<Changed, Stop | Left, Store> {
    if (kit.access !== first.access)
      return yield* new Stop({
        ...{ reason: "running", message: "Agent Access has another address now." },
        next: "Stop it with --stop, and start it again.",
      });
    yield* check(kit);
    const wanted = chosen(kit);
    const fresh = wanted.filter(({ id, url }) => running.get(id)?.url !== url);
    const bun = yield* getThem([
      ...fresh.map(({ id }) => id),
      ...(kit.docParser && !now.docParser ? (["doc-parser"] as const) : []),
    ]);
    yield* withOperator(connect(folder, kit, { replacesSecrets: true, gateway }));
    if (!now.hasGateway) {
      const people = yield* settingsIn(settingsFile(folder, kit, "kit"));
      if (!people)
        return yield* new Stop({
          ...{ reason: "file", message: "The settings of Agent Kit are not complete." },
        });
      const settings = gatewaySettings(gateway, people, yield* store.secret("references"));
      yield* startProgram(logs, gatewayProgram(sdks, settings)).pipe(Scope.provide(scopes.kit));
      now.hasGateway = true;
    }
    if (options.onlySetup) return { says: [], failed: [] };
    for (const [id, { url, scope }] of running)
      if (kit.products[id] !== url) {
        running.delete(id);
        yield* Scope.close(scope, Exit.void);
      }
    const results = yield* Effect.forEach(
      fresh,
      ({ id, url }) => Effect.exit(startOne(id, url, kit, bun)),
      { concurrency: "unbounded" },
    );
    // One that does not start should not keep the others from being used.
    const problems = results.flatMap((one, index) => {
      const id = fresh[index]?.id;
      return Exit.isFailure(one) && id ? [{ name: labelOf(id), why: whyOf(one.cause) }] : [];
    });
    const says = problems.map(({ name, why }) => `! ${name}: ${why}`);
    if (wanted.length && !running.size)
      return yield* new Stop({ reason: "not started", message: says.join("\n") });
    if (!kit.docParser && now.docParser) {
      yield* Scope.close(now.docParser, Exit.void);
      now.docParser = undefined;
    } else if (kit.docParser && !now.docParser) yield* startParser(kit.docParser);
    if (kit.app)
      says.push(`\nThe settings of ${kit.app.name} are in ${settingsFile(folder, kit, "app")}`);
    says.push(
      `\n${kit.organization} is ready.\n`,
      ...wanted.flatMap(({ id, url }) =>
        running.has(id) ? [`  ${labelOf(id).padEnd(12)} ${url}`] : [],
      ),
      `  ${"Access".padEnd(12)} ${kit.access}`,
      `  ${"For agents".padEnd(12)} ${kitResource(gateway)}\n`,
    );
    return { says, failed: problems.map(({ name }) => name) };
  });

  const { says, failed } = yield* apply(first);
  for (const line of says) yield* Console.log(line);
  if (options.onlySetup) return;

  // An agent that reads this passes on where the key is, and not the key.
  const key = isAsking
    ? Redacted.value(ownerKey)
    : `the key in ${join(store.folder, "secrets/owner-key")}`;
  yield* Console.log(`Sign in once for all. Choose "I run this server" and enter:\n  ${key}\n`);
  if (first.products.harness)
    yield* Console.log(
      'To let the chat work in the other products, open "Keys and connections" there and authorize Agent Kit once.\n',
    );
  yield* Console.log(ending(failed));
  if (isAsking)
    yield* Console.log("Stop with Ctrl+C. Start again with the same command, in this folder.");

  // One change after the other, each with what is in the file by then.
  const change = Effect.gen(function* () {
    yield* Queue.take(asked);
    const done = yield* Effect.exit(
      Effect.gen(function* () {
        const kit = yield* chosenIn(folder);
        if (kit) return yield* apply(kit);
        return yield* new Stop({
          ...{ reason: "file", message: "The file with what you chose is gone." },
        });
      }),
    );
    yield* answerChange(
      Exit.isSuccess(done)
        ? {
            says: [...done.value.says, ending(done.value.failed)].join("\n"),
            failed: done.value.failed,
          }
        : { problem: whyOf(done.cause) },
    );
  });
  yield* Effect.raceFirst(Effect.forever(change), allEnded);
});
const whyOf = (cause: Cause.Cause<Stop | Left>) => {
  const error = Cause.squash(cause);
  return error instanceof Stop ? textOf(error) : error instanceof Error ? error.message : "";
};

/** Somebody ends it. Asking a second time changes nothing: it is ending already. */
const signalled = Effect.callback<void>((resume) => {
  const stop = () => resume(Effect.void);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const signal of signals) process.on(signal, stop);
  return Effect.sync(() => {
    for (const signal of signals) process.off(signal, stop);
  });
});
/** Runs until somebody ends it, or nothing of it runs any more. Then all of it has stopped. */
export const runHere = (folder: string, kit: Kit, options: Options) =>
  Effect.raceFirst(signalled, Effect.scoped(work(folder, kit, options)));
