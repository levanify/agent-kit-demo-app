/**
 * Gets the SDKs from GitHub and builds them, each at the commit this version was tested with. Works before
 * any of them is there, so it imports nothing of theirs.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { type SdkId, sdkFolder } from "./folders.ts";
import { installEngine } from "./office-engine.ts";
import { Stop } from "./stop.ts";

/** The same as the submodules in `sdks/`. A test compares them. */
export const COMMITS: Record<SdkId, string> = {
  access: "4d4732f8828bd7c703eb59bd22f9da88ac7f7be4",
  tables: "1a00e62bd4ad7c1c87bcafde66ebdea561c1c052",
  office: "a1cc92d8343b31cc7ddd412ec2088659e94aaaf1",
  whiteboard: "e062cab786613a4447b86f75eb47fdcb19e4d091",
  sites: "16a4e810db7bf9b416287e1f5cdcd12c7f495ace",
  brain: "0e9e12952a0acf4598c1f6fb36fe4f1b80264471",
  memory: "caf433644cc16b32fee19db61f62c47ec9d1fb03",
  harness: "fc97081cf0f673383cb828851555a96fa0aa1c11",
  "doc-parser": "b90b1cac118427866f2ae7b35961cd084098c78b",
};

type Step = [command: string, ...args: string[]];
const install: Step = ["pnpm", "install", "--frozen-lockfile"];
const build: Step = ["pnpm", "run", "build"];
const STEPS: Record<SdkId, Step[]> = {
  access: [install, build],
  tables: [install, build],
  whiteboard: [install, build],
  sites: [install, build],
  brain: [install, build],
  memory: [install, build],
  harness: [install],
  "doc-parser": [install],
  office: [
    ["bun", "install", "--frozen-lockfile"],
    ["bun", "--bun", "run", "--filter", "@office/app", "build"],
  ],
};

async function run(cwd: string, [command, ...args]: Step, env = process.env): Promise<void> {
  const output: Buffer[] = [];
  const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (part) => output.push(part));
  child.stderr.on("data", (part) => output.push(part));
  const code = await new Promise<number | null>((done, fail) => {
    child.once("error", fail);
    child.once("close", done);
  });
  if (code !== 0)
    throw new Error(`${command} ${args.join(" ")} in ${cwd}\n${Buffer.concat(output)}`);
}

/** `tools`: a folder with `pnpm` and `bun`, when they are not on the computer. */
export async function buildSdk(sdks: string, id: SdkId, tools?: string): Promise<void> {
  const cwd = sdkFolder(sdks, id);
  if (id === "office") await installEngine(cwd);
  const env = tools
    ? { ...process.env, PATH: `${tools}${delimiter}${process.env.PATH ?? ""}` }
    : process.env;
  // Some are not workspaces, and pnpm would otherwise look for one further up.
  const alone = !existsSync(join(cwd, "pnpm-workspace.yaml"));
  for (const [command, ...args] of STEPS[id])
    await run(cwd, command === "pnpm" && alone ? [command, "--ignore-workspace", ...args] : [command, ...args], env);
}

/** Written after everything worked, so that what was interrupted is done again. */
const marker = (sdks: string, id: SdkId) => sdkFolder(sdks, id, "node_modules/.agent-kit");
export const markBuilt = (sdks: string, id: SdkId, commit: string) => {
  mkdirSync(sdkFolder(sdks, id, "node_modules"), { recursive: true });
  writeFileSync(marker(sdks, id), commit);
};
export const isBuilt = (sdks: string, id: SdkId) =>
  existsSync(marker(sdks, id)) && readFileSync(marker(sdks, id), "utf8") === COMMITS[id];

async function download(sdks: string, id: SdkId): Promise<void> {
  const cwd = sdkFolder(sdks, id);
  mkdirSync(cwd, { recursive: true });
  if (!existsSync(join(cwd, ".git"))) await run(cwd, ["git", "init", "--quiet"]);
  const from = `https://github.com/levanify/agent-${id}-sdk.git`;
  await run(cwd, ["git", "fetch", "--quiet", "--depth", "1", from, COMMITS[id]]);
  await run(cwd, ["git", "checkout", "--quiet", "--force", "--detach", "FETCH_HEAD"]);
}

const PNPM = "10.28.0";
const BUN = "1.5.0";
/** So that nothing has to be installed on the computer but Node, Git and Docker. */
export async function getTools(folder: string): Promise<{ bin: string; bun: string }> {
  const tools = {
    bin: join(folder, "node_modules/.bin"),
    // Not the launcher in `.bin`: that one takes the signal to stop, and leaves Bun running.
    bun: join(folder, "node_modules/bun/bin/bun.exe"),
  };
  const version = (command: string) =>
    spawnSync(command, ["--version"], { encoding: "utf8" }).stdout?.trim();
  if (version(tools.bun) === BUN && version(join(tools.bin, "pnpm")) === PNPM) return tools;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), '{ "private": true }\n');
  const packages = [`pnpm@${PNPM}`, `bun@${BUN}`];
  await run(folder, ["npm", "install", "--no-audit", "--no-fund", "--save-exact", ...packages]);
  return tools;
}

/** Side by side. Says when each is ready. */
export async function getSdks(
  sdks: string,
  ids: readonly SdkId[],
  { tools, onReady }: { tools: string; onReady: (id: SdkId) => void },
): Promise<void> {
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      if (!isBuilt(sdks, id)) {
        await download(sdks, id);
        await buildSdk(sdks, id, tools);
        markBuilt(sdks, id, COMMITS[id]);
      }
      onReady(id);
    }),
  );
  const failed = results.flatMap((one) =>
    one.status === "rejected" ? [(one.reason as Error).message] : [],
  );
  if (failed.length) throw new Stop(failed.join("\n\n"));
}
