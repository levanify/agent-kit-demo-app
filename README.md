# Agent Kit Demo

An AI workspace that you run yourself: a chat with Claude, GPT or Gemini, and the products it works in. It combines several open-source SDKs, and each can be plugged in, taken out, or used alone.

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

You need Node 24.15 or later, pnpm 10, Git, tar and Docker, with about 8 GB of free memory. No AI key is needed, except for the chat and the last step.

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

Set `DEMO_PRODUCTS=tables` to exercise a single product. A comma-separated list such as `tables,kanban,brain` starts a selected set. The default uses the public products. For all products including private CRM, export `DEMO_PRODUCTS=all` before both setup and startup with an account authorized to clone CRM. The CRM submodule is skipped during normal public setup.

The tour and managed Harness chat both connect through Agent Kit MCP. Use the same organization in Access and the demo. The local gateway runs on port 5222 by default. Authorize Kit once per client and organization. Memory is optional. The Sites step stops at preview. After an interrupted write, review the product history if the outcome is unknown.

## SDK versions

This checkout uses pinned commits for the gateway and SDKs. [Release list and upgrade notes](https://levanify.github.io/agent-kit-docs/project/releases). The submodules and the standalone installer pin the same commits. Run `pnpm check:releases` with the GitHub CLI to check for newer published tags, including prereleases.

Office includes a Rust engine for workbooks with at least 1,000 formulas. Setup verifies the official server archive and extracts only the engine. A Rust toolchain is unnecessary. Export files from older published Office betas before using a fresh database. File export does not preserve history or sharing.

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
| CRM (restricted) | Creates a company and deal in an explicitly bound workspace |
| [Harness](https://github.com/levanify/agent-harness-sdk) | Runs the chat, with Claude, GPT or Gemini |

## What we learned

[Known issues and ideas](https://levanify.github.io/agent-kit-docs/project/issues-and-ideas) lists what got in the way while putting the SDKs together, what would make it smoother, and what to do first.

## Work on it

| | |
| --- | --- |
| `pnpm dev` | The same, and the page follows your changes |
| `pnpm run typecheck`, `pnpm test` | Types and unit tests |
| `pnpm test:integration` | Starts a second, empty copy on other ports, and tests it with two people and a scripted model. Set `DOC_PARSER_URL` and `DOC_PARSER_KEY` to one that runs |
| `pnpm docs:tools` | Reads the list of agent tools again from the running demo, into `../agent-kit-docs` |
| `pnpm run reset` | Deletes all data of the demo |

The SDKs are submodules in `sdks/`, each at one commit. `kit/` is the setup program, and [SETUP.md](SETUP.md) the guide that agents follow with it. `server/` has the demo, `web/` is its page. The documentation is in [agent-kit-docs](https://github.com/levanify/agent-kit-docs).

This is a demo for your own computer. It keeps its secrets in `data/`, and prints an owner key.
