/** Fetches the nine SDKs at the commits this repository names, and builds them. Run it again after an update. */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import type { SdkId } from "../kit/src/folders.ts";
import { buildSdk, COMMITS } from "../kit/src/sdks.ts";

const root = join(import.meta.dirname, "..");
const sdks = join(root, "sdks");

const git = spawnSync("git", ["submodule", "update", "--init", "--recursive"], {
  cwd: root,
  stdio: "inherit",
});
if (git.status !== 0) throw new Error("The SDKs could not be fetched.");

const began = Date.now();
const seconds = () => `${Math.round((Date.now() - began) / 1000)} s`;
const results = await Promise.allSettled(
  (Object.keys(COMMITS) as SdkId[]).map(async (id) => {
    await buildSdk(sdks, id, join(root, "node_modules/.bin"));
    console.log(`  ${id} is ready (${seconds()})`);
  }),
);
const failed = results.flatMap((one) => (one.status === "rejected" ? [String(one.reason)] : []));
if (failed.length) {
  console.error(`\n${failed.join("\n\n")}`);
  process.exit(1);
}
console.log("\nAll nine are ready. Start with: pnpm start");
