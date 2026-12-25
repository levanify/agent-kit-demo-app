# Integration log

What got in the way while putting all nine SDKs into one app, and what would make it smoother. Written down as it
happened. **Seen** means it happened while running this app. **Read** means it is in the code or the docs and was not
tried.

## Issues

| # | SDK | What happened | How sure | What this app does about it |
| --- | --- | --- | --- | --- |
| I-1 | Access | No API, command or file sets it up. Seven projects, an organization, an invitation and six permissions are all web forms, and each project's secret is shown once on a page | Seen | `server/access.ts` fills in the HTML forms and reads secrets out of `<pre>`. It breaks when the pages change |
| I-2 | Office, Sites, Tables, Whiteboard, Brain, Memory | None can be shown inside another app: all send `frame-ancestors 'none'` or `X-Frame-Options: DENY`, with no setting for it | Read | `server/proxy.ts` stands in front of each and changes that one header |
| I-3 | All | None of the packages are on npm. Every product carries its own copy of `@agent-access/client` as a `.tgz` | Seen | Git submodules and `link:` |
| I-4 | Office | The only one that needs Bun (exactly 1.5.0) and a Postgres server. The others run on Node with a database built in | Seen | Bun as a dev dependency, Postgres in Docker |
| I-5 | Doc Parser | Needs a multi-gigabyte image and about 8 GB of memory. The image is only named at `ghcr.io`, whose files come from `pkg-containers.githubusercontent.com`. A network that blocks that host cannot start it | Seen | `DOC_PARSER_URL` accepts one that runs elsewhere. Here: `docling-serve` 1.43.0 from PyPI |
| I-6 | Doc Parser | No other SDK uses it. Brain says that it does not read scanned PDFs, pictures and spreadsheets, which is what Doc Parser is for | Read | The app carries the text from one to the other |
| I-7 | Access | Consent is given for one product at a time. A new person has to say yes on six pages before an assistant can use all products | Seen | The operator's six are filled in. A colleague clicks through them in the app |
| I-8 | Brain | An agent cannot make or share a brain: `403 An agent cannot make a brain`. An app cannot set one up for its user, although Office, Tables, Whiteboard and Sites let an agent create things | Seen | `prepareBrain` signs in as the person, with cookies |
| I-9 | Access | To a program, `/oauth2/authorize` answers `200 {"redirect":true,"url":…}` and not with a redirect. This is in no guide | Seen | The setup client follows both |
| I-10 | Sites | Sites can only be made and changed over MCP. Every other product has the same actions at `/v1` | Seen | A small MCP call in `server/reach.ts` |
| I-11 | Office, Tables, Whiteboard, Sites, Brain | The same thing has other names everywhere. A new item: `id`, `base`, `board`, `slug`, `brain.id`. Its address: `url`, `address`, `draft_url`. A refusal: `{refused, message}` or `{error: {code, message}}` | Seen | Each step of the story reads its product's own shape |
| I-12 | Tables, Whiteboard, Office, Brain | No typed client for the HTTP API. Harness, Memory and Doc Parser have one | Seen | `any` in `server/reach.ts` |
| I-13 | Office | An edit needs four things from a read before it: `revision`, `request`, `seen`, and a `changeId` that starts with the server's generation. Tables and Whiteboard need only `revision` | Seen | Done as the guide says |
| I-14 | Doc Parser | A client whose service is still loading models waits and then says `did not finish in time: fetch failed`. That does not say whether to wait longer | Seen | The app shows whether the parser is ready |

## Enhancements

| # | SDK | Idea | Solves |
| --- | --- | --- | --- |
| E-1 | Access | `agent-access apply kit.json`: projects, organizations, people and permissions from a file, writing one `.env` for each product. Safe to run twice | I-1 |
| E-2 | All products | One shared setting, such as `FRAME_ANCESTORS=https://app.example.com`, read by `@agent-access/client` so that each product gets it for free | I-2 |
| E-3 | All | Publish to npm, `@agent-access/client` first. Until then one release with all `.tgz` files | I-3 |
| E-4 | Office | A build that runs on Node, or an embedded database (Memory and Brain use PGlite) for trying it out | I-4 |
| E-5 | Doc Parser | Name a second registry in `compose.yaml`, and document the PyPI way for machines without Docker | I-5 |
| E-6 | Brain, Office | A `DOC_PARSER_URL` setting, so that a dropped PDF is read without glue code | I-6 |
| E-7 | Access | One consent page that lists all products of the kit, with one yes. Or let an admin allow an app for the whole organization | I-7 |
| E-8 | Brain | A `create` permission that a person can give an agent, as `publish` is in Sites. Or make a first brain for an organization by a setting | I-8 |
| E-9 | Sites | `/v1` with the same actions as MCP | I-10 |
| E-10 | All products | Agree on one shape for made items (`id`, `url`), errors (`{error: {code, message}}`) and changes (`revision`, `changeId`) | I-11, I-13 |
| E-11 | Tables, Whiteboard, Office | Publish clients made from `/v1/openapi.json`, or one `@agent-kit/client` that takes a pass from Access and has all products | I-12 |
| E-12 | Doc Parser | Say `starting` while models load, and give `ready()` a reason | I-14 |
