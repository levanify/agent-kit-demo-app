/**
 * Fetches the pinned SDKs into `sdks/` and builds them. Run it again after an update.
 *
 *   pnpm run setup [sdk…] [--from <folder with checkouts of the SDKs>]
 */
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { SdkId } from "../kit/src/folders.ts";
import { PINS } from "../kit/src/pins.ts";
import { getSdks } from "../kit/src/sdks.ts";
import { Stop } from "../kit/src/stop.ts";
import { root, sdks, selected } from "../server/settings.ts";

const isSdk = (id: string): id is SdkId => Object.hasOwn(PINS, id);
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { from: { type: "string" } },
  });
  const unknown = positionals.find((id) => !isSdk(id));
  if (unknown) throw new Stop(`"${unknown}" is not one of ${Object.keys(PINS).join(", ")}.`);
  const ids = positionals.length
    ? positionals.filter(isSdk)
    : (["access", "kit", "harness", "doc-parser", ...selected()] as const);
  const began = Date.now();
  await getSdks(sdks, ids, {
    tools: join(root, "node_modules/.bin"),
    from: values.from && resolve(process.env.INIT_CWD ?? ".", values.from),
    onReady: (id) => console.log(`  ${id} is ready (${Math.round((Date.now() - began) / 1000)} s)`),
  });
  console.log("\nThe SDKs are ready. Start with: pnpm start");
} catch (error) {
  console.error(error instanceof Stop ? error.message : error);
  process.exitCode = 1;
}
