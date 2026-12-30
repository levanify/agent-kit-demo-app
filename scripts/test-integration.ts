/**
 * Starts a second copy of the whole demo, on other ports and with data of its own, and tests it from outside.
 * A scripted model stands in for Claude, so this needs no key. Harness, its harnesses and all products are real.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startMockModel } from "../sdks/agent-harness-sdk/packages/harnesses/test/mock-model.ts";

const key = "sk-ant-scripted";
const model = await startMockModel(key);
const data = mkdtempSync(join(tmpdir(), "agent-kit-"));
const port = "5400";
const database = "agent-kit-demo-db-5420";
/** A run that was stopped halfway leaves it, with another password. */
const removeDatabase = () => {
  if (!process.env.OFFICE_DATABASE) spawnSync("docker", ["rm", "--force", "--volumes", database]);
};
removeDatabase();
const env = {
  ...process.env,
  ...{ DEMO_PORT: port, DEMO_DATA: data, ANTHROPIC_API_KEY: key, ANTHROPIC_URL: model.url },
  ...{ OPENAI_API_KEY: "", GEMINI_API_KEY: "" },
};
const demo = spawn(process.execPath, ["server/main.ts"], {
  env,
  stdio: ["ignore", "pipe", "inherit"],
});
const ended = new Promise<void>((done) => demo.once("exit", () => done()));

let failed = true;
try {
  await new Promise<void>((ready, stopped) => {
    demo.stdout.on("data", (text) => String(text).includes("Stop with Ctrl+C") && ready());
    demo.once("exit", (code) => stopped(new Error(`The demo stopped with ${code}.`)));
  });
  const tests = spawn(
    process.execPath,
    ["--test", "--test-reporter=spec", "test/integration/demo.test.ts"],
    { env, stdio: "inherit" },
  );
  failed = (await new Promise((done) => tests.once("exit", done))) !== 0;
} finally {
  demo.kill();
  await ended;
  model.close();
  removeDatabase();
  rmSync(data, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
