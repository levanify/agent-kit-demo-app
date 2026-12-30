/** Reads the key figures of an annual report out of the markdown that Doc Parser gives. */
export interface Year {
  year: string;
  revenue: number;
  ebitda: number;
  cash: number;
  debt: number;
}
export interface Report {
  /** In millions of euros, the oldest first. */
  years: Year[];
  /** Net debt to EBITDA, as the company wrote it, to compare with what we work out ourselves. */
  leverage: number;
  /** The most that its lenders allow. */
  limit: number;
}

const cells = (row: string) =>
  row
    .replace(/^\s*\|/, "")
    .replace(/\|\s*$/, "")
    .split("|")
    .map((cell) => cell.trim());
const amount = (text = "") => Number(text.replace(/[^\d.-]/g, ""));

export function readReport(markdown: string): Report {
  const rows = markdown.split("\n").filter((line) => line.trim().startsWith("|"));
  const head = cells(rows[0] ?? "").map((name) => name.toLowerCase());
  const at = ["year", "revenue", "ebitda", "free cash flow", "net debt"].map((name) =>
    head.indexOf(name),
  );
  if (at.includes(-1))
    throw new Error(
      "There is no table with Year, Revenue, EBITDA, Free cash flow and Net debt in this text.",
    );
  const years = rows
    .slice(2)
    .map(cells)
    .map((row) => {
      const [year = "", ...figures] = at.map((one) => row[one] ?? "");
      const [revenue = 0, ebitda = 0, cash = 0, debt = 0] = figures.map(amount);
      return { year, revenue, ebitda, cash, debt };
    })
    .filter(({ year }) => /^\d{4}$/.test(year));
  const words = markdown.replace(/\s+/g, " ");
  return {
    years,
    leverage: amount(/net debt was ([\d.]+) times EBITDA/i.exec(words)?.[1]),
    limit: amount(/may not exceed ([\d.]+) times EBITDA/i.exec(words)?.[1]),
  };
}
export const leverageOf = ({ debt, ebitda }: Year) => debt / ebitda;
/** How far EBITDA can fall before net debt is over the limit, as a part of 1. */
export const headroomOf = (year: Year, limit: number) => 1 - year.debt / limit / year.ebitda;
export const times = (value: number) => `${value.toFixed(1)}x`;
export const percent = (value: number) => `${Math.round(value * 100)}%`;
