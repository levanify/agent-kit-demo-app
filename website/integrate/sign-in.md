# 1. One sign-in for all

Start Access, tell it about each product, and give each product three settings. About five minutes for the first product and one minute for each other.

The demo does all of this by itself. Do it by hand when you build your own setup.

## Start Access

```sh
git clone https://github.com/levanify/agent-access-sdk.git
cd agent-access-sdk
pnpm install
pnpm dev
```

Open the address that it prints, [localhost:8788](http://localhost:8788). Choose **I run this server**, paste the owner key, and give your name and email address. You are now the operator.

## Connect a product

In Access open **Projects** and fill in **Connect a project**. This is Tables on your own computer:

| Field | Value |
| --- | --- |
| Name | Agent Tables |
| Address | `http://localhost:4500` |
| Sign-in address | `http://localhost:4500/access/callback` |
| MCP address | `http://localhost:4500/mcp` |
| Agents may be allowed to | read, write |

Press **Connect**. It shows three settings. **The secret is shown only once**, so copy it now.

## Give the product its settings

```sh
export AGENT_ACCESS_URL=http://localhost:8788
export AGENT_ACCESS_ID=project_…
export AGENT_ACCESS_SECRET=secret_…
pnpm dev
```

Open the product. You go to Access and come back signed in.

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
- **Tick `publish` for Sites.** It is off at first, and without it no agent can publish a site.
- **`localhost` and `127.0.0.1` are different addresses** to a browser. Use the one in the table, everywhere.
- **Set only one kind of sign-in.** A product with both `AGENT_ACCESS_…` and `OWNER_KEY` does not start.
:::

## Bring people in

1. In Access, make an organization.
2. Invite people by email address. Without a mail server, Access shows a link that you pass on.
3. They sign in to any product with that account.

Being in the same organization does not open anything by itself. People share a base, file, board, site or brain from its own **Share** button.

## Test it

- Open two products. The second one must not ask you to sign in again.
- Share something with a second person, and open it as them.
- Remove that person in Access. Within about a minute they must be out everywhere.

Next: [work in products from your app](./your-app).
