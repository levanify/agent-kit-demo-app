/** Which SDKs there are, and where each is. Works before any of them was downloaded. */
import { join } from "node:path";
import type { ProductId } from "@agent-access/cli";

export type SdkId = ProductId | "kit" | "access" | "doc-parser";
export const repositoryOf = (id: SdkId) => (id === "kit" ? "agent-kit" : `agent-${id}-sdk`);
export const sdkFolder = (sdks: string, id: SdkId, ...path: string[]) =>
  join(sdks, repositoryOf(id), ...path);
