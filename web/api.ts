/** Asks the server of this page. */
export async function api<T>(
  path: string,
  method: "GET" | "POST" = "GET",
  body?: FormData,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body && { body }),
  });
  if (response.status === 401) {
    // The page itself sends people to sign in.
    location.reload();
    return new Promise(() => {});
  }
  const said = await response.json();
  if (!response.ok)
    throw new Error(said.error?.message ?? `The server answered ${response.status}.`);
  return said;
}
