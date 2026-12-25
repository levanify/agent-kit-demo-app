# Known issues and ideas

What got in the way while putting all nine SDKs into one app, and what would make it smoother. Written down as it
happened. **Seen** means it happened while running this app. **Read** means it is in the code or the docs and was not
tried.

## Issues

| # | SDK | What happened | How sure | What this app does about it |
| --- | --- | --- | --- | --- |
| I-1 | Access | No API, command or file sets it up. Seven projects, an organization, an invitation and six permissions are all web forms, and each project's secret is shown once on a page | Seen | **Solved** by E-1. Only the yes of a person and accepting an invitation are still done on pages, on purpose |
| I-2 | Office, Sites, Tables, Whiteboard, Brain, Memory | None can be shown inside another app: Office sends `frame-ancestors 'self'` and the others `'none'`, with no setting for it | Seen | `server/proxy.ts` stands in front of each and changes that one header |
| I-3 | All | None of the packages are on npm. Every product carries its own copy of `@agent-access/client` as a `.tgz` | Seen | Git submodules and `link:` |
| I-4 | Office | The only one that needs Bun (exactly 1.5.0) and a Postgres server. The others run on Node with a database built in | Seen | Bun as a dev dependency, Postgres in Docker |
| I-5 | Doc Parser | Needs a multi-gigabyte image and about 8 GB of memory. The image is only named at `ghcr.io`, whose files come from `pkg-containers.githubusercontent.com`. A network that blocks that host cannot start it | Seen | `DOC_PARSER_URL` accepts one that runs elsewhere. Here: `docling-serve` 1.43.0 from PyPI |
| I-6 | Doc Parser | No other SDK uses it. Brain says that it does not read scanned PDFs, pictures and spreadsheets, which is what Doc Parser is for | Read | The app carries the text from one to the other |
| I-7 | Access | Consent is given for one product at a time. A new person has to say yes on six pages before an assistant can use all products | Seen | The operator's six are filled in. A colleague clicks through them in the app |
| I-8 | Brain | An agent cannot make or share a brain: `403 An agent cannot make a brain`. An app cannot set one up for its user, although Office, Tables, Whiteboard and Sites let an agent create things | Seen | `prepareBrain` signs in as the person, with cookies |
| I-9 | Access | To a program, `/oauth2/authorize` answers `200 {"redirect":true,"url":…}` and not with a redirect. This is in no guide | Seen | The setup client follows both |
| I-10 | Sites | Sites can only be made and changed over MCP. Every other product has the same actions at `/v1` | Seen | A small MCP call in `server/reach.ts` |
| I-11 | Office, Tables, Whiteboard, Sites, Brain | The same thing has other names everywhere. A new item: `id`, `base`, `board`, `slug`, `brain.id`. Its address: `url`, `address`, `draft_url`. A refusal: `{refused, message}`, `{error: {refused, message}}` or `{error: {code, message}}` | Seen | Each step of the story reads its product's own shape |
| I-12 | Tables, Whiteboard, Office, Brain | No typed client for the HTTP API. Harness, Memory and Doc Parser have one. Tables and Whiteboard describe theirs in `/v1/openapi.json`, Office in a form of its own at `/v1/description` | Seen | `any` in `server/reach.ts` |
| I-13 | Office | An edit needs four things from a read before it: `revision`, `request`, `seen`, and a `changeId` that starts with the server's generation. Tables and Whiteboard need only `revision` | Seen | Done as the guide says |
| I-14 | Doc Parser | A client whose service is still loading models waits and then says `did not finish in time: fetch failed`. That does not say whether to wait longer | Seen | The app shows whether the parser is ready |
| I-15 | Memory | An app saves a fact for a person in their organization. The person opens Memory and reads **Nothing remembered yet**: the page opens on "Only me", says nothing about the other memory, and no link can choose it (the choice is only in the browser's storage) | Seen | The story says where to look |
| I-16 | Tables | A number shows without decimals unless the field says otherwise: 118.50 is shown as 119 and 9.75 as 10. For a price that looks like wrong data, also to an agent's person who did not choose it | Seen | `format: "money", decimals: 2` |
| I-17 | Office | `setSize` counts in points. Whoever knows Excel sends characters and gets columns of a few pixels full of `#`. The edit is accepted without a note | Seen | `"size": "fit"` for typed cells, found only in the source |
| I-24 | Office | `"size": "fit"` in the same request as new formulas makes their column too narrow: the results show as `#######` | Seen | 80 points for that column |
| I-18 | Tables, Whiteboard | The live editors for React work only on a page from the same address as their server. Together with Access, an app cannot have them as components of its own page | Read | Frames |
| I-19 | Office | Started through the `bun` of the npm package, a stop signal ends the launcher and leaves the server running on its port | Seen | Starts `bun/bin/bun.exe` itself |
| I-20 | Harness | Products on `localhost` or a private network are silently left out unless `trustedHosts` names them | Read | All six are named |
| I-21 | Doc Parser | Models come from Hugging Face over its Xet protocol at first start. Behind a strict proxy that hangs, and the service stays "not ready" without a reason | Seen | `HF_HUB_DISABLE_XET=1` |
| I-22 | All | Each has another name for its own address (`ORIGIN`, `APP_ORIGIN`, `OFFICE_ADDRESS`, `AGENT_BRAIN_ORIGIN`, `AGENT_MEMORY_ORIGIN`), and another way to ask whether it is up | Seen | `server/services.ts` has them all |
| I-23 | All | The first run needs three tools: Node with pnpm, Bun, and Docker | Seen | Bun comes with `pnpm install` |
| I-25 | Access | The client speaks `Request` and `Response`. An agent that connected a plain Node app had to write the conversion itself | Seen | `examples/app/server.js` has it, to copy |
| I-26 | Tables, Whiteboard, Sites, Brain, Memory | Somebody who is signed in to Access still has to press **Sign in** once in each product, also when a link leads to one table | Seen | Nothing. The guides say so |
| I-27 | Access | Signing out of an app leads to its `/`. If that page needs signing in, the person is signed in again at once | Seen | The guide says to keep `/` open |

## Enhancements

| # | SDK | Idea | Solves |
| --- | --- | --- | --- |
| E-1 | Access | **Done.** An API for the operator and `pnpm agent-access connect`, and `agent-kit.json` for a whole kit, writing one `.env` for each product. Safe to run twice. A file cannot give a permission: each person does that | I-1 |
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
| E-13 | Memory | Say "2 facts in Halden Bikes" when "Only me" is empty, and take `?organization=` in the address | I-15 |
| E-14 | Tables | Show as many decimals as a number has until somebody chooses | I-16 |
| E-15 | Office | Use `"size": "fit"` in the example that agents copy, fit after formulas are calculated, and remark on a column that shows only `#` | I-17, I-24 |
| E-16 | Tables, Whiteboard | Let live editors take the address of a server and a token, with a list of allowed pages as Office has | I-18 |
| E-17 | Harness | Log and return the products that were left out, and why | I-20 |
| E-18 | All | Read `ORIGIN` everywhere beside the old names, and answer `/healthz` everywhere | I-22 |
| E-19 | All | **Done.** A prompt for your agent, with [a guide](https://github.com/levanify/agent-kit-demo-app/blob/main/SETUP.md) and a setup program (`kit/`) that needs only Node, pnpm, Git and, for two products, Docker. Not on npm yet, where `create-agent-kit` belongs to somebody else: publish it as `@levanify/create-agent-kit` | I-1, I-3, I-23 |
| E-20 | Access | An adapter for Node's own server and Express in `@agent-access/client`, about ten lines | I-25 |
| E-21 | All products | When Access is the only way to sign in, go there at once instead of showing a page with one button | I-26 |
| E-22 | Access | Let an app say where signing out leads, or sign out of Access too | I-27 |

## What to do first

1. **E-3, packages on npm.** Nobody can use these SDKs in an app of their own today without a checkout.
2. **E-2 and E-7, showing products inside an app and one consent for all.** They decide how the kit feels to a user.
3. **E-13 and E-14.** Small changes. Without them, right data looks lost or wrong.

## What went well

- One sign-in works in all six products, also inside frames, without a second prompt.
- A person who is taken off a base, and an app whose permission is taken back, are out at once.
- The same annual report gives the same leverage in Doc Parser, Tables and Office.
- Harness finds the products that a person allowed without a line of code.
- A fresh start of everything takes under a minute once the images are there.
