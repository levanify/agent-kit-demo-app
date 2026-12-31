import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { onFiles } from "./files.ts";
import { OFFICE_ENGINE } from "./pins.ts";
import { Stop } from "./stop.ts";

const { url, sha256 } = OFFICE_ENGINE;
const failed = (message: string) => new Stop({ reason: "download", message });
const download = Effect.tryPromise({
  try: (signal) =>
    fetch(url, { signal }).then((response) =>
      response
        .arrayBuffer()
        .then((bytes) => ({ status: response.status, bytes: new Uint8Array(bytes) })),
    ),
  catch: () => failed(`Cannot download the Office engine from ${url}. Check the connection.`),
}).pipe(
  Effect.timeoutOrElse({
    duration: "2 minutes",
    orElse: () =>
      Effect.fail(failed(`Cannot download the Office engine from ${url}. Check the connection.`)),
  }),
);

/** Takes the engine for large workbooks from the release of Office, so that nobody here needs Rust. */
export const installEngine = Effect.fn("installEngine")(function* (office: string) {
  const { status, bytes } = yield* download;
  if (status < 200 || status > 299)
    return yield* failed(`Office engine download failed (HTTP ${status}).`);
  if (createHash("sha256").update(bytes).digest("hex") !== sha256)
    return yield* failed("Office server archive failed verification.");
  const unpacked = yield* Effect.sync(() =>
    spawnSync("tar", ["-xzOf", "-", "package/engine/sheet_engine.wasm"], {
      input: bytes,
      maxBuffer: 100_000_000,
    }),
  );
  if (unpacked.status !== 0)
    return yield* failed("Cannot unpack the Office engine. Check that tar is installed.");
  yield* onFiles(() => {
    const folder = join(office, "packages/server/engine");
    mkdirSync(folder, { recursive: true });
    const temporary = join(folder, `sheet_engine.wasm.${process.pid}`);
    writeFileSync(temporary, unpacked.stdout);
    renameSync(temporary, join(folder, "sheet_engine.wasm"));
  });
});
