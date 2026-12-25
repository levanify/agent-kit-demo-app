/** Tells Agent Access about an organization and its projects. Can run again, and then changes only what differs. */
import {
  ensureOrganization,
  ensureProject,
  type Operator,
  type Settings,
  SecretMissing,
} from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";

export interface Wanted<Key extends string> {
  /** With its id, when it was made before: somebody can give it another name. */
  organization: { id?: string | undefined; name: string };
  projects: Record<Key, ProjectInput>;
}
export interface Remembered<Key extends string> {
  /** What a project was given before. */
  settings(key: Key): Settings | null;
  /** Called at once for each, because a secret is shown only this time. */
  keep(key: Key, settings: Settings): void;
  /** A project is connected, and its secret is not here. True makes a new one, which stops the old one. */
  replaceSecret(key: Key): boolean | Promise<boolean>;
}

/** Returns the id of the organization, and the projects that were left as they are. */
export async function setUp<Key extends string>(
  operator: Operator,
  wanted: Wanted<Key>,
  remembered: Remembered<Key>,
): Promise<{ organization: string; skipped: Key[] }> {
  const { id, name } = wanted.organization;
  const organization = await ensureOrganization(operator, { name, ...(id && { id }) });
  const skipped: Key[] = [];
  for (const key of Object.keys(wanted.projects) as Key[]) {
    const project = wanted.projects[key];
    const settings = remembered.settings(key);
    try {
      remembered.keep(key, (await ensureProject(operator, project, { settings })).settings);
    } catch (error) {
      if (!(error instanceof SecretMissing)) throw error;
      if (await remembered.replaceSecret(key))
        remembered.keep(
          key,
          (await ensureProject(operator, project, { replaceSecret: true })).settings,
        );
      else skipped.push(key);
    }
  }
  return { organization, skipped };
}
