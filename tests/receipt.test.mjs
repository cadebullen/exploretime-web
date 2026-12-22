import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReceipt } from "@/lib/receipt";

const read = (text, currencies = ["EUR", "USD"]) => parseReceipt(text, { currencies });

test("a US restaurant receipt: the total, not the subtotal, tax, cash or change", () => {
  const r = read(`JOE'S DINER
123 Main Street
Tel: 212-555-0199
12/21/2026 19:32   Table 14
2 Burger            31.00
1 Fries              6.50
Subtotal            37.50
Tax 8.875%           3.33
TOTAL              $40.83
Cash                50.00
Change               9.17`, ["USD"]);
  assert.equal(r.amount, 40.83);
  assert.equal(r.currency, "USD");
  assert.equal(r.merchant, "JOE'S DINER");
  assert.equal(r.sure, true);
  assert.deepEqual(r.choices[0], { amount: 40.83, label: "TOTAL" });
  assert.ok(r.choices.some((c) => c.amount === 37.5 && c.label === "Subtotal"), "other amounts are offered for correcting it");
  assert.ok(r.choices.length <= 6);
});

test("comma decimals and thousands", () => {
  assert.equal(read("Total 12,50 €").amount, 12.5);
  assert.equal(read("TOTAL EUR 1.234,50").amount, 1234.5);
  assert.equal(read("Total $1,234.50").amount, 1234.5);
  assert.equal(read("Total CHF 1'234.50", ["CHF"]).amount, 1234.5);
  assert.equal(read("Total 1 234,50 €").amount, 1234.5);
  assert.equal(read("TOTAL ¥1,200", ["JPY"]).amount, 1200);
  assert.equal(read("Total 45 €").amount, 45);
});

test("totals in other languages", () => {
  for (const line of ["TOTAL A PAGAR 18,40", "Net à payer 18,40", "SUMME EUR 18,40", "Zu zahlen 18,40", "TOTALE COMPLESSIVO 18,40", "Te betalen 18,40", "Suma PLN 18,40"]) {
    const r = read(`Café\nAlgo 9,00\nIVA 10% 1,67\n${line}\nDinheiro 20,00\nTroco 1,60`);
    assert.equal(r.amount, 18.4, line);
    assert.equal(r.sure, true, line);
  }
});

test("a total on the line below its label", () => {
  assert.equal(read("Bar\nCoffee 3.00\nTOTAL\n€ 7.20\nThank you").amount, 7.2);
});

test("two different totals: the larger, but not sure", () => {
  const r = read("Total 40.00\nTip 8.00\nTotal 48.00");
  assert.equal(r.amount, 48);
  assert.equal(r.sure, false);
  assert.deepEqual(r.choices.slice(0, 2).map((c) => c.amount), [48, 40]);
});

test("no total word: the largest price, marked as not sure", () => {
  const r = read("Kiosk\nWater 1.50\nSandwich 4.80\nCash 20.00");
  assert.equal(r.amount, 4.8);
  assert.equal(r.sure, false);
});

test("a total that looks misread isn't called sure", () => {
  const lost = read("Schnitzel 18,90\nSUMME 2930 EUR"); // was 29,30
  assert.equal(lost.amount, 2930);
  assert.equal(lost.sure, false);
  const cut = read("Ramen 1,100\nGyoza 480\nTOTAL ¥8", ["JPY"]); // was ¥1,738
  assert.equal(cut.sure, false);
  assert.equal(read("Ramen 1,100\nTOTAL ¥1,100", ["JPY"]).sure, true);
  const extra = read("Subtotal 1,580\nTax 158\nTOTAL 11,738", ["JPY"]); // ¥ read as 1
  assert.equal(extra.sure, false);
});

test("usual misreadings inside numbers are repaired", () => {
  assert.equal(read("TOTAL 1O.5O").amount, 10.5);
  assert.equal(read("TOTAL 12 .50").amount, 12.5);
  assert.equal(read("TOTAL 12, 50").amount, 12.5);
  assert.equal(read("TOTAL l2.00").amount, 12);
});

test("dates, times, phone, card and order numbers aren't amounts", () => {
  const r = read("Shop\n21.12.2026 19:32\nTel 212 555 0199\nOrder no 48213\nVISA ************4242\nTotal 9.90");
  assert.deepEqual(r.choices.map((c) => c.amount), [9.9]);
});

test("currency: one the form offers, or named separately when it doesn't", () => {
  assert.equal(read("Total £5.00").currency, null);
  assert.equal(read("Total £5.00").otherCurrency, "GBP");
  assert.equal(read("Total $5.00", ["CAD", "EUR"]).currency, "CAD");
  assert.equal(read("Total 5.00").currency, null);
  assert.equal(read("Total 5.00").otherCurrency, null);
});

test("nothing readable: no amount, and no crash", () => {
  for (const t of ["", null, "~~ ,, ..", "Thank you"]) {
    const r = read(t);
    assert.equal(r.amount, null);
    assert.equal(r.sure, false);
    assert.deepEqual(r.choices, []);
  }
});
