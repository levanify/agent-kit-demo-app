/** Deletes everything the demo made: its data, and its containers with their volumes. */
import { rmSync } from "node:fs";
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect } from "effect";
import { sdkFolder } from "../kit/src/folders.ts";
import { docker } from "../kit/src/processes.ts";
import { aboutDemo } from "../server/demo.ts";
import { sdks } from "../server/places.ts";

const reset = Effect.gen(function* () {
  const { data, docParserProject, officeDatabasePort } = yield* aboutDemo();
  yield* docker({}, "rm", "--force", "--volumes", `agent-kit-demo-db-${officeDatabasePort}`);
  yield* docker(
    { DOC_PARSER_KEY: "unused" },
    ...["compose", "--project-name", docParserProject],
    ...["--file", sdkFolder(sdks, "doc-parser", "compose.yaml"), "down", "--volumes"],
  );
  yield* Effect.sync(() => rmSync(data, { recursive: true, force: true }));
  yield* Console.log("Everything is gone. Start again with: pnpm start");
});
NodeRuntime.runMain(reset.pipe(Effect.tapError(({ message }) => Console.error(message))), {
  disableErrorReporting: true,
});
