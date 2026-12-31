import assert from "node:assert/strict";
import { test } from "node:test";
import { Result } from "effect";
import { framedBy } from "../server/proxy.ts";
import { headroomOf, leverageOf, readReport } from "../server/story/report.ts";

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
