import { order, selected } from "../kit/src/selection.ts";
import { join, resolve } from "node:path";
import { PRODUCTS } from "@agent-access/cli";
import type { ProductId as KitProductId } from "../kit/src/products.ts";
import { openStore } from "../kit/src/store.ts";

export const root = resolve(import.meta.dirname, "..");
/** Everything the demo keeps: secrets, databases, files and logs. Office's database is in Docker. */
export const data = resolve(process.env.DEMO_DATA ?? join(root, "data"));
export const sdks = resolve(process.env.DEMO_SDK_DIR ?? join(root, "sdks"));

const base = Number(process.env.DEMO_PORT ?? 5200);
export const appUrl = `http://localhost:${base}`;
export const accessPort = base + 10;
export const accessUrl = `http://localhost:${accessPort}`;
export const officeDatabasePort = base + 20;
export const docParserPort = base + 21;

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
export const kitResource = kitOrigin + "/mcp";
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
export const mcpOf = (id: ProductId) =>
  `${productOf(id).url}${PRODUCTS[id].path}`;

const store = openStore(data);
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
