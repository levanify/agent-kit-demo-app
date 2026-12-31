/** The questions. Everything that can be worked out is not asked. */
import { PRODUCTS } from "@agent-access/cli";
import * as prompt from "@clack/prompts";
import { Effect, Redacted, Result } from "effect";
import { has, readAddress, usualAddress, withAddress } from "./chosen.ts";
import { productIds } from "./folders.ts";
import type { Choice, Kit } from "./kit.ts";
import { freePort } from "./ports.ts";
import { products, USUAL_PORTS, usualPort } from "./products.ts";
import { Left, type Stop } from "./stop.ts";

/** Fails with `Left` when somebody presses Escape or Ctrl+C. */
const given = <Value>(ask: () => Promise<Value>): Effect.Effect<Exclude<Value, symbol>, Left> =>
  Effect.tryPromise({ try: ask, catch: () => new Left({}) }).pipe(
    Effect.filterOrFail(
      (answer): answer is Exclude<Value, symbol> => typeof answer !== "symbol",
      () => new Left({}),
    ),
  );
const needed = (value: string | undefined) => (value?.trim() ? undefined : "This is needed.");
const wrongAddress = (value: string | undefined) => {
  const address = readAddress(value ?? "");
  return Result.isFailure(address) ? address.failure.message : undefined;
};
export const tell = (message: string) => Effect.sync(() => prompt.log.info(message));
export const say = (message: string) => Effect.sync(() => prompt.outro(message));

export const askText = (message: string, initialValue?: string) =>
  given(() =>
    prompt.text({ message, validate: needed, ...(initialValue && { initialValue }) }),
  ).pipe(Effect.map((text) => text.trim()));
const askAddress = (message: string, initialValue: string) =>
  given(() => prompt.text({ message, initialValue, validate: wrongAddress })).pipe(
    Effect.flatMap((text) => Effect.fromResult(readAddress(text))),
  );
export const askSecret = (message: string, mayBeEmpty = false) =>
  given(() => prompt.password({ message, ...(!mayBeEmpty && { validate: needed }) })).pipe(
    Effect.map((text) => Redacted.make((text ?? "").trim())),
  );
export const askSure = (message: string) =>
  given(() => prompt.confirm({ message, initialValue: false }));
export const askWhat = (kit: Kit, names: string) =>
  given(() =>
    prompt.select<"start" | "add">({
      message: `${kit.organization} has ${names || "no products yet"}.`,
      options: [
        { value: "start", label: kit.runs === "here" ? "Start it" : "Check the connections" },
        { value: "add", label: "Add products" },
      ],
    }),
  );

const askProducts = (message: string, choices: readonly Choice[], first: readonly Choice[]) =>
  given(() =>
    prompt.multiselect<Choice>({
      message,
      options: choices.map((value) =>
        value === "doc-parser"
          ? {
              value,
              label: "Doc Parser",
              hint: "files into text. Needs Docker and about 8 GB of memory",
            }
          : {
              value,
              label: value === "harness" ? "AI chat" : PRODUCTS[value].name,
              hint: products[value].hint,
            },
      ),
      initialValues: [...first],
    }),
  );

/** Puts the products into the kit, each at an address of its own. Asks for those that `known` does not have. */
export const addProducts = Effect.fn("addProducts")(function* <E = never>(
  before: Kit,
  ids: readonly Choice[],
  taken: Set<number>,
  known?: (id: Exclude<Choice, "doc-parser">) => Effect.Effect<string, E>,
): Effect.fn.Return<Kit, E | Left | Stop> {
  let kit = before;
  for (const id of ids) {
    const address =
      id === "doc-parser"
        ? `http://localhost:${yield* freePort(USUAL_PORTS.docParser, taken)}`
        : kit.runs === "here"
          ? `http://localhost:${yield* freePort(usualPort(id), taken)}`
          : yield* known
              ? known(id)
              : askAddress(
                  `Where will people open ${id === "harness" ? "the AI chat" : PRODUCTS[id].name}?`,
                  usualAddress(kit, id),
                );
    kit = withAddress(kit, id, address);
  }
  return kit;
});

export const askKit = Effect.fn("askKit")(function* () {
  const organization = yield* askText("What is your company or team called?");
  const runs = yield* given(() =>
    prompt.select<Kit["runs"]>({
      message: "Where will it run?",
      options: [
        { value: "here", label: "This computer", hint: "to try it. Starts everything for you" },
        {
          value: "elsewhere",
          label: "A server",
          hint: "connects products to an Agent Access you run",
        },
      ],
    }),
  );
  const taken = new Set<number>();
  const access =
    runs === "here"
      ? `http://localhost:${yield* freePort(USUAL_PORTS.access, taken)}`
      : yield* askAddress("Where is Agent Access?", "https://access.example.com");
  const choices: Choice[] = [...productIds, ...(runs === "here" ? ["doc-parser" as const] : [])];
  const ids = yield* askProducts("Which products do you want?", choices, [
    ...(["tables", "memory", "harness"] as const),
  ]);
  return yield* addProducts({ organization, runs, access, products: {} }, ids, taken);
});

export const askMore = Effect.fn("askMore")(function* (kit: Kit, taken: Set<number>) {
  const all: Choice[] = [...productIds, ...(kit.runs === "here" ? ["doc-parser" as const] : [])];
  const left = all.filter((id) => !has(kit, id));
  if (!left.length) return yield* Effect.as(tell("You have all of them."), kit);
  return yield* addProducts(kit, yield* askProducts("What do you want to add?", left, []), taken);
});

const KEYS = {
  claude: { name: "Anthropic", setting: "ANTHROPIC_API_KEY" },
  gpt: { name: "OpenAI", setting: "OPENAI_API_KEY" },
  gemini: { name: "Gemini", setting: "GEMINI_API_KEY" },
};
/** For the chat, and for what else can use a model. Gives what goes into .env. */
export const askModel = Effect.fn("askModel")(function* (kit: Kit) {
  const model = yield* given(() =>
    prompt.select<keyof typeof KEYS | "">({
      message: "Which model will the chat use? You can add others later.",
      options: [
        { value: "claude", label: "Claude" },
        { value: "gpt", label: "GPT" },
        { value: "gemini", label: "Gemini" },
        { value: "", label: "Decide later" },
      ],
    }),
  );
  const none: Readonly<Record<string, string>> = {};
  if (!model) return none;
  const { name, setting } = KEYS[model];
  if (model === "claude" && (kit.products.brain || kit.products.memory))
    yield* tell("Brain and Memory will use this key too, to sort what they are given.");
  const key = Redacted.value(
    yield* askSecret(
      `Your ${name} key. It stays in .env here. Leave it empty to add it later`,
      true,
    ),
  );
  return key ? { [setting]: key } : none;
});
