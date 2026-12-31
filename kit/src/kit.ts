/** What somebody chose, in a file without secrets. Whoever has it can make the same setup again. */
import { Schema } from "effect";
import type { ProductId } from "./folders.ts";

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
/** What can be told apart from the chosen products by its settings. */
export type Key = ProductId | "app" | "kit";
export type Choice = ProductId | "doc-parser";
/** Who runs Agent Access. */
export interface Who {
  readonly name?: string;
  readonly email?: string;
}

const isAddress = (value: string) => URL.canParse(value) && new URL(value).origin === value;
export const Address = Schema.String.check(Schema.makeFilter(isAddress));
export const HttpsAddress = Address.check(
  Schema.makeFilter((value) => value.startsWith("https://")),
);
