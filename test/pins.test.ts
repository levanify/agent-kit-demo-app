import assert from "node:assert/strict";
import { test } from "node:test";
import { repositoryOf, type SdkId } from "../kit/src/folders.ts";
import { OFFICE_ENGINE, PINS } from "../kit/src/pins.ts";
import { productIds } from "../kit/src/products.ts";
import { newest, readTags } from "../scripts/tags.ts";

test("every product has a pin, and so have Access, Kit and Doc Parser", () => {
  const wanted: SdkId[] = [...productIds, "access", "kit", "doc-parser"];
  assert.deepEqual(Object.keys(PINS).sort(), wanted.sort());
  for (const { commit, version } of Object.values(PINS)) {
    assert.match(commit, /^[0-9a-f]{40}$/);
    assert.match(version, /^\d/);
  }
  assert.match(OFFICE_ENGINE.sha256, /^[0-9a-f]{64}$/);
  assert.ok(
    OFFICE_ENGINE.url.startsWith(
      `https://github.com/levanify/${repositoryOf("office")}/releases/download/v${PINS.office.version}/`,
    ),
  );
});

test("the newest release is the highest number, and never one that is not finished", () => {
  const names = ["v0.9.0", "v0.10.0", "v1.0.0-beta.1", "v0.2.0", "latest"];
  assert.equal(newest(names), "v0.10.0");
  assert.equal(newest(["v0.1.0-beta.1"]), undefined);
});

test("an annotated tag gives the commit that it names, and not its own", () => {
  const tags = readTags(
    ["aa1\trefs/tags/v0.1.0", "bb2\trefs/tags/v0.2.0", "cc3\trefs/tags/v0.2.0^{}"].join("\n"),
  );
  assert.deepEqual(
    [...tags],
    [
      ["v0.1.0", "aa1"],
      ["v0.2.0", "cc3"],
    ],
  );
});
