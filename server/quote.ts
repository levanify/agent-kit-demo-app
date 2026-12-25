/** Reads the lines of a quote out of the markdown that Doc Parser gives. */
export interface Line {
  item: string;
  quantity: number;
  price: number;
}
export interface Quote {
  lines: Line[];
  /** As the supplier wrote it, to compare with what we work out ourselves. */
  total: number;
  validUntil: string;
}

const cells = (row: string) =>
  row
    .replace(/^\s*\|/, "")
    .replace(/\|\s*$/, "")
    .split("|")
    .map((cell) => cell.trim());
const amount = (text = "") => Number(text.replace(/[^\d.-]/g, ""));

export function readQuote(markdown: string): Quote {
  const rows = markdown.split("\n").filter((line) => line.trim().startsWith("|"));
  const head = cells(rows[0] ?? "").map((name) => name.toLowerCase());
  const [item, quantity, price] = ["item", "quantity", "unit price"].map((name) => head.indexOf(name));
  if (item === undefined || item < 0 || quantity === undefined || quantity < 0 || price === undefined || price < 0)
    throw new Error("There is no table with Item, Quantity and Unit price in this text.");
  const lines = rows
    .slice(2)
    .map(cells)
    .map((row) => ({ item: row[item] ?? "", quantity: amount(row[quantity]), price: amount(row[price]) }))
    .filter((line) => line.item && line.quantity > 0);
  const total = amount(/^\W*Total:?\W*([\d.,]+)/im.exec(markdown)?.[1]);
  const validUntil = /valid until (\d{1,2} \w+ \d{4})/i.exec(markdown)?.[1] ?? "";
  return { lines, total, validUntil };
}
export const totalOf = (lines: readonly Line[]) =>
  lines.reduce((sum, { quantity, price }) => sum + quantity * price, 0);
export const euros = (value: number) =>
  `€${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
