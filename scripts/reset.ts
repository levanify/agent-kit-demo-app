/** Deletes everything the demo made: its data, and its containers with their volumes. */
import { rmSync } from "node:fs";
import { sdkFolder } from "../kit/src/folders.ts";
import { docker } from "../kit/src/processes.ts";
import { data, docParserProject, officeDatabasePort, sdks } from "../server/settings.ts";

docker({}, "rm", "--force", "--volumes", `agent-kit-demo-db-${officeDatabasePort}`);
docker(
  { DOC_PARSER_KEY: "unused" },
  ...["compose", "--project-name", docParserProject],
  ...["--file", sdkFolder(sdks, "doc-parser", "compose.yaml"), "down", "--volumes"],
);
rmSync(data, { recursive: true, force: true });
console.log("Everything is gone. Start again with: pnpm start");
