import { docParser } from "@agent-doc-parser/client";
import { docParser as settings } from "../../settings.ts";
import { leverageOf, readReport, times } from "../report.ts";
import { type Play, same, sample } from "../stage.ts";

export const access: Play = async ({ who, organization, products }) => {
  const allowed = await products.allowed();
  const mine = who.organizations.find(({ id }) => id === organization);
  return {
    says: `${who.person.name} signed in once. This app may work in ${allowed.length} products as an agent of ${who.person.name}.`,
    show: { kind: "access", person: who.person.name, products: allowed },
    checks: [
      { says: `Belongs to ${mine?.name ?? "the organization"}`, ok: mine !== undefined },
      {
        says: "Agent Kit is connected to this organization",
        ok: (await products.grant()) !== null,
      },
    ],
  };
};

export const docParserStep: Play = async ({ made, signal }) => {
  const parser = docParser({ ...settings, timeoutMs: 180_000 });
  const { text } = await parser.parse("nordvik-report.pdf", new Uint8Array(await sample()), signal);
  const report = readReport(text);
  const last = report.years.at(-1);
  made.text = text;
  made.report = report;
  return {
    says: `Read the report into text, with its key figures as a table: ${report.years.length} years.`,
    show: { kind: "report", report },
    text,
    checks: [
      {
        says: `Net debt to EBITDA works out at ${times(report.leverage)}, as the report says`,
        ok: last !== undefined && same(leverageOf(last), report.leverage),
      },
      { says: `Found the lenders' limit, ${times(report.limit)}`, ok: report.limit > 0 },
    ],
  };
};
