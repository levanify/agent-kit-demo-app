/** The types that the page and the server share. Only types, so nothing of the server is built into the page. */
import type { Health as AllHealth, Me, ProductId, ReadFile } from "../server/api.ts";
import type { Result, Show, Step, Task } from "../server/story/types.ts";

export type { Me, ProductId, ReadFile, Result, Show, Step, Task };
export type Health = AllHealth[number];
