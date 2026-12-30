#!/usr/bin/env node
/** Asks a few questions, then sets up Agent Access and the products somebody wants, and starts them. */
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { isDeepStrictEqual, parseArgs } from "node:util";
import {
  connectOperator,
  type Operator,
  PRODUCTS,
  readEnv,
  readServer,
  readSettings,
  writeEnv,
  writeSettings,
} from "@agent-access/cli";
import { AccessError, type ProjectInput } from "@agent-access/client";
import * as prompt from "@clack/prompts";
import {
  addProducts,
  type Choice,
  askKit,
  askModel,
  askMore,
  askSecret,
  askSure,
  askText,
  given,
} from "./ask.ts";
import {
  chosen,
  freePort,
  type Kit,
  KIT,
  portsOf,
  readKit,
  USUAL_PORTS,
  writeKit,
} from "./kit.ts";
import {
  gatewayProject,
  gatewayService,
  writeManagedSettings,
  managedPlan,
  prepareCRM,
} from "./managed.ts";
import { type SdkId, sdkFolder } from "./folders.ts";
import { createRunner, docker } from "./processes.ts";
import {
  accessService,
  ADDRESS_SETTING,
  harnessServices,
  officeService,
  type ProductId,
  projectFor,
  type Running,
  services,
  startDocParser,
} from "./products.ts";
import { getSdks, getTools } from "./sdks.ts";
import { setUp } from "./setup.ts";
import { Stop } from "./stop.ts";
import { openStore } from "./store.ts";

const HELP = `Sets up Agent Kit: asks a few questions, then connects and starts the products you want.

  pnpm run kit [folder]     otherwise ./agent-kit

Run it again in the same folder to start it, or to add products. What you chose is in ${KIT}, without
secrets: whoever has that file gets the same setup without the questions.

With these it asks nothing, for agents and scripts:

  --organization <name>    your company or team
  --products <list>        ${Object.keys(PRODUCTS).join(", ")}, doc-parser
  --name, --email          who runs Agent Access, the first time
  --access <address>       an Agent Access on a server. Without it, everything runs on this computer
  --addresses <list>       on a server: where each product is, such as tables=https://tables.example.com
  --app <name>=<address>   an app of your own to connect too, such as "Shop=http://localhost:3000"
  --add <list>             more products, for a setup that is there already
  --replace-secrets        make new ones where they are lost. What uses the old ones stops working
  --app-env <file>         where the settings of your app go, such as ../shop/.env
  --background             start, wait until everything is ready, and leave it running
  --stop                   stop what runs in the background
  --only-setup             connect everything, start nothing, and stop
  --sdks <folder>          use SDKs that are there and built already

For an Agent Access on a server, set AGENT_ACCESS_OWNER_KEY. Keys for models go in .env in the folder:
ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY.`;

const isAsking = Boolean(process.stdin.isTTY && process.stdout.isTTY);
const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const DOCS = "https://levanify.github.io/agent-kit-docs";

const labelOf = (id: ProductId | "kit") =>
  id === "kit" ? "Agent Kit" : id === "harness" ? "AI chat" : PRODUCTS[id].name;

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        ...{
          organization: text,
          products: text,
          access: text,
          addresses: text,
          app: text,
        },
        "app-env": text,
        ...{ add: text, name: text, email: text, sdks: text },
        ...{
          "only-setup": flag,
          "replace-secrets": flag,
          background: flag,
          stop: flag,
        },
        help: { ...flag, short: "h" },
      },
    });
  } catch (error) {
    throw new Stop(`${(error as Error).message}\n\n${HELP}`);
  }
}

/** What is not here, all at once and before anything is downloaded. */
function check(kit: Kit): void {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const missing = [
    ...(major > 24 || (major === 24 && minor >= 15)
      ? []
      : [
          `Node 24.15 or later, and this is ${process.versions.node}: https://nodejs.org`,
        ]),
    ...(spawnSync("git", ["--version"]).status === 0
      ? []
      : ["Git: https://git-scm.com"]),
    ...(kit.products.office && spawnSync("tar", ["--version"]).status !== 0
      ? ["tar to unpack the Office engine"]
      : []),
  ];
  const needDocker = [
    ...(kit.products.office ? ["Office"] : []),
    ...(kit.docParser ? ["Doc Parser"] : []),
  ];
  if (needDocker.length && !docker({}, "info").ok)
    missing.push(
      `Docker, running, for ${needDocker.join(" and ")}: https://docs.docker.com/get-docker`,
    );
  if (missing.length)
    throw new Stop(`This is needed first:\n  ${missing.join("\n  ")}`);
}

/** Says who runs the server when nobody does yet. */
async function begin(operator: Operator, who: Who): Promise<void> {
  if ((await operator.call("server", {})).operator) return;
  if (!isAsking && !(who.name && who.email))
    throw new Stop("Say who runs Agent Access, with --name and --email.");
  if (!(who.name && who.email))
    prompt.log.info("You will run Agent Access, which knows who is who.");
  await operator.call("begin", {
    name: who.name ?? (await askText("Your name")),
    email: who.email ?? (await askText("Your email address")),
  });
}

type Who = { name?: string; email?: string };
type Key = ProductId | "app" | "kit";

/** Where the settings of each are, beside this kit or in your app. */
const filesOf = (folder: string, kit: Kit) => (key: Key) =>
  key === "app" && kit.app
    ? resolve(folder, kit.app.env)
    : join(
        folder,
        kit.runs === "here" ? ".agent-kit/settings" : "settings",
        `${key}.env`,
      );

async function connect(
  folder: string,
  kit: Kit,
  operator: Operator,
  replacesSecrets: boolean,
  gateway?: string,
) {
  const file = filesOf(folder, kit);
  const store = openStore(join(folder, ".agent-kit"));
  const projects = Object.fromEntries(
    chosen(kit).map(({ id, url }) => [id, projectFor(id, url)]),
  ) as Record<Key, ProjectInput>;
  if (gateway) projects.kit = gatewayProject(gateway);
  if (kit.app) {
    const { name, url, agents = null } = kit.app;
    projects.app = {
      ...{ name, url, callback: `${url}/access/callback`, resource: agents },
      scopes: agents ? ["read", "write"] : [],
    };
  }
  /** They were connected before, from somewhere else. */
  const replaced = new Set<Key>();
  const { organization, skipped } = await setUp(
    operator,
    {
      organization: { id: store.load("organization"), name: kit.organization },
      projects,
    },
    {
      settings: (key) => readSettings(file(key)),
      keep(key, settings) {
        // It can be the file of somebody's app, which stays as it is when nothing is new.
        if (!isDeepStrictEqual(readSettings(file(key)), settings))
          writeSettings(file(key), settings);
      },
      async replaceSecret(key) {
        const name = key === "app" ? kit.app?.name : labelOf(key);
        const question = `${name} is connected already, and its secret is not here. Make a new one? It stops working until it has it.`;
        // On this computer nobody else has it.
        const may =
          kit.runs === "here" ||
          replacesSecrets ||
          (isAsking && (await askSure(question)));
        if (may) replaced.add(key);
        return may;
      },
    },
  );
  store.save("organization", organization);
  return { skipped, replaced, file, organization };
}

async function runElsewhere(
  folder: string,
  kit: Kit,
  who: Who,
  replacesSecrets: boolean,
) {
  const ownerKey =
    process.env.AGENT_ACCESS_OWNER_KEY ||
    (isAsking
      ? await askSecret(`The owner key of ${kit.access}. It is not kept`)
      : "");
  if (!ownerKey)
    throw new Stop(
      "Set AGENT_ACCESS_OWNER_KEY to the owner key of Agent Access.",
    );
  const operator = connectOperator({ url: kit.access, ownerKey });
  await begin(operator, who);
  const gateway =
    process.env.KIT_ORIGIN ?? readEnv(join(folder, ".env")).KIT_ORIGIN;
  if (
    gateway &&
    (!gateway.startsWith("https://") || new URL(gateway).origin !== gateway)
  )
    throw new Stop("KIT_ORIGIN must be a canonical HTTPS origin");
  const { skipped, replaced, file, organization } = await connect(
    folder,
    kit,
    operator,
    replacesSecrets,
    gateway,
  );
  if (gateway) {
    if (skipped.length)
      throw new Stop(
        "Missing project credentials. Keep the existing gateway policy until registration is complete.",
      );
    const plan = managedPlan(
      gateway,
      organization,
      chosen(kit),
      (id) => readSettings(file(id)),
      openStore(join(folder, ".agent-kit")).secret("references"),
    );
    writeManagedSettings(
      file("kit"),
      join(folder, "settings/access-policy.env"),
      plan,
    );
    if (kit.products.harness)
      writeEnv(file("harness"), { KIT_MCP: plan.resource });
    console.log(
      "Apply settings/access-policy.env to Access and settings/kit.env to Agent Kit. Reload Access before starting the gateway.",
    );
  }
  const ready = chosen(kit).filter(({ id }) => !skipped.includes(id));
  for (const { id, url } of ready) {
    const more: Record<string, string> = { [ADDRESS_SETTING[id]]: url };
    if (id === "crm") more.CRM_ACCESS_ORGANIZATION = organization;
    if (id === "kanban") more.KANBAN_MANAGED = "1";
    // Whatever people store in it is encrypted with this, so it is made once.
    if (
      id === "harness" &&
      !replaced.has(id) &&
      !readEnv(file(id)).HARNESS_MASTER_KEY
    )
      more.HARNESS_MASTER_KEY = openStore(join(folder, ".agent-kit")).secret(
        "harness-master-key",
      );
    writeEnv(file(id), more);
  }
  console.log(
    `\nConnected to ${kit.access}. Start each product on its server with its settings:\n`,
  );
  for (const { id, url } of ready)
    console.log(
      `  ${labelOf(id).padEnd(11)} ${url.padEnd(34)} settings/${id}.env`,
    );
  if (kit.app && !skipped.includes("app"))
    console.log(
      `  ${kit.app.name.padEnd(11)} ${kit.app.url.padEnd(34)} ${kit.app.env}`,
    );
  if (kit.products.harness && !readEnv(file("harness")).HARNESS_MASTER_KEY)
    console.log(
      "\nThe AI chat was set up before: keep the HARNESS_MASTER_KEY that its server has.",
    );
  if (skipped.length) {
    const names = skipped
      .map((key) => (key === "app" ? kit.app?.name : labelOf(key)))
      .join(", ");
    console.log(
      `\nLeft as they were: ${names}. Their secrets are not here, and --replace-secrets makes new ones.`,
    );
  }
  console.log(
    `\nThese files hold secrets. How to run each product: ${DOCS}/integrate/deploy`,
  );
}

async function runHere(
  folder: string,
  kit: Kit,
  options: { who: Who; sdks?: string; onlySetup: boolean },
) {
  check(kit);
  const store = openStore(join(folder, ".agent-kit"));
  const products = chosen(kit);
  const sdks = options.sdks ?? join(store.folder, "sdks");
  const needed: SdkId[] = [
    ...(["access"] as const),
    ...(products.some((p) => p.id !== "harness") ? ["kit" as const] : []),
    ...products.map(({ id }) => id),
    ...(kit.docParser ? (["doc-parser"] as const) : []),
  ];
  let bun: string;
  if (options.sdks) {
    const missing = needed.filter(
      (id) => !existsSync(sdkFolder(sdks, id, "node_modules")),
    );
    if (missing.length)
      throw new Stop(`Not built in ${sdks}: ${missing.join(", ")}.`);
    bun = resolve(sdks, "../node_modules/bun/bin/bun.exe");
    if (kit.products.office && !existsSync(bun)) bun = "bun";
  } else {
    console.log("Getting the products. The first time takes a minute or two.");
    const tools = await getTools(
      join(store.folder, "tools"),
      !!kit.products.office,
    );
    bun = tools.bun;
    const onReady = (id: SdkId) => console.log(`  ${id}`);
    await getSdks(sdks, needed, { tools: tools.bin, onReady });
    if (readEnv(join(folder, ".env")).GEMINI_API_KEY && kit.products.harness) {
      // Gemini runs in a program of its own, which the SDK downloads on demand.
      const script = sdkFolder(
        sdks,
        "harness",
        "packages/harnesses/src/install-antigravity.ts",
      );
      const { status } = spawnSync(process.execPath, [script], {
        stdio: "ignore",
      });
      if (status !== 0)
        console.error("! The program for Gemini could not be downloaded.");
    }
  }

  const runner = createRunner(join(store.folder, "logs"));
  // Two kits can be on one computer.
  const mark = createHash("sha256").update(folder).digest("hex").slice(0, 8);
  const parser = `agent-kit-${mark}-parser`;
  const stop = () => {
    runner.stopAll();
    if (kit.docParser) docker({}, "compose", "--project-name", parser, "stop");
    process.exit(0);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.once(signal, stop);
  process.once("exit", runner.stopAll);

  const portOf = (url: string) => Number(new URL(url).port);
  const dataOf = (id: string) => join(store.folder, "data", id);
  const ownerKey = store.secret("owner-key");
  const at = {
    sdks,
    url: kit.access,
    port: portOf(kit.access),
    data: dataOf("access"),
  };
  console.log("Starting.");
  await runner.start(
    accessService(at, {
      ownerKey,
      masterKey: store.secret("access-master-key"),
    }),
  );
  const operator = connectOperator({ url: kit.access, ownerKey });
  await begin(operator, options.who);
  const taken = portsOf(kit);
  const port = Number(store.load("ports/kit")) || (await freePort(4600, taken));
  if (store.load("ports/kit") && taken.has(port))
    throw new Stop("The saved gateway port conflicts with a product address.");
  taken.add(port);
  const gateway = products.some((p) => p.id !== "harness")
    ? "http://localhost:" + port
    : undefined;
  if (gateway) store.save("ports/kit", String(port));
  const { file, organization } = await connect(
    folder,
    kit,
    operator,
    true,
    gateway,
  );
  const plan = gateway
    ? managedPlan(
        gateway,
        organization,
        products,
        (id) => readSettings(file(id)),
        store.secret("references"),
      )
    : undefined;
  if (plan) {
    await runner.stop("access");
    const access = accessService(at, {
      ownerKey,
      masterKey: store.secret("access-master-key"),
    });
    await runner.start({ ...access, env: { ...access.env, ...plan.access } });
    await runner.start(gatewayService(sdks, plan));
  }
  if (options.onlySetup) return stop();

  const env = { ...readEnv(join(folder, ".env")) };
  const models = {
    anthropic: env.ANTHROPIC_API_KEY,
    openai: env.OPENAI_API_KEY,
    gemini: env.GEMINI_API_KEY,
  };
  /** For what nobody opens. Kept, because a container keeps its port. */
  const hiddenPort = async (name: "harnessServer" | "officeDatabase") => {
    const known = Number(store.load(`ports/${name}`));
    if (known) return known;
    const port = await freePort(USUAL_PORTS[name], taken);
    store.save(`ports/${name}`, String(port));
    return port;
  };
  const harnessPort = kit.products.harness
    ? await hiddenPort("harnessServer")
    : 0;
  const databasePort = kit.products.office
    ? await hiddenPort("officeDatabase")
    : 0;

  async function startProduct(id: ProductId, url: string) {
    const people = readSettings(file(id));
    if (!people) throw new Error(`${file(id)} is not complete.`);
    const running: Running = {
      sdks,
      url,
      port: portOf(url),
      data: dataOf(id),
      people,
      models,
      organization,
    };
    if (id === "crm") prepareCRM(sdks, running.data, people, organization);
    if (id === "kanban")
      mkdirSync(running.data, { recursive: true, mode: 0o700 });
    if (id === "harness") {
      const trusted = plan ? [new URL(plan.resource).host] : [];
      const [server, chat] = harnessServices(
        { ...running, port: harnessPort },
        {
          masterKey: store.secret("harness-master-key"),
          trusted,
          ...(plan ? { kit: plan.resource } : {}),
        },
      );
      await runner.start(server);
      return runner.start(chat);
    }
    if (id !== "office") return runner.start(services[id](running));
    const password = store.secret("office-password");
    await runner.postgres({
      name: `agent-kit-${mark}-office`,
      port: databasePort,
      password,
    });
    const database = `postgres://office_owner@localhost:${databasePort}/office`;
    return runner.start(officeService(running, { bun, database, password }));
  }
  const results = await Promise.allSettled(
    products.map(({ id, url }) => startProduct(id, url)),
  );
  // One that does not start should not keep the others from being used.
  results.forEach((one, index) => {
    const id = products[index]?.id;
    if (one.status === "rejected" && id)
      console.error(`! ${labelOf(id)}: ${(one.reason as Error).message}`);
  });
  const up = products.filter(
    (_, index) => results[index]?.status === "fulfilled",
  );
  if (products.length && !up.length)
    throw new Stop("Nothing could be started.");

  if (kit.app)
    console.log(`\nThe settings of ${kit.app.name} are in ${file("app")}`);
  console.log(`\n${kit.organization} is ready.\n`);
  for (const { id, url } of up)
    console.log(`  ${labelOf(id).padEnd(12)} ${url}`);
  console.log(`  ${"People".padEnd(12)} ${kit.access}\n`);
  // An agent that reads this passes on where the key is, and not the key.
  const key = isAsking
    ? ownerKey
    : `the key in ${join(store.folder, "secrets/owner-key")}`;
  console.log(
    `Sign in once for all. Choose "I run this server" and enter:\n  ${key}\n`,
  );
  if (plan) console.log("  Agent Kit MCP " + plan.resource);
  if (kit.products.harness && products.length > 1)
    console.log(
      'To let the chat work in the other products, open "Keys and connections" there and authorize Agent Kit once.\n',
    );
  if (kit.docParser) {
    const key = store.secret("doc-parser-key");
    console.log(
      `Doc Parser is starting at ${kit.docParser}. The first time downloads several gigabytes.`,
    );
    console.log(
      `  Its key is in ${join(store.folder, "secrets/doc-parser-key")}\n`,
    );
    const settings = { project: parser, port: portOf(kit.docParser), key };
    void startDocParser(sdks, settings).then((problem) =>
      console.log(
        problem ? `! Doc Parser: ${problem}` : "Doc Parser is started.",
      ),
    );
  }
  console.log(
    isAsking
      ? "Stop with Ctrl+C. Start again with the same command, in this folder."
      : READY,
  );
}
const READY = "Everything is started.";

/** What runs in the background for this folder, if it does. */
function running(folder: string): number | null {
  const pid = Number(openStore(join(folder, ".agent-kit")).load("running"));
  if (!pid) return null;
  // The number can belong to another program by now.
  const { stdout } = spawnSync("ps", ["-p", String(pid), "-o", "args="], {
    encoding: "utf8",
  });
  return stdout?.includes(folder) ? pid : null;
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function startInBackground(
  folder: string,
  sdks: string | undefined,
  who: Who,
) {
  const store = openStore(join(folder, ".agent-kit"));
  store.save("logs/kit.log", "");
  const log = openSync(join(store.folder, "logs/kit.log"), "a");
  const more = [
    ...(sdks ? ["--sdks", sdks] : []),
    ...(who.name ? ["--name", who.name] : []),
    ...(who.email ? ["--email", who.email] : []),
  ];
  const child = spawn(
    process.execPath,
    [...process.execArgv, process.argv[1] ?? "", folder, ...more],
    { detached: true, stdio: ["ignore", log, log] },
  );
  store.save("running", String(child.pid));
  child.unref();
  let said = "";
  while (child.exitCode === null && !said.includes(READY)) {
    await wait(300);
    const now = store.load("logs/kit.log") ?? "";
    process.stdout.write(now.slice(said.length));
    said = now;
  }
  if (child.exitCode !== null) throw new Stop("It did not start.");
  console.log("It goes on running in the background. Stop it with --stop.");
}
async function stopBackground(folder: string) {
  const pid = running(folder);
  if (!pid) return console.log("Nothing runs in the background here.");
  process.kill(pid, "SIGTERM");
  for (let tries = 0; tries < 100 && running(folder); tries++) await wait(300);
  if (running(folder)) throw new Stop(`Process ${pid} does not stop.`);
  console.log("Stopped. Your data is still here.");
}

/** Secrets and data, which no repository should have. */
function keepOutOfGit(folder: string): void {
  const file = join(folder, ".gitignore");
  const lines = existsSync(file)
    ? readFileSync(file, "utf8").split(/\r?\n/)
    : [];
  const missing = [".agent-kit/", ".env", "settings/"].filter(
    (line) => !lines.includes(line),
  );
  if (missing.length)
    writeFileSync(
      file,
      `${[...lines.filter(Boolean), ...missing].join("\n")}\n`,
    );
}

const readList = (list: string) =>
  list
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
const readProducts = (list: string): Choice[] =>
  readList(list).map((one) => {
    const id = one.toLowerCase();
    if (id === "doc-parser" || Object.hasOwn(PRODUCTS, id)) return id as Choice;
    throw new Stop(
      `"${one}" is not one of ${Object.keys(PRODUCTS).join(", ")}, doc-parser.`,
    );
  });
/** `name=address`, where a name can have spaces. */
function readPair(text: string): [name: string, address: string] {
  const at = text.indexOf("=");
  const [name, address] = [text.slice(0, at).trim(), text.slice(at + 1).trim()];
  if (at < 1 || !name)
    throw new Stop(`"${text}" must be like tables=https://tables.example.com.`);
  return [name, readServer(address)];
}

async function main(): Promise<void> {
  const { values, positionals } = readArguments();
  if (values.help) return console.log(HELP);
  if (positionals.length > 1) throw new Stop(HELP);
  // In a folder that has one already, that one is meant.
  const isInside = positionals[0] === undefined && existsSync(KIT);
  const folder = resolve(positionals[0] ?? (isInside ? "." : "agent-kit"));
  if (isAsking) prompt.intro("Agent Kit");

  if (values.stop) return stopBackground(folder);
  if (running(folder) && running(folder) !== process.pid)
    throw new Stop(
      "It runs in the background already. Stop it first, with --stop.",
    );
  let kit = readKit(folder);
  const isNew = !kit;
  let addsChat = false;
  const addresses = new Map(readList(values.addresses ?? "").map(readPair));
  const addressOf = (id: ProductId) => {
    const address = addresses.get(id);
    if (!address)
      throw new Stop(`Say where ${id} is, with --addresses ${id}=https://…`);
    return address;
  };
  const isTold =
    values.organization !== undefined || values.products !== undefined;
  if (!kit && isTold) {
    const { organization, products, access } = values;
    if (!organization?.trim() || products === undefined)
      throw new Stop("Say both --organization and --products.");
    const taken = new Set<number>();
    const address = access
      ? readServer(access)
      : `http://localhost:${await freePort(USUAL_PORTS.access, taken)}`;
    kit = {
      organization,
      runs: access ? "elsewhere" : "here",
      access: address,
      products: {},
    };
    const ids = readProducts(products);
    if (access && ids.includes("doc-parser"))
      throw new Stop(
        "Doc Parser has no sign-in, so there is nothing to connect. Leave it out.",
      );
    await addProducts(kit, ids, taken, addressOf);
  } else if (!kit) {
    if (!isAsking)
      throw new Stop(
        `There is no ${KIT} in ${folder}. Say --organization and --products.`,
      );
    kit = await askKit();
    addsChat = kit.products.harness !== undefined;
  } else {
    if (isTold)
      throw new Stop(
        `${folder} has a setup already. Use --add, or change ${KIT}.`,
      );
    const had = kit.products.harness !== undefined;
    if (values.add !== undefined) {
      const { products, docParser } = kit;
      const more = readProducts(values.add).filter((id) =>
        id === "doc-parser" ? !docParser : !products[id],
      );
      await addProducts(
        kit,
        more,
        portsOf(kit),
        isAsking ? undefined : addressOf,
      );
    } else if (
      isAsking &&
      !values.background &&
      !values["only-setup"] &&
      !values.app
    ) {
      const names = chosen(kit).map(({ id }) => labelOf(id));
      const what = await given(
        prompt.select({
          message: `${kit.organization} has ${names.join(", ") || "no products yet"}.`,
          options: [
            {
              value: "start" as const,
              label: kit.runs === "here" ? "Start it" : "Check the connections",
            },
            { value: "add" as const, label: "Add products" },
          ],
        }),
      );
      if (what === "add") await askMore(kit, portsOf(kit));
    }
    addsChat = !had && kit.products.harness !== undefined;
  }
  if (values.app !== undefined) {
    const [name, url] = readPair(values.app);
    const own =
      kit.runs === "here" ? ".agent-kit/settings/app.env" : "settings/app.env";
    const env = values["app-env"]
      ? relative(folder, resolve(values["app-env"]))
      : own;
    kit.app = { ...kit.app, name, url, env };
  }
  const keys =
    addsChat && isAsking && kit.runs === "here" ? await askModel(kit) : {};

  if (isNew) mkdirSync(folder, { recursive: true });
  keepOutOfGit(folder);
  if (Object.keys(keys).length) writeEnv(join(folder, ".env"), keys);
  writeKit(folder, kit);
  if (isAsking)
    prompt.outro(
      `What you chose is in ${join(basename(folder), KIT)}. Your data stays in that folder.`,
    );

  const who = {
    ...(values.name && { name: values.name }),
    ...(values.email && { email: values.email }),
  };
  if (kit.runs === "elsewhere")
    return runElsewhere(folder, kit, who, values["replace-secrets"] ?? false);
  if (values.background)
    return startInBackground(folder, values.sdks && resolve(values.sdks), who);
  return runHere(folder, kit, {
    who,
    onlySetup: values["only-setup"] ?? false,
    ...(values.sdks && { sdks: resolve(values.sdks) }),
  });
}

main().catch((error: unknown) => {
  const isTold = error instanceof Stop || error instanceof AccessError;
  console.error(isTold ? error.message : error);
  process.exit(1);
});
