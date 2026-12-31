/** The demo that `pnpm test:demo` started: where it is, and what it keeps. */
import { storeAt } from "../../kit/src/store.ts";
import { aboutDemo } from "../../server/demo.ts";
import { operatorOf } from "../person.ts";
import { promised } from "../promised.ts";

export const demo = await promised(aboutDemo());
const store = storeAt(demo.data);
export const load = (name: string) => promised(store.load(name));
export const signInAsMia = async () =>
  operatorOf(demo.accessUrl, (await load("secrets/owner-key")) ?? "");
