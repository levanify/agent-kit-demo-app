/** As much of the operator API of Agent Access as the setup needs. */
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { json, text } from "node:stream/consumers";
import { connectOperator } from "@agent-access/cli";
import type { ConnectedProject, OperatorApi, ProjectInput } from "@agent-access/client";

type Permit = OperatorApi["permit"]["input"];
interface Known {
  projects: (ConnectedProject & { secret: string })[];
  organizations: { id: string; name: string }[];
  permits: Permit[];
  owner: { name: string; email: string } | null;
}
/** In memory, or in `file` for one that is started again. */
export async function pretendAccess({
  isOld = false,
  port = 0,
  file = "",
  onForm = (_form: string): void => {},
} = {}) {
  const isKnown = file && existsSync(file);
  const known: Known = isKnown
    ? (JSON.parse(readFileSync(file, "utf8")) as Known)
    : { projects: [], organizations: [], permits: [], owner: null };
  const { projects, organizations } = known;
  const operations: Record<string, (input: never) => unknown> = {
    server: () => ({
      ...{ url, operator: known.owner, organizations, projects },
      ...(!isOld && { permits: known.permits }),
    }),
    begin: (who: { name: string; email: string }) => {
      known.owner = who;
      return who;
    },
    organization({ name }: { name: string }) {
      const made = { id: `org_${organizations.length}`, name };
      organizations.push(made);
      return made;
    },
    connect(input: ProjectInput) {
      const id = `app_${input.handle ?? input.kind ?? projects.length}`;
      projects.push({ ...input, id, secret: `secret-of-${id}` } as (typeof projects)[number]);
      return { id, secret: `secret-of-${id}` };
    },
    update({ id, ...change }: ProjectInput & { id: string }) {
      Object.assign(projects.find((one) => one.id === id) ?? {}, change);
      return {};
    },
    secret({ id }: { id: string }) {
      const secret = `new-secret-of-${id}`;
      Object.assign(projects.find((one) => one.id === id) ?? {}, { secret });
      return { secret };
    },
    invite: () => ({ url: `${url}/invitation?code=one` }),
    permit(input: Permit) {
      known.permits = known.permits.filter(
        (one) => one.project !== input.project || one.principal !== input.principal,
      );
      if (input.scopes.length) known.permits.push(input);
      return {};
    },
  };
  const server = createServer(async (request, response) => {
    const { pathname, search } = new URL(request.url ?? "/", url);
    const name = pathname.split("/").at(-1) ?? "";
    // The forms that people send. Whoever does is signed in from then on.
    if (["/signin", "/agents/allow", "/invitation"].includes(pathname)) {
      const { cookie = "" } = request.headers;
      onForm(`${pathname}${search} ${cookie && "signed in "}${await text(request)}`);
      response.writeHead(303, { location: "/", "set-cookie": "session=of-somebody; Path=/" }).end();
      return;
    }
    if (name === "describe") {
      const basic = atob(request.headers.authorization?.split(" ")[1] ?? "");
      const isKnown = projects.some(({ id, secret }) => `${id}:${secret}` === basic);
      response.writeHead(isKnown ? 200 : 401).end("{}");
      return;
    }
    const answer = operations[name]?.((await json(request)) as never);
    if (file) writeFileSync(file, JSON.stringify(known));
    response.writeHead(answer ? 200 : 404).end(JSON.stringify(answer ?? {}));
  }).listen(port, "127.0.0.1");
  await once(server, "listening");
  const at = (server.address() as AddressInfo).port;
  const url = port ? `http://localhost:${at}` : `http://127.0.0.1:${at}`;
  const operator = connectOperator({ url, ownerKey: "owner" });
  return {
    operator,
    /** What everybody in an organization may use: `tables read,write`. */
    permits: () => known.permits.map(({ project, scopes }) => `${project} ${scopes.join()}`).sort(),
    projects: () => projects.map(({ id, kind, handle }) => ({ id, kind, handle })),
    close: () => server.close(),
  };
}
