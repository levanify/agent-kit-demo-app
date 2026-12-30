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
  access: "d925340f2b342fe59d9bfe09972d33da439af539",
  brain: "7ed9dbd99a4c1d70f4e081f6179baf506998250c",
  crm: "5926b92e6e79031f8d39d6c84bff63221dfa79dd",
  "doc-parser": "8428087ec096c92f573a53ab24474b24c54805f0",
  harness: "27b2e3a50398d9d4af6f0354a2351a424c4d8173",
  kanban: "a0f43644f764e2dcae5291a453dd9a44af1e6d1e",
  kit: "09c753b97316bf3da84b15655dd38ce7c8f1ee37",
  memory: "adacdc7f8109a2dba4bfea38b5c66a550a8d9fb3",
  office: "d57facd6cb455aa268b616c9f5f1f79841491cd4",
  sites: "2fa16e08f4484009c2403bc99feb6428b37d12b6",
  tables: "6fedc878436ca278afd783a142cac86fd6ed777a",
  video: "171cc6511ea986c917bced949cbc6ee37fb12014",
  whiteboard: "c1d0875a87f91a2e6d124856d8068afcd963c05f",
};

type Step = [command: string, ...args: string[]];
const install: Step = ["pnpm", "install", "--frozen-lockfile"];
const build: Step = ["pnpm", "run", "build"];
const STEPS: Record<SdkId, Step[]> = {
  kit: [install],
  video: [install, build],
  kanban: [install, build],
  crm: [
    ["npm", "ci", "--no-audit"],
    ["npm", "run", "build"],
  ],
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

async function run(
  cwd: string,
  [command, ...args]: Step,
  env = process.env,
): Promise<void> {
  const output: Buffer[] = [];
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (part) => output.push(part));
  child.stderr.on("data", (part) => output.push(part));
  const code = await new Promise<number | null>((done, fail) => {
    child.once("error", fail);
    child.once("close", done);
  });
  if (code !== 0)
    throw new Error(
      `${command} ${args.join(" ")} in ${cwd}\n${Buffer.concat(output)}`,
    );
}

/** `tools`: a folder with `pnpm` and `bun`, when they are not on the computer. */
export async function buildSdk(
  sdks: string,
  id: SdkId,
  tools?: string,
): Promise<void> {
  const cwd = sdkFolder(sdks, id);
  if (id === "office") await installEngine(cwd);
  const env = tools
    ? { ...process.env, PATH: `${tools}${delimiter}${process.env.PATH ?? ""}` }
    : process.env;
  // Some are not workspaces, and pnpm would otherwise look for one further up.
  const alone = !existsSync(join(cwd, "pnpm-workspace.yaml"));
  for (const [command, ...args] of STEPS[id])
    await run(
      cwd,
      command === "pnpm" && alone
        ? [command, "--ignore-workspace", ...args]
        : [command, ...args],
      env,
    );
}

/** Written after everything worked, so that what was interrupted is done again. */
const marker = (sdks: string, id: SdkId) =>
  sdkFolder(sdks, id, "node_modules/.agent-kit");
export const markBuilt = (sdks: string, id: SdkId, commit: string) => {
  mkdirSync(sdkFolder(sdks, id, "node_modules"), { recursive: true });
  writeFileSync(marker(sdks, id), commit);
};
export const isBuilt = (sdks: string, id: SdkId) =>
  existsSync(marker(sdks, id)) &&
  readFileSync(marker(sdks, id), "utf8") === COMMITS[id];

async function download(sdks: string, id: SdkId): Promise<void> {
  const cwd = sdkFolder(sdks, id);
  mkdirSync(cwd, { recursive: true });
  if (!existsSync(join(cwd, ".git")))
    await run(cwd, ["git", "init", "--quiet"]);
  const from =
    id === "kit"
      ? "https://github.com/levanify/agent-kit.git"
      : `https://github.com/levanify/agent-${id}-sdk.git`;
  await run(cwd, [
    "git",
    "fetch",
    "--quiet",
    "--depth",
    "1",
    from,
    COMMITS[id],
  ]);
  await run(cwd, [
    "git",
    "checkout",
    "--quiet",
    "--force",
    "--detach",
    "FETCH_HEAD",
  ]);
}

const PNPM = "10.28.0";
const BUN = "1.5.0";
/** So that nothing has to be installed on the computer but Node, Git and Docker. */
export async function getTools(
  folder: string,
  office = true,
): Promise<{ bin: string; bun: string }> {
  const tools = {
    bin: join(folder, "node_modules/.bin"),
    // Not the launcher in `.bin`: that one takes the signal to stop, and leaves Bun running.
    bun: join(folder, "node_modules/bun/bin/bun.exe"),
  };
  const version = (command: string) =>
    spawnSync(command, ["--version"], { encoding: "utf8" }).stdout?.trim();
  if (
    (!office || version(tools.bun) === BUN) &&
    version(join(tools.bin, "pnpm")) === PNPM
  )
    return tools;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), '{ "private": true }\n');
  const packages = [`pnpm@${PNPM}`, ...(office ? [`bun@${BUN}`] : [])];
  await run(folder, [
    "npm",
    "install",
    "--no-audit",
    "--no-fund",
    "--save-exact",
    ...packages,
  ]);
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
