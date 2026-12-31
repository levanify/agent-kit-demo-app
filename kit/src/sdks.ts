/** Gets the SDKs and builds them. Works before any of them is there, so it imports nothing of theirs. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import manifest from "../../package.json" with { type: "json" };
import { again } from "./again.ts";
import { repositoryOf, type SdkId, sdkFolder } from "./folders.ts";
import { installEngine } from "./office-engine.ts";
import { PINS } from "./pins.ts";
import { isProduct, products, type Step } from "./products.ts";
import { Stop } from "./stop.ts";

const install: Step = ["pnpm", "install", "--frozen-lockfile"];
const stepsFor = (id: SdkId): readonly Step[] =>
  isProduct(id)
    ? products[id].build
    : id === "access"
      ? [install, ["pnpm", "run", "build"]]
      : [install];

async function run(cwd: string, [command, ...args]: Step, env = process.env): Promise<string> {
  const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  const output: Buffer[] = [];
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (part: Buffer) => output.push(part));
  const code = await new Promise<number | null>((done, fail) => {
    child.once("error", fail);
    child.once("close", done);
  });
  const said = Buffer.concat(output).toString();
  if (code !== 0) throw new Error(`${command} ${args.join(" ")} in ${cwd}\n${said}`);
  return said.trim();
}

/** `tools`: a folder with `pnpm` and `bun`, when they are not on the computer. */
async function buildSdk(sdks: string, id: SdkId, tools: string): Promise<void> {
  const cwd = sdkFolder(sdks, id);
  if (id === "office") await again(() => installEngine(cwd));
  const env = {
    ...process.env,
    PATH: `${tools}${delimiter}${process.env.PATH ?? ""}`,
    // It would ask before it replaces the packages of another version of itself, and install nothing.
    CI: "true",
  };
  // Some are not workspaces, and pnpm would otherwise look for one further up.
  const alone = !existsSync(join(cwd, "pnpm-workspace.yaml"));
  for (const [command, ...args] of stepsFor(id))
    await run(
      cwd,
      command === "pnpm" && alone ? [command, "--ignore-workspace", ...args] : [command, ...args],
      env,
    );
}

/** Written after everything worked, so that what was interrupted is done again. */
const marker = (sdks: string, id: SdkId) => sdkFolder(sdks, id, "node_modules/.agent-kit");
function builtCommit(sdks: string, id: SdkId): string | undefined {
  const file = marker(sdks, id);
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

/**
 * Brings one SDK to the pinned commit, or to what is committed in the checkout below `from`. That
 * checkout is only read. Returns the commit.
 */
async function fetchSdk(sdks: string, id: SdkId, from: string | undefined): Promise<string> {
  const { commit } = PINS[id];
  if (!from && builtCommit(sdks, id) === commit) return commit;
  const cwd = sdkFolder(sdks, id);
  mkdirSync(cwd, { recursive: true });
  if (!existsSync(join(cwd, ".git"))) await run(cwd, ["git", "init", "--quiet"]);
  const [source, wanted] = from
    ? [resolve(from, repositoryOf(id)), "HEAD"]
    : [`https://github.com/levanify/${repositoryOf(id)}.git`, commit];
  await again(() => run(cwd, ["git", "fetch", "--quiet", "--depth", "1", source, wanted]));
  // Somebody can have changed something here, and an install can too. `git stash pop` has it back.
  if (await run(cwd, ["git", "status", "--porcelain", "--untracked-files=no"]))
    await run(cwd, ["git", "stash", "push", "--quiet"]);
  await run(cwd, ["git", "checkout", "--quiet", "--force", "--detach", "FETCH_HEAD"]);
  return run(cwd, ["git", "rev-parse", "HEAD"]);
}

const PNPM = manifest.packageManager.replace("pnpm@", "");
const BUN = manifest.devDependencies.bun;
/** So that nothing has to be installed on the computer but Node, Git and Docker. */
export async function getTools(
  folder: string,
  office: boolean,
): Promise<{ bin: string; bun: string }> {
  const tools = {
    bin: join(folder, "node_modules/.bin"),
    // Not the launcher in `.bin`: that one takes the signal to stop, and leaves Bun running.
    bun: join(folder, "node_modules/bun/bin/bun.exe"),
  };
  const version = (command: string) =>
    spawnSync(command, ["--version"], { encoding: "utf8" }).stdout?.trim();
  if ((!office || version(tools.bun) === BUN) && version(join(tools.bin, "pnpm")) === PNPM)
    return tools;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), '{ "private": true }\n');
  const packages = [`pnpm@${PNPM}`, ...(office ? [`bun@${BUN}`] : [])];
  await run(folder, ["npm", "install", "--no-audit", "--no-fund", "--save-exact", ...packages]);
  return tools;
}

/** At most this many at a time, because installing takes memory. */
const AT_ONCE = 4;
export async function getSdks(
  sdks: string,
  ids: readonly SdkId[],
  options: {
    tools: string;
    /** A folder with checkouts of the SDKs, to use instead of the pinned releases. */
    from?: string | undefined;
    onReady: (id: SdkId) => void;
  },
): Promise<void> {
  const { tools, from, onReady } = options;
  const waiting = [...ids];
  const failed: string[] = [];
  async function work() {
    for (let id = waiting.shift(); id; id = waiting.shift())
      try {
        const commit = await fetchSdk(sdks, id, from);
        if (builtCommit(sdks, id) !== commit) {
          await buildSdk(sdks, id, tools);
          writeFileSync(marker(sdks, id), commit);
        }
        onReady(id);
      } catch (error) {
        failed.push((error as Error).message);
      }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (failed.length) throw new Stop(failed.join("\n\n"));
}
