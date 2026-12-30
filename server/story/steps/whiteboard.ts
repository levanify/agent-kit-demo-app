import { z } from "zod";
import { type Play, pathOf } from "../stage.ts";
import { tasksIn } from "./tables.ts";

export const whiteboard: Play = async (stage) => {
  const { run, products, write } = stage;
  const tasks = await tasksIn(stage);
  const { board, revision, address } = await write(
    "whiteboard",
    "create_board",
    { title: "Nordvik Marine, path to committee" },
    z.object({ board: z.string(), revision: z.number(), address: z.string() }),
  );
  const boxes = tasks.map(
    ({ task, due, owner }, at) => `t${at}["${task}<br/>${due}<br/>${owner}"]`,
  );
  await write(
    "whiteboard",
    "edit_board",
    {
      ...{ board, revision, changeId: run },
      says: "Draw the path to committee from Tables",
      edits: [
        { edit: "importDiagram", source: `flowchart LR\n${boxes.join(" --> ")}`, x: 0, y: 0 },
      ],
    },
    z.object({}),
  );
  const [drawn, { count }] = await Promise.all([
    products.tool(
      "whiteboard",
      "read_board",
      { board },
      z.object({ frames: z.array(z.unknown()), connectors: z.array(z.unknown()) }),
    ),
    products.tool("whiteboard", "check_board", { board }, z.object({ count: z.number() })),
  ]);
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
};
