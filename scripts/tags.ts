/** Which releases a repository has, from what `git ls-remote --tags` prints. */
export function readTags(output: string): Map<string, string> {
  const tags = new Map<string, string>();
  // A signed or annotated tag has a second line, `^{}`, with the commit that it names.
  for (const [, commit = "", name = ""] of output.matchAll(/^(\w+)\trefs\/tags\/(\S+)$/gm))
    if (name.endsWith("^{}")) tags.set(name.slice(0, -3), commit);
    else if (!tags.has(name)) tags.set(name, commit);
  return tags;
}
/** Leaves out what is not finished, such as `v1.0.0-beta.1`. */
export const newest = (names: readonly string[]): string | undefined =>
  names
    .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
