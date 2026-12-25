# Office

Spreadsheets, documents and slide decks that people and agents edit together. It opens and saves Excel, Word and PowerPoint files.

[Source](https://github.com/levanify/agent-office-sdk) · **Bun 1.5.0** and Docker · port 4100 · beta

**Use it when** the result has to be a file: a model with formulas, a report, a deck. Keep the original of every file that matters, because not every feature has been compared with Microsoft Office.

## Start it

You need [Bun](https://bun.sh) 1.5.0, exactly, and Docker for its Postgres.

```sh
git clone https://github.com/levanify/agent-office-sdk.git
cd agent-office-sdk
bun install --frozen-lockfile
bun --bun run --filter @office/app build
bun run start
```

Open [localhost:4100](http://localhost:4100) and sign in with the owner key that it prints. Try it: choose **New**, then **Spreadsheet**. Type `120` in A1, `80` in A2 and `=SUM(A1:A2)` in A3.

## How an edit works

Office makes sure that nobody changes a number that they have not seen in its present state. That takes three steps:

1. **Read** what you will change. The answer has `revision`, `request` and `seen`.
2. **Edit** with these three, and a new `changeId`.
3. If somebody changed the same place in between, the edit is **refused**, and says who changed what. Read again.

```sh
office() { curl -s "http://localhost:4100/v1/$1" -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" -d "$2"; }
change() { node -p '"g1-" + crypto.randomUUID()'; }

ID=$(office create '{"type": "spreadsheet", "title": "Revenue", "changeId": "'$(change)'"}' | jq -r .id)
office fetch '{"id": "'$ID'", "what": "content"}' > seen.json

office edit '{
  "id": "'$ID'",
  "changeId": "'$(change)'",
  "baseRevision": '$(jq .revision seen.json)',
  "request": "'$(jq -r .request seen.json)'",
  "seen": ["'$(jq -r .seen seen.json)'"],
  "edits": [
    {"edit": "setCells", "at": "A1", "values": [["Region", "Revenue"], ["North", 120], ["Total", "=SUM(B2:B2)"]]},
    {"edit": "setStyle", "range": "A1:B1", "font": {"bold": true}},
    {"edit": "setSize", "columns": "Sheet1!A:B", "size": "fit"}
  ]
}'
```

- It needs `curl`, `jq` and Node.
- `KEY` is under **Settings**, then **Agents and apps**.
- `changeId` begins with `g1-` on a new server, and is different each time.
- A text that begins with `=` is a formula.
- `setSize` takes points or `"fit"`, and not characters as in Excel. Give points for a column of new formulas, because `"fit"` makes it too narrow.

Read results with `{"what": "content", "place": "Sheet1!A1:B3"}`. A cell says whether it is `typed`, `calculated` or `empty`, so an old number never looks like a current one.

## The actions

Each is `POST /v1/<action>`, and an MCP tool with the same name.

| Action | |
| --- | --- |
| `search` | Find places in all files. Without a query, list files |
| `fetch` | Read a file, a part of it, its history or comments |
| `create` | A spreadsheet, deck, document or folder |
| `edit`, `undo` | Change things together, and take that back |
| `download`, `upload` | Office files, PDF, pictures, CSV |
| `open` | Show a file to the person |
| `merge` | Put a draft into its file |
| `restore`, `delete`, `share` | Some of these wait for a person's yes |

`GET /v1/description` describes them all, without a key. For the edits of one file: `fetch` with `"what": "edits"`.

## Let an agent work in a draft

Send `"draft": "new"` with the first edit, and use the draft that it gives you from then on. The file stays as it is until `merge`. If both sides changed the same number, a person decides on a page.

## In your own page

The workspace is a React component that shows files beside whatever your app has, such as a chat. The [guide](https://github.com/levanify/agent-office-sdk/blob/main/docs/guide/put-it-in-your-app.md) builds an example from an empty folder.

## Settings

| Setting | |
| --- | --- |
| `OFFICE_ADDRESS` | The address that people open |
| `OFFICE_DATABASE`, `OFFICE_DATABASE_PASSWORD` | Your own Postgres 16. Its user must own the database and have `CREATEROLE` |
| `OFFICE_FILES` | The folder for files |
| `OFFICE_RECORD` | A folder, best on another disk, for the record of what was deleted |
| `OFFICE_OTHER_ADDRESSES` | Your own pages that show the workspace |
| `OFFICE_PORT`, `OFFICE_LISTEN` | For the container |
| `OFFICE_PDF_PAGES=true` | Turns on PDF editing, a preview |

And one kind of [sign-in](/reference/settings#who-comes-in). The [operator guide](https://github.com/levanify/agent-office-sdk/blob/main/docs/guide/run-it.md) covers the container, backups and updates.

## Limits

- Beta. PDF editing and the Excel and PowerPoint add-ins are previews.
- Plan for 4 GB for the server, and 2 GB for each of its two helpers.
- The largest workbook that can be changed has about 1.5 million numbers.
- An agent can make 600 calls a minute.
