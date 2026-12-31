import { DocParser } from "@agent-doc-parser/client/effect";
import { Effect } from "effect";
import { leverageOf, readReport, same, times } from "../report.ts";
import { type Play, Stage, sample } from "../stage.ts";

export const access: Play = Effect.gen(function* () {
  const { who, organization, products } = yield* Stage;
  const allowed = yield* products.allowed;
  const mine = who.organizations.find(({ id }) => id === organization);
  return {
    says: `${who.person.name} signed in once. This app may work in ${allowed.length} products as an agent of ${who.person.name}.`,
    show: { kind: "access", person: who.person.name, products: allowed },
    checks: [
      { says: `Belongs to ${mine?.name ?? "the organization"}`, ok: mine !== undefined },
      {
        says: "Agent Kit is connected to this organization",
        ok: (yield* products.grant) !== null,
      },
    ],
  };
});

export const docParserStep: Play<DocParser> = Effect.gen(function* () {
  const { learn } = yield* Stage;
  const { text } = yield* (yield* DocParser).parse("nordvik-report.pdf", yield* sample);
  const report = yield* Effect.fromResult(readReport(text));
  const last = report.years.at(-1);
  yield* learn({ text, report });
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
});
