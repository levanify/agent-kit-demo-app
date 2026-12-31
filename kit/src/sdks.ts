/** Gets the SDKs and builds them. Works before any of them is there, so it imports nothing of theirs. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { Effect, Result } from "effect";
import manifest from "../../package.json" with { type: "json" };
import { again } from "./again.ts";
import { onFiles } from "./files.ts";
import { isProduct, repositoryOf, type SdkId, sdkFolder } from "./folders.ts";
import { installEngine } from "./office-engine.ts";
import { PINS } from "./pins.ts";
import { run } from "./processes.ts";
import { products, type Step } from "./products.ts";
import { environment } from "./settings.ts";
import { Stop, textOf } from "./stop.ts";

const install: Step = ["pnpm", "install", "--frozen-lockfile"];
const stepsFor = (id: SdkId): readonly Step[] =>
  isProduct(id)
    ? products[id].build
    : id === "access"
      ? [install, ["pnpm", "run", "build"]]
      : [install];

/** Gives what it printed. */
const must = Effect.fnUntraced(function* (
  cwd: string,
  [command, ...args]: Step,
  env: Readonly<Record<string, string>> = {},
) {
  const { isDone, output } = yield* run(command, args, { cwd, env });
  if (isDone) return output;
  return yield* new Stop({
    ...{ reason: "download", message: `${command} ${args.join(" ")} in ${cwd}\n${output}` },
  });
});

/** `tools`: a folder with `pnpm` and `bun`, when they are not on the computer. */
const buildSdk = Effect.fn("buildSdk")(function* (sdks: string, id: SdkId, tools: string) {
  const cwd = sdkFolder(sdks, id);
  if (id === "office") yield* again(installEngine(cwd));
  const env = {
    PATH: `${tools}${delimiter}${environment.PATH ?? ""}`,
    // It would ask before it replaces the packages of another version of itself, and install nothing.
    CI: "true",
  };
  // Some are not workspaces, and pnpm would otherwise look for one further up.
  const alone = !existsSync(join(cwd, "pnpm-workspace.yaml"));
  for (const [command, ...args] of stepsFor(id))
    yield* must(
      cwd,
      command === "pnpm" && alone ? [command, "--ignore-workspace", ...args] : [command, ...args],
      env,
    );
});

/** Written after everything worked, so that what was interrupted is done again. */
const marker = (sdks: string, id: SdkId) => sdkFolder(sdks, id, "node_modules/.agent-kit");
const builtCommit = (sdks: string, id: SdkId) =>
  onFiles(() => {
    const file = marker(sdks, id);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  });

/**
 * Brings one SDK to the pinned commit, or to what is committed in the checkout below `from`. That
 * checkout is only read. Gives the commit.
 */
const fetchSdk = Effect.fn("fetchSdk")(function* (
  sdks: string,
  id: SdkId,
  from: string | undefined,
) {
  const { commit } = PINS[id];
  if (!from && (yield* builtCommit(sdks, id)) === commit) return commit;
  const cwd = sdkFolder(sdks, id);
  yield* onFiles(() => mkdirSync(cwd, { recursive: true }));
  if (!existsSync(join(cwd, ".git"))) yield* must(cwd, ["git", "init", "--quiet"]);
  const [source, wanted] = from
    ? [resolve(from, repositoryOf(id)), "HEAD"]
    : [`https://github.com/levanify/${repositoryOf(id)}.git`, commit];
  yield* again(must(cwd, ["git", "fetch", "--quiet", "--depth", "1", source, wanted]));
  // Somebody can have changed something here, and an install can too. `git stash pop` has it back.
  if (yield* must(cwd, ["git", "status", "--porcelain", "--untracked-files=no"]))
    yield* must(cwd, ["git", "stash", "push", "--quiet"]);
  yield* must(cwd, ["git", "checkout", "--quiet", "--force", "--detach", "FETCH_HEAD"]);
  return yield* must(cwd, ["git", "rev-parse", "HEAD"]);
});

const PNPM = manifest.packageManager.replace("pnpm@", "");
const BUN = manifest.devDependencies.bun;
/** So that nothing has to be installed on the computer but Node, Git and Docker. */
export const getTools = Effect.fn("getTools")(function* (folder: string, office: boolean) {
  const tools = {
    bin: join(folder, "node_modules/.bin"),
    // Not the launcher in `.bin`: that one takes the signal to stop, and leaves Bun running.
    bun: join(folder, "node_modules/bun/bin/bun.exe"),
  };
  const isThere = (command: string, version: string) =>
    Effect.map(run(command, ["--version"]), ({ stdout }) => stdout === version);
  if (
    (!office || (yield* isThere(tools.bun, BUN))) &&
    (yield* isThere(join(tools.bin, "pnpm"), PNPM))
  )
    return tools;
  yield* onFiles(() => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "package.json"), '{ "private": true }\n');
  });
  const packages = [`pnpm@${PNPM}`, ...(office ? [`bun@${BUN}`] : [])];
  yield* must(folder, [
    ...(["npm", "install", "--no-audit", "--no-fund", "--save-exact"] as const),
    ...packages,
  ]);
  return tools;
});

export interface From {
  readonly tools: string;
  /** A folder with checkouts of the SDKs, to use instead of the pinned releases. */
  readonly from?: string | undefined;
  readonly onReady: (id: SdkId) => Effect.Effect<void>;
}
/** One that fails does not stop the others, and at the end all are named that did. */
export const getSdks = Effect.fn("getSdks")(function* (
  sdks: string,
  ids: readonly SdkId[],
  { tools, from, onReady }: From,
) {
  const get = Effect.fnUntraced(function* (id: SdkId) {
    const commit = yield* fetchSdk(sdks, id, from);
    if ((yield* builtCommit(sdks, id)) !== commit) {
      yield* buildSdk(sdks, id, tools);
      yield* onFiles(() => writeFileSync(marker(sdks, id), commit));
    }
    yield* onReady(id);
  });
  // At most this many at a time, because installing takes memory.
  const all = yield* Effect.forEach(ids, (id) => Effect.result(get(id)), { concurrency: 4 });
  const failed = all.flatMap((one) => (Result.isFailure(one) ? [textOf(one.failure)] : []));
  if (failed.length) return yield* new Stop({ reason: "download", message: failed.join("\n\n") });
});
