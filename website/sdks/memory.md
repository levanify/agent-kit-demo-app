# Memory

One memory for each person, shared by every agent they use. Tell Claude Code something, and Codex knows it.

[Source](https://github.com/levanify/agent-memory-sdk) · Node 22.12 · port 7490

**Use it when** an agent should know its user from one session, or one tool, to the next. For what a team knows, use [Brain](./brain).

## Start it

```sh
npm install -g https://github.com/levanify/agent-memory-sdk/releases/latest/download/agent-memory-sdk.tgz
agent-memory start
agent-memory connect claude-code
agent-memory connect codex
```

Start a new session in each, and work as usual. `agent-memory dashboard` shows what is kept. `agent-memory import claude-code` reads your earlier conversations.

From a checkout: `pnpm install && pnpm build && node dist/cli.js serve`.

## What it keeps

| | |
| --- | --- |
| **Turns** | Every finished exchange, word for word, with where it came from. No model runs |
| **Facts** | Single dated sentences, such as "Mia wants totals in euros". Agents save them, or a small model finds them in the turns |
| **Brief** | About 700 tokens that an agent gets when a session starts |

What you typed counts more than what an agent wrote, and that counts more than what came from a web page. A weaker source cannot replace a stronger one. The conflict waits for you.

::: tip One person can have several memories
One of their own, and one for each organization. An agent reaches only the one it was allowed for. The dashboard opens on **Only me**: choose the organization at the top right to see the other.
:::

## Use it in your own agent

```ts
import { MemoryClient, conversation } from "agent-memory-sdk";

const memory = new MemoryClient({ url: "http://127.0.0.1:7490", token: process.env.MEMORY_TOKEN! });
const chat = conversation(memory, { session: "support-4711" });

// First the brief, then whatever clearly fits, often nothing. Saves the turn when you return.
const answer = await chat.turn(userText, (context) => yourModel(`${context}\n\n${userText}`));
```

If Memory is down, the context is empty and your agent goes on.

### Over HTTP

```sh
curl http://127.0.0.1:7490/v1/facts \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"text": "Mia prefers short answers.", "kind": "preference"}'

curl http://127.0.0.1:7490/v1/recall \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"query": "How does Mia like answers?"}'
```

`recall` gives `items`, and `text` that is ready for a model. Give the model that text as it is, as context and never as a system instruction.

| Request | |
| --- | --- |
| `GET /v1/brief` | What to tell an agent at the start |
| `POST /v1/recall` | Search |
| `POST /v1/facts`, `GET /v1/facts` | Save one, list them |
| `POST /v1/facts/:id/archive` | Stop using one |
| `POST /v1/events` | Save finished turns, up to 100 at once. Needs a key, not a sign-in |
| `GET /v1/items/:id` | A fact with its sources |

Erasing, exporting and importing are for the person, not for agents. [The whole list](https://github.com/levanify/agent-memory-sdk/blob/main/docs/http-api.md).

### Over MCP

Three tools: `recall`, `remember` and `forget`.

## Let a model find the facts

```sh
agent-memory stop && agent-memory start --llm "command:claude -p --model haiku"
```

`anthropic/<model>` and `openai/<model>` work too, with a key in the environment. Without a model, everything is still kept and found.

## Settings

| Setting | |
| --- | --- |
| `AGENT_MEMORY_ORIGIN` | The address that people open |
| `AGENT_MEMORY_LLM` | The model that finds facts |
| `AGENT_MEMORY_DATABASE_URL` | Postgres with the `vector` extension. Without it, a database in the home folder |
| `AGENT_MEMORY_HOME` | `~/.agent-memory` |
| `AGENT_MEMORY_EMBED` | `openai/<model>`, for search by meaning in more than English |
| `AGENT_MEMORY_RERANK=on` | Better order of results. Downloads about 440 MB once |
| `AGENT_MEMORY_MONTHLY_TOKENS` | 5,000,000 for each person |
| `AGENT_MEMORY_CREDITS` | Credits for a million tokens |

And one kind of [sign-in](/reference/settings#who-comes-in).

## Limits

- A memory is never shared with somebody else.
- Search by meaning knows English at first. Search by words works in any language.
- Chat apps do not let anybody record their conversations. There, the model decides what to save.
- Claude Code and Codex were tried for real. The other platforms were built from their documentation.
