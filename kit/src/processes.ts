import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { Stop } from "./stop.ts";

/** All that a service gets of your environment, so that a key for one does not reach the others. */
const PASSED_ON = [
  "PATH",
  "HOME",
  "USER",
  "HTTPS_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
];
const basics = Object.fromEntries(
  PASSED_ON.flatMap((name) =>
    process.env[name] ? [[name, process.env[name]]] : [],
  ),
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
export interface Runner {
  /** Starts a server and waits until it answers. What it prints goes to a file. */
  start(service: Service): Promise<void>;
  /** A Postgres in Docker, whose data stays between runs. */
  postgres(database: Database): Promise<void>;
  stopAll(): void;
  stop(name: string): Promise<void>;
}
export interface Database {
  /** Of its container. */
  name: string;
  port: number;
  password: string;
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

export function createRunner(logs: string): Runner {
  const running = new Set<ChildProcess>();
  const services = new Map<string, ChildProcess>();
  const containers = new Set<string>();
  return {
    async start({ name, command, args, cwd, env, health }) {
      if (await fetch(health, { redirect: "manual" }).catch(() => undefined))
        throw new Stop(
          `Something else already answers at ${health}. Is this open twice, or does another program use that port?`,
        );
      mkdirSync(logs, { recursive: true, mode: 0o700 });
      const file = join(logs, `${name}.log`);
      const log = openSync(file, "a", 0o600);
      const child = spawn(command, args, {
        env: { ...basics, ...env },
        stdio: ["ignore", log, log],
        ...(cwd && { cwd }),
      });
      running.add(child);
      services.set(name, child);
      let ended = false;
      child.once("error", () => {
        ended = true;
      });
      child.once("exit", () => {
        ended = true;
        running.delete(child);
        if (services.get(name) === child) services.delete(name);
      });
      for (const until = Date.now() + 90_000; Date.now() < until && !ended; ) {
        const answer = await fetch(health, { redirect: "manual" }).catch(
          () => undefined,
        );
        if (answer && answer.status < 500) return;
        await new Promise((done) => setTimeout(done, 200));
      }
      throw new Stop(`${name} did not start. See ${file}`);
    },
    async postgres({ name, port, password }) {
      if (!docker({}, "start", name).ok) {
        const made = docker(
          {},
          ...[
            "run",
            "--detach",
            "--name",
            name,
            "--publish",
            `127.0.0.1:${port}:5432`,
          ],
          ...[
            "--env",
            "POSTGRES_USER=office_owner",
            "--env",
            "POSTGRES_DB=office",
          ],
          ...["--env", `POSTGRES_PASSWORD=${password}`, "postgres:16"],
        );
        if (!made.ok)
          throw new Stop(
            `Office needs Docker for its database. ${made.output}`,
          );
      }
      containers.add(name);
      for (let tries = 0; tries < 150; tries++) {
        // Over TCP: while it sets itself up, Postgres answers on its socket only.
        if (
          docker(
            {},
            "exec",
            name,
            "pg_isready",
            "-h",
            "127.0.0.1",
            "-U",
            "office_owner",
          ).ok
        )
          return;
        await new Promise((done) => setTimeout(done, 200));
      }
      throw new Stop("The database for Office did not start.");
    },
    async stop(name) {
      const child = services.get(name);
      if (!child || child.exitCode !== null || child.signalCode !== null)
        return;
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Stop("Did not stop " + name)),
          30000,
        );
        child.once("exit", () => {
          clearTimeout(timeout);
          resolve();
        });
        child.kill("SIGTERM");
      });
    },
    stopAll() {
      for (const child of running) child.kill("SIGTERM");
      for (const name of containers) docker({}, "stop", "--time", "5", name);
      running.clear();
      containers.clear();
    },
  };
}
