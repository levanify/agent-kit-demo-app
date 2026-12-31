import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { Stop } from "./stop.ts";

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
  /** A secret that it prints. It stays out of the log. */
  hidden?: string;
  /** Answers below 500 when it is ready. */
  health: string;
}
/** What belongs together, such as one product and its database. */
export interface Runner {
  /** Starts a server and waits until it answers. What it prints goes to a file. */
  start(service: Service): Promise<void>;
  /** A Postgres in Docker, whose data stays between runs. */
  postgres(database: Database): Promise<void>;
  /** Ends when all of it has stopped. */
  stop(): Promise<void>;
}
export interface Database {
  /** Of its container. */
  name: string;
  port: number;
  password: string;
  /** Where to put a copy of what is in it, before anything uses it. */
  copyTo?: string | undefined;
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

/** Whatever happens to this program, nothing of it goes on without it. */
const everything = new Set<ChildProcess>();
process.once("exit", () => {
  for (const child of everything) child.kill("SIGTERM");
});
/** Longer than Kit takes to finish the calls under way. */
const PATIENCE = 60_000;
const hasEnded = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

export function createRunner(logs: string): Runner {
  const running = new Set<ChildProcess>();
  const containers = new Set<string>();
  return {
    async start({ name, command, args, cwd, env, hidden, health }) {
      const answers = () =>
        fetch(health, { redirect: "manual", signal: AbortSignal.timeout(5_000) }).catch(
          () => undefined,
        );
      if (await answers())
        throw new Stop(
          `Something else already answers at ${health}. Is this open twice, or does another program use that port?`,
        );
      mkdirSync(logs, { recursive: true, mode: 0o700 });
      const file = join(logs, `${name}.log`);
      const clean = (text: string) => (hidden ? text.replaceAll(hidden, "(hidden)") : text);
      // Up to 0.3.0 it was kept.
      if (hidden && existsSync(file)) writeFileSync(file, clean(readFileSync(file, "utf8")));
      const log = openSync(file, "a", 0o600);
      const output = hidden ? "pipe" : log;
      const child = spawn(command, args, {
        env: { ...basics, ...env },
        stdio: ["ignore", output, output],
        ...(cwd && { cwd }),
      });
      closeSync(log);
      for (const input of [child.stdout, child.stderr])
        if (input)
          createInterface({ input }).on("line", (line) => appendFileSync(file, `${clean(line)}\n`));
      let failed = false;
      child.once("error", () => {
        failed = true;
      });
      for (const all of [running, everything]) {
        all.add(child);
        child.once("exit", () => all.delete(child));
      }
      for (const until = Date.now() + 90_000; Date.now() < until; ) {
        if (failed || hasEnded(child)) break;
        const answer = await answers();
        if (answer && answer.status < 500) return;
        await wait(200);
      }
      throw new Stop(`${name} did not start. See ${file}`);
    },
    async postgres({ name, port, password, copyTo }) {
      if (!docker({}, "start", name).ok) {
        const made = docker(
          { POSTGRES_PASSWORD: password },
          ...["run", "--detach", "--name", name, "--publish", `127.0.0.1:${port}:5432`],
          ...["--env", "POSTGRES_USER=office_owner", "--env", "POSTGRES_DB=office"],
          ...["--env", "POSTGRES_PASSWORD", "postgres:16"],
        );
        if (!made.ok) throw new Stop(`Office needs Docker for its database. ${made.output}`);
      }
      containers.add(name);
      // Over TCP: while it sets itself up, Postgres answers on its socket only.
      const isReady = () =>
        docker({}, "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "office_owner").ok;
      for (let tries = 0; !isReady(); tries++) {
        if (tries === 150) throw new Stop("The database for Office did not start.");
        await wait(200);
      }
      if (!copyTo) return;
      const file = openSync(copyTo, "w", 0o600);
      const { status, stderr } = spawnSync(
        "docker",
        ["exec", name, "pg_dump", "-U", "office_owner", "office"],
        { stdio: ["ignore", file, "pipe"], encoding: "utf8" },
      );
      closeSync(file);
      if (status !== 0) throw new Stop(`The database of Office could not be copied. ${stderr}`);
    },
    async stop() {
      const ends = [...running].map(async (child) => {
        const ended = new Promise((done) => child.once("exit", done));
        if (hasEnded(child)) return;
        child.kill("SIGTERM");
        const timer = setTimeout(() => child.kill("SIGKILL"), PATIENCE);
        await ended;
        clearTimeout(timer);
      });
      await Promise.all(ends);
      for (const name of containers) docker({}, "stop", "--time", "5", name);
      containers.clear();
    },
  };
}
