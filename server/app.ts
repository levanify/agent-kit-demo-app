import { join } from "node:path";
import { type Identity, readPeople } from "@agent-access/client";
import { createHarnessServer, projectOf } from "@levanify/harness-server";
import type { ApiKey } from "@levanify/harness-core";
import { docParser } from "@agent-doc-parser/client";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Prepared } from "./access.ts";
import { docParser as parserSettings } from "./services.ts";
import { accessUrl, appUrl, data, env, kept, products } from "./settings.ts";
import { createStory, isStep, sample } from "./story.ts";
import { reach } from "./reach.ts";

const sharedKeys: ApiKey[] = [
  ...(env.anthropic
    ? [
        {
          type: "anthropic" as const,
          apiKey: env.anthropic,
          ...(env.anthropicUrl && { baseUrl: env.anthropicUrl }),
        },
      ]
    : []),
  ...(env.openai ? [{ type: "openai" as const, apiKey: env.openai }] : []),
  ...(env.gemini ? [{ type: "gemini" as const, apiKey: env.gemini }] : []),
];

export async function createApp(
  prepared: Prepared,
  brain: string | undefined,
  problems: Record<string, string>,
) {
  const settings = prepared.projects.app;
  if (!settings) throw new Error("data/prepared.json is not complete. Run pnpm reset.");
  /** This app is one more project of Agent Access, and the conversations of Harness are what it has. */
  const people = readPeople({ ...settings }, projectOf(appUrl));
  const harness = await createHarnessServer({
    people,
    origin: appUrl,
    masterKey: kept("harness-master-key"),
    dataDir: join(data, "harness"),
    sharedKeys,
    trustedHosts: [
      ...products.map(({ url }) => new URL(url).host),
      ...(env.anthropicUrl ? [new URL(env.anthropicUrl).host] : []),
    ],
  });
  const story = createStory({
    reach: reach(people),
    harness: harness.app,
    organization: prepared.organization,
    brain,
    sharedKeys: sharedKeys.map(({ type }) => type),
  });

  const app = new Hono<{ Variables: { who: Identity } }>();
  app.use(async (c, next) => (await people.handle(c.req.raw)) ?? next());
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: { message: error.message } }, 502);
  });
  app.get("/", async (c, next) => ((await people.who(c.req.raw)) ? next() : people.ask(c.req.raw)));

  app.use("/api/*", async (c, next) => {
    const who = await people.who(c.req.raw);
    if (!who) return c.json({ error: { message: "Sign in first." } }, 401);
    // Another site can make a browser send its cookie, but not name our address.
    if (c.req.method !== "GET" && c.req.header("origin") !== appUrl)
      return c.json({ error: { message: "This request came from another site." } }, 403);
    c.set("who", who);
    return next();
  });
  app.get("/api/me", async (c) => {
    const { person, organizations } = c.var.who;
    const reachable = (await people.passes?.reachable(person.id)) ?? [];
    return c.json({
      person: { id: person.id, name: person.name, email: person.email },
      organizations: organizations.map(({ id, name, role }) => ({ id, name, role })),
      accessUrl,
      sharedKeys: sharedKeys.map(({ type }) => type),
      products: products.map(({ id, name, url }) => {
        const resource = `${url}/mcp`;
        const found = reachable.find((one) => one.resource === resource);
        return {
          ...{ id, name, url },
          allowed: found?.allowed?.scopes ?? null,
          allowPage: people.passes?.page(resource, `${appUrl}/`) ?? null,
        };
      }),
    });
  });
  app.get("/api/health", async (c) => {
    const up = async (url: string) =>
      Boolean(
        await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2_000) }).then(
          ({ status }) => status < 500,
          () => false,
        ),
      );
    const asked = [
      { id: "access", url: `${accessUrl}/readyz` },
      ...products.map(({ id, inside }) => ({ id: id as string, url: `http://127.0.0.1:${inside}/` })),
      { id: "doc-parser", url: `${parserSettings.url}/ready` },
    ];
    return c.json(
      await Promise.all(
        asked.map(async ({ id, url }) => ({
          ...{ id, up: await up(url) },
          problem: problems[id] ?? null,
        })),
      ),
    );
  });
  app.get("/api/sample.pdf", async () => new Response(await sample(), { headers: { "content-type": "application/pdf" } }));
  /** What somebody adds to a message. Nothing of it is kept here: the text goes back to the page. */
  app.post("/api/read", bodyLimit({ maxSize: 25_000_000 }), async (c) => {
    const file = (await c.req.formData()).get("file");
    if (!(file instanceof File)) return c.json({ error: { message: "Choose a file." } }, 400);
    const parser = docParser({ ...parserSettings, timeoutMs: 180_000 });
    const { text } = await parser.parse(file.name, new Uint8Array(await file.arrayBuffer()));
    return c.json({ name: file.name, text });
  });
  app.get("/api/story", (c) => c.json(story.of(c.var.who.person.id)));
  app.post("/api/story/restart", (c) => c.json(story.restart(c.var.who.person.id)));
  app.post("/api/story/:step", async (c) => {
    const step = c.req.param("step");
    if (!isStep(step)) return c.json({ error: { message: "There is no such step." } }, 404);
    return c.json(await story.run(step, c.var.who, c.req.header("cookie") ?? ""));
  });
  app.route("/", harness.app);
  return { app, harness };
}
