# Access

One sign-in, one list of people and one admin page for every product. It also decides what each person's agents may do.

[Source](https://github.com/levanify/agent-access-sdk) · Node 22.19 · port 8788

**Use it when** several people use a product, or one person uses several products. Alone with one product, an owner key is enough.

## Start it

```sh
git clone https://github.com/levanify/agent-access-sdk.git
cd agent-access-sdk
pnpm install
pnpm dev
```

It prints [localhost:8788](http://localhost:8788) and an owner key. Choose **I run this server** and paste the key. You are now the **operator**, who connects products and sees all organizations.

Then [connect your products](/integrate/sign-in).

## What it knows

| | |
| --- | --- |
| **Person** | Signs in with Google, a company account (Entra ID, Okta, any OpenID Connect) or a password |
| **Organization** | Has admins, members and groups. Admins invite people and set the rules |
| **Project** | One product, or your app |
| **Agent** | Works for one person, in one project, for one organization, with `read`, `write` or `publish` |
| **Credits** | Belong to an organization. Products take some off for what costs money |

## Use it in your product

```ts
import { readPeople } from "@agent-access/client";

const people = readPeople(process.env, {
  project: "boards",
  origin: "https://boards.example.com",
  resource: "https://boards.example.com/mcp",
  scopes: ["read", "write"],
});
```

| You want to know | Call |
| --- | --- |
| Is this one of the sign-in addresses? | `await people.handle(request)` gives a response, or nothing |
| Who sent this? | `await people.who(request)` gives `{ person, organizations, principals }`, or null |
| Which agent sent this? | `await people.agent(request)` gives the same with `agent` and `scopes`, or a response to send back |
| What may they do with this item? | `await people.roleOf({ organization, shares }, who)` gives a role, or null |
| How do they sign in? | `people.ask(request)` gives a response that sends them there |
| In which other products may I work for them? | `await people.passes?.reachable(personId)` |
| A pass for one of those | `await people.passes?.get(personId, resource)` gives `{ token }`, or null |

### Store who may open what

A **principal** is a text that says who gets in, such as `member:org_1:usr_2`, `organization:org_1` or `everyone`. Keep one table beside your items, and do not look inside the text:

```sql
CREATE TABLE shares (
  board TEXT NOT NULL, principal TEXT NOT NULL, role TEXT NOT NULL,
  PRIMARY KEY (board, principal)
);
```

- **New item:** store `member:<organization>:<person>` as `owner`.
- **List:** select where `principal` is one of `who.principals`.
- **Open:** ask `people.roleOf`. Do not compare by yourself, because it also knows the rules of the organization.

### Add the Share button

```html
<agent-share src="/boards/1/sharing"></agent-share>
```

```ts
import "@agent-access/client/share-element"; // in the page
```

```ts
return answerSharing(people, request, who, { // on the server
  name: board.title,
  url: `https://boards.example.com/b/${id}`,
  organization: board.organization,
  roles: role === "owner" ? ["viewer", "editor", "owner"] : [],
  list: () => shares(id),
  put: (share) => saveShare(id, share),
  remove: (principal) => deleteShare(id, principal),
});
```

### Take credits

Hold them before the work, and settle after it:

```ts
const held = await people.credits?.reserve({
  organization, person: who.person.id, reference, what: "Claude", credits: 20, minutes: 30,
});
// … do the work …
if (held) await people.credits?.settle({ id: held.id, credits: 12.4 });
```

### Test without a server

```ts
import { pretendPeople } from "@agent-access/client/testing";

const people = pretendPeople({ origin, resource, scopes: ["read", "write"] });
const acme = people.organization("Acme");
const mia = people.person("Mia", acme);
await app(new Request(url, { headers: { cookie: mia.cookie } }));
people.leave(mia.id, acme); // Nothing of Acme may open from now on.
```

The [whole guide](https://github.com/levanify/agent-access-sdk/blob/main/docs/connect.md) also covers open connections, mentions and moving from accounts of your own.

## Use the sign-in you have

If a product is part of an app that signs people in already, you do not need Access. Set these two in the product:

```sh
HOST_APP_URL=https://app.example.com/signin   # your page that makes a token
HOST_APP_SECRET=…                             # at least 32 characters. Both know it
```

Your server says who is there:

```ts
import { signHostPerson } from "@agent-access/client";

const token = await signHostPerson(secret, "https://tables.example.com", {
  id: user.id, name: user.name, organizations: [{ id: "acme", name: "Acme" }],
});
// Send the browser to https://tables.example.com/access/enter?token=…&return=/
```

The token is good for an hour at most.

## Settings

| Setting | |
| --- | --- |
| `NODE_ENV=production` | Refuses weak settings, and never prints the owner key |
| `APP_ORIGIN` | Its address, such as `https://access.example.com`. Needed in production |
| `MASTER_KEY` | Protects sign-in keys. `openssl rand -base64 32`. Needed in production |
| `OWNER_KEY` | Whoever has it runs the server. Needed in production |
| `DATABASE_URL` | Postgres. Without it, SQLite in `DATA_DIR` |
| `TRUST_PROXY=1` | Only behind a proxy that sets `X-Forwarded-For` |
| `SIGN_UP` | `invited` (default) or `anyone` |
| `CREDITS` | `off` (default) or `on` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sign in with Google |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Sign in with company accounts |
| `OIDC_ORGANIZATION`, `OIDC_DOMAINS` | Which organization they join, and which email domains count |
| `SMTP_URL`, `MAIL_FROM` | Emails with invitations. Without them, you pass links on |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CREDIT_PACKS` | Let admins buy credits |

More in [Run it](https://github.com/levanify/agent-access-sdk/blob/main/docs/self-hosting.md).

## Limits

- One company sign-in for each server, not for each organization.
- No SCIM and no SAML.
- Projects are connected by hand, on a page. There is no command or API for it.
- The database may still change in ways that need a fresh start.
