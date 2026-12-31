import { join, resolve } from "node:path";
import { PRODUCTS } from "@agent-access/cli";
import { kitResource as resourceOf } from "../kit/src/core.ts";
import { isInKit, type ProductId as KitProductId, productIds } from "../kit/src/products.ts";
import { Stop } from "../kit/src/stop.ts";
import { openStore } from "../kit/src/store.ts";

export const root = resolve(import.meta.dirname, "..");
/** Everything the demo keeps: secrets, databases, files and logs. Office's database is in Docker. */
export const data = resolve(process.env.DEMO_DATA ?? join(root, "data"));
export const sdks = join(root, "sdks");

const base = Number(process.env.DEMO_PORT ?? 5200);
export const appUrl = `http://localhost:${base}`;
export const accessPort = base + 10;
export const accessUrl = `http://localhost:${accessPort}`;
export const officeDatabasePort = base + 20;
export const docParserPort = base + 21;
/** Of its containers. A second demo on other ports has its own. */
export const docParserProject = `agent-kit-demo-parser${base === 5200 ? "" : `-${base}`}`;

/** Harness is not one of them: it is part of this app. */
export type ProductId = Exclude<KitProductId, "harness">;
export interface Product {
  id: ProductId;
  name: string;
  /** Where people and agents reach it: our proxy, which lets this app show it in a frame. */
  url: string;
  port: number;
  /** Where its own server listens. */
  inside: number;
}
export const kitOrigin = `http://localhost:${base + 22}`;
export const kitResource = resourceOf(kitOrigin);

const order = productIds.filter((id): id is ProductId => isInKit(id));
/** What `DEMO_PRODUCTS` names, or all of them. */
export function selected(input = process.env.DEMO_PRODUCTS): ProductId[] {
  if (input === undefined || input === "all") return order;
  const names = input.split(",").map((name) => name.trim());
  const found = order.filter((id) => names.includes(id));
  if (found.length !== names.length)
    throw new Stop(`DEMO_PRODUCTS is a list of ${order.join(", ")}, each once.`);
  return found;
}
const enabled = selected();
export const products: readonly Product[] = order
  .map((id, index) => {
    const port = base + 1 + index;
    return {
      ...{ id, name: PRODUCTS[id].name, url: `http://localhost:${port}` },
      ...{ port, inside: port + 10 },
    };
  })
  .filter(({ id }) => enabled.includes(id));
export const productOf = (id: ProductId): Product => {
  const found = products.find((one) => one.id === id);
  if (!found) throw new Error(`There is no product ${id}.`);
  return found;
};

export const store = openStore(data);
export const { save, load } = store;
/** A secret made once and kept, readable by this user only. */
export const kept = store.secret;

const given = (name: string) => process.env[name]?.trim() || undefined;
export const env = {
  anthropic: given("ANTHROPIC_API_KEY"),
  /** Where requests for Claude go. For a gateway, or the scripted model of the tests. */
  anthropicUrl: given("ANTHROPIC_URL"),
  openai: given("OPENAI_API_KEY"),
  gemini: given("GEMINI_API_KEY"),
  docParserUrl: given("DOC_PARSER_URL"),
  docParserKey: given("DOC_PARSER_KEY"),
  officeDatabase: given("OFFICE_DATABASE"),
  officePassword: given("OFFICE_DATABASE_PASSWORD"),
};
/** Where files are read. One that runs already is used as it is. */
export const docParser = {
  url: env.docParserUrl ?? `http://localhost:${docParserPort}`,
  key: env.docParserUrl ? env.docParserKey : kept("doc-parser-key"),
};
