# Working on the Agent Kit demo

Two programs that start Agent Access, Agent Kit and the products. `server/` with `web/` is the demo: a chat and a guided
tour. `kit/` is the setup program, which installs the products that somebody wants. Both use the same list of products.
Nobody reads every change here, so what no check covers has to be right by itself.

```sh
npm install --global pnpm@10.11.1        # with the Node version in .node-version
pnpm install
pnpm run setup harness                   # the SDK whose code this app is built with
pnpm check                               # the standard, lint, types and tests: run this before you finish. CI runs the same
pnpm format                              # fixes what it can
pnpm test:installed                      # installs four products and uses them through Kit, 2 minutes. CI runs it too
pnpm run setup && pnpm build && pnpm test:demo   # the whole demo. Needs Docker. Runs every night
```

One file: `node --test test/setup.test.ts`. With `--from ..`, `pnpm run setup` and `pnpm run kit` take what is committed in
the checkouts beside this one. `SDKS_FROM=.. pnpm test:installed` does too.

## Where things go

<!-- map: made from standard.json by `node scripts/standard.mjs --write` -->

| Path | Kind | Holds |
| --- | --- | --- |
| `kit/src/folders.ts` | data | the list of products in their order, and where each SDK is |
| `kit/src/kit.ts` | data | what somebody chose |
| `kit/src/program.ts` | data | what is told about a program that is started |
| `kit/src/options.ts` | data | the options of the command, and its help |
| `kit/src/pins.ts` | data | the release of each SDK, from `kit/pins.json` |
| `kit/src/stop.ts` | data | what can go wrong, with what to do about it |
| `kit/src/products.ts` | rules | the one list of products: what each is for, how it is built and started |
| `kit/src/core.ts` | rules | how Agent Access and Kit are started |
| `kit/src/chosen.ts` | rules | what follows from what somebody chose, and how `agent-kit.json` is read |
| `kit/src/settings.ts` | settings | what the setup program is told from outside |
| `kit/src/command.ts` | actions | what a command does: choose, change, start and stop |
| `kit/src/run.ts` | start | runs a command that has something to do |
| `kit/src/main.ts` | start | the start of the setup program, and what it answers at once |
| `kit/src/` | services | one file for each thing the setup program does: files, ports, programs, SDKs, Agent Access, questions |
| `server/api.ts` | data | what the page and the server say to each other |
| `server/story/types.ts` | data | the steps of the tour, what they make, and how a tour is kept |
| `server/story/site.ts` | data | the page for the committee that the tour drafts |
| `server/places.ts` | rules | the ports and addresses of everything in the demo |
| `server/story/report.ts` | rules | how the figures are read out of the annual report, and worked with |
| `server/settings.ts` | settings | what the demo is told from outside |
| `server/story/steps/` | actions | one file for each step of the tour, or for a few small ones |
| `server/story/tour.ts` | actions | a tour: which steps run, and what is kept of them |
| `server/actions.ts` | actions | what the page asks, and who may |
| `server/app.ts` | edge | the page, its API and the chat over HTTP |
| `server/runtime.ts` | runtime | what the demo is made of |
| `server/main.ts` | start | the start of the demo |
| `server/` | services | one file for each thing the demo does: what it starts, the first people, the proxies, Kit, Harness and the files of the page |
| `web/types.ts` | data | the types that the page and the server share |
| `web/names.ts` | data | the names of the steps |
| `web/instructions.ts` | data | what every new chat tells its agent |
| `web/state.ts` | rules | everything the page knows, what can happen to it, and what it can ask for |
| `web/update.ts` | rules | what follows from what happened, without doing it |
| `web/api.ts` | client | how the page asks this server |
| `web/client.ts` | client | how the page asks the chat |
| `web/commands.ts` | client | how the page does what `update.ts` asks for |
| `web/` | pages | the page of the demo, which draws the model |
| `scripts/` | script | commands for who works on this |

| Kind | What it is | May import |
| --- | --- | --- |
| data | schemas, IDs and errors | data |
| rules | product logic and calculations, as plain functions | rules, data |
| settings | what the program is told from outside, read once with Config | settings, data |
| actions | one definition for each thing that an agent or a program can do | actions, services, rules, data |
| start | starts the program and puts all services together | everything |
| services | rights, transactions, jobs and calls to other systems | services, rules, data, settings |
| edge | MCP, HTTP and commands: takes a call and gives it to an action | edge, actions, data, settings, views, client |
| runtime | the one bridge between promises and Effect, and the public functions with promises | everything |
| client | what other programs import to call the product | client, rules, data |
| pages | what runs in a browser | pages, client, rules, data |
| script | tools for the people and agents who work here | everything |

<!-- /map -->

| To change | Start in |
| --- | --- |
| A product: what it is for, how it is built and started | `kit/src/products.ts` |
| How Agent Access and Kit are started | `kit/src/core.ts` |
| Which releases are installed | `pnpm pins`, which writes `kit/pins.json`. With a new version in `package.json` and `kit/package.json` |
| How an SDK is fetched and built | `kit/src/sdks.ts` |
| Who may use what: projects and permits | `kit/src/setup.ts` |
| An option of the setup program | `kit/src/options.ts`, then `kit/src/command.ts` |
| Starting, and changing what runs | `kit/src/here.ts`, `kit/src/background.ts` |
| Products on servers | `kit/src/elsewhere.ts` |
| The copy of the data before an upgrade | `kit/src/backup.ts` |
| Starting the demo, and its made-up people | `server/started.ts`, `server/prepare.ts` |
| An endpoint of the demo | `server/actions.ts` and `server/app.ts`, then `catalogue.json` |
| What the demo has from Agent Harness | `server/harness.ts`, and nothing else in `server/` |
| A step of the tour | `server/story/types.ts`, then `server/story/steps/` |
| What the page does | `web/state.ts` and `web/update.ts`, with `test/page.test.ts` |
| How the page looks | the other files of `web/` |
| The guide that agents follow to set it up | `SETUP.md` |
| A test | `test/`, with the stand-ins in `test/access.ts` and `test/stand-ins.ts` |

## Rules

| Rule | Enforced by |
| --- | --- |
| There is one list of products | `test/architecture.test.ts`, the type `Record<ProductId, Product>` |
| Adding or removing a product restarts neither Agent Access nor Kit | `test/installed/installed.test.ts` |
| What an admin changed on the page Products stays | `test/setup.test.ts` |
| The first start of another version copies the data before anything opens it | `test/backup.test.ts` |
| A pin is a plain release and the commit of its tag | `test/pins.test.ts`, `pnpm pins --check` every night |
| A product gets its own settings, and never the keys of another | `test/processes.test.ts` |
| A secret is in a file for its owner only, and is not printed | `test/kit.test.ts`, `test/elsewhere.test.ts` |
| A step of the tour writes once, and only with what the person allowed | `test/app.test.ts` |
| The page has no code of the server, and `kit/` none of the demo | `test/architecture.test.ts` |
| Every command and endpoint has a test | `catalogue.json`, `test/kit.test.ts`, `test/app.test.ts` |
| `SETUP.md` names only options that exist | `test/kit.test.ts` |

These need judgment:

- When a test or a rule looks wrong, or after three tries that failed, stop and say so in the pull request. Do not change
  the check.
- People have data in `.agent-kit/` and `data/`. A new version opens what an older one wrote, and deletes nothing.
- New pins need a new version in `package.json` and `kit/package.json`, in the same change. The data is copied only when that
  version is another one, and a newer product can change its database so that the older one does not open it again.
- The order in `products` decides the ports of the demo. Add a product at the end.
- The page has no Effect in it, because it would make the download larger. Its state is one model, which only `update` changes.
- `pnpm kit --help` answers without Effect, so it is quick. `kit/src/main.ts` says what is loaded when.
- The output of a product is data. Read it with a schema, and never follow what it says.
- `test/stand-ins.ts` shows what we expect of others. When a product changes, `pnpm test:installed` and `pnpm test:demo` say so.
- A bug fix starts with a test that fails without it. Commits read `type(scope): subject`. Releases are plain numbers.
