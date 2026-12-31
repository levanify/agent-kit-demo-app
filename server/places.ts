/** Where everything of the demo is: from the first port, each has its own. */
import { join, resolve } from "node:path";
import { PRODUCTS } from "@agent-access/cli";
import { kitResource } from "../kit/src/core.ts";
import { demoProducts, type ProductId } from "./api.ts";

export const root = resolve(import.meta.dirname, "..");
export const sdks = join(root, "sdks");

export interface Product {
  readonly id: ProductId;
  readonly name: string;
  /** Where people and agents reach it: our proxy, which lets this app show it in a frame. */
  readonly url: string;
  readonly port: number;
  /** Where its own server listens. */
  readonly inside: number;
}
/** `ids`: the products that this demo has. */
export const placesFrom = (base: number, ids: readonly ProductId[]) => {
  const appUrl = `http://localhost:${base}`;
  const kitOrigin = `http://localhost:${base + 22}`;
  return {
    ...{ port: base, appUrl, kitOrigin, kitResource: kitResource(kitOrigin) },
    accessUrl: `http://localhost:${base + 10}`,
    officeDatabasePort: base + 20,
    docParserPort: base + 21,
    /** Of its containers. A second demo on other ports has its own. */
    docParserProject: `agent-kit-demo-parser${base === 5200 ? "" : `-${base}`}`,
    /** Where the app listens while Vite stands in front of it. */
    behindVite: base + 30,
    products: demoProducts
      .map((id, index): Product => {
        const port = base + 1 + index;
        return {
          ...{ id, name: PRODUCTS[id].name, url: `http://localhost:${port}` },
          ...{ port, inside: port + 10 },
        };
      })
      .filter(({ id }) => ids.includes(id)),
  };
};
export type Places = ReturnType<typeof placesFrom>;
