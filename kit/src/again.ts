import { setTimeout as wait } from "node:timers/promises";

/** A download that breaks off must not end somebody's first start. It is tried three times. */
export async function again<T>(work: () => Promise<T>, pause = 2_000): Promise<T> {
  for (let left = 2; ; left--)
    try {
      return await work();
    } catch (error) {
      if (!left) throw error;
      await wait(pause);
    }
}
