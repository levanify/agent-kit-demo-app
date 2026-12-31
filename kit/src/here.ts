/** Starts Agent Access, Kit and the chosen products on this computer, and changes them while they run. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { connectOperator, readEnv, readSettings } from "@agent-access/cli";
import { isAsking } from "./ask.ts";
import { answerChange, ending, onChange, rememberRunning } from "./background.ts";
import { backUp } from "./backup.ts";
import { begin, connect, labelOf, settingsFile, type Who } from "./connect.ts";
import { accessService, gatewayService, gatewaySettings, kitResource } from "./core.ts";
import { startDocParser } from "./doc-parser.ts";
import { type SdkId, sdkFolder } from "./folders.ts";
import { chosen, freePort, type Kit, portsOf, readKit } from "./kit.ts";
import { createRunner, docker, type Runner } from "./processes.ts";
import { type ProductId, products } from "./products.ts";
import { getSdks, getTools } from "./sdks.ts";
import { Stop } from "./stop.ts";
import { openStore, type Store } from "./store.ts";

/** What is not here, all at once and before anything is downloaded. */
function check(kit: Kit): void {
  const { office } = kit.products;
  const works = (...[command, ...args]: [string, ...string[]]) =>
    spawnSync(command, args).status === 0;
  const missing = [
    ...(Number(process.versions.node.split(".")[0]) >= 26
      ? []
      : [`Node 26 or later, and this is ${process.versions.node}: https://nodejs.org`]),
    ...(works("git", "--version") ? [] : ["Git: https://git-scm.com"]),
    ...(office && !works("tar", "--version") ? ["tar to unpack the Office engine"] : []),
  ];
  const needDocker = [...(office ? ["Office"] : []), ...(kit.docParser ? ["Doc Parser"] : [])];
  if (needDocker.length && !docker({}, "info").ok)
    missing.push(
      `Docker, running, for ${needDocker.join(" and ")}: https://docs.docker.com/get-docker`,
    );
  if (missing.length) throw new Stop(`This is needed first:\n  ${missing.join("\n  ")}`);
}

/** Kept, because people and containers know the port. */
async function keptPort(store: Store, name: string, usual: number, taken: Set<number>) {
  const known = Number(store.load(`ports/${name}`));
  if (known) return known;
  const port = await freePort(usual, taken);
  store.save(`ports/${name}`, String(port));
  return port;
}

export async function runHere(
  folder: string,
  first: Kit,
  options: { who: Who; from?: string | undefined; onlySetup: boolean },
): Promise<void> {
  check(first);
  const store = openStore(join(folder, ".agent-kit"));
  // One change after the other, each with what is in the file by then.
  const started = Promise.withResolvers<void>();
  let last = started.promise;
  onChange(() => {
    last = last.then(async () => {
      try {
        const kit = readKit(folder);
        if (!kit) throw new Stop("The file with what you chose is gone.");
        const { says, failed } = await apply(kit);
        answerChange(store, { says: [...says, ending(failed)].join("\n"), failed });
      } catch (error) {
        answerChange(store, { problem: (error as Error).message });
      }
    });
  });
  rememberRunning(store);
  const sdks = join(store.folder, "sdks");
  const env = readEnv(join(folder, ".env"));
  const newRunner = () => createRunner(join(store.folder, "logs"));
  const dataOf = (id: string) => join(store.folder, "data", id);
  // Two kits can be on one computer.
  const mark = createHash("sha256").update(folder).digest("hex").slice(0, 8);
  const parser = `agent-kit-${mark}-parser`;

  async function getThem(ids: readonly SdkId[]) {
    const tools = await getTools(join(store.folder, "tools"), ids.includes("office"));
    await getSdks(sdks, ids, {
      tools: tools.bin,
      from: options.from,
      onReady: (id) => console.log(`  ${id}`),
    });
    if (env.GEMINI_API_KEY && ids.includes("harness")) {
      // Gemini runs in a program of its own, which the SDK downloads on demand.
      const script = sdkFolder(sdks, "harness", "packages/harnesses/src/install-antigravity.ts");
      if (spawnSync(process.execPath, [script], { stdio: "ignore" }).status !== 0)
        console.error("! The program for Gemini could not be downloaded.");
    }
    return tools.bun;
  }

  const core = { access: newRunner(), kit: newRunner() };
  const running = new Map<ProductId, { url: string; runner: Runner }>();
  let docParser: string | undefined;
  const stopDocParser = () => {
    if (docParser) docker({}, "compose", "--project-name", parser, "stop");
    docParser = undefined;
  };
  let stopping = false;
  /** Agent Access last, because the others tell it what agents did. */
  async function stop() {
    if (stopping) return;
    stopping = true;
    await Promise.all([...running.values()].map(({ runner }) => runner.stop()));
    await core.kit.stop();
    await core.access.stop();
    stopDocParser();
    process.exit(0);
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => void stop());

  console.log("Getting the products. The first time takes a minute or two.");
  await getThem(["access", "kit"]);
  const backup = backUp(store, ["data"]);
  if (backup) console.log(`This is a new version. A copy of your data from before is in ${backup}`);

  console.log("Starting.");
  const ownerKey = store.secret("owner-key");
  await core.access.start(
    accessService(
      { sdks, url: first.access, data: dataOf("access") },
      { ownerKey, masterKey: store.secret("access-master-key") },
    ),
  );
  const operator = connectOperator({ url: first.access, ownerKey });
  await begin(operator, options.who);
  const gateway = `http://localhost:${await keptPort(store, "kit", 4600, portsOf(first))}`;

  async function startProduct(id: ProductId, url: string, kit: Kit, bun: string) {
    const people = readSettings(settingsFile(folder, kit, id));
    if (!people) throw new Error("Its settings are not complete.");
    const { behind } = products[id];
    const data = dataOf(id);
    mkdirSync(data, { recursive: true, mode: 0o700 });
    const runner = newRunner();
    running.set(id, { url, runner });
    try {
      await products[id].start({
        ...{ runner, sdks, url, data, people, bun, secret: store.secret },
        port: behind
          ? await keptPort(store, `${id}Server`, behind, portsOf(kit))
          : Number(new URL(url).port),
        models: {
          anthropic: env.ANTHROPIC_API_KEY,
          openai: env.OPENAI_API_KEY,
          gemini: env.GEMINI_API_KEY,
        },
        kit: kitResource(gateway),
        async postgres() {
          const port = await keptPort(store, `${id}Database`, 55432, portsOf(kit));
          const password = store.secret(`${id}-password`);
          await runner.postgres({
            ...{ name: `agent-kit-${mark}-${id}`, port, password },
            copyTo: backup && join(backup, `${id}.sql`),
          });
          return { address: `postgres://office_owner@localhost:${port}/office`, password };
        },
      });
    } catch (error) {
      running.delete(id);
      await runner.stop();
      throw error;
    }
  }

  function startParser(address: string) {
    docParser = address;
    console.log(
      `Doc Parser is starting at ${address}. The first time downloads several gigabytes.\n  Its key is in ${join(store.folder, "secrets/doc-parser-key")}`,
    );
    const port = Number(new URL(address).port);
    void startDocParser(sdks, { project: parser, port, key: store.secret("doc-parser-key") }).then(
      (problem) => console.log(problem ? `! Doc Parser: ${problem}` : "Doc Parser is started."),
    );
  }

  let gatewayRuns = false;
  /** Brings everything to what is chosen. Agent Access, Kit and what stays the same go on running. */
  async function apply(kit: Kit): Promise<{ says: string[]; failed: string[] }> {
    if (kit.access !== first.access)
      throw new Stop(
        "Agent Access has another address now. Stop it with --stop, and start it again.",
      );
    check(kit);
    const wanted = chosen(kit);
    const fresh = wanted.filter(({ id, url }) => running.get(id)?.url !== url);
    const bun = await getThem([
      ...fresh.map(({ id }) => id),
      ...(kit.docParser && !docParser ? (["doc-parser"] as const) : []),
    ]);
    await connect(folder, kit, operator, { replacesSecrets: true, gateway });
    if (!gatewayRuns) {
      const people = readSettings(settingsFile(folder, kit, "kit"));
      if (!people) throw new Error("The settings of Agent Kit are not complete.");
      const settings = gatewaySettings(gateway, people, store.secret("references"));
      await core.kit.start(gatewayService(sdks, settings));
      gatewayRuns = true;
    }
    if (options.onlySetup) return { says: [], failed: [] };
    for (const [id, { url, runner }] of running)
      if (kit.products[id] !== url) {
        running.delete(id);
        await runner.stop();
      }
    const results = await Promise.allSettled(
      fresh.map(({ id, url }) => startProduct(id, url, kit, bun)),
    );
    // One that does not start should not keep the others from being used.
    const problems = results.flatMap((one, index) => {
      const id = fresh[index]?.id;
      return one.status === "rejected" && id
        ? [{ name: labelOf(id), why: (one.reason as Error).message }]
        : [];
    });
    const says = problems.map(({ name, why }) => `! ${name}: ${why}`);
    if (wanted.length && !running.size) throw new Stop(says.join("\n"));
    if (!kit.docParser) stopDocParser();
    else if (!docParser) startParser(kit.docParser);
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
  }

  const { says, failed } = await apply(first);
  for (const line of says) console.log(line);
  if (options.onlySetup) return stop();

  // An agent that reads this passes on where the key is, and not the key.
  const key = isAsking ? ownerKey : `the key in ${join(store.folder, "secrets/owner-key")}`;
  console.log(`Sign in once for all. Choose "I run this server" and enter:\n  ${key}\n`);
  if (first.products.harness)
    console.log(
      'To let the chat work in the other products, open "Keys and connections" there and authorize Agent Kit once.\n',
    );
  console.log(ending(failed));
  if (isAsking) console.log("Stop with Ctrl+C. Start again with the same command, in this folder.");

  started.resolve();
}
