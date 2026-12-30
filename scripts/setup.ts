/** Fetches the selected SDKs at the commits this repository names, and builds them. Run it again after an update. */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { setupIds } from "../kit/src/selection.ts";
import { sdkFolder } from "../kit/src/folders.ts";
import { buildSdk } from "../kit/src/sdks.ts";

const root = join(import.meta.dirname, "..");
const sdks = join(root, "sdks");

const ids = setupIds();
const paths = ids.map((id) => sdkFolder("sdks", id));
const git = spawnSync(
  "git",
  [
    "submodule",
    "update",
    "--init",
    "--recursive",
    "--checkout",
    "--",
    ...paths,
  ],
  {
    cwd: root,
    stdio: "inherit",
  },
);
if (git.status !== 0)
  throw new Error(
    "The selected SDKs could not be fetched." +
      (ids.includes("crm") ? " CRM requires repository access." : ""),
  );

const began = Date.now();
const seconds = () => `${Math.round((Date.now() - began) / 1000)} s`;
const results: PromiseSettledResult<void>[] = [];
for (let i = 0; i < ids.length; i += 2)
  results.push(
    ...(await Promise.allSettled(
      ids.slice(i, i + 2).map(async (id) => {
        await buildSdk(sdks, id, join(root, "node_modules/.bin"));
        console.log(`  ${id} is ready (${seconds()})`);
      }),
    )),
  );
const failed = results.flatMap((one) =>
  one.status === "rejected" ? [String(one.reason)] : [],
);
if (failed.length) {
  console.error(`\n${failed.join("\n\n")}`);
  process.exit(1);
}
console.log("\nThe selected SDKs are ready. Start with: pnpm start");
