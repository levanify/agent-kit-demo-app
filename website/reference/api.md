# API conventions

What is the same everywhere, and where products differ. The page of [each SDK](/sdks/) has its own requests.

## Sending a request

```sh
curl http://localhost:4500/v1/bases -H "Authorization: Bearer $KEY"
```

The key is one of these. All products take all of them:

| | From | Lasts |
| --- | --- | --- |
| A pass | `people.passes.get(person, resource)` in your app | Ten minutes |
| A token | An agent that signed in by itself | It renews itself |
| A key, `aak_…` | **Your agents** in Access | Until somebody removes it |
| An agent key, `me_…` | A product with an owner key | As long as the owner key |

## Where products differ

| | A new item | Its address | A refusal |
| --- | --- | --- | --- |
| Tables | `base` | `address` | `{ refused, message }` |
| Whiteboard | `board` | `address` | `{ refused, message }` |
| Office | `id` | `url` | `{ error: { refused, message } }` |
| Sites | `slug`, `id` | `url`, `draft_url` | an MCP error |
| Brain | `brain.id` | `/#/<id>` | `{ error: { code, message } }` |
| Memory | `fact.id` | | `{ error: { code, message } }` |
| Harness | `id` | | `{ error: { code, message } }` |

Use the short word in code, `refused` or `code`. The message is for people.

## Changing something that others change too

| | Send with a change |
| --- | --- |
| Tables, Whiteboard | `revision` |
| Office | `baseRevision`, `request`, `seen`, `changeId` |
| Sites | `base_version` for files, `rev` for data |
| Brain | a stable `key` for each source |

If somebody changed the same thing since, the product refuses. Read again, then decide again.

## Trying again after a lost answer

Send your own `changeId`, and use the same one when you repeat the request. It is then done once. Tables and Whiteboard take one if you give it. Office always wants one.

## Calling an MCP tool without a library

One request is enough. No session is needed:

```sh
curl http://localhost:4500/mcp -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/call",
       "params": {"name": "list_bases", "arguments": {}}}'
```

The result is in `result.structuredContent`. Some products answer with JSON, and others with one server-sent event, a line that begins with `data: `. Be ready for both.

## Status codes

| | |
| --- | --- |
| 400 | Something in the request is wrong. The message says what |
| 401 | No key, or it is no longer good |
| 403 | This agent may not do that |
| 404 | It is not there, **or not shared with this person** |
| 409 | Somebody changed it first |
| 429 | Too much at once. Wait and try again |
