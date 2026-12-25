# Sites

Small websites that any of your agents can build and change, with an address, a database and versions, on a server you own.

[Source](https://github.com/levanify/agent-sites-sdk) · Node 22.19, Docker or Cloudflare · port 8787

**Use it when** you want a page or a shared list quickly: a trip plan, a sign-up form, a results table. If it needs server code, payments or email, build an app.

## Start it

```sh
git clone https://github.com/levanify/agent-sites-sdk.git
cd agent-sites-sdk
pnpm install
pnpm dev
```

Open [localhost:8787](http://localhost:8787) and sign in with the owner key that it prints. Then connect an agent:

```sh
claude mcp add --transport http agent-sites http://localhost:8787/mcp
```

Ask for something: "Use Agent Sites to make a packing list for our trip that my family can tick off on their phones."

## What a site is

A folder of files, with a `site.json` that says what the server provides:

| In `site.json` | |
| --- | --- |
| `collections` | Documents that the page reads and writes, with rules for who may do what |
| `sources` | Data that the server fetches from an API on a schedule. Its keys stay on the server |
| `hosts` | Other servers that the page may load from, once a person has said yes |

```json
{
  "format": 1,
  "name": "Team notes",
  "collections": {
    "notes": {
      "schema": {
        "type": "object",
        "properties": { "text": { "type": "string", "maxLength": 500 } },
        "required": ["text"],
        "additionalProperties": false
      },
      "access": { "read": "viewer", "create": "viewer", "update": "author", "delete": "author" }
    }
  }
}
```

The rules name `anyone`, `signed-in`, `viewer`, `editor` or `author`. Never let `anyone` read email addresses or phone numbers.

## Data in the page

The page imports a small library from the site itself:

```html
<ul id="list"></ul>
<script type="module">
  import { collection } from "/_sites/client.js";

  const notes = collection("notes");
  const list = document.getElementById("list");
  // Runs now, and again after every change.
  notes.watch({ orderBy: "createdAt" }, ({ documents }) => {
    list.replaceChildren(...documents.map(({ data }) => {
      const item = document.createElement("li");
      item.textContent = data.text; // never innerHTML with stored text
      return item;
    }));
  });
</script>
```

| Call | |
| --- | --- |
| `list(query?)`, `get(id)` | Read |
| `create(data)`, `update(id, fields)`, `replace`, `upsert`, `remove(id)` | Write |
| `watch(query, onPage, onError?)` | Read now and after every change |
| `batch(writes)` | Up to 100 writes, all or none |
| `me()` | `{ signedIn, name, role }` |

## Build one from code

Sites speaks MCP only. This is a plain request to a tool:

```sh
curl http://localhost:8787/mcp -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/call",
       "params": {"name": "list_sites", "arguments": {}}}'
```

The usual order:

1. `create_site` with `name` and `files: [{ path, content }]`. It gives a `slug` and a draft.
2. `edit_files` with `base_version`. Every edit makes a new draft.
3. `write_data` with `writes: [{ op: "create", collection, data }]`.
4. `publish_site`. It says who can open it.

With the [helper from the demo](/integrate/your-app#make-the-call) a call is one line.

## What only people can do

Decide who opens a site, approve outside hosts, and enter secrets. A new site is private.

## Settings

| Setting | |
| --- | --- |
| `APP_ORIGIN` | The address of the console, such as `https://sites.example.com` |
| `SITES_HOST` | The domain below which sites are served, such as `example-sites.com`. Another domain than the first |
| `MASTER_KEY` | `openssl rand -base64 32`. Keep a copy |
| `DATABASE_URL` | Postgres instead of SQLite |
| `BLOBS`, `S3_BUCKET`, … | Files on disk, in S3 or in Azure |
| `TRUST_PROXY=1` | Only behind a proxy |

And one kind of [sign-in](/reference/settings#who-comes-in). [Running your own server](https://github.com/levanify/agent-sites-sdk/blob/main/docs/self-hosting.md) covers Docker, Cloudflare, AWS and Azure.

## Limits

- No code on the server, no emails, no uploads by visitors, no payments.
- 2,000 files and 50 MB for each site. 100,000 documents of up to 256 KB.
- `watch` looks every few seconds. That suits lists, not fast games.
- No domain of its own for a single site yet.
