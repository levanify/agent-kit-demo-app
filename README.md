# Agent Kit Demo

An AI workspace that you run yourself: a chat with Claude, GPT or Gemini, and the products it works in. It combines open-source SDKs, and each can be plugged in, taken out, or used alone.

[![Can we ship tomorrow? Watch the 56-second Agent Kit demo](https://raw.githubusercontent.com/levanify/agent-kit-docs/main/public/film-link.jpg)](https://levanify.github.io/agent-kit-docs/#film)

**[Documentation](https://levanify.github.io/agent-kit-docs/)**: getting started, integration step by step, and a page for each SDK.

## Use it for your own app

Give this to Claude Code, Codex, Cursor or another agent that can run commands:

```txt
Set up Agent Kit for me. Read
https://raw.githubusercontent.com/levanify/agent-kit-demo-app/main/SETUP.md
and follow it. Ask me which products I want before you start.
If there is an app in this folder, connect it too,
so that people sign in once for everything.
```

It asks a few questions, starts the products you want and connects your app. [More prompts, and how to do it without an agent](https://levanify.github.io/agent-kit-docs/start/set-up).

## Run the demo

You need Node 26, pnpm (`npm install --global pnpm@10.11.1`), Git, tar and Docker, with about 8 GB of free memory. No AI key is needed, except for the chat and the last step.

```sh
git clone https://github.com/levanify/agent-kit-demo-app.git
cd agent-kit-demo-app
pnpm install
pnpm run setup
pnpm run build
pnpm start
```

Open http://localhost:5200, choose **I run this server**, and paste the owner key from the terminal. Then choose **Take the tour**, and press **Run the analysis**.

For the chat, save a key for Claude, GPT or Gemini under **Your kit**. To pay for everybody, put it in `.env`: `.env.example` shows how.

## Choose the products

Set `DEMO_PRODUCTS=tables,kanban,brain` before both `pnpm run setup` and `pnpm start` to have only those. Without it you have them all.

The tour and the chat reach the products through Agent Kit, on port 5222. Agent Access says who may use which product: an admin of the organization can change that on its page **Products** at any time, and nothing has to be started again. Memory is personal, so each person allows it for themselves. The Sites step stops at a draft. When a step was interrupted and it is not known whether it wrote something, look at the history of the product.

## Versions

[`kit/pins.json`](kit/pins.json) says which release of each SDK is installed, for the demo and for the setup program. `pnpm pins` takes the newest release of each, `pnpm pins kit=v0.1.0` a certain one, and `pnpm pins --check` looks whether the commits are still those of their tags.

To try SDKs that are not released, add `--from <folder>` to `pnpm run setup` or `pnpm run kit`, each time. The folder has checkouts such as `agent-tables-sdk`. What is committed there is copied and built. The checkouts are only read.

**Your data is not copied first with `--from`.** A newer product can change its database so that the release before does not open it any more. Stop, and copy `.agent-kit/` or `data/` yourself, or use another folder.

Office has a part in Rust for large workbooks. Setup takes it from the release of Office and compares its checksum, so you need no Rust.

## Upgrade from 0.2

Your data stays, and the first start of the new version copies it to `backups/` beside it first: in `data/` for the demo, in `.agent-kit/` for a setup. Office's database is in the copy as `office.sql`. A copy that broke off is made again at the next start, and a product of the new version opens its data only after that.

1. Stop the demo or the setup with the version that you have: Ctrl+C, or `--stop`.
2. If you added people to CRM by hand, link them while you still have the old version: [how](https://github.com/levanify/agent-crm-sdk#readme). Whoever is linked keeps their records. The demo has linked its two people already.
3. `git pull`, install Node 26, `pnpm install`, `pnpm run setup` and start again.

What else is different:

- **Products on servers**: upgrade Agent Access to 0.5.1 first, because it repairs a security fault, and take `KIT_POLICY` out of its settings. Then run the setup program again. It writes the settings, without the `*_MCP` that Kit no longer accepts.
- `--add` and the new `--remove` change a setup while it runs.
- `--from` replaces `--sdks` and `DEMO_SDK_DIR`. The SDKs are no submodules any more: `sdks/` is filled by `pnpm run setup`. A change that you made there is kept with `git stash`.
- `pnpm test:integration` is `pnpm test:demo`. `pnpm check:releases` is `pnpm pins`. The list of tools is in the [reference](https://levanify.github.io/agent-kit-docs/reference/sdks/), so `pnpm docs:tools` is gone.

## What each SDK does here

| SDK | In the tour, with one annual report |
| --- | --- |
| [Access](https://github.com/levanify/agent-access-sdk) | One sign-in, and what the app may do for each person |
| [Doc Parser](https://github.com/levanify/agent-doc-parser-sdk) | Reads the PDF, and every file you add to a chat |
| [Brain](https://github.com/levanify/agent-brain-sdk) | Answers from the report for the whole firm, with its source |
| [Tables](https://github.com/levanify/agent-tables-sdk) | Keeps its figures as records, beside the diligence tasks |
| [Office](https://github.com/levanify/agent-office-sdk) | Builds a model with live formulas from those records |
| [Whiteboard](https://github.com/levanify/agent-whiteboard-sdk) | Draws the path to the investment committee |
| [Sites](https://github.com/levanify/agent-sites-sdk) | Prepares a draft and preview for review |
| [Memory](https://github.com/levanify/agent-memory-sdk) | Recalls personal preferences when explicitly authorized |
| [Kanban](https://github.com/levanify/agent-kanban-sdk) | Creates a diligence task with links checked against the viewer's rights |
| [Video](https://github.com/levanify/agent-video-sdk) | Creates and reopens a review project |
| [CRM](https://github.com/levanify/agent-crm-sdk) | Creates a company and a deal |
| [Harness](https://github.com/levanify/agent-harness-sdk) | Runs the chat, with Claude, GPT or Gemini |

## What we learned

[Known issues and ideas](https://levanify.github.io/agent-kit-docs/project/issues-and-ideas) lists what got in the way while putting the SDKs together, what would make it smoother, and what to do first.

## Work on it

| | |
| --- | --- |
| `pnpm dev` | The same, and the page follows your changes |
| `pnpm check` | What has to pass before a change is merged |
| `pnpm test:installed` | Installs Access, Kit and four products in a new folder, and uses them through Kit. `SDKS_FROM=..` takes the checkouts beside this one |
| `pnpm test:demo` | Starts a second, empty copy on other ports, and tests it with two people and a scripted model |
| `pnpm run reset` | Deletes all data of the demo |

[AGENTS.md](AGENTS.md) says where things are. The documentation is in [agent-kit-docs](https://github.com/levanify/agent-kit-docs).

This is a demo for your own computer. It keeps its secrets in `data/`, and prints an owner key.
