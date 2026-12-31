/** The environment for a program that a test starts. */
const { INIT_CWD: _, ...env } = process.env;

/**
 * Without what pnpm says about where the tests were started. Git asks nobody for a password, also not the
 * keychain of a Mac, unless whoever runs the tests has settings of their own for that.
 */
export const outside: NodeJS.ProcessEnv = {
  ...{ GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: "1" },
  ...{ GIT_CONFIG_KEY_0: "credential.helper", GIT_CONFIG_VALUE_0: "" },
  GIT_SSH_COMMAND:
    "ssh -o IgnoreUnknown=UseKeychain -o UseKeychain=no -o AddKeysToAgent=no -o BatchMode=yes",
  ...env,
};
