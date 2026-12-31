/**
 * Who uses this app, as Agent Access knows them. This app is one more project of it, and the conversations
 * of Harness are what it has.
 */
import {
  connectAccess,
  type Pass,
  type People as Promised,
  readAccessSettings,
  readPeople,
} from "@agent-access/client";
import { layerFrom } from "@agent-access/client/effect";
import { Context, Effect, Layer } from "effect";
import { Demo } from "./demo.ts";
import { notComplete } from "./prepare.ts";
import { Started } from "./started.ts";

type Project = Parameters<typeof readPeople>[1];
/** For the next request to Kit, or null when the person does not allow it. */
type AskPass = (person: string) => Promise<Pass | null>;
export interface Known {
  /** As Harness wants them. */
  readonly people: Promised;
  /** The organization of this demo. */
  readonly organization: string;
  /**
   * Allowing again makes the old pass worthless at once, also for the same scopes. So a pass is only shared
   * within one request of a browser: each asks here for its own way to get one.
   */
  readonly freshPasses: () => AskPass;
}
export class Registered extends Context.Service<Registered, Known>()("demo/Registered") {
  /** `projectOf`: what the chat is, for somebody who allows an agent to use it. */
  static readonly layer = (projectOf: (origin: string) => Project) =>
    Layer.effect(
      Registered,
      Effect.gen(function* () {
        const { appUrl, kitResource } = yield* Demo;
        const { organization, projects } = (yield* Started).prepared;
        if (!projects.app) return yield* notComplete;
        const people = readPeople({ ...projects.app }, projectOf(appUrl));
        const registration = readAccessSettings({ ...projects.app });
        if (!registration || !people.passes) return yield* notComplete;
        const freshPasses = () => {
          const access = connectAccess(registration);
          return (person: string) => access.pass(person, kitResource);
        };
        return { people, organization, freshPasses };
      }),
    );
}
/** The same people, for our own code. */
export const PeopleLive = Layer.unwrap(Effect.map(Registered, ({ people }) => layerFrom(people)));
