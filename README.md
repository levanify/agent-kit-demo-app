# Agent Kit Demo

All nine Agent Kit SDKs in one app, with one sign-in. A supplier's quote arrives as a PDF, and becomes something the company knows, a table, a budget, a drawn plan and a team website. Every step uses what an earlier one made and checks it.

![The demo after its story ran](website/public/story.png)

**[Documentation](https://levanify.github.io/agent-kit-demo-app/)**: getting started, integration step by step, and a page for each SDK.

## Use it for your own app

Give this to Claude Code, Codex, Cursor or another agent that can run commands:

```txt
Set up Agent Kit for me. Read
https://raw.githubusercontent.com/levanify/agent-kit-demo-app/main/SETUP.md
and follow it. Ask me which products I want before you start.
If there is an app in this folder, connect it too,
so that people sign in once for everything.
```

It asks a few questions, starts the products you want and connects your app. [More prompts, and how to do it without an agent](https://levanify.github.io/agent-kit-demo-app/start/set-up).

## Run the demo

You need Node 22.19 or later, pnpm 10 and Docker, with about 8 GB of free memory. No AI key is needed, except for the chat and the last step.

```sh
git clone https://github.com/levanify/agent-kit-demo-app.git
cd agent-kit-demo-app
pnpm install
pnpm run setup
pnpm run build
pnpm start
```

Open http://localhost:5200, choose **I run this server**, and paste the owner key from the terminal. Then press **Run the story**.

For the chat, copy `.env.example` to `.env` and put in a key for Claude, GPT or Gemini.

## What each SDK does here

| SDK | In the story |
| --- | --- |
| [Access](https://github.com/levanify/agent-access-sdk) | One sign-in, and what the app may do for each person |
| [Doc Parser](https://github.com/levanify/agent-doc-parser-sdk) | Reads the PDF, table and all |
| [Brain](https://github.com/levanify/agent-brain-sdk) | Keeps the quote for the whole company to ask about |
| [Tables](https://github.com/levanify/agent-tables-sdk) | Turns its lines into records, beside a launch plan |
| [Office](https://github.com/levanify/agent-office-sdk) | Builds a budget with formulas from those records |
| [Whiteboard](https://github.com/levanify/agent-whiteboard-sdk) | Draws the plan |
| [Sites](https://github.com/levanify/agent-sites-sdk) | Publishes the dates for the team |
| [Memory](https://github.com/levanify/agent-memory-sdk) | Remembers how you like your answers |
| [Harness](https://github.com/levanify/agent-harness-sdk) | Lets Claude, GPT or Gemini use all of it, in the chat |

## What we learned

[Known issues and ideas](docs/INTEGRATION-LOG.md) lists what got in the way while putting the SDKs together, what would make it smoother, and what to do first.

## Work on it

| | |
| --- | --- |
| `pnpm dev` | The same, and the page follows your changes |
| `pnpm run typecheck`, `pnpm test` | Types and unit tests |
| `pnpm test:integration` | Starts a second, empty copy on other ports, and tests it with two people and a scripted model. Set `DOC_PARSER_URL` and `DOC_PARSER_KEY` to one that runs |
| `pnpm run docs` | The documentation, with live changes |
| `pnpm docs:tools` | Reads the list of agent tools again from the running demo |
| `pnpm run reset` | Deletes all data of the demo |

The SDKs are submodules in `sdks/`, each at one commit. `kit/` is the setup program, and [SETUP.md](SETUP.md) the guide that agents follow with it. `server/` has the demo, `web/` is its page, and `website/` the documentation.

This is a demo for your own computer. It keeps its secrets in `data/`, and prints an owner key.
