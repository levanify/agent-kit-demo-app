/** Where each SDK is. Works before any of them was downloaded, so it imports nothing of theirs. */
import { join } from "node:path";
import type { ProductId } from "@agent-access/cli";

export type SdkId = ProductId | "access" | "doc-parser";
export const sdkFolder = (sdks: string, id: SdkId, ...path: string[]) =>
  join(sdks, `agent-${id}-sdk`, ...path);
