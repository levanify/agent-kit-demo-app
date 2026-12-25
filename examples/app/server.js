/** A whole app: people sign in, and a button makes a table in Agent Tables for them. */
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { readPeople } from "@agent-access/client";
import { NotAllowed, productsFor } from "./products.js";

const origin = process.env.ORIGIN ?? "http://localhost:3000";
const people = readPeople(process.env, {
  project: "shop",
  origin,
  // Where agents would reach this app. They cannot, so nothing has to answer there.
  resource: `${origin}/mcp`,
  scopes: ["read", "write"],
});
const orders = [{ item: "Bell", count: 3 }];

const html = (body, status = 200) =>
  new Response(`<!doctype html><title>Shop</title>${body}`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
const goTo = (address) => new Response(null, { status: 303, headers: { location: address } });
const escape = (text) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

async function handle(request) {
  const answer = await people.handle(request); // /access/signin, /access/callback, /access/signout
  if (answer) return answer;
  const who = await people.who(request);
  const { pathname } = new URL(request.url);

  // Everybody may see this page. Signing out leads here, so it must not send them to sign in again.
  if (pathname === "/")
    return html(
      who
        ? `<p>Hello ${escape(who.person.name)}</p>
           <form method="post" action="/table"><button>Make a table of the orders</button></form>
           <form method="post" action="/access/signout"><button>Sign out</button></form>`
        : '<a href="/access/signin">Sign in</a>',
    );
  if (!who) return people.ask(request); // To sign in, and back to this page.

  if (pathname === "/table" && request.method === "POST") {
    // Another site can send a form here too.
    if (request.headers.get("origin") !== origin) return html("Use the button in Shop.", 403);
    try {
      return goTo(await makeTable(productsFor(people, who.person.id)));
    } catch (error) {
      if (error instanceof NotAllowed) return goTo(people.passes.page(error.resource, `${origin}/`));
      throw error;
    }
  }
  return html("There is nothing here.", 404);
}

async function makeTable(products) {
  const { base, revision, address } = await products.http("tables", "/bases", { title: "Orders" });
  await products.http("tables", `/bases/${base}/edits`, {
    revision,
    says: "Add the orders",
    edits: [
      {
        ...{ edit: "addTable", name: "Orders" },
        fields: [
          { name: "Item", kind: "text" },
          { name: "Count", kind: "number" },
        ],
      },
      {
        ...{ edit: "addRecords", table: "Orders" },
        records: orders.map(({ item, count }) => ({ values: { Item: item, Count: count } })),
      },
    ],
  });
  return address;
}

// The client speaks `Request` and `Response`, as Hono, Next.js and Workers do. Node's own server and Express do not.
createServer(async (req, res) => {
  try {
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const request = new Request(new URL(req.url, origin), {
      method: req.method,
      headers: Object.entries(req.headers).map(([name, value]) => [name, String(value)]),
      ...(hasBody && { body: Readable.toWeb(req), duplex: "half" }),
    });
    const response = await handle(request);
    res.statusCode = response.status;
    res.setHeaders(response.headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.writeHead(500).end("Something went wrong. Try again.");
  }
}).listen(new URL(origin).port || 3000);
