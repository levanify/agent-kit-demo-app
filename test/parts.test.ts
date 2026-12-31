import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { Effect, Redacted, Result } from "effect";
import { aboutDemo } from "../server/demo.ts";
import { framedBy } from "../server/proxy.ts";
import { headroomOf, leverageOf, readReport } from "../server/story/report.ts";
import { readState } from "../server/story/types.ts";

const text = `| Year | Revenue | EBITDA | Free cash flow | Net debt |
| - | - | - | - | - |
| 2024 | 1,204.5 | 200.0 | 80.0 | 400.0 |
| 2025 | 1,300.0 | 250.0 | 95.5 | 375.0 |

Net debt was 1.5 times EBITDA. It may not
exceed 3.0 times EBITDA.`;

test("a report is read with its thousands and decimals", () => {
  const { years, leverage, limit } = Result.getOrThrow(readReport(text));
  assert.deepEqual(years[0], { year: "2024", revenue: 1204.5, ebitda: 200, cash: 80, debt: 400 });
  assert.equal(years.length, 2);
  assert.deepEqual([leverage, limit], [1.5, 3]);
  const last = years[1];
  assert.ok(last);
  assert.equal(leverageOf(last), 1.5);
  // 375 / 3 = 125, and that is half of 250.
  assert.equal(headroomOf(last, limit), 0.5);
});
test("a text without the table is refused", () => {
  const refused = readReport("Hello");
  assert.ok(Result.isFailure(refused));
  assert.match(refused.failure.message, /no table/);
});
test("a dash in the table is nothing", () => {
  const { years } = Result.getOrThrow(readReport(text.replace("| 80.0 |", "| - |")));
  assert.equal(years[0]?.cash, 0);
});
test("a tour goes on when an earlier version kept a report with a gap in it", async () => {
  const year = { year: "2025", revenue: 1300, ebitda: 250, cash: null, debt: 375 };
  const report = { years: [year], leverage: 1.5, limit: 3 };
  const results = { access: { step: "access" } };
  const kept = JSON.stringify({ made: { run: "r", base: "b", report }, results });
  assert.deepEqual(await Effect.runPromise(readState(kept)), {
    ...{ made: { run: "r", base: "b" }, results },
  });
});
test("only our app may frame a product, and the rest of its policy stays", () => {
  const headers = framedBy("http://localhost:5200", {
    "content-type": "text/html; charset=utf-8",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
  });
  assert.equal(headers["x-frame-options"], undefined);
  const policy = String(headers["content-security-policy"]);
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /frame-ancestors 'self' http:\/\/localhost:5200/);
  assert.doesNotMatch(policy, /'none'/);
});

test("a setting with nothing but spaces is not there, and a folder is meant from here", async () => {
  const about = (env: Record<string, string>) => Effect.runPromise(aboutDemo(env));
  const blank = await about({ OPENAI_API_KEY: "  ", ANTHROPIC_API_KEY: "", DOC_PARSER_URL: " " });
  assert.deepEqual(
    [blank.openai, blank.anthropic, blank.docParserUrl],
    [undefined, undefined, undefined],
  );
  assert.equal(blank.data, join(import.meta.dirname, "../data"));
  const { data, gemini } = await about({ GEMINI_API_KEY: " a key ", DEMO_DATA: "elsewhere" });
  assert.equal(gemini && Redacted.value(gemini), "a key");
  assert.equal(data, resolve("elsewhere"));
});
