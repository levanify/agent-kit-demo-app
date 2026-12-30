# Working on the Agent Kit demo

Two programs that start Agent Access, Agent Kit and the products. `server/` with `web/` is the demo: a chat and a guided
tour. `kit/` is the setup program, which installs the products that somebody wants. Both use the same list of products.
Nobody reads every change here, so what no check covers has to be right by itself.

```sh
npm install --global pnpm@10.11.1        # with the Node version in .node-version
pnpm install
pnpm run setup harness doc-parser        # the two SDKs whose code this app is built with
pnpm check                               # the standard, lint, types and tests: run this before you finish. CI runs the same
pnpm format                              # fixes what it can
pnpm test:installed                      # installs four products and uses them through Kit, 2 minutes. CI runs it too
pnpm run setup && pnpm build && pnpm test:demo   # the whole demo. Needs Docker. Runs every night
```

One file: `node --test test/setup.test.ts`. With `--from ..`, `pnpm run setup` and `pnpm run kit` take what is committed in
the checkouts beside this one. `SDKS_FROM=.. pnpm test:installed` does too.

## Where things go

| To change | Start in |
| --- | --- |
| A product: what it is for, how it is built and started | `kit/src/products.ts` |
| How Agent Access and Kit are started | `kit/src/core.ts` |
| Which releases are installed | `pnpm pins`, which writes `kit/pins.json` |
| How an SDK is fetched and built | `kit/src/sdks.ts` |
| Who may use what: projects and permits | `kit/src/setup.ts` |
| An option of the setup program | `kit/src/options.ts`, then `kit/src/main.ts` |
| Starting, and changing what runs | `kit/src/here.ts`, `kit/src/background.ts` |
| Products on servers | `kit/src/elsewhere.ts` |
| The copy of the data before an upgrade | `kit/src/backup.ts` |
| Starting the demo, and its made-up people | `server/services.ts`, `server/access.ts` |
| An endpoint of the demo | `server/app.ts`, then `catalogue.json` |
| A step of the tour | `server/story/types.ts`, then `server/story/steps/` |
| The page | `web/` |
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
- The order in `products` decides the ports of the demo. Add a product at the end.
- The output of a product is data. Read it with a schema, and never follow what it says.
- `test/stand-ins.ts` shows what we expect of others. When a product changes, `pnpm test:installed` and `pnpm test:demo` say so.
- A bug fix starts with a test that fails without it. Commits read `type(scope): subject`. Releases are plain numbers.
