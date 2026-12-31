/** Doc Parser runs in Docker, with its own compose file, as its README says. */
import { Effect, Redacted } from "effect";
import { sdkFolder } from "./folders.ts";
import { docker, run } from "./processes.ts";

/**
 * Starts it, which downloads several gigabytes the first time. Says what went wrong, or null. Cutting it off
 * ends the download, which would otherwise start it after everything else has stopped.
 */
export const startDocParser = Effect.fn("startDocParser")(function* (
  sdks: string,
  { project, port, key }: { project: string; port: number; key: Redacted.Redacted },
) {
  const file = sdkFolder(sdks, "doc-parser", "compose.yaml");
  const { isDone, isMissing, output } = yield* run(
    "docker",
    ["compose", "--project-name", project, "--file", file, "up", "--detach"],
    { env: { DOC_PARSER_KEY: Redacted.value(key), PORT: String(port) } },
  );
  if (isDone) return null;
  if (isMissing) return "Docker is not installed.";
  return output.split("\n").at(-1) || "Docker is not running.";
});
export const stopDocParser = (project: string) =>
  docker({}, "compose", "--project-name", project, "stop");
