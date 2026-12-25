# Set it up with your agent

Give this to Claude Code, Codex, Cursor or another agent that can run commands. Start it in the folder of your app, or in an empty one.

```txt
Set up Agent Kit for me. Read
https://raw.githubusercontent.com/levanify/agent-kit-demo-app/main/SETUP.md
and follow it. Ask me which products I want before you start.
If there is an app in this folder, connect it too,
so that people sign in once for everything.
```

That is all. The agent asks a few questions, starts the products you want, connects your app and tells you where to open everything.

## What it will ask

- Which products you want. [Choose your SDKs](./choose) helps you decide.
- What your company or team is called, and your name and email address.
- Whether to run it on this computer or connect products on your server.

You need Node 22.19 or later, pnpm 10 and Git, on macOS, Linux or WSL. Office and Doc Parser also need Docker.

## What stays with you

- **Signing in.** The agent tells you which file has your owner key. You paste it once, in your browser.
- **Keys for models.** You put them in a file yourself, and never in the chat.
- **What agents may do.** Each person allows an app in each product themselves, and can take it back.

## Other prompts

**Only the demo**, to look around first:

```txt
Clone https://github.com/levanify/agent-kit-demo-app
and start the demo as its README says.
Tell me where to open it and how to sign in.
```

**Add something later:**

```txt
Add Office and Brain to our Agent Kit. The guide is
https://raw.githubusercontent.com/levanify/agent-kit-demo-app/main/SETUP.md
```

**Let your app do more:**

```txt
In our app, add a button that makes a table in Agent Tables
from the current order, for the person who is signed in.
Read website/integrate/your-app.md and website/sdks/tables.md
in https://github.com/levanify/agent-kit-demo-app first.
```

## Without an agent

The same program asks you the questions itself:

```sh
git clone https://github.com/levanify/agent-kit-demo-app.git
cd agent-kit-demo-app
pnpm install
pnpm run kit ../agent-kit
```

Run it again to start everything, or to add products. `pnpm run kit --help` lists what else it can do.

## What it makes

| In the folder | |
| --- | --- |
| `agent-kit.json` | What you chose. It has no secrets, so a teammate who has it gets the same setup |
| `.env` | Your keys for models |
| `.agent-kit/` | Your data, secrets, logs and the products themselves. **Deleting it deletes your work** |
| `settings/` | Only with a server: a file with settings for each product |

Everything but the first is in `.gitignore`.

This is for your own computer. For other people, [put it on a server](/integrate/deploy).
