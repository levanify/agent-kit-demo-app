/** The questions. Everything that can be worked out is not asked. */
import { PRODUCTS, readServer } from "@agent-access/cli";
import * as prompt from "@clack/prompts";
import { freePort, type Kit, USUAL_PORTS } from "./kit.ts";
import { type ProductId, productIds, products } from "./products.ts";

export const isAsking = Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** Leaves when somebody presses Escape or Ctrl+C. */
export async function given<Value>(question: Promise<Value>): Promise<Exclude<Value, symbol>> {
  const answer = await question;
  if (typeof answer !== "symbol") return answer as Exclude<Value, symbol>;
  prompt.cancel("Stopped.");
  process.exit(130);
}
export const needed = (value: string | undefined) =>
  value?.trim() ? undefined : "This is needed.";
const isAddress = (value: string | undefined) => {
  try {
    readServer(value ?? "");
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
};

export const askText = async (message: string, initialValue?: string) =>
  (
    await given(prompt.text({ message, validate: needed, ...(initialValue && { initialValue }) }))
  ).trim();
const askAddress = async (message: string, initialValue: string) =>
  readServer(await given(prompt.text({ message, initialValue, validate: isAddress })));
export const askSecret = async (message: string, mayBeEmpty = false) =>
  (
    (await given(prompt.password({ message, ...(!mayBeEmpty && { validate: needed }) }))) ?? ""
  ).trim();
export const askSure = (message: string) => given(prompt.confirm({ message, initialValue: false }));

export type Choice = ProductId | "doc-parser";
const askProducts = (message: string, choices: readonly Choice[], first: readonly Choice[]) =>
  given(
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

/** Puts the products into the kit, each at an address of its own. */
export async function addProducts(
  kit: Kit,
  ids: readonly Choice[],
  taken: Set<number>,
  addressOf: (id: ProductId, usual: string) => string | Promise<string> = (id, usual) =>
    askAddress(
      `Where will people open ${id === "harness" ? "the AI chat" : PRODUCTS[id].name}?`,
      usual,
    ),
) {
  // `https://access.example.com` gives `https://tables.example.com`.
  const { hostname, protocol } = new URL(kit.access);
  const domain = hostname.split(".").slice(1).join(".") || hostname;
  for (const id of ids)
    if (id === "doc-parser")
      kit.docParser = `http://localhost:${await freePort(USUAL_PORTS.docParser, taken)}`;
    else if (kit.runs === "here")
      kit.products[id] = `http://localhost:${await freePort(USUAL_PORTS[id], taken)}`;
    else
      kit.products[id] = await addressOf(
        id,
        `${protocol}//${id === "harness" ? "chat" : id}.${domain}`,
      );
}

export async function askKit(): Promise<Kit> {
  const organization = await askText("What is your company or team called?");
  const runs = await given(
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
  const kit: Kit = {
    ...{ organization, runs, products: {} },
    access:
      runs === "here"
        ? `http://localhost:${await freePort(USUAL_PORTS.access, taken)}`
        : await askAddress("Where is Agent Access?", "https://access.example.com"),
  };
  const choices: Choice[] = [...productIds, ...(runs === "here" ? ["doc-parser" as const] : [])];
  await addProducts(
    kit,
    await askProducts("Which products do you want?", choices, ["tables", "memory", "harness"]),
    taken,
  );
  return kit;
}

export async function askMore(kit: Kit, taken: Set<number>): Promise<void> {
  const left: Choice[] = [
    ...productIds.filter((id) => !kit.products[id]),
    ...(kit.runs === "here" && !kit.docParser ? ["doc-parser" as const] : []),
  ];
  if (!left.length) return prompt.log.info("You have all of them.");
  await addProducts(kit, await askProducts("What do you want to add?", left, []), taken);
}

const KEYS = {
  claude: { name: "Anthropic", setting: "ANTHROPIC_API_KEY" },
  gpt: { name: "OpenAI", setting: "OPENAI_API_KEY" },
  gemini: { name: "Gemini", setting: "GEMINI_API_KEY" },
};
/** For the chat, and for what else can use a model. */
export async function askModel(kit: Kit): Promise<Record<string, string>> {
  const model = await given(
    prompt.select({
      message: "Which model will the chat use? You can add others later.",
      options: [
        { value: "claude" as const, label: "Claude" },
        { value: "gpt" as const, label: "GPT" },
        { value: "gemini" as const, label: "Gemini" },
        { value: "" as const, label: "Decide later" },
      ],
    }),
  );
  if (!model) return {};
  const { name, setting } = KEYS[model];
  const sorts = model === "claude" && (kit.products.brain || kit.products.memory);
  if (sorts)
    prompt.log.info("Brain and Memory will use this key too, to sort what they are given.");
  const key = await askSecret(
    `Your ${name} key. It stays in .env here. Leave it empty to add it later`,
    true,
  );
  return key ? { [setting]: key } : {};
}
