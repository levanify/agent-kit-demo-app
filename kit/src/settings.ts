/** Everything that the setup program is told from outside. Read at once and without Effect, so that `--help` is there at once. */
const { env } = process;

/** Where the command was typed, and not where pnpm runs scripts. */
export const typedIn = env.INIT_CWD ?? process.cwd();
/** Somebody sits in front of it, and can be asked. */
export const isAsking = Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** For our own tools, such as git, pnpm and Docker. Never for a product. */
export const environment = env;
/** All that a product gets of your environment, so that a key for one does not reach the others. */
const PASSED_ON = ["PATH", "HOME", "USER", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS"];
export const passedOn: Readonly<Record<string, string>> = Object.fromEntries(
  PASSED_ON.flatMap((name) => (env[name] ? [[name, env[name]]] : [])),
);

/** Of an Agent Access on a server. It is not kept. */
export const ownerKey = env.AGENT_ACCESS_OWNER_KEY;
/** Where Agent Kit is on a server. */
export const kitOrigin = env.KIT_ORIGIN;
