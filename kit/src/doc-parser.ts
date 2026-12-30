import { spawn } from "node:child_process";
import { sdkFolder } from "./folders.ts";

/** Its own compose file, as its README says. The first time it downloads several gigabytes. */
export function startDocParser(
  sdks: string,
  { project, port, key }: { project: string; port: number; key: string },
): Promise<string | null> {
  return new Promise((done) => {
    let said = "";
    const child = spawn(
      "docker",
      [
        ...["compose", "--project-name", project],
        ...["--file", sdkFolder(sdks, "doc-parser", "compose.yaml"), "up", "--detach"],
      ],
      { env: { ...process.env, DOC_PARSER_KEY: key, PORT: String(port) } },
    );
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (text) => {
        said += text;
      });
    // A download that is still running would otherwise start it after everything else has stopped.
    process.once("exit", () => child.kill());
    child.once("error", () => done("Docker is not installed."));
    child.once("exit", (code) =>
      done(code === 0 ? null : (said.trim().split("\n").at(-1) ?? "Docker is not running.")),
    );
  });
}
