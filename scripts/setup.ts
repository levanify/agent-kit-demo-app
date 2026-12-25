/** Fetches the nine SDKs at the commits this repository names, and builds them. Run it again after an update. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { root, sdk } from "../server/settings.ts";

const git = spawnSync("git", ["submodule", "update", "--init", "--recursive"], { cwd: root, stdio: "inherit" });
if (git.status !== 0) throw new Error("The SDKs could not be fetched.");

const bun = join(root, "node_modules/.bin/bun");
// Two of them are not workspaces, and pnpm would otherwise look for one further up.
const pnpm = (name: string, ...args: string[]) =>
  existsSync(sdk(name, "pnpm-workspace.yaml")) ? ["pnpm", ...args] : ["pnpm", "--ignore-workspace", ...args];
const node = (name: string, builds: boolean): [string, string[][]] => [
  name,
  [pnpm(name, "install", "--frozen-lockfile"), ...(builds ? [pnpm(name, "run", "build")] : [])],
];
const work: [string, string[][]][] = [
  node("access", true),
  node("brain", true),
  node("doc-parser", false),
  node("harness", false),
  node("memory", true),
  node("sites", true),
  node("tables", true),
  node("whiteboard", true),
  [
    "office",
    [
      [bun, "install", "--frozen-lockfile"],
      [bun, "--bun", "run", "--filter", "@office/app", "build"],
    ],
  ],
];

const run = (name: string, [command = "", ...args]: string[]) =>
  new Promise<void>((done, fail) => {
    const output: Buffer[] = [];
    const child = spawn(command, args, { cwd: sdk(name) });
    child.stdout.on("data", (part) => output.push(part));
    child.stderr.on("data", (part) => output.push(part));
    child.once("error", fail);
    child.once("exit", (code) =>
      code === 0
        ? done()
        : fail(new Error(`${name}: ${command} ${args.join(" ")}\n${Buffer.concat(output)}`)),
    );
  });

const began = Date.now();
const seconds = () => `${Math.round((Date.now() - began) / 1000)} s`;
const results = await Promise.allSettled(
  work.map(async ([name, steps]) => {
    for (const step of steps) await run(name, step);
    console.log(`  ${name} is ready (${seconds()})`);
  }),
);
const failed = results.flatMap((one) => (one.status === "rejected" ? [String(one.reason)] : []));
if (failed.length) {
  console.error(`\n${failed.join("\n\n")}`);
  process.exit(1);
}
console.log(`\nAll nine are ready. Start with: pnpm start`);
