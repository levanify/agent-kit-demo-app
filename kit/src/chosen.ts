/** What follows from what somebody chose, and how it is read from its file and from the command. */
import { join, resolve } from "node:path";
import { readServer } from "@agent-access/cli";
import { Predicate, Result, Schema } from "effect";
import { isProduct, KIT, type ProductId, productIds } from "./folders.ts";
import { Address, type Choice, type Key, type Kit } from "./kit.ts";
import { labelOf } from "./products.ts";
import { Stop } from "./stop.ts";

const isAddress = Schema.is(Address);
const Text = Schema.String.check(Schema.isNonEmpty());
const Name = Schema.String.check(Schema.makeFilter((text) => text.trim() !== ""));
const isWritten = Schema.is(
  Schema.Struct({
    organization: Name,
    runs: Schema.Literals(["here", "elsewhere"]),
    access: Address,
    products: Schema.Record(Schema.String, Address),
    docParser: Schema.optionalKey(Address),
    app: Schema.optionalKey(
      Schema.Struct({
        ...{ name: Text, url: Address, env: Text },
        agents: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
);
const isKit = (written: object): written is Kit =>
  isWritten(written) && Object.keys(written.products).every(isProduct);

/** Reads the text of the file, or says what is wrong with it. What this does not know stays. */
export function readKit(text: string): Result.Result<Kit, string> {
  const json = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown))(text);
  if (Result.isFailure(json)) return Result.fail("this is not JSON.");
  const file: Readonly<Record<string, unknown>> = Predicate.isObject(json.success)
    ? { ...json.success }
    : {};
  const kit = { ...file, products: file.products ?? {} };
  if (isKit(kit)) return Result.succeed(kit);

  const { organization, runs, access, docParser, app } = file;
  if (typeof organization !== "string" || !organization.trim())
    return Result.fail('"organization" must be the name of your company or team.');
  if (runs !== "here" && runs !== "elsewhere")
    return Result.fail('"runs" must be "here" or "elsewhere".');
  if (!Predicate.isObject(kit.products))
    return Result.fail('"products" must name each product with its address.');
  const parts = Predicate.isObject(app) ? { ...app } : undefined;
  const isWrong = [
    ["access", access],
    ...Object.entries(kit.products),
    ...(docParser === undefined ? [] : [["docParser", docParser]]),
    ...(parts ? [["app.url", "url" in parts ? parts.url : undefined]] : []),
  ].find(([, address]) => !isAddress(address));
  if (isWrong)
    return Result.fail(
      `"${isWrong[0]}" must be an address such as http://localhost:4500, without a path.`,
    );
  const unknown = Object.keys(kit.products).find((id) => !isProduct(id));
  return Result.fail(
    app !== undefined && !(parts && "name" in parts && "env" in parts && parts.name && parts.env)
      ? '"app" needs "name", "url" and "env".'
      : unknown
        ? `"${unknown}" is not one of ${productIds.join(", ")}.`
        : '"app" has something else than text.',
  );
}
export const kitText = (kit: Kit) => `${JSON.stringify(kit, null, 2)}\n`;

export const chosen = (kit: Kit) =>
  productIds.flatMap((id) => (kit.products[id] ? [{ id, url: kit.products[id] }] : []));
export const portsOf = (kit: Kit) =>
  new Set(
    [kit.access, kit.docParser, kit.app?.url, ...Object.values(kit.products)].flatMap((url) =>
      url ? [Number(new URL(url).port)] : [],
    ),
  );
export const has = (kit: Kit, id: Choice) =>
  id === "doc-parser" ? kit.docParser !== undefined : kit.products[id] !== undefined;
export const withAddress = (kit: Kit, id: Choice, address: string): Kit =>
  id === "doc-parser"
    ? { ...kit, docParser: address }
    : { ...kit, products: { ...kit.products, [id]: address } };
export function without(kit: Kit, ids: readonly Choice[]): Kit {
  const { docParser: _, ...rest } = kit;
  const products = Object.fromEntries(chosenIn(kit).filter(([id]) => !ids.includes(id)));
  return { ...(ids.includes("doc-parser") ? rest : kit), products };
}
/** In the order of the file. */
const chosenIn = (kit: Kit) =>
  Object.entries(kit.products).flatMap(([id, url]) =>
    isProduct(id) && url ? [[id, url] as const] : [],
  );

const nameOf = (key: Key, kit: Kit) =>
  key === "app" ? (kit.app?.name ?? "Your app") : key === "kit" ? "Agent Kit" : labelOf(key);
export const namesOf = (keys: readonly Key[], kit: Kit) =>
  keys.map((key) => nameOf(key, kit)).join(", ");
/** Where the settings of each are, beside this kit or in your app. */
export const settingsFile = (folder: string, kit: Kit, key: Key) =>
  key === "app" && kit.app
    ? resolve(folder, kit.app.env)
    : join(folder, kit.runs === "here" ? ".agent-kit/settings" : "settings", `${key}.env`);
/** `https://access.example.com` gives `https://tables.example.com`. */
export function usualAddress(kit: Kit, id: ProductId): string {
  const { hostname, protocol } = new URL(kit.access);
  const domain = hostname.split(".").slice(1).join(".") || hostname;
  return `${protocol}//${id === "harness" ? "chat" : id}.${domain}`;
}

/** The address of a server, as somebody types it. */
export const readAddress = (text: string): Result.Result<string, Stop> =>
  Result.try({
    try: () => readServer(text),
    catch: (cause) => new Stop({ reason: "command", message: (cause as Error).message }),
  });
const typed = (message: string) => Result.fail(new Stop({ reason: "command", message }));
const readList = (list: string) =>
  list
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
export function readProducts(list: string): Result.Result<Choice[], Stop> {
  const ids: Choice[] = [];
  for (const one of readList(list)) {
    const id = one.toLowerCase();
    if (id !== "doc-parser" && !isProduct(id))
      return typed(`"${one}" is not one of ${productIds.join(", ")}, doc-parser.`);
    ids.push(id);
  }
  return Result.succeed(ids);
}
/** `name=address`, where a name can have spaces. */
export function readPair(text: string): Result.Result<readonly [name: string, url: string], Stop> {
  const at = text.indexOf("=");
  const [name, address] = [text.slice(0, at).trim(), text.slice(at + 1).trim()];
  if (at < 1 || !name) return typed(`"${text}" must be like tables=https://tables.example.com.`);
  return Result.map(readAddress(address), (url) => [name, url] as const);
}
export function readAddresses(list = ""): Result.Result<ReadonlyMap<string, string>, Stop> {
  const addresses = new Map<string, string>();
  for (const one of readList(list)) {
    const pair = readPair(one);
    if (Result.isFailure(pair)) return Result.fail(pair.failure);
    addresses.set(...pair.success);
  }
  return Result.succeed(addresses);
}

/** Secrets and data, which no repository should have. Undefined when all of it is there. */
export function ignoring(before: string): string | undefined {
  const lines = before.split(/\r?\n/);
  const missing = [".agent-kit/", ".env", "settings/"].filter((line) => !lines.includes(line));
  return missing.length ? `${[...lines.filter(Boolean), ...missing].join("\n")}\n` : undefined;
}
/** What the file with the choice is called when something is wrong with it. */
export const kitFile = (folder: string) => join(folder, KIT);
