# 3. Add a chat

Harness runs Claude, GPT and Gemini, each in its own lab's program, and gives your app one conversation with one stream of events. When a person has allowed your app to use Tables, the models can use it too. You write no code for that.

You can run Harness as a server of its own, or inside your Node server as the demo does.

## Inside your own server

```ts
import { readPeople } from "@agent-access/client";
import { createHarnessServer, projectOf } from "@levanify/harness-server";

const origin = "http://localhost:3000";
const people = readPeople(process.env, projectOf(origin));

const harness = await createHarnessServer({
  people,
  origin,
  masterKey: process.env.HARNESS_MASTER_KEY!, // openssl rand -hex 32. It encrypts keys that people store.
  dataDir: "./data/harness",
  sharedKeys: [{ type: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY! }],
  trustedHosts: ["localhost:4500", "localhost:4100"], // Products on this computer or a private network.
});

// Every request that is not for your own pages goes on to it: /v1 and /access.
const response = await harness.app.fetch(request);
```

In Access, the MCP address of this project ends in **`/v1`**, not `/mcp`.

::: warning Name your products in `trustedHosts`
Harness does not call addresses on your own computer or a private network unless you name them, as `host:port`. That is a protection. Without it, the models do not see your products.
:::

## The page

```tsx
import { createHarnessClient } from "@levanify/harness-client";
import { useConversation } from "@levanify/harness-client/react";

const client = createHarnessClient({ baseUrl: location.origin });

function Chat({ id }: { id: string }) {
  const { view, running, send, answer, interrupt } = useConversation(client, id);
  return view.turns.map((turn) => /* turn.items, turn.requests, turn.result */ null);
}

const { models } = await client.models();
const { id } = await client.createConversation({ instructions: "You help a small bike company." });
await client.send(id, { model: models[0].id, text: "Which tasks are late?" });
```

- `turn.items` has what was said and which tools were used.
- `turn.requests` waits for a person: an approval, or a question. Reply with `answer(request.id, { type: "approval", decision: "allow" })`. The other decisions are `allow_always` and `deny`.
- `turn.result` is there when the turn has ended: `completed`, `failed` with a message, or `interrupted`.

The stream goes on where it was after a reload or a lost connection. [`web/Chat.tsx`](https://github.com/levanify/agent-kit-demo-app/blob/main/web/Chat.tsx) is a whole chat in about 250 lines.

## Tell the model what the person sees

```ts
await client.send(id, { model, text, context: "The user is looking at the base Fjord launch." });
```

`context` is for the model only. It never looks like something that the person said.

## Give it a memory and a brain

Both are products like the others. Once allowed, the model gets their tools: `recall` and `remember` from Memory, `search` and `feed` from Brain. Tell it in the instructions when to use which, as the demo does:

```txt
- brain: what the company knows. Look here before you answer questions about the company, and name the source.
- memory: what you know about this user.
```

## Before others use it

- Use API keys. The labs do not allow personal logins behind a product for others.
- `HARNESS_PRICES`, or `prices` in code, takes credits from an organization for your shared keys.
- Read [what is tested and what is not](/sdks/harness#limits).

Next: [show products in your app](./embed).
