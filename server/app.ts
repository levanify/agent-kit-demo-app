import { AsyncLocalStorage } from "node:async_hooks";
import { join } from "node:path";
import {
  connectAccess,
  type Identity,
  type People,
  readAccessSettings,
  readPeople,
} from "@agent-access/client";
import { docParser } from "@agent-doc-parser/client";
import type { ApiKey } from "@levanify/harness-core";
import { createHarnessServer, projectOf } from "@levanify/harness-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Prepared } from "./access.ts";
import { reach } from "./reach.ts";
import {
  accessUrl,
  appUrl,
  data,
  env,
  kept,
  kitOrigin,
  kitResource,
  docParser as parserSettings,
  products,
} from "./settings.ts";
import { createStory } from "./story/index.ts";
import { sample } from "./story/stage.ts";
import { isStep } from "./story/types.ts";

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

/** This app is one more project of Agent Access, and the conversations of Harness are what it has. */
export function peopleOf({ projects: { app: settings } }: Prepared): People {
  if (!settings) throw new Error("data/prepared.json is not complete. Run pnpm reset.");
  const signedIn = readPeople({ ...settings }, projectOf(appUrl));
  const registration = readAccessSettings({ ...settings });
  if (!registration || !signedIn.passes) throw new Error("Missing Access registration");
  // Replacing a grant invalidates the old pass immediately, even if the scopes
  // are identical. Share a pass only within the current browser request.
  return {
    ...signedIn,
    passes: {
      ...signedIn.passes,
      get(person, resource) {
        if (resource !== kitResource) return Promise.resolve(null);
        const current = requests.getStore() ?? {};
        current.client ??= connectAccess(registration);
        return current.client.pass(person, resource);
      },
    },
  };
}
const requests = new AsyncLocalStorage<{ client?: ReturnType<typeof connectAccess> }>();

export async function createApp({
  people,
  organization,
  brain,
  problems,
}: {
  people: People;
  organization: string;
  brain: string | undefined;
  problems: Record<string, string>;
}) {
  const harness = await createHarnessServer({
    people,
    kit: kitResource,
    origin: appUrl,
    masterKey: kept("harness-master-key"),
    dataDir: join(data, "harness"),
    sharedKeys,
    trustedHosts: [
      new URL(kitResource).host,
      ...(env.anthropicUrl ? [new URL(env.anthropicUrl).host] : []),
    ],
  });
  const story = createStory({
    reach: reach(people, organization),
    harness: harness.app,
    organization,
    origin: appUrl,
    brain,
    sharedKeys: sharedKeys.map(({ type }) => type),
  });

  const app = new Hono<{ Variables: { who: Identity } }>();
  app.use(async (_, next) => requests.run({}, next));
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
    const connection = reach(people, organization)(person.id, c.req.raw.signal);
    const allowed = await connection.grant();
    const available = allowed ? await connection.allowed().catch(() => []) : [];
    const allowPage = people.passes?.page(kitResource, `${appUrl}/`) ?? null;
    return c.json({
      person: { id: person.id, name: person.name, email: person.email },
      organizations: organizations.map(({ id, name, role }) => ({
        id,
        name,
        role,
      })),
      accessUrl,
      organization,
      kit: { resource: kitResource, allowPage, allowed: !!allowed },
      sharedKeys: sharedKeys.map(({ type }) => type),
      products: products.map(({ id, name, url }) => {
        return {
          ...{ id, name, url },
          allowed: available.includes(name) ? (allowed?.scopes ?? null) : null,
          allowPage,
        };
      }),
    });
  });
  app.get("/api/health", async (c) => {
    const up = async (url: string) =>
      Boolean(
        await fetch(url, {
          redirect: "manual",
          signal: AbortSignal.timeout(2_000),
        }).then(
          ({ status }) => status < 500,
          () => false,
        ),
      );
    const asked = [
      { id: "kit", url: `${kitOrigin}/healthz` },
      { id: "access", url: `${accessUrl}/readyz` },
      ...products.map(({ id, inside }) => ({
        id: id as string,
        url: `http://127.0.0.1:${inside}/`,
      })),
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
  app.get(
    "/api/sample.pdf",
    async () =>
      new Response(await sample(), {
        headers: { "content-type": "application/pdf" },
      }),
  );
  /** What somebody adds to a message. Nothing of it is kept here: the text goes back to the page. */
  const parser = docParser({
    ...parserSettings,
    timeoutMs: 180_000,
    atOnce: 2,
  });
  app.post("/api/read", bodyLimit({ maxSize: 25_000_000 }), async (c) => {
    const file = (await c.req.formData()).get("file");
    if (!(file instanceof File)) return c.json({ error: { message: "Choose a file." } }, 400);

    const { text } = await parser.parse(
      file.name,
      new Uint8Array(await file.arrayBuffer()),
      c.req.raw.signal,
    );
    return c.json({ name: file.name, text });
  });
  app.get("/api/story", (c) => c.json(story.of(c.var.who.person.id)));
  app.post("/api/story/restart", (c) => c.json(story.restart(c.var.who.person.id)));
  app.post("/api/story/:step", async (c) => {
    const step = c.req.param("step");
    if (!isStep(step)) return c.json({ error: { message: "There is no such step." } }, 404);
    if (!c.var.who.organizations.some(({ id }) => id === organization))
      return c.json({ error: { message: "You are not in the organization of this demo." } }, 403);
    return c.json(await story.run(step, c.var.who, c.req.header("cookie") ?? "", c.req.raw.signal));
  });
  app.route("/", harness.app);
  return { app, harness };
}
