/** Everything that the command takes. The help and the reading of it are made from this list. */
import { parseArgs } from "node:util";
import { KIT, productIds } from "./folders.ts";

const text = (value: string, says: string) => ({ type: "string", value, says }) as const;
const flag = (says: string) => ({ type: "boolean", value: "", says }) as const;
export const OPTIONS = {
  organization: text("<name>", "your company or team"),
  products: text("<list>", `${productIds.join(", ")}, doc-parser`),
  name: text("<name>", "who runs Agent Access, the first time"),
  email: text("<address>", "their email address"),
  access: text("<address>", "an Agent Access on a server. Without it, all runs on this computer"),
  addresses: text("<list>", "on a server: such as tables=https://tables.example.com"),
  app: text("<name>=<address>", 'an app of yours to connect, such as "Shop=http://localhost:3000"'),
  "app-env": text("<file>", "where the settings of your app go, such as ../shop/.env"),
  add: text("<list>", "more products. A setup that runs has them at once"),
  remove: text("<list>", "stop these products, and take them out of Kit. Their data stays"),
  background: flag(
    "start, wait until everything is ready, and leave it running. What runs gets the changed file",
  ),
  stop: flag("stop what runs"),
  "only-setup": flag("connect everything, start no product, and stop"),
  "replace-secrets": flag(
    "make new ones where they are lost. What uses the old ones stops working",
  ),
  from: text("<folder>", "take the SDKs from checkouts in this folder, at what is committed there"),
  help: { ...flag("this text"), short: "h" },
} as const;

const rows = Object.entries(OPTIONS).map(
  ([name, { value, says }]) => `  ${`--${name} ${value}`.padEnd(25)} ${says}`,
);
export const HELP = `Sets up Agent Kit: asks a few questions, then connects and starts the products you want.

  pnpm run kit [folder]     otherwise ./agent-kit

Run it again in the same folder to start it, or to change it. What you chose is in ${KIT}, without
secrets: whoever has that file gets the same setup without the questions.

With these it asks nothing, for agents and scripts:

${rows.join("\n")}

For an Agent Access on a server, set AGENT_ACCESS_OWNER_KEY, and KIT_ORIGIN to the address of Agent Kit.
Keys for models go in .env in the folder: ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY.`;

const parsed = (args: string[]) => parseArgs({ args, allowPositionals: true, options: OPTIONS });
export type Values = ReturnType<typeof parsed>["values"];
/** What was typed: the options and the folder, or what to say to it. */
export type Typed =
  | { readonly values: Values; readonly folder: string | undefined }
  | { readonly says: string; readonly isWrong: boolean };
export function readArguments(args: string[]): Typed {
  try {
    const { values, positionals } = parsed(args);
    if (values.help) return { says: HELP, isWrong: false };
    if (positionals.length > 1) return { says: HELP, isWrong: true };
    return { values, folder: positionals[0] };
  } catch (error) {
    return { says: `${(error as Error).message}\n\n${HELP}`, isWrong: true };
  }
}
/** What a setup that runs, or none, says at once to this command. Undefined when there is more to do. */
export function atOnce(
  values: Values,
  runs: { readonly canChange: boolean } | null,
): { readonly says: string; readonly isWrong: boolean } | undefined {
  if (values.stop) return runs ? undefined : { says: "Nothing runs here.", isWrong: false };
  if (runs && !changes(values) && !values.background)
    return {
      says: `It runs already. Use --add, --remove or --app to change it, --background after you changed ${KIT}, or --stop.`,
      isWrong: true,
    };
  if (runs && !runs.canChange)
    return {
      says: "It was started by an older version. Stop it with --stop, and start it again.",
      isWrong: true,
    };
  return undefined;
}
export const changes = ({ add, remove, app }: Values) =>
  add !== undefined || remove !== undefined || app !== undefined;
