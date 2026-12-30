/**
 * Tells Agent Access about an organization, its projects, and which of them agents may use through Kit.
 * Can run again, and then changes only what differs.
 */
import {
  ensureOrganization,
  ensureProject,
  type Operator,
  SecretMissing,
  type Settings,
} from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { Stop } from "./stop.ts";
import type { Store } from "./store.ts";

export interface Wanted<Key extends string> {
  /** With its id, when it was made before: somebody can give it another name. */
  organization: { id?: string | undefined; name: string };
  projects: Record<Key, ProjectInput>;
  /** The projects that everybody in the organization may use through Kit. Left out: nothing changes. */
  inKit?: readonly Key[] | undefined;
}
export interface Remembered<Key extends string> {
  /** What a project was given before. */
  settings(key: Key): Settings | null;
  /** Called at once for each, because a secret is shown only this time. */
  keep(key: Key, settings: Settings): void;
  /** A project is connected, and its secret is not here. True makes a new one, which stops the old one. */
  replaceSecret(key: Key): boolean | Promise<boolean>;
  /** The ids of the projects that this gave to the organization. */
  permitted: { load(): string[]; save(ids: readonly string[]): void };
}

/** Returns the id of the organization, and the projects that were left as they are. */
export async function setUp<Key extends string>(
  operator: Operator,
  wanted: Wanted<Key>,
  remembered: Remembered<Key>,
): Promise<{ organization: string; skipped: Key[] }> {
  if (!(await operator.call("server", {})).permits)
    throw new Stop(
      `The Agent Access at ${operator.address} is older than 0.3, which this needs. Upgrade it first, and remove KIT_POLICY from its settings: https://github.com/levanify/agent-kit/blob/main/docs/installation.md#upgrade`,
    );
  const { id, name } = wanted.organization;
  const organization = await ensureOrganization(operator, { name, ...(id && { id }) });
  const skipped: Key[] = [];
  const inKit: string[] = [];
  for (const key of Object.keys(wanted.projects) as Key[]) {
    const project = wanted.projects[key];
    const settings = remembered.settings(key);
    let known: string;
    try {
      const done = await ensureProject(operator, project, { settings });
      remembered.keep(key, done.settings);
      known = done.settings.AGENT_ACCESS_ID;
    } catch (error) {
      if (!(error instanceof SecretMissing)) throw error;
      known = error.project.id;
      if (await remembered.replaceSecret(key))
        remembered.keep(
          key,
          (await ensureProject(operator, project, { replaceSecret: true })).settings,
        );
      else skipped.push(key);
    }
    if (wanted.inKit?.includes(key)) inKit.push(known);
  }
  if (wanted.inKit) await permitProducts(operator, organization, inKit, remembered.permitted);
  return { organization, skipped };
}

/**
 * Lets everybody in the organization use each project that is new here, and ends what was given to one that
 * is not wanted any more. Whatever an admin changed on the page Products stays, and so do other products.
 */
async function permitProducts(
  operator: Operator,
  organization: string,
  wanted: readonly string[],
  given: Remembered<string>["permitted"],
): Promise<void> {
  const { permits = [], projects } = await operator.call("server", {});
  const principal = `organization:${organization}` as const;
  const before = given.load();
  for (const project of before)
    if (!wanted.includes(project) && projects.some(({ id }) => id === project))
      await operator.call("permit", { project, principal, scopes: [] });
  for (const project of wanted) {
    if (before.includes(project)) continue;
    if (permits.some((one) => one.project === project && one.principal === principal)) continue;
    // Publishing is for an admin to add.
    await operator.call("permit", { project, principal, scopes: ["read", "write"] });
  }
  given.save(wanted);
}
/** In the store of a setup. */
export const permittedIn = (store: Store): Remembered<string>["permitted"] => ({
  load: () => (store.load("permitted") ?? "").split("\n").filter(Boolean),
  save: (ids) => store.save("permitted", ids.join("\n")),
});
