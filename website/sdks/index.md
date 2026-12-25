# The nine SDKs at a glance

| SDK | In one sentence | Runs on | Its data | Version |
| --- | --- | --- | --- | --- |
| [Access](./access) | One sign-in, sharing and agent permissions for all products | Node | SQLite or Postgres | 0.1 |
| [Harness](./harness) | Claude, GPT and Gemini in one conversation | Node | SQLite | 0.1 |
| [Brain](./brain) | What a team knows, with sources | Node | built in, or Postgres | 0.1 |
| [Memory](./memory) | One memory for each person, shared by their agents | Node | built in, or Postgres | 0.5 |
| [Tables](./tables) | Records, views, forms and workflows | Node | SQLite | 0.3 |
| [Office](./office) | Spreadsheets, documents and slides | **Bun 1.5.0** | Postgres 16 | 0.1.4, beta |
| [Whiteboard](./whiteboard) | Boards to draw on together | Node | SQLite | 0.2 |
| [Sites](./sites) | Small websites with their own data | Node or Cloudflare | SQLite or Postgres | 0.1 |
| [Doc Parser](./doc-parser) | Files into text | Docker | keeps nothing | 0.1 |

Node means 22.19 or later, which is new enough for all of them. All are open source: Office under the MIT licence, the others under Apache-2.0.

## What they share

- **They run on your own machines.** Nothing is sent anywhere, except to the model provider that you choose.
- **They work without an AI key.** A key adds the chat in Harness, organising in Brain, facts in Memory and AI fields in Tables.
- **The same choices for who comes in.** An owner key for you alone, Access for a team, or the sign-in of your own app.
- **The same two doors.** MCP at `/mcp` for agents, and HTTP at `/v1` for programs. Sites has the first only. Harness has the second only. Access and Doc Parser are helpers, with clients of their own.
- **None is on npm yet.** Use a checkout, or pack them yourself.
