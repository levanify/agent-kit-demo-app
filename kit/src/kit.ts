/** What somebody chose, in a file without secrets. Whoever has it can make the same setup again. */
import { createServer } from "node:net";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCTS } from "@agent-access/cli";
import { type ProductId, productIds } from "./products.ts";
import { Stop } from "./stop.ts";

export interface Kit {
  organization: string;
  /** Here: this program starts everything. Elsewhere: it only connects, and writes the settings. */
  runs: "here" | "elsewhere";
  /** The address of Agent Access. */
  access: string;
  /** The chosen products and their addresses. */
  products: Partial<Record<ProductId, string>>;
  docParser?: string;
  /** Yours, which signs people in here too and can work in the products for them. */
  app?: {
    name: string;
    url: string;
    /** The file that its settings are put in, from this folder. */
    env: string;
    /** Where agents reach it, when they can. */
    agents?: string;
  };
}
export const KIT = "agent-kit.json";

const isAddress = (value: unknown): value is string =>
  typeof value === "string" && URL.canParse(value) && new URL(value).origin === value;

export function readKit(folder: string): Kit | null {
  const file = join(folder, KIT);
  if (!existsSync(file)) return null;
  const wrong = (what: string) => new Stop(`${file}: ${what}`);
  let kit: Partial<Kit> | null;
  try {
    kit = JSON.parse(readFileSync(file, "utf8")) as Partial<Kit> | null;
  } catch {
    throw wrong("this is not JSON.");
  }
  if (typeof kit?.organization !== "string" || !kit.organization.trim())
    throw wrong('"organization" must be the name of your company or team.');
  if (kit.runs !== "here" && kit.runs !== "elsewhere")
    throw wrong('"runs" must be "here" or "elsewhere".');
  for (const [name, address] of [
    ["access", kit.access],
    ...Object.entries(kit.products ?? {}),
    ...(kit.docParser === undefined ? [] : [["docParser", kit.docParser]]),
    ...(kit.app === undefined ? [] : [["app.url", kit.app.url]]),
  ])
    if (!isAddress(address))
      throw wrong(`"${name}" must be an address such as http://localhost:4500, without a path.`);
  if (kit.app && !(kit.app.name && kit.app.env))
    throw wrong('"app" needs "name", "url" and "env".');
  const unknown = Object.keys(kit.products ?? {}).find((id) => !Object.hasOwn(PRODUCTS, id));
  if (unknown) throw wrong(`"${unknown}" is not one of ${productIds.join(", ")}.`);
  return { ...(kit as Kit), products: kit.products ?? {} };
}
export const writeKit = (folder: string, kit: Kit) =>
  writeFileSync(join(folder, KIT), `${JSON.stringify(kit, null, 2)}\n`);

export const chosen = (kit: Kit) =>
  productIds.flatMap((id) => (kit.products[id] ? [{ id, url: kit.products[id] }] : []));

const canListen = (port: number, host: string) =>
  new Promise<boolean>((done) => {
    const probe = createServer();
    // A computer without IPv6 has nothing there that could be in the way.
    probe.once("error", ({ code }: NodeJS.ErrnoException) =>
      done(code !== "EADDRINUSE" && code !== "EACCES"),
    );
    probe.listen(port, host, () => probe.close(() => done(true)));
  });
export const isFree = async (port: number) =>
  (await canListen(port, "127.0.0.1")) && (await canListen(port, "::1"));

/** The usual port, or the next one that nothing uses. `taken` grows with what it gives. */
export async function freePort(usual: number, taken: Set<number>): Promise<number> {
  for (let port = usual; port < usual + 1000; port++) {
    if (taken.has(port) || !(await isFree(port))) continue;
    taken.add(port);
    return port;
  }
  throw new Error(`No port from ${usual} on is free.`);
}
export const USUAL_PORTS = {
  ...{ access: 8788, docParser: 5001, officeDatabase: 55432, harnessServer: 4700 },
  ...(Object.fromEntries(
    Object.entries(PRODUCTS).map(([id, { url }]) => [id, Number(new URL(url).port)]),
  ) as Record<ProductId, number>),
};
export const portsOf = (kit: Kit) =>
  new Set(
    [kit.access, kit.docParser, kit.app?.url, ...Object.values(kit.products)].flatMap((url) =>
      url ? [Number(new URL(url).port)] : [],
    ),
  );
