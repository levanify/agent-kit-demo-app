# 2. Work in products from your app

Your app can create a base, write a spreadsheet or ask the brain for the person who is signed in. It needs three things: to be a project in Access, the person's yes, and a pass for each request.

Do [step 1](./sign-in) first.

## Install the client

If your agent followed [the guide](/start/set-up), this is done.

`@agent-access/client` is not on npm yet. Pack it once, and commit the file to your repository:

```sh
cd agent-access-sdk
pnpm --filter @agent-access/client pack --pack-destination dist
cd ../your-app
mkdir -p vendor && cp ../agent-access-sdk/dist/agent-access-client-*.tgz vendor/
pnpm add ./vendor/agent-access-client-*.tgz
```

It has no dependencies and works in Node, Workers and browsers.

## Connect your app to Access

If your agent or `pnpm run kit` [set it up](/start/set-up) with your app, this is done. Otherwise connect it like any product, in the folder of Access:

```sh
pnpm agent-access connect --server http://localhost:8788 \
  --name "My app" --url http://localhost:3000 --agents none --out ../your-app/.env
```

`--agents none` is for an app that agents do not reach. Otherwise give its MCP address.

## Sign people in

```ts
import { readPeople } from "@agent-access/client";

// One for the whole process.
const people = readPeople(process.env, {
  project: "my-app", // Part of the names of cookies.
  origin: "http://localhost:3000",
  resource: "http://localhost:3000/mcp", // Where agents reach your app. Any address if they cannot.
  scopes: ["read", "write"],
});

export async function handle(request: Request): Promise<Response> {
  const answer = await people.handle(request); // /access/signin, /access/callback, /access/signout
  if (answer) return answer;
  const who = await people.who(request);
  if (!who) return people.ask(request); // Sends them to sign in, and back to this page.
  return new Response(`Hello ${who.person.name}`);
}
```

Ask `people.who` on every request and do not keep the answer. It is remembered for a minute, and that is how fast a removal reaches you.

The client speaks `Request` and `Response`, as Hono, Next.js and Workers do. For Node's own server and Express, the end of [this example](https://github.com/levanify/agent-kit-demo-app/blob/main/examples/app/server.js) has the few lines between them.

**Signing out** is a form that posts to `/access/signout` from your own page. It ends the session in your app only, and leads to `/`. Let `/` be a page that people can see without signing in. Otherwise they are sent to Access, which still knows them, and are signed in again at once.

## Ask for permission

Nobody has allowed your app to work in Tables yet. See what is allowed, and link to the page where the person can say yes:

```ts
const products = await people.passes?.reachable(who.person.id);
// [{ name: "Tables", resource: "http://localhost:4500/mcp", allowed: null }, …]

const link = people.passes?.page("http://localhost:4500/mcp", "http://localhost:3000/");
```

Show the link as "Allow Tables". Access asks the person which organization it is for and what your app may do, then sends them back. They can take it back at any time under **Your agents**.

## Make the call

This helper asks for a pass, sends the request, and says clearly what went wrong. It finds the address of each product by itself. Copy it into your app:

<<< ../../examples/app/products.js

The pass lasts ten minutes. Ask for one before each request and do not store it. The client reuses one that is still good.

## Three real calls

Here `products` is `productsFor(people, who.person.id)` from above.

**Make a base in Tables.** Everything in one batch happens, or nothing does.

```ts
const { base, revision, address } = await products.http("tables", "/bases", { title: "Hiring" });
await products.http("tables", `/bases/${base}/edits`, {
  revision,
  says: "Set up applicants",
  edits: [
    { edit: "addTable", name: "Applicants", fields: [
      { name: "Name", kind: "text" },
      { name: "Stage", kind: "choice", options: ["New", "Interview", "Offer"] },
    ] },
    { edit: "addRecords", table: "Applicants", records: [{ values: { Name: "Ada", Stage: "New" } }] },
  ],
});
```

**Ask Brain.**

```ts
const { brains } = await products.http("brain", "/brains");
const { passages } = await products.http("brain", `/brains/${brains[0].id}/search`, {
  query: "How long is the quote valid?",
});
```

**Publish a site.** Sites has no `/v1`, so this goes over MCP.

```ts
const site = await products.tool("sites", "create_site", {
  name: "Launch",
  files: [{ path: "index.html", content: "<!doctype html><title>Launch</title><h1>Soon</h1>" }],
});
const live = await products.tool("sites", "publish_site", { site: site.slug });
```

For a whole small app, read [`examples/app/server.js`](https://github.com/levanify/agent-kit-demo-app/blob/main/examples/app/server.js). For a longer example of each product, read [`server/story.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/story.ts).

## Good to know

- **Check who sends a form.** A button of yours that works in a product must refuse a request whose `Origin` is not your app. Other sites can send forms too.
- **An agent cannot do everything a person can.** It cannot share or delete for good, and it cannot make a brain. Let the person do that in the product.
- **What an app makes belongs to the person it acts for.** They find it in the product at once.
- **Send `revision` with a change.** If somebody changed the same thing since you read it, the change is refused. Read again and decide again.
- **Try again safely.** Send your own `changeId` with a change. If the answer got lost, send the same request with the same `changeId`, and it is done only once.

Next: [add a chat](./chat).
