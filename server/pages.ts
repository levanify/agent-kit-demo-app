/** The files of the page, as `pnpm build` made them. */
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { Context, Effect, Layer, Option, Schema } from "effect";

const TYPES: Readonly<Record<string, string>> = {
  ...{ ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" },
  ...{ ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml; charset=utf-8" },
  ...{
    ".txt": "text/plain; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
  },
  ...{ ".woff2": "font/woff2", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp" },
};
const decode = Schema.decodeUnknownOption(Schema.StringFromUriComponent);

export class Pages extends Context.Service<
  Pages,
  {
    /** The file at this path of an address, or null when there is none. */
    readonly at: (path: string) => Effect.Effect<Response | null>;
  }
>()("demo/Pages") {
  static readonly layer = (folder: string) =>
    Layer.succeed(Pages, { at: (path) => fileAt(folder, path) });
}
class NoFile extends Schema.TaggedError<NoFile, { readonly brand: unique symbol }>()(
  "NoFile",
  {},
) {}
const fileAt = Effect.fn("Pages.at")(function* (folder: string, path: string) {
  const name = Option.getOrElse(decode(path), () => "\0");
  const file = resolve(folder, `.${name === "/" ? "/index.html" : name}`);
  // Nothing outside of the folder, however it is spelled.
  if (name.includes("\0") || !file.startsWith(folder + sep)) return null;
  const found = yield* Effect.tryPromise({
    try: () => Promise.all([stat(file), readFile(file)]),
    catch: () => new NoFile(),
  }).pipe(Effect.catchTag("NoFile", () => Effect.succeed(null)));
  if (!found) return null;
  const [{ mtime }, bytes] = found;
  const headers = {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "content-length": String(bytes.length),
    "last-modified": mtime.toUTCString(),
  };
  return new Response(new Uint8Array(bytes), { headers });
});
