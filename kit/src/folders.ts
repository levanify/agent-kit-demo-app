/** Which SDKs there are, and where each is. Works before any of them was downloaded, and without a package. */
import { join } from "node:path";
import type { ProductId } from "@agent-access/cli";

export type { ProductId };
/** In the order in which people see them. The demo counts its ports in this order too, so add at the end. */
export const productIds: readonly ProductId[] = [
  "office",
  "sites",
  "tables",
  "whiteboard",
  "brain",
  "memory",
  "video",
  "kanban",
  "crm",
  "harness",
];
export const isProduct = (text: string): text is ProductId => productIds.some((id) => id === text);

export type SdkId = ProductId | "kit" | "access" | "doc-parser";
export const repositoryOf = (id: SdkId) => (id === "kit" ? "agent-kit" : `agent-${id}-sdk`);
export const sdkFolder = (sdks: string, id: SdkId, ...path: string[]) =>
  join(sdks, repositoryOf(id), ...path);
/** What somebody chose, in this file of their folder. */
export const KIT = "agent-kit.json";
