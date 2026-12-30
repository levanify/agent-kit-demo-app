import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Building the app from source skips the large-workbook engine. Use the matching
// official binary so neither the demo nor the standalone installer needs Rust.
const release =
  "https://github.com/levanify/agent-office-sdk/releases/download/v0.1.0-beta.11/office-server-0.1.10.tgz";
const archiveHash = "1413ea91041970e15c1d127be539041d739fff1b9f6f74f6ca63a89b33508080";
const engineHash = "5e4ad78889fc2bc1b475da89cf91c0e7363d546953276fbcd0f584239fd48f2b";
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export async function installEngine(office: string) {
  const folder = join(office, "packages/server/engine");
  const path = join(folder, "sheet_engine.wasm");
  if (existsSync(path) && sha(readFileSync(path)) === engineHash) return;

  const response = await fetch(release, { signal: AbortSignal.timeout(120_000) }).catch((cause) => {
    throw new Error(
      `Cannot download the Office engine from ${release}. Check GitHub connectivity.`,
      { cause },
    );
  });
  if (!response.ok) throw new Error(`Office engine download failed (HTTP ${response.status}).`);
  const archive = new Uint8Array(await response.arrayBuffer());
  if (sha(archive) !== archiveHash) throw new Error("Office server archive failed verification.");
  const result = spawnSync("tar", ["-xzOf", "-", "package/engine/sheet_engine.wasm"], {
    input: archive,
  });
  if (result.status !== 0)
    throw new Error("Cannot unpack the Office engine. Check that tar is installed.");
  if (sha(result.stdout) !== engineHash) throw new Error("Office engine failed verification.");
  mkdirSync(folder, { recursive: true });
  const temp = path + "." + process.pid;
  writeFileSync(temp, result.stdout, { flag: "wx" });
  renameSync(temp, path);
}
