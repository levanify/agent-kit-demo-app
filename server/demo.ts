/** This demo: its settings, and where everything of it is. */
import { join, resolve } from "node:path";
import { DocParser } from "@agent-doc-parser/client/effect";
import { Context, Effect, Layer } from "effect";
import { Store, storeAt } from "../kit/src/store.ts";
import { type Places, placesFrom, root } from "./places.ts";
import { readSettings } from "./settings.ts";

type Settings = Effect.Success<ReturnType<typeof readSettings>>;
export interface About extends Places, Omit<Settings, "products" | "port"> {
  /** Everything the demo keeps: secrets, databases, files and logs. Office's database is in Docker. */
  readonly data: string;
  /** Where files are read. One that runs already is used as it is. */
  readonly docParserAt: string;
}
export const aboutDemo = Effect.fn("aboutDemo")(function* (
  env?: Readonly<Record<string, string | undefined>>,
) {
  const { port, products, ...settings } = yield* readSettings(env);
  const places = placesFrom(port, products);
  const about: About = {
    ...{ ...settings, ...places },
    data: settings.data ? resolve(settings.data) : join(root, "data"),
    docParserAt: settings.docParserUrl ?? `http://localhost:${places.docParserPort}`,
  };
  return about;
});
export class Demo extends Context.Service<Demo, About>()("demo/Demo") {
  static readonly layer = Layer.effect(Demo, aboutDemo());
}
/** Secrets are made once and kept, readable by this user only. */
export const StoreLive = Layer.effect(
  Store,
  Effect.map(Demo, ({ data }) => storeAt(data)),
);
/** Reads files. Two at a time, and none for longer than three minutes. */
export const ParserLive = Layer.unwrap(
  Effect.gen(function* () {
    const { docParserAt, docParserKey, docParserUrl } = yield* Demo;
    const own = (yield* Store).secret("doc-parser-key");
    const key = docParserUrl ? docParserKey : yield* own;
    return DocParser.layer({ url: docParserAt, key, timeoutMs: 180_000, atOnce: 2 });
  }),
);
