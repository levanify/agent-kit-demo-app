/**
 * Starts a second copy of the whole demo, on other ports and with data of its own, and tests it from outside.
 * A scripted model stands in for Claude, so this needs no key. Harness, its harnesses and all products are
 * real. So is Doc Parser when DOC_PARSER_URL says where one is. Otherwise the text of the sample is given.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startMockModel } from "../sdks/agent-harness-sdk/packages/harnesses/test/mock-model.ts";
import { nordvik } from "../test/nordvik.ts";
import { pretendParser } from "../test/stand-ins.ts";

const key = "sk-ant-scripted";
const model = await startMockModel(key);
const data = mkdtempSync(join(tmpdir(), "agent-kit-"));
const closeParser = process.env.DOC_PARSER_URL ? undefined : await pretendParser(5439, nordvik);
const env = {
  ...process.env,
  ...{ DEMO_PORT: "5400", DEMO_DATA: data, ANTHROPIC_API_KEY: key, ANTHROPIC_URL: model.url },
  ...{ OPENAI_API_KEY: "", GEMINI_API_KEY: "" },
  ...(closeParser && { DOC_PARSER_URL: "http://127.0.0.1:5439", DOC_PARSER_KEY: "parser-key" }),
};
const run = (args: string[]) =>
  new Promise<boolean>((done) =>
    spawn(process.execPath, args, { env, stdio: "inherit" }).once("exit", (code) =>
      done(code === 0),
    ),
  );
const reset = () => {
  const { status } = spawnSync(process.execPath, ["scripts/reset.ts"], { env });
  return status === 0 && !existsSync(data);
};

/** Starts the demo, runs a test file against it, and stops it again. */
async function tryWith(args: string[], file: string): Promise<boolean> {
  const demo = spawn(process.execPath, ["server/main.ts", ...args], {
    ...{ env, stdio: ["ignore", "pipe", "inherit"] },
  });
  const ended = new Promise<void>((done) => demo.once("exit", () => done()));
  try {
    await new Promise<void>((ready, stopped) => {
      demo.stdout.on("data", (text) => String(text).includes("Stop with Ctrl+C") && ready());
      demo.once("exit", (code) => stopped(new Error(`The demo stopped with ${code}.`)));
    });
    return await run(["--test", "--test-reporter=spec", file]);
  } finally {
    demo.kill();
    await ended;
  }
}

/** A run that was stopped halfway leaves its database, with another password. */
reset();
try {
  const isGood =
    (await tryWith([], "test/integration/demo.test.ts")) &&
    (await tryWith(["--dev"], "test/integration/again.test.ts"));
  if (!isGood) process.exitCode = 1;
} finally {
  model.close();
  closeParser?.();
  if (!reset()) {
    console.error("pnpm reset left something.");
    process.exitCode = 1;
  }
}
