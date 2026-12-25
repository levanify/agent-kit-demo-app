# Whiteboard

A board that people and agents draw on together: boxes, arrows, sticky notes, charts, mind maps, and diagrams from text.

[Source](https://github.com/levanify/agent-whiteboard-sdk) · Node 22.19 · port 4400

**Use it when** something is easier to see than to read: a process, a plan, a workshop.

## Start it

```sh
git clone https://github.com/levanify/agent-whiteboard-sdk.git
cd agent-whiteboard-sdk
pnpm install
pnpm dev
```

Open [localhost:4400](http://localhost:4400) and sign in with the key that it prints. The **Agents** page has the key for agents.

## Draw from code

The quickest way is a diagram in [Mermaid](https://mermaid.js.org) text. It becomes boxes and arrows that people can move:

```sh
curl http://localhost:4400/v1/boards -H "Authorization: Bearer $KEY" -d '{"title": "Launch plan"}'
# {"board":"a_d5db…","revision":0,"address":"http://localhost:4400/#a_d5db…"}

curl http://localhost:4400/v1/boards/$BOARD/edits -H "Authorization: Bearer $KEY" -d '{
  "revision": 0,
  "says": "Draw the plan",
  "edits": [{"edit": "importDiagram", "source": "flowchart LR\n a[Quote] --> b[Order]", "x": 0, "y": 0}]
}'
```

Or place things yourself:

```json
{"edit": "addFrame", "id": "b_draft", "label": "Draft", "x": 0, "y": 0, "width": 160, "height": 80, "clip": true}
{"edit": "connectFrames", "from": {"id": "b_draft", "side": "right"}, "to": {"id": "b_ship", "side": "left"}, "label": ""}
```

## The four steps for an agent

1. `read_board` gives what is there, and the `revision`.
2. `edit_board` with that revision, and all edits that belong together.
3. `look_at_board` gives a picture, as people see it.
4. `check_board` finds what overlaps, is cut off or is hard to read. Many findings bring a `fix`, which you send as edits.

You need not work out places. Put things anywhere near and end the batch with `layoutFrames`.

### The requests you need most

| Request | |
| --- | --- |
| `GET /v1/boards`, `POST /v1/boards` | List boards, make one |
| `GET /v1/boards/:board` | What is on it, whole or by `region`, `ids`, `text` or `tag` |
| `POST /v1/boards/:board/edits` | Up to 1,000 edits together |
| `GET /v1/boards/:board/check`, `…/picture` | What is wrong, and how it looks |
| `POST /v1/boards/:board/file` | PDF, PowerPoint, SVG, JPEG or CSV |
| `POST /v1/boards/:board/imports` | Excalidraw, Word, Excel or PowerPoint |
| `POST /v1/boards/:board/undo`, `GET …/history` | Take back a change, see who did what |
| `GET /v1/edits` | Every edit, with an example |

[All of them](https://github.com/levanify/agent-whiteboard-sdk/blob/main/docs/agents.md), and `GET /v1/openapi.json` for code generators.

## In your own page

```tsx
import { BoardEditor, loadBoardFonts, MemoryBoard } from "@agent-whiteboard/react";
import "@agent-whiteboard/react/editor.css";

const fonts = await loadBoardFonts(); // served at /fonts, from packages/engine/fonts
const board = new MemoryBoard();
export const Whiteboard = () => <BoardEditor host={board} fonts={fonts} />;
```

`MemoryBoard` needs no server. `LiveBoard.open(id)` connects to one, on a page from the same address.

The engine also works without a page, for example to make a PDF of a diagram in a script. See [For developers](https://github.com/levanify/agent-whiteboard-sdk/blob/main/docs/developers.md).

## Who may do what

| Role | |
| --- | --- |
| Viewer | Look, search, export, see the history, copy |
| Commenter | Also comment, react and vote |
| Editor | Also change the board, run votes and the timer |
| Owner | Also share, and move to the trash |

::: warning The history shows what was deleted
Everybody who can open a board can read its whole history. If there were secrets on it, make a new board from it and share that one.
:::

## Settings

| Setting | |
| --- | --- |
| `ORIGIN` | The address that people open. It must be exactly that, or nobody can sign in |
| `PORT`, `HOST` | 4400 and 127.0.0.1 |
| `DATABASE` | The SQLite file |

And one kind of [sign-in](/reference/settings#who-comes-in).

## Limits

- One server for the same boards.
- A board holds at most 200 MB and 20,000 frames. There is no limit for all boards together, so watch the disk.
