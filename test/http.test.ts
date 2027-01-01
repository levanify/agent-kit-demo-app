/** What this app answers over HTTP, as the released version does: statuses, headers and bodies. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as begin, createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { nordvik } from "./nordvik.ts";
import { sameAsReleased } from "./released.ts";
import { type Served, serveDemo } from "./served.ts";
import { pretendKit, pretendParser } from "./stand-ins.ts";

const folder = mkdtempSync(join(tmpdir(), "http-"));
let demo: Served;
let kit: Awaited<ReturnType<typeof pretendKit>>;
let closeParser: () => void;
let mia: { id: string; cookie: string };
let ben: typeof mia;
let eve: typeof mia;

before(async () => {
  const pages = join(folder, "dist");
  mkdirSync(join(pages, "assets"), { recursive: true });
  mkdirSync(join(pages, "fonts"));
  for (const [name, text] of [
    ["index.html", "<!doctype html><title>The demo</title>"],
    ["assets/index-abc.js", "console.log(1)"],
    ["assets/index-abc.css", "body{}"],
    ["assets/geist.woff2", "font"],
    ["fonts/index.html", "<p>Fonts</p>"],
    ["icon.svg", "<svg/>"],
    ["with space.txt", "space"],
  ] as const)
    writeFileSync(join(pages, name), text);
  writeFileSync(join(folder, "secret.txt"), "not for others");
  demo = await serveDemo({ data: join(folder, "data"), pages, from: 47_500 });
  kit = await pretendKit(demo.kitPort);
  closeParser = await pretendParser(demo.parserPort, nordvik);
  const { people, organization } = demo;
  mia = people.person("Mia Holm", organization);
  ben = people.person("Ben Aas", organization);
  eve = people.person("Eve", people.organization("Elsewhere"));
  people.letIn(mia.id, demo.kitResource, organization);
});
after(async () => {
  kit?.close();
  closeParser?.();
  await demo?.close();
  rmSync(folder, { recursive: true, force: true });
});

interface Sent {
  who?: { cookie: string } | undefined;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Says how long the body is, and sends only its start. */
  isCut?: boolean;
}
/** The path goes out as it is written here, which `fetch` would tidy up. */
const send = (path: string, { who, method = "GET", headers = {}, body, isCut }: Sent = {}) =>
  new Promise<string>((done, fail) => {
    const asked = begin(
      {
        ...{ host: "127.0.0.1", port: demo.port, path, method, agent: false },
        headers: {
          host: `localhost:${demo.port}`,
          ...(who && { cookie: who.cookie }),
          ...(method !== "GET" && { origin: `http://localhost:${demo.port}` }),
          ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }),
          ...headers,
        },
      },
      (answer) => {
        const parts: Buffer[] = [];
        answer.on("data", (part: Buffer) => parts.push(part));
        answer.once("error", fail);
        answer.once("end", () => {
          const { date: _, connection: __, "keep-alive": ___, ...rest } = answer.headers;
          delete rest["transfer-encoding"];
          const bytes = Buffer.concat(parts);
          if (Number(rest["content-length"]) === bytes.length) rest["content-length"] = "(right)";
          const text = plain(bytes.toString("latin1"));
          const lines = Object.entries(rest)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([name, value]) => `${name}: ${String(value)}`);
          const shown = text.length > 1500 ? `${text.slice(0, 80)}… (${text.length} bytes)` : text;
          done(plain([String(answer.statusCode), ...lines, "", shown].join("\n")));
        });
      },
    );
    asked.once("error", fail);
    // It answers before it has all of a body that is too long.
    if (isCut) asked.write("--b");
    else asked.end(body);
  });
/** Without what is new each time. */
const plain = (text: string) =>
  [
    [mia.id, "(mia)"],
    [ben.id, "(ben)"],
    [eve.id, "(eve)"],
    [demo.organization, "(organization)"],
    [String(demo.port + 10), "(access)"],
    [String(demo.port + 3), "(tables)"],
    [String(demo.port + 6), "(memory)"],
    [String(demo.kitPort), "(kit)"],
    [String(demo.port), "(app)"],
  ]
    .reduce((all, [value, name]) => all.replaceAll(value ?? "", name ?? ""), text)
    .replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "(id)")
    .replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "(time)")
    // Those whose programs are on this computer.
    .replaceAll(/"models":\[.*?\}\]/g, '"models":[(models)]')
    .replaceAll(/last-modified: .+/g, "last-modified: (time)")
    .replaceAll(/org_\d+/g, "(another organization)")
    .replaceAll(/"milliseconds":\d+/g, '"milliseconds":0');
const recorded = async (name: string, asked: readonly (readonly [string, Sent?])[]) => {
  const said: Record<string, string[]> = {};
  for (const [path, sent = {}] of asked) {
    const { who } = sent;
    const from = who === mia ? " as Mia" : who === ben ? " as Ben" : who === eve ? " as Eve" : "";
    const more = sent.headers ? ` ${plain(JSON.stringify(sent.headers))}` : "";
    const shown = String(sent.body ?? "").slice(0, 60);
    const title = `${sent.method ?? "GET"} ${path}${from}${more}${shown && ` ${shown}`}`;
    assert.ok(!(title in said), title);
    said[title] = (await send(path, sent)).split("\n");
  }
  sameAsReleased(name, said);
};
const json = { "content-type": "application/json" };
const evil = { origin: "https://evil.example" };

test("the pages, for who is signed in and who is not", async () => {
  const paths = [
    ...["/", "/index.html", "/assets/index-abc.js", "/assets/index-abc.css"],
    ...["/assets/geist.woff2", "/icon.svg", "/with%20space.txt", "/fonts", "/fonts/", "/assets"],
    ...["/missing", "/assets/missing.js", "/?a=1", "//", "/%2e%2e/secret.txt", "/../secret.txt"],
    ...["/..%2fsecret.txt", "/assets/..%2f..%2f..%2fsecret.txt", "/%zz"],
  ];
  await recorded("http-pages", [
    ...paths.map((path) => [path] as const),
    ...["/", "/index.html", "/missing", "/?a=1"].map((path) => [path, { who: mia }] as const),
    ...["HEAD", "POST", "OPTIONS", "DELETE"].flatMap((method) =>
      ["/", "/icon.svg"].map((path) => [path, { method, who: mia }] as const),
    ),
    ["/icon.svg", { headers: { range: "bytes=0-2" } }],
  ]);
});

test("the API of the page", async () => {
  await recorded("http-api", [
    ...["/api/me", "/api/health", "/api/story", "/api", "/api/", "/api/missing"].flatMap(
      (path) => [[path], [path, { who: mia }]] as const,
    ),
    ["/api/me", { who: ben }],
    ["/api/me", { who: eve }],
    ["/api/me", { who: mia, headers: evil }],
    ["/api/me", { who: mia, method: "HEAD" }],
    ["/api/me", { who: mia, method: "POST" }],
    ["/api/me", { who: mia, method: "OPTIONS" }],
    ["/api/me", { who: mia, method: "DELETE", headers: evil }],
    ["/api/me/", { who: mia }],
    ["/api/me?x=1", { who: mia }],
    ...["/API/me", "//api/me", "/api//me", "/%61pi/me", "/api/%6de", "/x/../api/me"].flatMap(
      (path) => [[path], [path, { who: mia }]] as const,
    ),
  ]);
});

test("the tour and the files", async () => {
  const form = (value: string) => {
    const lines = ["--b", `content-disposition: form-data; name="file"${value}`, "--b--", ""];
    return lines.join("\r\n");
  };
  const multipart = { "content-type": "multipart/form-data; boundary=b" };
  const file = form('; filename="a.pdf"\r\ncontent-type: application/pdf\r\n\r\n%PDF');
  await recorded("http-tour", [
    ["/api/story/doc-parser", { method: "POST" }],
    ["/api/story/doc-parser", { method: "POST", who: mia, headers: evil }],
    ["/api/story/doc-parser", { who: mia }],
    ["/api/story/doc-parser", { method: "POST", who: mia }],
    ["/api/story/tables", { method: "POST", who: mia }],
    ["/api/story/tables", { method: "POST", who: ben }],
    ["/api/story/tables", { method: "POST", who: eve }],
    ["/api/story/access", { method: "POST", who: mia }],
    ["/api/story/crm", { method: "POST", who: mia }],
    ["/api/story/memory", { method: "POST", who: mia }],
    ["/api/story/harness", { method: "POST", who: mia }],
    ["/api/story/paint", { method: "POST", who: mia }],
    ["/api/story/Tables", { method: "POST", who: mia }],
    ["/api/story/%74ables", { method: "POST", who: ben }],
    ["/api/story/tables/", { method: "POST", who: mia }],
    ["/api/story/constructor", { method: "POST", who: mia }],
    ["/api/story/restart", { who: mia }],
    ["/api/story/restart", { method: "POST", who: ben, headers: evil }],
    ["/api/story/restart", { method: "POST", who: ben }],
    ["/api/story", { who: mia, headers: { accept: "text/html" } }],
    ["/api/read", { method: "POST", headers: multipart, body: file }],
    ["/api/read", { method: "POST", who: mia, headers: multipart, body: file }],
    ["/api/read", { method: "POST", who: mia, headers: multipart, body: form("\r\n\r\nno file") }],
    ["/api/read", { method: "POST", who: mia, headers: { ...multipart, ...evil }, body: file }],
    [
      "/api/read",
      {
        ...{ method: "POST", who: mia, isCut: true },
        headers: { ...multipart, "content-length": "25000001" },
      },
    ],
  ]);
});

test("the chat, whose server is a part of this app", async () => {
  await recorded("http-chat", [
    ...["/health", "/healthz", "/Healthz", "/healthz/", "/v1", "/v1/", "/v1/missing"].flatMap(
      (path) => [[path], [path, { who: mia }]] as const,
    ),
    ...["/v1/me", "/v1/products", "/v1/models", "/v1/keys", "/v1/conversations"].flatMap(
      (path) => [[path], [path, { who: mia }]] as const,
    ),
    ...["/V1/me", "/v1//me", "//v1/me", "/%761/me", "/v1/%6de", "/v1/me/"].flatMap(
      (path) => [[path], [path, { who: mia }]] as const,
    ),
    ["/v1/me", { who: mia, method: "HEAD" }],
    ["/v1/me", { who: mia, method: "OPTIONS" }],
    ["/v1/me", { headers: { authorization: "Bearer wrong" } }],
    ["/v1/conversations", { method: "POST", who: mia, headers: json, body: '{"title":"One"}' }],
    ["/v1/conversations", { method: "POST", who: mia, headers: json, body: "{" }],
    ["/v1/conversations", { method: "POST", who: mia, headers: json, body: '{"titel":1}' }],
    [
      "/v1/conversations",
      { method: "POST", who: mia, headers: { ...json, ...evil }, body: '{"title":"Two"}' },
    ],
    ["/v1/conversations/nothing", { who: mia }],
    ["/v1/conversations/nothing/events", { who: mia }],
    ["/v1/keys/anthropic", { method: "DELETE", who: mia }],
    ["/v1/keys", { method: "POST", who: mia, headers: json, body: '{"type":"openai"}' }],
  ]);
});

test("a cookie counts only at the address of this app", async () => {
  const statusOf = async (path: string, sent: Sent) => (await send(path, sent)).slice(0, 3);
  const elsewhere = `evil.example:${demo.port}`;
  // As a program sends it that says of itself what only a browser should.
  const pretends = { ...json, "sec-fetch-site": "same-origin" };
  const body = '{"title":"Not hers"}';
  for (const host of [
    elsewhere,
    `127.0.0.1:${demo.port}`,
    "localhost",
    `localhost:${demo.port + 1}`,
  ]) {
    const headers = { ...pretends, host };
    const asked: [string, Sent][] = [
      ...["/v1/me", "/v1/conversations", "/v1/keys", "/api/me", "/api/story"].map(
        (path): [string, Sent] => [path, { who: mia, headers }],
      ),
      ["/v1/conversations", { method: "POST", who: mia, headers, body }],
      ["/api/story/restart", { method: "POST", who: mia, headers }],
    ];
    for (const [path, sent] of asked)
      assert.equal(await statusOf(path, sent), "401", `${sent.method ?? "GET"} ${path} at ${host}`);
    assert.equal(await statusOf("/health", { who: mia, headers }), "200");
    assert.notEqual(await statusOf("/", { who: mia, headers }), "200");
  }
  assert.doesNotMatch(await send("/v1/conversations", { who: mia }), /Not hers/);
  // Capitals are the same address, and hers still counts there.
  const headers = { host: `LOCALHOST:${demo.port}` };
  assert.equal(await statusOf("/v1/me", { who: mia, headers }), "200");
  assert.equal(await statusOf("/api/me", { who: mia, headers }), "200");
});

test("signing in and out, and what agents are told", async () => {
  await recorded("http-access", [
    ["/access/signin?return=/"],
    ["/access/signout"],
    ["/access/signout", { method: "POST", who: ben }],
    ["/access/callback"],
    ["/access/missing"],
    ["/.well-known/oauth-protected-resource"],
    ["/.well-known/oauth-protected-resource/v1"],
    ["/.well-known/missing"],
  ]);
});

test("what cannot be done now is said, and hurts nobody else", async () => {
  closeParser();
  const refuses = createServer((_, response) => response.writeHead(401).end());
  await once(refuses.listen(demo.parserPort, "127.0.0.1"), "listening");
  closeParser = () => refuses.close();
  const headers = { "content-type": "multipart/form-data; boundary=b" };
  const body = [
    ...["--b", 'content-disposition: form-data; name="file"; filename="a.pdf"', "", "%PDF"],
    ...["--b--", ""],
  ].join("\r\n");
  await recorded("http-broken", [
    ["/api/read", { method: "POST", who: mia, headers, body }],
    ["/api/story/doc-parser", { method: "POST", who: mia }],
    ["/api/health", { who: mia }],
    ["/api/read", { method: "POST", who: mia, headers, body: "nothing" }],
    ["/api/read", { method: "POST", who: mia, body: "{}" }],
    ["/api/read", { method: "POST", who: mia }],
  ]);
});

test("two steps of one person do not run at once, and a tour is not restarted under one", async () => {
  kit.waits = 500;
  const first = send("/api/story/tables", { method: "POST", who: mia });
  await kit.asked();
  const others = await Promise.all([
    send("/api/story/access", { method: "POST", who: mia }),
    send("/api/story/restart", { method: "POST", who: mia }),
  ]);
  await first;
  sameAsReleased(
    "http-busy",
    others.map((one) => one.split("\n")),
  );
});
