#!/usr/bin/env node
/** Asks a few questions, then sets up Agent Access and the products somebody wants, and starts them. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { readServer, writeEnv } from "@agent-access/cli";
import { AccessError } from "@agent-access/client";
import * as prompt from "@clack/prompts";
import { addProducts, askKit, askModel, askMore, type Choice, given, isAsking } from "./ask.ts";
import { changeRunning, running, startInBackground, stopRunning } from "./background.ts";
import { labelOf } from "./connect.ts";
import { runElsewhere } from "./elsewhere.ts";
import { runHere } from "./here.ts";
import { chosen, freePort, KIT, type Kit, portsOf, readKit, USUAL_PORTS, writeKit } from "./kit.ts";
import { HELP, readArguments, type Values } from "./options.ts";
import { isProduct, type ProductId, productIds } from "./products.ts";
import { Stop } from "./stop.ts";

/** Where the command was typed, and not where pnpm runs scripts. */
const typedIn = process.env.INIT_CWD ?? process.cwd();

/** Secrets and data, which no repository should have. */
function keepOutOfGit(folder: string): void {
  const file = join(folder, ".gitignore");
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  const missing = [".agent-kit/", ".env", "settings/"].filter((line) => !lines.includes(line));
  if (missing.length) writeFileSync(file, `${[...lines.filter(Boolean), ...missing].join("\n")}\n`);
}

const readList = (list: string) =>
  list
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
const readProducts = (list: string): Choice[] =>
  readList(list).map((one) => {
    const id = one.toLowerCase();
    if (id === "doc-parser" || isProduct(id)) return id;
    throw new Stop(`"${one}" is not one of ${productIds.join(", ")}, doc-parser.`);
  });
/** `name=address`, where a name can have spaces. */
function readPair(text: string): [name: string, address: string] {
  const at = text.indexOf("=");
  const [name, address] = [text.slice(0, at).trim(), text.slice(at + 1).trim()];
  if (at < 1 || !name) throw new Stop(`"${text}" must be like tables=https://tables.example.com.`);
  return [name, readServer(address)];
}
function readAddresses(list = "") {
  const addresses = new Map(readList(list).map(readPair));
  return (id: ProductId) => {
    const address = addresses.get(id);
    if (!address) throw new Stop(`Say where ${id} is, with --addresses ${id}=https://…`);
    return address;
  };
}

async function newKit(folder: string, values: Values): Promise<Kit> {
  const { organization, products, access } = values;
  if (organization === undefined && products === undefined) {
    if (isAsking) return askKit();
    throw new Stop(`There is no ${KIT} in ${folder}. Say --organization and --products.`);
  }
  if (!organization?.trim() || products === undefined)
    throw new Stop("Say both --organization and --products.");
  const ids = readProducts(products);
  if (access && ids.includes("doc-parser"))
    throw new Stop("Doc Parser has no sign-in, so there is nothing to connect. Leave it out.");
  const taken = new Set<number>();
  const kit: Kit = {
    organization,
    runs: access ? "elsewhere" : "here",
    access: access
      ? readServer(access)
      : `http://localhost:${await freePort(USUAL_PORTS.access, taken)}`,
    products: {},
  };
  await addProducts(kit, ids, taken, readAddresses(values.addresses));
  return kit;
}

async function changeKit(folder: string, kit: Kit, values: Values): Promise<void> {
  if (values.organization !== undefined || values.products !== undefined)
    throw new Stop(`${folder} has a setup already. Use --add or --remove, or change ${KIT}.`);
  for (const id of readProducts(values.remove ?? ""))
    if (id === "doc-parser") delete kit.docParser;
    else delete kit.products[id];
  if (values.add !== undefined) {
    const more = readProducts(values.add).filter((id) =>
      id === "doc-parser" ? !kit.docParser : !kit.products[id],
    );
    const where = isAsking && !values.addresses ? undefined : readAddresses(values.addresses);
    await addProducts(kit, more, portsOf(kit), where);
  }
  const isPlain = ["add", "remove", "app", "background", "only-setup"].every(
    (name) => !Object.hasOwn(values, name),
  );
  if (!isAsking || !isPlain) return;
  const names = chosen(kit).map(({ id }) => labelOf(id));
  const what = await given(
    prompt.select({
      message: `${kit.organization} has ${names.join(", ") || "no products yet"}.`,
      options: [
        { value: "start", label: kit.runs === "here" ? "Start it" : "Check the connections" },
        { value: "add", label: "Add products" },
      ],
    }),
  );
  if (what === "add") await askMore(kit, portsOf(kit));
}

async function main(): Promise<void> {
  const { values, positionals } = readArguments();
  if (values.help) return console.log(HELP);
  if (positionals.length > 1) throw new Stop(HELP);
  // In a folder that has one already, that one is meant.
  const isInside = positionals[0] === undefined && existsSync(join(typedIn, KIT));
  const folder = resolve(typedIn, positionals[0] ?? (isInside ? "." : "agent-kit"));
  if (isAsking) prompt.intro("Agent Kit");
  if (values.stop) return stopRunning(folder);

  const runs = running(folder);
  const changes =
    values.add !== undefined || values.remove !== undefined || values.app !== undefined;
  if (runs && !changes && !values.background)
    throw new Stop(
      `It runs already. Use --add, --remove or --app to change it, --background after you changed ${KIT}, or --stop.`,
    );
  if (runs && !runs.canChange)
    throw new Stop("It was started by an older version. Stop it with --stop, and start it again.");
  const before = readKit(folder);
  const kit = before ?? (await newKit(folder, values));
  const hadChat = before?.products.harness !== undefined;
  if (before) await changeKit(folder, kit, values);
  if (values.app !== undefined) {
    const [name, url] = readPair(values.app);
    const own = kit.runs === "here" ? ".agent-kit/settings/app.env" : "settings/app.env";
    const env = values["app-env"] ? relative(folder, resolve(typedIn, values["app-env"])) : own;
    kit.app = { ...kit.app, name, url, env };
  }
  const addsChat = !hadChat && kit.products.harness !== undefined;
  const keys = addsChat && isAsking && kit.runs === "here" ? await askModel(kit) : {};

  if (!before) mkdirSync(folder, { recursive: true });
  keepOutOfGit(folder);
  if (Object.keys(keys).length) writeEnv(join(folder, ".env"), keys);
  writeKit(folder, kit);
  if (isAsking)
    prompt.outro(
      `What you chose is in ${join(basename(folder), KIT)}. Your data stays in that folder.`,
    );

  if (runs) {
    if (!(await changeRunning(folder, runs))) process.exitCode = 1;
    if (!changes) console.log("It ran already. After a change in .env, use --stop first.");
    return;
  }
  const who = {
    ...(values.name && { name: values.name }),
    ...(values.email && { email: values.email }),
  };
  if (kit.runs === "elsewhere")
    return runElsewhere(folder, kit, who, values["replace-secrets"] ?? false);
  const from = values.from && resolve(typedIn, values.from);
  if (values.background) {
    if (!(await startInBackground(folder, { who, from }))) process.exitCode = 1;
    return;
  }
  return runHere(folder, kit, { who, from, onlySetup: values["only-setup"] ?? false });
}

main().catch((error: unknown) => {
  const isTold = error instanceof Stop || error instanceof AccessError;
  console.error(isTold ? error.message : error);
  process.exit(1);
});
