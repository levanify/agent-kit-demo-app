import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const root = resolve(import.meta.dirname, "..");
/** Everything the demo keeps: secrets, databases, files and logs. Office's database is in Docker. */
export const data = resolve(process.env.DEMO_DATA ?? join(root, "data"));
export const sdk = (name: string, ...path: string[]) =>
  join(root, "sdks", `agent-${name}-sdk`, ...path);

const base = Number(process.env.DEMO_PORT ?? 5200);
export const appUrl = `http://localhost:${base}`;
export const accessPort = base + 10;
export const accessUrl = `http://localhost:${accessPort}`;
export const officeDatabasePort = base + 20;
export const docParserPort = base + 21;

export type ProductId = "office" | "sites" | "tables" | "whiteboard" | "brain" | "memory";
export interface Product {
  id: ProductId;
  name: string;
  /** What Agent Access is told that agents may do in it. */
  scopes: ("read" | "write" | "publish")[];
  /** Where people and agents reach it: our proxy, which lets this app show it in a frame. */
  url: string;
  port: number;
  /** Where its own server listens. */
  inside: number;
}
const product = (
  id: ProductId,
  name: string,
  offset: number,
  scopes: Product["scopes"] = ["read", "write"],
): Product => ({
  ...{ id, name, scopes, port: base + offset, inside: base + offset + 10 },
  url: `http://localhost:${base + offset}`,
});
export const products: readonly Product[] = [
  product("office", "Office", 1),
  product("sites", "Sites", 2, ["read", "write", "publish"]),
  product("tables", "Tables", 3),
  product("whiteboard", "Whiteboard", 4),
  product("brain", "Brain", 5),
  product("memory", "Memory", 6),
];
export const productOf = (id: ProductId): Product => {
  const found = products.find((one) => one.id === id);
  if (!found) throw new Error(`There is no product ${id}.`);
  return found;
};
export const mcpOf = (id: ProductId) => `${productOf(id).url}/mcp`;

export function save(name: string, value: string): void {
  const file = join(data, name);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, value, { mode: 0o600 });
}
export function load(name: string): string | undefined {
  const file = join(data, name);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}
/** A secret made once and kept, readable by this user only. */
export function kept(name: string): string {
  const known = load(`secrets/${name}`);
  if (known) return known;
  const value = randomBytes(32).toString("hex");
  save(`secrets/${name}`, value);
  return value;
}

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
