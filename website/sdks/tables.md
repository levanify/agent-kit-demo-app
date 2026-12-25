# Tables

Records, views, forms, dashboards and workflows that people and agents work in together. If you know Airtable, you know Tables.

[Source](https://github.com/levanify/agent-tables-sdk) · Node 22.19 · port 4500

**Use it when** you have many things of one kind that change state: customers, tasks, applicants, orders.

## Start it

```sh
git clone https://github.com/levanify/agent-tables-sdk.git
cd agent-tables-sdk
pnpm install
pnpm dev
```

Open [localhost:4500](http://localhost:4500) and sign in with the key that it prints. The **Agents** page has the key and the command to connect an agent.

## The parts

| | |
| --- | --- |
| **Base** | One project, with everything below. You share a base as a whole |
| **Table** | Records of one kind, with fields |
| **Field** | 28 kinds: text, number, date, choice, person, files, formula, link, rollup, place and more |
| **View** | Grid, kanban, calendar, timeline, gantt, gallery, list, chart or map, with its own filters |
| **Form** | Each answer becomes a record |
| **Page** | Numbers, charts and lists that follow the records |
| **Workflow** | When something happens, do something: change records, send an email, post to Slack |

## Use it from code

Make a base, then change it in one batch. The batch happens as a whole or not at all.

```sh
curl http://localhost:4500/v1/bases \
  -H "Authorization: Bearer $KEY" -d '{"title": "Hiring"}'
# {"base":"a_9b88…","revision":0,"address":"http://localhost:4500/#a_9b88…"}

curl http://localhost:4500/v1/bases/$BASE/edits -H "Authorization: Bearer $KEY" -d '{
  "revision": 0,
  "says": "Set up applicants",
  "edits": [
    {"edit": "addTable", "name": "Applicants", "fields": [
      {"name": "Name", "kind": "text"},
      {"name": "Fee", "kind": "number", "format": "money", "symbol": "€", "decimals": 2},
      {"name": "Stage", "kind": "choice", "options": ["New", "Interview", "Offer"]}
    ]},
    {"edit": "addView", "table": "Applicants", "name": "Pipeline", "kind": "kanban", "group": "Stage"},
    {"edit": "addRecords", "table": "Applicants",
     "records": [{"values": {"Name": "Ada", "Fee": 118.5, "Stage": "New"}}]}
  ]
}'

curl "http://localhost:4500/v1/bases/$BASE/records?table=Applicants" -H "Authorization: Bearer $KEY"
```

You use names, such as "Applicants" and "Stage", and not IDs. `says` is what the history shows.

::: tip See every edit
`GET /v1/edits` lists every edit with an example, and `GET /v1/functions` every function for formulas. `GET /v1/openapi.json` describes the whole API for code generators.
:::

### The requests you need most

All are below `/v1/bases/:base`.

| Request | |
| --- | --- |
| `GET /` | Tables, fields, views, forms, pages and workflows |
| `GET /records?table=` | Records, also by `view`, `filter` or search |
| `GET /summary?table=` | Counts, sums and averages, by group |
| `POST /edits` | A batch of edits |
| `POST /undo`, `POST /restore` | Take back a change, or go back to a revision |
| `GET /history` | Who changed what |
| `POST /import`, `GET /csv`, `POST /import-excel`, `GET /excel` | Files in and out |
| `POST /workflows/run`, `POST /change-webhooks` | Automation |

In a query, write what is not plain text as JSON, and encode it. The sum of a field is `measure={"how":"sum","field":"Fee"}`.

## In your own page

```tsx
import { BaseEditor, MemoryBase } from "@agent-tables/react";
import "@agent-tables/react/editor.css";

const base = new MemoryBase(); // LiveBase connects to a server
export const Tables = () => <BaseEditor host={base} />;
```

It speaks eight languages, and takes [views, widgets and buttons of your own](https://github.com/levanify/agent-tables-sdk/blob/main/docs/extensions.md).

## Settings

| Setting | |
| --- | --- |
| `ORIGIN` | The address that people open |
| `PORT`, `HOST` | 4500 and 127.0.0.1 |
| `DATABASE` | The SQLite file |
| `PROXIES` | How many proxies stand in front, such as `1` |
| `SEND_TO` | Hosts that workflows may send to, such as `hooks.slack.com`. None at first |
| `SMTP_URL`, `MAIL_FROM` | For emails |
| `MAX_FILE_MB`, `MAX_BASE_FILES_MB` | 25 and 1000 |
| `AI_KEY`, `AI_MODEL`, `AI_PER_DAY`, `AI_CREDITS` | For AI fields, with the Claude API |
| `MAP_TILES`, `MAP_CREDIT` | Pictures for maps |

And one kind of [sign-in](/reference/settings#who-comes-in).

## Limits

- One server for the same bases.
- Agents cannot share or delete a base, or connect other agents. That is only on the page.
- Agents can open a form to the internet or make a public link only if their person lets them publish.
- Numbers show without decimals until you set `decimals`.
