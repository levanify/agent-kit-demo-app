/** Agent Access, as whoever runs it reaches it: with the owner key, and with an answer for everything that goes wrong. */
import {
  connectOperator,
  ensureOrganization,
  ensureProject,
  type Operator as Promised,
  SecretMissing,
  type Settings,
} from "@agent-access/cli";
import type { OperatorApi, ProjectInput } from "@agent-access/client";
import { Context, Effect, Redacted, Schema } from "effect";
import { Stop } from "./stop.ts";

/** It is connected, and nobody here has its secret. A new one would stop whoever uses the one it has. */
export class SecretLost extends Schema.TaggedError<SecretLost, { readonly brand: unique symbol }>()(
  "SecretLost",
  { project: Schema.String },
) {}

type Operation = Parameters<Promised["call"]>[0];
export interface Asked {
  readonly address: string;
  readonly call: <Name extends Operation>(
    operation: Name,
    input: OperatorApi[Name]["input"],
  ) => Effect.Effect<OperatorApi[Name]["output"], Stop>;
  /** Connects a project, or brings it to what is wanted, and gives its settings. */
  readonly ensureProject: (
    wanted: ProjectInput,
    settings: Settings | null,
  ) => Effect.Effect<Settings, Stop | SecretLost>;
  /** The same, with a new secret. The old one stops at once. */
  readonly replaceSecret: (wanted: ProjectInput) => Effect.Effect<Settings, Stop>;
  readonly ensureOrganization: (wanted: {
    readonly id?: string;
    readonly name: string;
  }) => Effect.Effect<string, Stop>;
}
/** It says itself what to do. */
const refused = (cause: unknown) =>
  new Stop({ reason: "access", message: cause instanceof Error ? cause.message : String(cause) });

export const asked = (operator: Promised): Asked => ({
  address: operator.address,
  call: (operation, input) =>
    Effect.tryPromise({ try: () => operator.call(operation, input), catch: refused }),
  ensureProject: (wanted, settings) =>
    Effect.tryPromise({
      try: () => ensureProject(operator, wanted, { settings }),
      catch: (cause) =>
        cause instanceof SecretMissing
          ? new SecretLost({ project: cause.project.id })
          : refused(cause),
    }).pipe(Effect.map(({ settings }) => settings)),
  replaceSecret: (wanted) =>
    Effect.tryPromise({
      try: () => ensureProject(operator, wanted, { replaceSecret: true }),
      catch: refused,
    }).pipe(Effect.map(({ settings }) => settings)),
  ensureOrganization: (wanted) =>
    Effect.tryPromise({ try: () => ensureOrganization(operator, wanted), catch: refused }),
});
export class Operator extends Context.Service<Operator, Asked>()("create-agent-kit/Operator") {}
export const operatorAt = (url: string, ownerKey: Redacted.Redacted): Effect.Effect<Asked, Stop> =>
  Effect.try({
    try: () => asked(connectOperator({ url, ownerKey: Redacted.value(ownerKey) })),
    catch: refused,
  });
