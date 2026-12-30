import type { ProductId as AccessId } from "@agent-access/cli";
import type { SdkId } from "./folders.ts";

type ProductId = Exclude<AccessId, "harness">;
export const order: ProductId[] = [
  "office",
  "sites",
  "tables",
  "whiteboard",
  "brain",
  "memory",
  "video",
  "kanban",
  "crm",
];
export function selected(input = process.env.DEMO_PRODUCTS) {
  const ids =
    input === undefined
      ? order.filter((id) => id !== "crm")
      : input === "all"
        ? order
        : input.split(",").map((s) => s.trim());
  if (
    ids.some((item) => !order.some((id) => id === item)) ||
    new Set(ids).size !== ids.length
  )
    throw Error("Choose unique products from " + order.join(", "));
  return order.filter((id) => ids.includes(id));
}

export function setupIds(input = process.env.DEMO_PRODUCTS): SdkId[] {
  return ["access", "harness", "kit", "doc-parser", ...selected(input)];
}
