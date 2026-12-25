# Connect Claude Code and others

Any agent that speaks MCP can use any product. It works beside your app, with the same data.

## Claude Code

```sh
claude mcp add --transport http agent-tables http://localhost:4500/mcp
```

Start Claude Code, type `/mcp`, choose `agent-tables` and sign in. A page asks what it may do and for which organization. Then ask for something: "Make a base for our job applicants, with a kanban by stage."

| Product | Address |
| --- | --- |
| Tables | `http://localhost:4500/mcp` |
| Whiteboard | `http://localhost:4400/mcp` |
| Office | `http://localhost:4100/mcp` |
| Sites | `http://localhost:8787/mcp` |
| Brain | `http://127.0.0.1:4747/mcp` |
| Memory | `http://127.0.0.1:7490/mcp` |

If the setup program started them, use `localhost` for Brain and Memory too.

In the demo the ports are 5201 to 5206. See [the list](/reference/settings#ports).

## Codex

```sh
codex mcp add agent-tables --url http://localhost:4500/mcp
```

## Memory does more with its own command

It also adds hooks, so that every turn is saved without the agent having to think of it:

```sh
agent-memory connect claude-code
agent-memory connect codex
agent-memory connect claude-code --dry-run   # shows what it would change
```

## Without a browser

A script or a server cannot open a sign-in page. Give it a key:

- **With Access:** open **Your agents**, then **Create a key**. Choose one product, an organization, and what it may do.
- **With an owner key:** each product shows its own key for agents, on the page about agents or connections.

```sh
claude mcp add --transport http agent-tables http://localhost:4500/mcp \
  --header "Authorization: Bearer $AGENT_KEY"
```

Keep keys out of code and chats.

## Chat apps on the web

The web and phone apps of Claude and ChatGPT call from the vendor's cloud. They reach only a server with a public `https` address, not `localhost`. See [Put it on a server](./deploy).
