import type { ProductId } from "../server/settings.ts";
import type { Result, Step } from "../server/story.ts";

export type { ProductId, Result, Step };
export interface Me {
  person: { id: string; name: string; email: string };
  organizations: { id: string; name: string; role: string }[];
  accessUrl: string;
  canChat: boolean;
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

export async function api<T>(path: string, method: "GET" | "POST" = "GET"): Promise<T> {
  const response = await fetch(`/api${path}`, { method });
  if (response.status === 401) {
    // The page itself sends people to sign in.
    location.reload();
    return new Promise(() => {});
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? `The server answered ${response.status}.`);
  return body;
}
