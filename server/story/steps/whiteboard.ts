import { Effect, Schema } from "effect";
import { pathOf } from "../report.ts";
import { type Play, Stage } from "../stage.ts";
import { tasksIn } from "./tables.ts";

export const whiteboard: Play = Effect.gen(function* () {
  const { run, products, write } = yield* Stage;
  const tasks = yield* tasksIn;
  const { board, revision, address } = yield* write(
    "whiteboard",
    "create_board",
    { title: "Nordvik Marine, path to committee" },
    Schema.Struct({ board: Schema.String, revision: Schema.Finite, address: Schema.String }),
  );
  const boxes = tasks.map(
    ({ task, due, owner }, at) => `t${at}["${task}<br/>${due}<br/>${owner}"]`,
  );
  yield* write(
    "whiteboard",
    "edit_board",
    {
      ...{ board, revision, changeId: run },
      says: "Draw the path to committee from Tables",
      edits: [
        { edit: "importDiagram", source: `flowchart LR\n${boxes.join(" --> ")}`, x: 0, y: 0 },
      ],
    },
    Schema.Struct({}),
  );
  const [drawn, { count }] = yield* Effect.all(
    [
      products.tool(
        "whiteboard",
        "read_board",
        { board },
        Schema.Struct({
          frames: Schema.Array(Schema.Unknown),
          connectors: Schema.Array(Schema.Unknown),
        }),
      ),
      products.tool(
        "whiteboard",
        "check_board",
        { board },
        Schema.Struct({ count: Schema.Finite }),
      ),
    ],
    { concurrency: 2 },
  );
  return {
    says: `Drew the plan in Tables as ${drawn.frames.length} boxes and ${drawn.connectors.length} arrows.`,
    show: { kind: "plan", tasks },
    checks: [
      { says: "One box for each task", ok: drawn.frames.length === tasks.length },
      {
        says: "The board's own check finds nothing cut off or overlapping",
        ok: count === 0,
      },
    ],
    open: { product: "whiteboard", path: pathOf(address) },
  };
});
