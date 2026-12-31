/** A folder in which the setup program finds everything installed, with stand-ins for all programs and for Docker. */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import pins from "../kit/pins.json" with { type: "json" };
import manifest from "../package.json" with { type: "json" };
import { outside } from "./outside.ts";

const root = join(import.meta.dirname, "..");
const main = join(root, "kit/src/main.ts");
export const PROGRAMS: Record<string, readonly string[]> = {
  access: ["targets/node/dist/main.js"],
  kit: ["src/main.ts"],
  sites: ["targets/node/dist/main.js"],
  tables: ["app/src/main.ts"],
  whiteboard: ["app/src/main.ts"],
  brain: ["dist/cli.js"],
  memory: ["dist/cli.js"],
  video: ["src/main.ts"],
  kanban: ["dist/server.js"],
  crm: ["dist/src/server.js"],
  office: ["app/src/server/serve.ts"],
  harness: ["packages/server/src/main.ts", "examples/chat/node_modules/vite/bin/vite.js"],
  "doc-parser": ["compose.yaml"],
};
export const DOCKER = `#!/bin/sh
echo "$* | \${POSTGRES_PASSWORD:-none} \${DOC_PARSER_KEY:-none}" >> "$HOME/docker"
case "$*" in
  start*) test -f "$HOME/has-container";;
  run*) touch "$HOME/has-container";;
  *pg_dump*)
    echo "-- the database of Office"
    test -f "$HOME/slow-dump" && exec sleep 60
    test -f "$HOME/breaks-dump" && exit 1
    echo "-- PostgreSQL database dump complete";;
esac`;
const BUN = `#!/bin/sh
[ "$1" = --version ] && echo ${manifest.devDependencies.bun} && exit
exec ${JSON.stringify(process.execPath)} "$3"`;

/** What a program says, and how it ends. */
export function follow(child: ChildProcess) {
  let said = "";
  for (const stream of [child.stdout, child.stderr])
    stream?.on("data", (text) => {
      said += text;
    });
  const ended = new Promise<{ status: number | null; signal: string | null }>((done) =>
    child.once("close", (status, signal) => done({ status, signal })),
  );
  const says = async (text: string) => {
    for (let tries = 0; !said.includes(text); tries++) {
      if (tries === 1200 || child.exitCode !== null) throw new Error(`Not said: ${text}\n${said}`);
      await new Promise((ready) => setTimeout(ready, 50));
    }
    return said;
  };
  return { child, ended, says, said: () => said };
}

export function pretendSetup(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "setup-")));
  const at = join(home, "kit");
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), text);
  };
  const putProgram = (file: string, text: string) => {
    put(file, text);
    chmodSync(join(home, file), 0o755);
  };
  const read = (file: string) =>
    existsSync(join(home, file)) ? readFileSync(join(home, file), "utf8") : "";
  for (const [id, files] of Object.entries(PROGRAMS)) {
    const sdk = `kit/.agent-kit/sdks/${id === "kit" ? "agent-kit" : `agent-${id}-sdk`}`;
    for (const file of files)
      put(`${sdk}/${file}`, `import ${JSON.stringify(join(root, "test/programs/pretend.ts"))};\n`);
    put(`${sdk}/node_modules/.agent-kit`, pins[id as keyof typeof pins].commit);
  }
  const tools = "kit/.agent-kit/tools/node_modules";
  putProgram(`${tools}/.bin/pnpm`, `#!/bin/sh\necho ${manifest.packageManager.slice(5)}`);
  putProgram(`${tools}/bun/bin/bun.exe`, BUN);
  putProgram("bin/docker", DOCKER);

  const env = {
    ...{ ...outside, HOME: home, PATH: `${join(home, "bin")}:${process.env.PATH}` },
    ...{ USER: "mia", HTTPS_PROXY: "", NO_PROXY: "", NODE_EXTRA_CA_CERTS: "" },
    KEY_OF_SOMEBODY_ELSE: "not for a product",
  };
  const options = { cwd: home, env };
  const run = (...args: string[]) => {
    const { status, signal, stdout, stderr } = spawnSync(process.execPath, [main, at, ...args], {
      ...{ ...options, encoding: "utf8", timeout: 100_000 },
    });
    return { status, signal, stdout, stderr };
  };
  const isRunning = () => spawnSync("pgrep", ["-f", `${home}/kit/`]).status === 0;
  const children: ChildProcess[] = [];
  /** In the foreground, as somebody has it in a terminal. */
  function start(...args: string[]) {
    const child = spawn(process.execPath, [main, at, ...args], {
      ...{ ...options, stdio: ["ignore", "pipe", "pipe"] },
    });
    children.push(child);
    return follow(child);
  }
  t.after(() => {
    for (const child of children) child.kill("SIGKILL");
    run("--stop");
    spawnSync("pkill", ["-KILL", "-f", `${home}/`]);
    rmSync(home, { recursive: true, force: true });
  });
  return {
    ...{ home, at, put, read, run, start },
    first: (products: string) =>
      ["--organization", "Acme", "--products", products].concat(
        ...["--name", "Mia", "--email", "mia@example.com"],
      ),
    /** `start tables`, `stop tables` and `ended tables`, in the order in which it happened. */
    journal: () => read("journal").trim().split("\n"),
    isRunning,
    /** Waits until a program has begun. */
    async begins(name: string) {
      for (let tries = 0; !read("journal").includes(`start ${name}\n`); tries++) {
        if (tries === 1200) throw new Error(`${name} did not begin.`);
        await new Promise((ready) => setTimeout(ready, 50));
      }
    },
    /** What was told to stop takes a moment. */
    async ends() {
      for (let tries = 0; isRunning(); tries++) {
        if (tries === 200) throw new Error("Something goes on running.");
        await new Promise((ready) => setTimeout(ready, 50));
      }
    },
    given: () =>
      Object.fromEntries(
        readdirSync(join(home, "given")).map((file) => [
          file.replace(".json", ""),
          JSON.parse(read(`given/${file}`)) as { env: Record<string, string> },
        ]),
      ),
    /** The same text on every computer: secrets, ports and folders by their names. */
    named(text: string) {
      const store = join(at, ".agent-kit");
      const secrets = readdirSync(join(store, "secrets")).map((name) => [
        read(`kit/.agent-kit/secrets/${name}`),
        `<${name}>`,
      ]);
      const master = read("kit/.agent-kit/secrets/access-master-key");
      secrets.push([Buffer.from(master, "hex").toString("base64"), "<access-master-key, base64>"]);
      const kit = JSON.parse(read("kit/agent-kit.json")) as {
        access: string;
        docParser?: string;
        products: Record<string, string>;
      };
      const ports = readdirSync(join(store, "ports")).map((name) => [
        read(`kit/.agent-kit/ports/${name}`),
        `<port of ${name}>`,
      ]);
      const addresses = { access: kit.access, docParser: kit.docParser, ...kit.products };
      for (const [name, url] of Object.entries(addresses))
        if (url) ports.push([new URL(url).port, `<port of ${name}>`]);
      let clean = text.replaceAll(home, "<home>").replaceAll(process.execPath, "<node>");
      for (const [value = "", name = ""] of secrets) clean = clean.replaceAll(value, name);
      for (const [value = "", name = ""] of ports)
        clean = clean.replace(new RegExp(`\\b${value}\\b`, "g"), name);
      return clean.replace(/agent-kit-[0-9a-f]{8}-/g, "agent-kit-<mark>-");
    },
  };
}
