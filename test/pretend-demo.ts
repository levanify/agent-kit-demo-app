/** The demo in a folder of its own, with stand-ins for every program that it starts, and for Docker. */
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { DOCKER, follow, PROGRAMS } from "./pretend-setup.ts";

const root = join(import.meta.dirname, "..");
/** What the repository is, without what is built and fetched. */
const PARTS = ["server", "kit", "web", "samples", "package.json", "vite.config.ts"];

export function pretendDemo(t: TestContext, port: number) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "demo-")));
  const app = join(home, "app");
  const data = join(home, "data");
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), text);
  };
  const read = (file: string) =>
    existsSync(join(home, file)) ? readFileSync(join(home, file), "utf8") : "";
  for (const part of PARTS)
    cpSync(join(root, part), join(app, part), {
      ...{ recursive: true, filter: (one) => !one.includes("node_modules") },
    });
  symlinkSync(join(root, "node_modules"), join(app, "node_modules"));
  for (const [id, files] of Object.entries(PROGRAMS))
    for (const file of files)
      put(
        `app/sdks/${id === "kit" ? "agent-kit" : `agent-${id}-sdk`}/${file}`,
        `import ${JSON.stringify(join(root, "test/programs/pretend.ts"))};\n`,
      );
  put("app/dist/index.html", "<!doctype html><title>The demo</title>");
  put("bin/docker", DOCKER);
  chmodSync(join(home, "bin/docker"), 0o755);

  const env = {
    ...{ HOME: home, USER: "mia", PATH: `${join(home, "bin")}:${process.env.PATH}` },
    ...{ DEMO_PORT: String(port), DEMO_DATA: data, KEY_OF_SOMEBODY_ELSE: "not for a product" },
  };
  function start(args: readonly string[] = [], more: Record<string, string> = {}) {
    const child = spawn(process.execPath, [join(app, "server/main.ts"), ...args], {
      ...{ cwd: app, env: { ...env, ...more }, stdio: ["ignore", "pipe", "pipe"] },
    });
    return follow(child);
  }
  const children: ReturnType<typeof start>[] = [];
  t.after(() => {
    for (const { child } of children) child.kill("SIGKILL");
    spawnSync("pkill", ["-KILL", "-f", `${home}/`]);
    rmSync(home, { recursive: true, force: true });
  });
  return {
    ...{ home, data, put, read },
    start(args?: readonly string[], more?: Record<string, string>) {
      const one = start(args, more);
      children.push(one);
      return one;
    },
    journal: () => read("journal").trim().split("\n"),
    given: () =>
      Object.fromEntries(
        readdirSync(join(home, "given")).map((file) => [
          file.replace(".json", ""),
          JSON.parse(read(`given/${file}`)) as { env: Record<string, string> },
        ]),
      ),
    /** The same text on every computer. Every port is told by how far it is from the first. */
    named(text: string) {
      let clean = text
        .replaceAll(env.PATH, "<path>")
        .replaceAll(home, "<home>")
        .replaceAll(process.execPath, "<node>");
      for (const name of readdirSync(join(data, "secrets")))
        clean = clean.replaceAll(read(`data/secrets/${name}`), `<${name}>`);
      const master = Buffer.from(read("data/secrets/access-master-key"), "hex").toString("base64");
      const password = read("data/secrets/colleague-password").slice(0, 16);
      return clean
        .replaceAll(master, "<access-master-key, base64>")
        .replaceAll(password, "<colleague-password, 16 letters>")
        .replaceAll(
          new RegExp(`(?<!\\d)${String(port).slice(0, 3)}(\\d\\d)(?!\\d)`, "g"),
          "<port + $1>",
        );
    },
  };
}
