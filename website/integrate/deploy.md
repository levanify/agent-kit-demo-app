# Put it on a server

::: warning Early software
Most of these SDKs are at version 0.1 to 0.5 and have not had production use. Have a person review the security before strangers use them, and restore a backup once before you rely on it.
:::

## The plan

1. A domain, with one name below it for each product: `access.example.com`, `tables.example.com`, and so on.
2. A second domain for Sites, such as `example-sites.com`. Sites are pages that agents write. On a separate domain they cannot act as your products.
3. A proxy with certificates in front, such as Caddy.
4. Each product in its container, on `127.0.0.1` only.

## Access first

```sh
# agent-access-sdk/.env
NODE_ENV=production
APP_ORIGIN=https://access.example.com
MASTER_KEY=…      # openssl rand -base64 32. Keep a copy somewhere else
OWNER_KEY=…       # openssl rand -hex 24
TRUST_PROXY=1     # only behind a proxy that sets X-Forwarded-For
```

```sh
docker compose up --detach
```

Add Google or your company accounts: [settings of Access](/sdks/access#settings).

## Then each product

[The setup program](/start/set-up) connects all of them at once and writes a file with settings for each:

```sh
pnpm run kit ../agent-kit --organization "Acme Bikes" --products tables,brain \
  --access https://access.example.com \
  --addresses tables=https://tables.example.com,brain=https://brain.example.com
```

It asks for the owner key, and starts nothing. The file for Tables has these four settings:

```sh
ORIGIN=https://tables.example.com
AGENT_ACCESS_URL=https://access.example.com
AGENT_ACCESS_ID=project_…
AGENT_ACCESS_SECRET=secret_…
```

The first one has [another name in each product](/reference/settings#its-own-address).

## A proxy

A `Caddyfile`:

```txt
access.example.com     { reverse_proxy localhost:8788 }
tables.example.com     { reverse_proxy localhost:4500 }
whiteboard.example.com { reverse_proxy localhost:4400 }
office.example.com     { reverse_proxy localhost:4100 }
brain.example.com      { reverse_proxy localhost:4747 }
memory.example.com     { reverse_proxy localhost:7490 }
```

Sites needs a certificate for all names below its second domain. Its [guide](https://github.com/levanify/agent-sites-sdk/blob/main/docs/self-hosting.md) has the lines.

## What each one needs

| | Data | More than one server | Memory |
| --- | --- | --- | --- |
| Access | SQLite, or Postgres | yes, with Postgres | little |
| Tables | SQLite | no | grows with open bases |
| Whiteboard | SQLite | no | grows with open boards |
| Office | Postgres 16 | not described | 4 GB, and 2 GB for each of two helpers |
| Sites | SQLite or Postgres; disk, S3 or Azure | yes, with Postgres and S3 or Azure | little |
| Brain | built in, or Postgres with `vector` | yes, with Postgres | |
| Memory | built in, or Postgres 16 with `vector` | yes, with Postgres | |
| Harness | SQLite | no | each running conversation is a program |
| Doc Parser | nothing kept | add workers | about 8 GB, 6 GB at most for each worker |

## Checklist

- [ ] Every address is `https`, and each product's own address is set to exactly what people type
- [ ] No product port is open to the network, only the proxy
- [ ] Doc Parser is not on the internet at all. It has one key for everybody
- [ ] `MASTER_KEY`, `HARNESS_MASTER_KEY` and the project secrets are kept somewhere safe
- [ ] Backups run, and you restored one
- [ ] You signed in as a second person, shared something, and took it back
- [ ] You removed somebody in Access, and a minute later they were out
