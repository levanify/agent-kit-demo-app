/** Everything that the demo is told from outside. */
import { settings } from "@agent-kit/product/effect";
import { Config, Option, Redacted, Schema } from "effect";
import { demoProducts } from "./api.ts";

/** Undefined when it is not there, or has nothing but spaces. */
const text = (name: string) =>
  Config.option(Config.String(name)).pipe(
    Config.map((value) => Option.getOrUndefined(value)?.trim() || undefined),
  );
const key = (name: string) =>
  text(name).pipe(Config.map((value) => (value ? Redacted.make(value) : undefined)));

const namesIn = (list: string) => list.split(",").map((name) => name.trim());
const Products = Schema.String.check(
  Schema.makeFilter(
    (list) => {
      const names = namesIn(list);
      return (
        list === "all" || demoProducts.filter((id) => names.includes(id)).length === names.length
      );
    },
    { message: `DEMO_PRODUCTS is a list of ${demoProducts.join(", ")}, each once.` },
  ),
);

export const readSettings = settings({
  /** Where the demo keeps everything, from the folder that somebody is in. Otherwise beside this app. */
  data: text("DEMO_DATA"),
  /** The first port. The next forty are for the products and what they need. */
  port: Config.Port("DEMO_PORT").pipe(Config.withDefault(5200)),
  products: Config.schema(Products, "DEMO_PRODUCTS").pipe(
    Config.withDefault("all"),
    Config.map((list) =>
      list === "all" ? demoProducts : demoProducts.filter((id) => namesIn(list).includes(id)),
    ),
  ),
  anthropic: key("ANTHROPIC_API_KEY"),
  /** Where requests for Claude go. For a gateway, or the scripted model of the tests. */
  anthropicUrl: text("ANTHROPIC_URL"),
  openai: key("OPENAI_API_KEY"),
  gemini: key("GEMINI_API_KEY"),
  /** A Doc Parser that runs already is used as it is. */
  docParserUrl: text("DOC_PARSER_URL"),
  docParserKey: key("DOC_PARSER_KEY"),
  officeDatabase: text("OFFICE_DATABASE"),
  officePassword: key("OFFICE_DATABASE_PASSWORD"),
});
