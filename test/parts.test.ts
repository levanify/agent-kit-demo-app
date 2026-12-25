import assert from "node:assert/strict";
import { test } from "node:test";
import { framedBy } from "../server/proxy.ts";
import { readQuote, totalOf } from "../server/quote.ts";

const text = `| Item | Quantity | Unit price | Amount |
| - | - | - | - |
| Pack, large | 1,200 | 345.00 | 414,000.00 |
| Kit | 2 | 9.75 | 19.50 |

Total: 414,019.50 EUR

This quote is valid until 15 January 2027.`;

test("a quote is read with its thousands and decimals", () => {
  const quote = readQuote(text);
  assert.deepEqual(quote.lines, [
    { item: "Pack, large", quantity: 1200, price: 345 },
    { item: "Kit", quantity: 2, price: 9.75 },
  ]);
  assert.equal(quote.total, 414_019.5);
  assert.equal(totalOf(quote.lines), quote.total);
  assert.equal(quote.validUntil, "15 January 2027");
});
test("a text without the table is refused", () => {
  assert.throws(() => readQuote("Hello"), /no table/);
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
