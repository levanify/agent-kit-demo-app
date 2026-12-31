/** What the setup program does with what was typed: choose, change, start and stop. */
import { basename, join, relative, resolve } from "node:path";
import { Console, Effect } from "effect";
import { addProducts, askKit, askModel, askMore, askWhat, say } from "./ask.ts";
import { changeRunning, startInBackground, stopRunning } from "./background.ts";
import {
  chosen,
  has,
  portsOf,
  readAddress,
  readAddresses,
  readPair,
  readProducts,
  without,
} from "./chosen.ts";
import { runElsewhere } from "./elsewhere.ts";
import { chosenIn, keepChosen } from "./folder.ts";
import { KIT, type ProductId } from "./folders.ts";
import { runHere } from "./here.ts";
import type { Kit } from "./kit.ts";
import { changes, type Values } from "./options.ts";
import { freePort } from "./ports.ts";
import { labelOf, USUAL_PORTS } from "./products.ts";
import type { Running } from "./running.ts";
import { Stop } from "./stop.ts";

/** Where and how the command was typed. */
export interface Outside {
  readonly typedIn: string;
  /** Somebody sits in front of it, and can be asked. */
  readonly isAsking: boolean;
}
const typed = (message: string) => new Stop({ reason: "command", message });
/** What `--addresses` says, for each product. */
const readKnown = Effect.fnUntraced(function* (list: string | undefined) {
  const known = yield* Effect.fromResult(readAddresses(list));
  return (id: ProductId): Effect.Effect<string, Stop> => {
    const address = known.get(id);
    return address
      ? Effect.succeed(address)
      : typed(`Say where ${id} is, with --addresses ${id}=https://…`);
  };
});

const newKit = Effect.fn("newKit")(function* (folder: string, values: Values, isAsking: boolean) {
  const { organization, products, access } = values;
  if (organization === undefined && products === undefined) {
    if (isAsking) return yield* askKit();
    return yield* typed(`There is no ${KIT} in ${folder}. Say --organization and --products.`);
  }
  if (!organization?.trim() || products === undefined)
    return yield* typed("Say both --organization and --products.");
  const ids = yield* Effect.fromResult(readProducts(products));
  if (access && ids.includes("doc-parser"))
    return yield* typed("Doc Parser has no sign-in, so there is nothing to connect. Leave it out.");
  const taken = new Set<number>();
  const empty: Kit = {
    organization,
    runs: access ? "elsewhere" : "here",
    access: access
      ? yield* Effect.fromResult(readAddress(access))
      : `http://localhost:${yield* freePort(USUAL_PORTS.access, taken)}`,
    products: {},
  };
  return yield* addProducts(empty, ids, taken, yield* readKnown(values.addresses));
});

const changeKit = Effect.fn("changeKit")(function* (
  folder: string,
  before: Kit,
  values: Values,
  isAsking: boolean,
) {
  if (values.organization !== undefined || values.products !== undefined)
    return yield* typed(`${folder} has a setup already. Use --add or --remove, or change ${KIT}.`);
  const less = yield* Effect.fromResult(readProducts(values.remove ?? ""));
  let kit = less.length ? without(before, less) : before;
  if (values.add !== undefined) {
    const more = (yield* Effect.fromResult(readProducts(values.add))).filter((id) => !has(kit, id));
    const known = isAsking && !values.addresses ? undefined : yield* readKnown(values.addresses);
    kit = yield* addProducts(kit, more, portsOf(kit), known);
  }
  const isPlain = ["add", "remove", "app", "background", "only-setup"].every(
    (name) => !Object.hasOwn(values, name),
  );
  if (!isAsking || !isPlain) return kit;
  const names = chosen(kit).map(({ id }) => labelOf(id));
  const what = yield* askWhat(kit, names.join(", "));
  return what === "add" ? yield* askMore(kit, portsOf(kit)) : kit;
});

/** An app of somebody, with the place for its settings. */
const withApp = Effect.fnUntraced(function* (
  folder: string,
  kit: Kit,
  values: Values,
  typedIn: string,
) {
  if (values.app === undefined) return kit;
  const [name, url] = yield* Effect.fromResult(readPair(values.app));
  const own = kit.runs === "here" ? ".agent-kit/settings/app.env" : "settings/app.env";
  const env = values["app-env"] ? relative(folder, resolve(typedIn, values["app-env"])) : own;
  return { ...kit, app: { ...kit.app, name, url, env } };
});

/** Says whether all of it worked. `runs` is the one that this folder has running already. */
export const command = Effect.fn("command")(function* (
  folder: string,
  values: Values,
  runs: Running | null,
  { typedIn, isAsking }: Outside,
) {
  if (values.stop && runs) return yield* Effect.as(stopRunning(folder, runs), true);
  const before = yield* chosenIn(folder);
  const kit = yield* withApp(
    folder,
    yield* before ? changeKit(folder, before, values, isAsking) : newKit(folder, values, isAsking),
    values,
    typedIn,
  );
  const addsChat = !before?.products.harness && kit.products.harness !== undefined;
  const keys = addsChat && isAsking && kit.runs === "here" ? yield* askModel(kit) : {};
  yield* keepChosen(folder, kit, keys);
  if (isAsking)
    yield* say(
      `What you chose is in ${join(basename(folder), KIT)}. Your data stays in that folder.`,
    );

  if (runs) {
    const isAll = yield* changeRunning(folder, runs);
    if (!changes(values))
      yield* Console.log("It ran already. After a change in .env, use --stop first.");
    return isAll;
  }
  const who = {
    ...(values.name && { name: values.name }),
    ...(values.email && { email: values.email }),
  };
  if (kit.runs === "elsewhere") {
    yield* runElsewhere(folder, kit, who, values["replace-secrets"] ?? false);
    return true;
  }
  const from = values.from && resolve(typedIn, values.from);
  if (values.background) return yield* startInBackground(folder, { who, from });
  yield* runHere(folder, kit, { who, from, onlySetup: values["only-setup"] ?? false });
  return true;
});
