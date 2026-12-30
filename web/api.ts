import type { ProductId } from "../server/settings.ts";
import type { Result, Show, Step, Task } from "../server/story.ts";

export type { ProductId, Result, Show, Step, Task };
export interface Me {
  person: { id: string; name: string; email: string };
  organizations: { id: string; name: string; role: string }[];
  accessUrl: string;
  organization: string;
  kit: { resource: string; allowPage: string | null; allowed: boolean };
  /** Of models that this server pays for. */
  sharedKeys: string[];
  products: {
    id: ProductId;
    name: string;
    url: string;
    allowed: string[] | null;
    allowPage: string | null;
  }[];
}
export interface Health {
  id: string;
  up: boolean;
  problem: string | null;
}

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
    throw new Error(
      said.error?.message ?? `The server answered ${response.status}.`,
    );
  return said;
}
