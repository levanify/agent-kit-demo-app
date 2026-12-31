/** What the demo is made of. Whatever starts last here ends first. */
import { join } from "node:path";
import { Layer } from "effect";
import { Demo, ParserLive, StoreLive } from "./demo.ts";
import { Chat, projectOf } from "./harness.ts";
import { KitLive } from "./kit.ts";
import { Pages } from "./pages.ts";
import { PeopleLive, Registered } from "./people.ts";
import { root } from "./places.ts";
import { Started } from "./started.ts";

/** What answers requests. It needs people, and what was started. */
export const answering = (pages: string) =>
  Layer.mergeAll(KitLive, Chat.layer, ParserLive, Pages.layer(pages)).pipe(
    Layer.provideMerge(PeopleLive),
  );
export const live = answering(join(root, "dist")).pipe(
  Layer.provideMerge(Registered.layer(projectOf)),
  Layer.provideMerge(Started.layer),
  Layer.provideMerge(StoreLive),
  Layer.provideMerge(Demo.layer),
);
