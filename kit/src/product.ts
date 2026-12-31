/** Starts one product, with what it needs beside itself. */
import { Effect } from "effect";
import type { ProductId } from "./folders.ts";
import { startProgram } from "./processes.ts";
import { type Place, products } from "./products.ts";
import type { Reached } from "./program.ts";
import { Store } from "./store.ts";

/** It ends with the scope. `database` is only run for a product that needs one. */
export const startProduct = Effect.fn("startProduct")(function* <E, R>(
  id: ProductId,
  logs: string,
  place: Place,
  database: Effect.Effect<Reached, E, R>,
) {
  const { programs, hasDatabase, secret } = products[id];
  const store = yield* Store;
  const at = {
    ...place,
    ...(secret && { secret: yield* store.secret(secret) }),
    ...(hasDatabase && { database: yield* database }),
  };
  for (const program of programs(at)) yield* startProgram(logs, program);
});
