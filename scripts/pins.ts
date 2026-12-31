/**
 * Writes `kit/pins.json`, the one place that says which release of each SDK is installed.
 *
 *   pnpm pins                       the newest release of each
 *   pnpm pins kit=v0.1.1 crm=v0.3.0 these releases, and the others stay
 *   pnpm pins --check               changes nothing, and fails when a pin is not what its tag says
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import pinned from "../kit/pins.json" with { type: "json" };
import { repositoryOf, type SdkId } from "../kit/src/folders.ts";
import type { Pin } from "../kit/src/pins.ts";
import { newest, readTags } from "./tags.ts";

const pins: Record<SdkId, Pin> = pinned;
const ids = Object.keys(pins) as SdkId[];

function tagsOf(id: SdkId): Map<string, string> {
  const url = `https://github.com/levanify/${repositoryOf(id)}.git`;
  const { status, stdout, stderr } = spawnSync("git", ["ls-remote", "--tags", url], {
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`The tags of ${url} could not be read. ${stderr}`);
  return readTags(stdout);
}
/** The Office engine is built from Rust, so its release has it as a file. */
async function engineOf(tag: string) {
  const release = await fetch(
    `https://api.github.com/repos/levanify/${repositoryOf("office")}/releases/tags/${tag}`,
  );
  if (!release.ok) throw new Error(`Office has no release ${tag}: HTTP ${release.status}.`);
  const { assets } = (await release.json()) as {
    assets: { name: string; browser_download_url: string }[];
  };
  const url = assets.find(({ name }) => /^office-server-.*\.tgz$/.test(name))?.browser_download_url;
  if (!url) throw new Error(`The release ${tag} of Office has no office-server-*.tgz.`);
  const file = await fetch(url);
  if (!file.ok) throw new Error(`${url} answered HTTP ${file.status}.`);
  const sha256 = createHash("sha256")
    .update(Buffer.from(await file.arrayBuffer()))
    .digest("hex");
  return { url, sha256 };
}

const args = process.argv.slice(2);
const isCheck = args[0] === "--check";
const asked = new Map(args.filter((arg) => arg !== "--check").map(readChoice));
function readChoice(text: string): [SdkId, string] {
  const [name = "", tag = ""] = text.split("=");
  const id = ids.find((one) => one === name);
  if (!id || !/^v\d+\.\d+\.\d+$/.test(tag))
    throw new Error(`"${text}" must be like kit=v0.1.0, with one of ${ids.join(", ")}.`);
  return [id, tag];
}

const wrong: string[] = [];
const next: Record<string, Pin> = {};
for (const id of ids) {
  next[id] = pins[id];
  if (asked.size && !asked.has(id)) continue;
  const tags = tagsOf(id);
  const tag = isCheck ? `v${pins[id].version}` : (asked.get(id) ?? newest([...tags.keys()]));
  const commit = tag && tags.get(tag);
  if (!tag || !commit) wrong.push(`${id} has no release ${tag ?? "yet"}.`);
  else if (commit !== pins[id].commit && isCheck)
    wrong.push(`${id} ${tag} is ${commit}, and not ${pins[id].commit}.`);
  else next[id] = { ...pins[id], version: tag.slice(1), commit };
  if (id === "office" && tag && commit && !isCheck)
    next[id] = Object.assign({}, next[id], { engine: await engineOf(tag) });
}
if (wrong.length) {
  console.error(wrong.join("\n"));
  process.exit(1);
}
if (isCheck) console.log("Every pin is the commit of its tag.");
else {
  const file = join(import.meta.dirname, "../kit/pins.json");
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  for (const id of ids)
    if (next[id]?.commit !== pins[id].commit)
      console.log(`  ${id.padEnd(11)} ${pins[id].version} -> ${next[id]?.version}`);
  console.log(
    `Wrote kit/pins.json. Test it with: pnpm test:installed
Raise "version" in package.json and kit/package.json in the same change. Only a new version copies people's data before the new products open it.`,
  );
}
