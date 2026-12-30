/** As much of the operator API of Agent Access as the setup needs, with everything in memory. */
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";
import { connectOperator } from "@agent-access/cli";
import type { ConnectedProject, OperatorApi, ProjectInput } from "@agent-access/client";

type Permit = OperatorApi["permit"]["input"];
export async function pretendAccess({ isOld = false } = {}) {
  const projects: (ConnectedProject & { secret: string })[] = [];
  const organizations: { id: string; name: string }[] = [];
  let permits: Permit[] = [];
  let owner: { name: string; email: string } | null = null;
  const operations: Record<string, (input: never) => unknown> = {
    server: () => ({ url, operator: owner, organizations, projects, ...(!isOld && { permits }) }),
    begin: (who: { name: string; email: string }) => {
      owner = who;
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
    permit(input: Permit) {
      permits = permits.filter(
        (one) => one.project !== input.project || one.principal !== input.principal,
      );
      if (input.scopes.length) permits.push(input);
      return {};
    },
  };
  const server = createServer(async (request, response) => {
    const name = request.url?.split("/").at(-1) ?? "";
    if (name === "describe") {
      const basic = atob(request.headers.authorization?.split(" ")[1] ?? "");
      const isKnown = projects.some(({ id, secret }) => `${id}:${secret}` === basic);
      response.writeHead(isKnown ? 200 : 401).end("{}");
      return;
    }
    const answer = operations[name]?.((await json(request)) as never);
    response.writeHead(answer ? 200 : 404).end(JSON.stringify(answer ?? {}));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const operator = connectOperator({ url, ownerKey: "owner" });
  return {
    operator,
    /** What everybody in an organization may use: `tables read,write`. */
    permits: () => permits.map(({ project, scopes }) => `${project} ${scopes.join()}`).sort(),
    projects: () => projects.map(({ id, kind, handle }) => ({ id, kind, handle })),
    close: () => server.close(),
  };
}
