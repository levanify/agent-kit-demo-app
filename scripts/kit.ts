/**
 * The setup program from this checkout: `pnpm kit my-kit`. Until it is on npm, this is how to use it.
 * It needs one SDK here, Agent Access, whose client it is made with.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buildSdk } from "../kit/src/sdks.ts";

const root = join(import.meta.dirname, "..");
const sdks = join(root, "sdks");
const access = join(sdks, "agent-access-sdk");
if (!existsSync(join(access, "package.json")))
  spawnSync("git", ["submodule", "update", "--init", "sdks/agent-access-sdk"], {
    cwd: root,
    stdio: "inherit",
  });
if (!existsSync(join(access, "node_modules"))) await buildSdk(sdks, "access");
// Ctrl+C reaches both, and this one waits until the other has stopped everything.
process.on("SIGINT", () => {});
const { status } = spawnSync(
  process.execPath,
  [
    "--disable-warning=ExperimentalWarning",
    join(root, "kit/src/main.ts"),
    ...process.argv.slice(2),
  ],
  // Where the command was typed, and not where pnpm runs scripts.
  { cwd: process.env.INIT_CWD ?? process.cwd(), stdio: "inherit" },
);
process.exitCode = status ?? 1;
