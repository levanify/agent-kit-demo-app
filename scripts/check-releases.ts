/** Compare both lock sources with published GitHub releases. Never move a pin here. */
import { execFileSync } from "node:child_process";
import { COMMITS } from "../kit/src/sdks.ts";

const output = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { encoding: "utf8" }).trim();

for (const [name, pin] of Object.entries(COMMITS)) {
  const repo =
    name === "kit" ? "levanify/agent-kit" : `levanify/agent-${name}-sdk`;
  const path = name === "kit" ? "sdks/agent-kit" : `sdks/agent-${name}-sdk`;
  const tag = output(
    "gh",
    "api",
    `repos/${repo}/releases?per_page=100`,
    "--jq",
    "map(select(.draft == false)) | max_by(.published_at).tag_name",
  );
  if (!tag || tag === "null")
    throw new Error(`No published release for ${repo}`);
  const ref = "refs/tags/" + tag;
  const lines = output(
    "git",
    "ls-remote",
    "--exit-code",
    "https://github.com/" + repo + ".git",
    ref,
    ref + "^{}",
  );
  const commit = lines.split("\n").at(-1)?.split("\t")[0];
  const submodule = output("git", "rev-parse", ":" + path);
  const ok = pin === commit && submodule === commit;
  console.log(`${name} ${tag} ${commit} ${ok ? "OK" : "update required"}`);
  if (!ok) process.exitCode = 1;
}
