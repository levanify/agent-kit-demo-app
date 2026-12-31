import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");
/** Every import of the files, as `file: import … from "…"`. */
const importsOf = (pattern: string) =>
  globSync(pattern, { cwd: root }).flatMap((file) =>
    [
      ...readFileSync(join(root, file), "utf8").matchAll(/^(?:import|export) [^;]*?from "[^"]+"/gm),
    ].map(([line]) => `${file}: ${line.replace(/\s+/g, " ")}`),
  );

test("the setup program needs nothing of the demo, because it is also published alone", () => {
  const found = importsOf("kit/src/**/*.ts").filter((one) =>
    /from "[./]*\/(server|web)\//.test(one),
  );
  assert.deepEqual(found, [], "Move what both need into kit/src, and import it from there.");
});

test("the page takes only types of the server, so no secret can be built into it", () => {
  const found = importsOf("web/**/*.{ts,tsx}").filter(
    (one) => /from "\.\.\/(server|kit)\//.test(one) && !/: (import|export) type /.test(one),
  );
  assert.deepEqual(found, [], "Use `import type`, or give it to the page in an answer of /api.");
});

test("only the list of products says how a product is built and started", () => {
  const starts = globSync("{kit/src,server,scripts}/**/*.ts", { cwd: root }).filter((file) =>
    /_MCP:|KIT_POLICY:|DATABASE: join/.test(readFileSync(join(root, file), "utf8")),
  );
  assert.deepEqual(starts, ["kit/src/products.ts"], "Add it to `products` in kit/src/products.ts.");
});
