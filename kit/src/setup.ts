/**
 * Tells Agent Access about an organization, its projects, and which of them agents may use through Kit.
 * Can run again, and then changes only what differs.
 */
import type { Settings } from "@agent-access/cli";
import type { ProjectInput } from "@agent-access/client";
import { Effect } from "effect";
import { Operator } from "./operator.ts";
import { Stop } from "./stop.ts";
import type { Kept } from "./store.ts";

export interface Wanted<Key extends string> {
  /** With its id, when it was made before: somebody can give it another name. */
  readonly organization: { readonly id?: string | undefined; readonly name: string };
  /** In this order. */
  readonly projects: readonly (readonly [Key, ProjectInput])[];
  /** The projects that everybody in the organization may use through Kit. Left out: nothing changes. */
  readonly inKit?: readonly Key[] | undefined;
}
/** The ids of the projects that this gave to the organization. */
export interface Permitted {
  readonly load: Effect.Effect<readonly string[], Stop>;
  readonly save: (ids: readonly string[]) => Effect.Effect<void, Stop>;
}
export interface Remembered<Key extends string, E = Stop> {
  /** What a project was given before. */
  readonly settings: (key: Key) => Effect.Effect<Settings | null, Stop>;
  /** Called at once for each, because a secret is shown only this time. */
  readonly keep: (key: Key, settings: Settings) => Effect.Effect<void, Stop>;
  /** A project is connected, and its secret is not here. True makes a new one, which stops the old one. */
  readonly replaceSecret: (key: Key) => Effect.Effect<boolean, E>;
  readonly permitted: Permitted;
}

/**
 * Lets everybody in the organization use each project that is new here, and ends what was given to one that
 * is not wanted any more. Whatever an admin changed on the page Products stays, and so do other products.
 */
const permitProducts = Effect.fn("permitProducts")(function* (
  organization: string,
  wanted: readonly string[],
  given: Permitted,
) {
  const operator = yield* Operator;
  const { permits = [], projects } = yield* operator.call("server", {});
  const principal = `organization:${organization}` as const;
  const before = yield* given.load;
  for (const project of before)
    if (!wanted.includes(project) && projects.some(({ id }) => id === project))
      yield* operator.call("permit", { project, principal, scopes: [] });
  for (const project of wanted) {
    if (before.includes(project)) continue;
    if (permits.some((one) => one.project === project && one.principal === principal)) continue;
    // Publishing is for an admin to add.
    yield* operator.call("permit", { project, principal, scopes: ["read", "write"] });
  }
  yield* given.save(wanted);
});

/** Gives the id of the organization, and the projects that were left as they are. */
export const setUp = Effect.fn("setUp")(function* <Key extends string, E>(
  wanted: Wanted<Key>,
  remembered: Remembered<Key, E>,
) {
  const operator = yield* Operator;
  if (!(yield* operator.call("server", {})).permits)
    return yield* new Stop({
      reason: "access",
      message: `The Agent Access at ${operator.address} is older than 0.3, which this needs.`,
      next: "Upgrade it first, and remove KIT_POLICY from its settings: https://github.com/levanify/agent-kit/blob/main/docs/installation.md#upgrade",
    });
  const { id, name } = wanted.organization;
  const organization = yield* operator.ensureOrganization({ name, ...(id && { id }) });
  const skipped: Key[] = [];
  const inKit: string[] = [];
  for (const [key, project] of wanted.projects) {
    const settings = yield* remembered.settings(key);
    const known = yield* operator.ensureProject(project, settings).pipe(
      Effect.tap((done) => remembered.keep(key, done)),
      Effect.map((done) => done.AGENT_ACCESS_ID),
      Effect.catchTag("SecretLost", (lost) =>
        Effect.gen(function* () {
          if (!(yield* remembered.replaceSecret(key))) skipped.push(key);
          else yield* remembered.keep(key, yield* operator.replaceSecret(project));
          return lost.project;
        }),
      ),
    );
    if (wanted.inKit?.includes(key)) inKit.push(known);
  }
  if (wanted.inKit) yield* permitProducts(organization, inKit, remembered.permitted);
  return { organization, skipped };
});
/** In the store of a setup. */
export const permittedIn = (store: Kept): Permitted => ({
  load: Effect.map(store.load("permitted"), (text) => (text ?? "").split("\n").filter(Boolean)),
  save: (ids) => store.save("permitted", ids.join("\n")),
});
