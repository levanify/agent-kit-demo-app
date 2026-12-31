/** Runs the installer as people do: as a command, in a folder of its own. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signInAsOperator } from "../../server/visitor.ts";
import { connectAgent } from "./agent.ts";

const main = join(import.meta.dirname, "../../kit/src/main.ts");
/** Not what pnpm says about where the tests were started. */
const { INIT_CWD: _, ...env } = process.env;

export function newKit() {
  const folder = mkdtempSync(join(tmpdir(), "agent-kit-"));
  const read = (file: string) => readFileSync(join(folder, file), "utf8");
  function run(...options: string[]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [main, folder, ...options], {
      ...{ cwd: folder, encoding: "utf8", env, maxBuffer: 1e8 },
    });
    return { ok: status === 0, says: stdout + stderr };
  }
  const chosen = () =>
    JSON.parse(read("agent-kit.json")) as { access: string; products: Record<string, string> };
  return {
    folder,
    read,
    run,
    chosen,
    /** Where agents connect. */
    address: () => `http://localhost:${read(".agent-kit/ports/kit")}/mcp`,
    /** The programs that it runs, by process id: Agent Access, Kit and each product. */
    programs() {
      const [pid = ""] = read(".agent-kit/running").split("\n");
      const { stdout } = spawnSync("pgrep", ["-P", pid], { encoding: "utf8" });
      return stdout.split("\n").filter(Boolean).sort();
    },
    /** An agent of whoever runs the server. */
    async agent() {
      const person = await signInAsOperator(chosen().access, read(".agent-kit/secrets/owner-key"));
      return connectAgent(person, this.address(), read(".agent-kit/organization"));
    },
    remove() {
      run("--stop");
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
