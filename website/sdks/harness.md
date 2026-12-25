# Harness

Claude, GPT and Gemini in one conversation on your server, each in its own lab's program. Your app sees one conversation, one stream of events and one way to ask for approval.

[Source](https://github.com/levanify/agent-harness-sdk) · Node 22.18 · server on port 4700, example chat on 4710

**Use it when** you want a chat or an agent in your app, and do not want to write the agent loop or bind yourself to one lab.

## Start it

```sh
git clone https://github.com/levanify/agent-harness-sdk.git
cd agent-harness-sdk
pnpm install && pnpm install-antigravity
cp .env.example .env
```

Put a secret in `.env` as `HARNESS_MASTER_KEY`. `openssl rand -hex 32` makes one. Then, in two terminals:

```sh
pnpm start
pnpm chat
```

Open [localhost:4710](http://localhost:4710), sign in with the owner key that the server printed, choose **Keys and connections**, and add a key for Anthropic, OpenAI, Gemini or Amazon Bedrock.

::: tip Your own logins
If you are the only user, `HARNESS_LOGIN=true` uses the logins of Claude Code, Codex and Antigravity on this computer. The labs do not allow that behind a product for others.
:::

## What runs where

| You choose | It runs in |
| --- | --- |
| A Claude model | Claude Agent SDK |
| A GPT model | Codex |
| A Gemini model | Antigravity |

When you switch, the next program is told what it has not seen yet. Your documents, tables and memory stay the same, because all three use the same MCP servers.

## Use it in your app

```tsx
import { createHarnessClient } from "@levanify/harness-client";
import { useConversation } from "@levanify/harness-client/react";

const client = createHarnessClient({ baseUrl: "https://harness.example.com" });
const { id } = await client.createConversation({ instructions: "You help with travel plans." });

function Chat() {
  const { view, running, send, answer, interrupt } = useConversation(client, id);
  // view.turns: what was said, the tools used, and what waits for the person
}
```

The guide [Add a chat](/integrate/chat) has the server side and everything the page needs.

### The client

| Call | |
| --- | --- |
| `me()`, `models()` | Who is signed in, and which models they can use |
| `createConversation(settings)` | `instructions`, `title`, `approval`, `connections`, `tools` |
| `conversations(after?)`, `conversation(id)` | The person's own, 200 at a time |
| `updateConversation`, `deleteConversation` | |
| `send(id, { model, text, images?, context?, effort? })` | Starts a turn |
| `events(id, { after?, signal? })` | The stream. It connects again by itself, without gaps |
| `answer(id, requestId, answer)` | An approval, or answers to questions |
| `interrupt(id)` | Stops the turn |
| `keys()`, `putKey`, `removeKey` | The person's own model keys |
| `connections()`, `putConnection(name, { url, headers })`, `removeConnection` | Other MCP servers |
| `products(returnTo)` | Products of the same Access, with a page to allow each |

### Another MCP server

```ts
await client.putConnection("tickets", {
  url: "https://tickets.example.com/mcp",
  headers: { Authorization: `Bearer ${key}` },
});
```

`trusted: true` runs its tools without asking. Servers on a private network must be in `HARNESS_TRUSTED_HOSTS`.

## Shell and files

At first a model gets your MCP servers and can ask questions, and nothing else. For a shell and files, build the sandbox with `pnpm build-sandbox`, set `HARNESS_SANDBOX=docker`, and create the conversation with `tools: "workspace"`. Each running conversation then has a container of its own, without a network.

## Settings

| Setting | |
| --- | --- |
| `HARNESS_MASTER_KEY` | Needed. Encrypts the keys that people store |
| `ORIGIN` | The address that people open |
| `HOST`, `PORT` | `127.0.0.1` and 4700 |
| `HARNESS_DATA_DIR` | `.data` |
| `HARNESS_ORIGINS` | Other websites that may call it from a browser |
| `HARNESS_TRUSTED_HOSTS` | MCP servers on this computer or a private network, as `host:port` |
| `HARNESS_SHARED_ANTHROPIC_KEY`, `…_OPENAI_KEY`, `…_GEMINI_KEY`, `…_BEDROCK_KEY` | Keys for people who have none. You pay |
| `HARNESS_PRICES` | What those cost, in credits of Access |
| `HARNESS_SANDBOX` | `none` or `docker` |
| `HARNESS_LOGIN` | Use the logins of this computer. For you alone |

And one kind of [sign-in](/reference/settings#who-comes-in).

## Limits

- One server with SQLite. More than one has not been tried.
- Real Claude and Gemini models were tried with logins. Codex ran against a scripted model. Try one real turn with tools on each key before you ship.
- macOS and Linux. Not Windows.
- A conversation belongs to one person and cannot be shared.
- Read what the labs allow [before you offer it to others](https://github.com/levanify/agent-harness-sdk#before-you-offer-this-to-others).
