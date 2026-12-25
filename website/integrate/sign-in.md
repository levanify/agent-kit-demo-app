# 1. One sign-in for all

Agent Access signs people in to every product and to your app. Each of them has to be known there, and gets three settings.

::: tip Let your agent do it
[One prompt](/start/set-up) does all of this page for you, and connects your app too. Read on to know what happens, or to do it yourself.
:::

## Start Access

```sh
git clone https://github.com/levanify/agent-access-sdk.git
cd agent-access-sdk
pnpm install
pnpm dev
```

Open the address that it prints, [localhost:8788](http://localhost:8788). Choose **I run this server**, paste the owner key, and give your name and email address. You are now the operator.

## Connect a product

In a second terminal, in the same folder:

```sh
pnpm agent-access connect
```

It asks for the owner key and which product it is, and knows the usual addresses of the seven products that people sign in to. Give the same as options to be asked nothing:

```sh
pnpm agent-access connect --server http://localhost:8788 \
  --name Tables --url http://localhost:4500 --out ../agent-tables-sdk/tables.env
```

`--out` puts the three settings in a file. **The secret is given only once.** If it is lost, `pnpm agent-access new-secret` makes another, and the old one stops working.

| | |
| --- | --- |
| `pnpm agent-access list` | What is connected |
| `pnpm agent-access update` | Change an address, or what agents may do |
| `pnpm agent-access disconnect` | Nobody can sign in there any more |

For an Access on a server, give its address with `--server`. For scripts, put the owner key in `AGENT_ACCESS_OWNER_KEY`.

## Give the product its settings

```sh
AGENT_ACCESS_URL=http://localhost:8788
AGENT_ACCESS_ID=project_…
AGENT_ACCESS_SECRET=secret_…
```

Start the product with these in its environment, and open it. You go to Access and come back signed in.

## The values for each product

The sign-in address is always the address with `/access/callback`.

| Product | Address on your computer | MCP address ends in | Agents may | Its own setting for its address |
| --- | --- | --- | --- | --- |
| Tables | `http://localhost:4500` | `/mcp` | read, write | `ORIGIN` |
| Whiteboard | `http://localhost:4400` | `/mcp` | read, write | `ORIGIN` |
| Office | `http://localhost:4100` | `/mcp` | read, write | `OFFICE_ADDRESS` |
| Sites | `http://localhost:8787` | `/mcp` | read, write, **publish** | `APP_ORIGIN` |
| Brain | `http://127.0.0.1:4747` | `/mcp` | read, write | `AGENT_BRAIN_ORIGIN` |
| Memory | `http://127.0.0.1:7490` | `/mcp` | read, write | `AGENT_MEMORY_ORIGIN` |
| Harness, or your own app with it | `http://localhost:4710` | **`/v1`** | read, write | `ORIGIN` |

::: warning Three things that go wrong here
- **Sites needs `publish` too.** It is there when you choose Sites from the list. With options, add `--scopes read,write,publish`.
- **`localhost` and `127.0.0.1` are different addresses** to a browser. Use one of them everywhere. The setup program uses `localhost` for all, also for Brain and Memory. The table has what they use when you start them by hand.
- **Set only one kind of sign-in.** A product with both `AGENT_ACCESS_…` and `OWNER_KEY` does not start.
:::

## Bring people in

1. In Access, make an organization.
2. Invite people by email address. Without a mail server, Access shows a link that you pass on.
3. They sign in to any product with that account.

Being in the same organization does not open anything by itself. People share a base, file, board, site or brain from its own **Share** button.

## Test it

- Open two products. The second one must let you in when you press **Sign in**, without a password.
- Share something with a second person, and open it as them.
- Remove that person in Access. Within about a minute they must be out everywhere.

Next: [work in products from your app](./your-app).
