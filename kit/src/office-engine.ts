import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OFFICE_ENGINE } from "./pins.ts";

/** Takes the engine for large workbooks from the release of Office, so that nobody here needs Rust. */
export async function installEngine(office: string) {
  const { url, sha256 } = OFFICE_ENGINE;
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) }).catch((cause) => {
    throw new Error(`Cannot download the Office engine from ${url}. Check the connection.`, {
      cause,
    });
  });
  if (!response.ok) throw new Error(`Office engine download failed (HTTP ${response.status}).`);
  const archive = new Uint8Array(await response.arrayBuffer());
  if (createHash("sha256").update(archive).digest("hex") !== sha256)
    throw new Error("Office server archive failed verification.");
  const { status, stdout } = spawnSync("tar", ["-xzOf", "-", "package/engine/sheet_engine.wasm"], {
    input: archive,
    maxBuffer: 100_000_000,
  });
  if (status !== 0)
    throw new Error("Cannot unpack the Office engine. Check that tar is installed.");
  const folder = join(office, "packages/server/engine");
  mkdirSync(folder, { recursive: true });
  const temporary = join(folder, `sheet_engine.wasm.${process.pid}`);
  writeFileSync(temporary, stdout);
  renameSync(temporary, join(folder, "sheet_engine.wasm"));
}
