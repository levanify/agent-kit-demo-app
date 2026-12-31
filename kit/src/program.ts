/** What is started for a product. */
import type { Redacted } from "effect";

export type Value = string | Redacted.Redacted | undefined;
export interface Program {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  /** All that it is told, beside what every program gets. */
  readonly env: Readonly<Record<string, Value>>;
  /** A secret that it prints. It stays out of the log. */
  readonly hidden?: Redacted.Redacted;
  /** Answers below 500 when it is ready. */
  readonly health: string;
}
/** A Postgres in Docker, whose data stays between runs. */
export interface Database {
  /** Of its container. */
  readonly name: string;
  readonly port: number;
  readonly password: Redacted.Redacted;
  /** Where to put a copy of what is in it, before anything uses it. */
  readonly copyTo?: string | undefined;
}
/** How a product reaches its database. */
export interface Reached {
  readonly address: string;
  readonly password: Redacted.Redacted;
}
