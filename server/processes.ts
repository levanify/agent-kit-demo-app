import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { data } from "./settings.ts";

const running = new Set<ChildProcess>();
const containers = new Set<string>();

/** All that a service gets of your environment, so that a key for one does not reach the others. */
const PASSED_ON = ["PATH", "HOME", "USER", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS"];
const basics = Object.fromEntries(
  PASSED_ON.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
);

export interface Service {
  name: string;
  command: string;
  args: string[];
  cwd?: string;
  env: Record<string, string | undefined>;
  /** Answers below 500 when it is ready. */
  health: string;
}

/** Starts a server and waits until it answers. What it prints goes to `data/logs`. */
export async function start({ name, command, args, cwd, env, health }: Service): Promise<void> {
  if (await fetch(health).catch(() => undefined))
    throw new Error(`Something else already answers at ${health}. Is the demo open twice?`);
  const logs = join(data, "logs");
  mkdirSync(logs, { recursive: true, mode: 0o700 });
  const file = join(logs, `${name}.log`);
  const log = openSync(file, "a", 0o600);
  const child = spawn(command, args, {
    env: { ...basics, ...env },
    stdio: ["ignore", log, log],
    ...(cwd && { cwd }),
  });
  running.add(child);
  let ended = false;
  child.once("error", () => {
    ended = true;
  });
  child.once("exit", () => {
    ended = true;
    running.delete(child);
  });
  for (const until = Date.now() + 90_000; Date.now() < until && !ended; ) {
    const answer = await fetch(health, { redirect: "manual" }).catch(() => undefined);
    if (answer && answer.status < 500) return;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error(`${name} did not start. See ${file}`);
}

export function docker(
  env: Record<string, string>,
  ...args: string[]
): { ok: boolean; output: string } {
  const { status, stdout, stderr } = spawnSync("docker", args, {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { ok: status === 0, output: `${stdout ?? ""}${stderr ?? ""}`.trim() };
}

/** A Postgres for Office, kept between runs. */
export async function postgres(name: string, port: number, password: string): Promise<void> {
  if (!docker({}, "start", name).ok) {
    const made = docker(
      {},
      ...["run", "--detach", "--name", name, "--publish", `127.0.0.1:${port}:5432`],
      ...["--env", "POSTGRES_USER=office_owner", "--env", "POSTGRES_DB=office"],
      ...["--env", `POSTGRES_PASSWORD=${password}`, "postgres:16"],
    );
    if (!made.ok) throw new Error(`Office needs Docker for its database. ${made.output}`);
  }
  containers.add(name);
  for (let tries = 0; tries < 150; tries++) {
    // Over TCP: while it sets itself up, Postgres answers on its socket only.
    if (docker({}, "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "office_owner").ok) return;
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error("The database for Office did not start.");
}

export function stopAll(): void {
  for (const child of running) child.kill("SIGTERM");
  for (const name of containers) docker({}, "stop", "--time", "5", name);
  running.clear();
  containers.clear();
}
