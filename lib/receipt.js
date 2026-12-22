// Finds the total on a receipt, from the text lib/receiptReader.js read off
// the photo. No AI: it looks for money amounts, then for the words next to
// them. The result is a suggestion for the person to check, so it says when
// it isn't sure and lists the other amounts it saw.

// Words that mark the amount to pay, best first. Compared without accents.
const TOTAL_WORDS = [
  [100, /\b(grand total|total due|amount due|balance due|total to pay|total payable|to pay|total a pagar|a pagar|total a payer|net a payer|a payer|zu zahlen|gesamtbetrag|totale complessivo|te betalen|do zaplaty)\b/],
  [80, /\b(total|totale|totaal|summe|gesamt|suma|razem|montant|importe)\b/],
  [40, /\b(amount|balance|paid|payment|visa|mastercard|amex|debit|credit|card|carte|tarjeta|karte|cartao)\b/],
];
// Amounts that are never the total, even when the line says "total".
const SUBTOTAL = /\b(sub ?-?total|subtotale|sous ?-?total|zwischensumme)\b/;
const NOT_TOTAL =
  /\b(sub ?-?total|subtotale|sous ?-?total|zwischensumme|total (tax|vat|iva|discount|savings|saved|items|qty|ht|hors taxe)|tax(es)?|vat|gst|hst|pst|iva|mwst|ust|tva|btw|change( due)?|cambio|troco|resto|monnaie|ruckgeld|wechselgeld|wisselgeld|reszta|cash|efectivo|dinheiro|numerario|gotowka|kontant|contanti|especes|bar gegeben|tendered|discount|savings|saved|you save|points|suggested|tip guide)\b/;
// Lines whose numbers aren't money.
const NOT_MONEY =
  /\b(tel|phone|fax|order|invoice|receipt|table|check|auth|approval|ref|terminal|merchant id|trans(action)?|nif|cif|siret|p\.? ?iva|vat (no|reg|number)|customer|covers|guests)\b\s*(no|nr|id|#|:|\.|\d)/;

// Currencies written without cents: "1,200" is twelve hundred.
const NO_CENTS = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "HUF", "IDR", "PYG", "UGX", "XAF", "XOF"]);
const DOLLARS = new Set(["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "TWD", "MXN", "ARS", "CLP", "COP", "UYU"]);
const SYMBOLS = [
  [/€/, "EUR"], [/£/, "GBP"], [/₩/, "KRW"], [/₹/, "INR"], [/฿/, "THB"], [/₫/, "VND"], [/₺/, "TRY"], [/₪/, "ILS"], [/₱/, "PHP"],
  [/R\$/, "BRL"], [/\bz[łl]\b/i, "PLN"], [/\bK[čc]\b/, "CZK"], [/\bFt\b/, "HUF"],
];
const CODES =
  /\b(USD|EUR|GBP|JPY|CNY|KRW|INR|THB|VND|TRY|ILS|PHP|BRL|PLN|CZK|HUF|CHF|SEK|NOK|DKK|ISK|CAD|AUD|NZD|SGD|HKD|TWD|MXN|ARS|CLP|COP|UYU|ZAR|IDR|MYR|AED|MAD|EGP|RON|BGN)\b/;

const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// The currency a piece of text names, or null. `$` alone could be many:
// it's the expected one if that's a dollar, else USD.
function currencyIn(text, expected) {
  const code = text.match(CODES)?.[1];
  if (code) return code;
  const symbol = SYMBOLS.find(([re]) => re.test(text))?.[1];
  if (symbol) return symbol;
  if (/[¥￥円]/.test(text)) return expected.includes("CNY") ? "CNY" : "JPY";
  if (/\$/.test(text)) return expected.find((c) => DOLLARS.has(c)) ?? "USD";
  return null;
}

// "1.234,50" → 1234.5, "12,50" → 12.5, "1,200" → 1200. The last separator
// is the decimal point unless exactly three digits follow it.
function toNumber(raw) {
  const s = raw.replace(/[\s'’]/g, "");
  const at = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const cents = at >= 0 && s.length - at - 1 !== 3;
  const n = cents
    ? Number(`${s.slice(0, at).replace(/[.,]/g, "")}.${s.slice(at + 1)}`)
    : Number(s.replace(/[.,]/g, ""));
  return Number.isFinite(n) && n > 0 && n < 100_000_000 ? { value: n, cents } : null;
}

// Repairs the usual misreadings inside numbers: "12 .50", "1O.5O", "l2.00".
const tidy = (line) =>
  line
    .replace(/(?<=\d)[oO]|[oO](?=[.,]?\d)/g, "0")
    .replace(/(?<=[\d.,])[lI|](?=[\d.,])|(?<![a-zA-Z])[lI|](?=\d+[.,]\d)/g, "1")
    .replace(/(\d)\s+([.,]\d{2})(?!\d)/g, "$1$2")
    .replace(/(\d[.,])\s+(\d{2})(?!\d)/g, "$1$2");

const NUMBER = /\d{1,3}(?:[.,'’ ]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?![\d])/g;

// Every money-like number on a line, left to right.
function amountsIn(line) {
  const clean = line
    .replace(/\d+(?:[.,]\d+)?\s*%/g, " ") // tax rates
    .replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ") // dates
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ") // times
    .replace(/[*xX#]{2,}\s*\d+/g, " "); // card numbers
  return [...clean.matchAll(NUMBER)].map((m) => toNumber(m[0])).filter(Boolean);
}

// The shop's name: usually the first line that's mostly letters.
function merchantIn(lines) {
  for (const line of lines.slice(0, 6)) {
    const name = line.replace(/^[^\p{L}\d]+|[^\p{L}\d.!)]+$/gu, "").replace(/\s+/g, " ");
    const letters = (name.match(/\p{L}/gu) ?? []).length;
    if (letters < 3 || letters < name.replace(/\s/g, "").length * 0.7) continue;
    const p = plain(name);
    if (/\b(receipt|invoice|welcome|thank|factura|ticket|recibo|rechnung|facture|scontrino|tel|www|street|avenue|table|server|date|order)\b/.test(p)) continue;
    if (TOTAL_WORDS.some(([, re]) => re.test(p))) continue;
    return name.slice(0, 60);
  }
  return null;
}

// text: the receipt's text, one line per line.
// currencies: the ones the expense form offers, the likeliest first.
// → { amount, currency, otherCurrency, merchant, sure, choices }
//   amount         the likely total, or null when no amount was found
//   currency       one of `currencies`, or null if the receipt doesn't say
//   otherCurrency  set when the receipt is in a currency the form doesn't offer
//   merchant       the shop's name, or null
//   sure           false: point out that the amount needs checking
//   choices        [{ amount, label }] amounts seen, likeliest first, at
//                  most 6, for correcting the total with one tap
export function parseReceipt(text, { currencies = [] } = {}) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => tidy(l).trim()).filter(Boolean);
  const all = lines.join("\n");

  const found = []; // { amount, label, score, source, whole, subtotal }
  lines.forEach((line, i) => {
    const p = plain(line);
    const skip = NOT_TOTAL.test(p);
    const score = skip ? 0 : (TOTAL_WORDS.find(([, re]) => re.test(p))?.[0] ?? 10);
    if (score <= 10 && NOT_MONEY.test(p)) return;
    let source = line;
    let amounts = amountsIn(line);
    // "TOTAL" on one line and its amount alone on the next.
    const next = lines[i + 1];
    if (!amounts.length && score >= 80 && next && !/\p{L}{4,}/u.test(next)) {
      amounts = amountsIn(next);
      source = next;
    }
    const money = currencyIn(source, currencies);
    const noCents = NO_CENTS.has(money ?? currencies[0]);
    // A bare whole number ("2", "1024") only counts beside a total word or
    // a currency sign.
    const usable = amounts.filter((a) => a.cents || score >= 80 || money || (noCents && a.value >= 100));
    if (!usable.length) return;
    // The amount sits at the end of the line; quantities come before it.
    const withCents = usable.filter((a) => a.cents);
    const { value, cents } = (withCents.length ? withCents : usable).at(-1);
    const label = line.replace(/[\s.:*_=-]*[^\p{L}\s]*\d.*$/u, "").replace(/[^\p{L}\d)]+$/u, "").trim().slice(0, 40);
    found.push({ amount: value, label: label || null, score, source, whole: !cents && !noCents, subtotal: SUBTOTAL.test(p) });
  });

  const best = Math.max(0, ...found.map((f) => f.score));
  // Several lines can say "total" (before and after a tip, or per tax rate):
  // the largest is what was paid. Otherwise too, the largest is likeliest.
  const top = found.filter((f) => f.score === best).sort((a, b) => b.amount - a.amount);
  const pick = best > 0 ? top[0] : null;

  const seen = new Set();
  const choices = [...found]
    .sort((a, b) => (b === pick) - (a === pick) || b.score - a.score || b.amount - a.amount)
    .filter((f) => !seen.has(f.amount) && seen.add(f.amount))
    .slice(0, 6)
    .map(({ amount, label }) => ({ amount, label }));

  const money = (pick && currencyIn(pick.source, currencies)) ?? currencyIn(all, currencies);
  const offered = !money || !currencies.length || currencies.includes(money);
  // Tax and tip don't take a total this far from its subtotal.
  const farOff = found.some((f) => f.subtotal && pick && (pick.amount > f.amount * 1.6 || pick.amount < f.amount / 2));
  return {
    amount: pick?.amount ?? null,
    currency: offered ? money : null,
    otherCurrency: offered ? null : money,
    merchant: merchantIn(lines),
    // Not sure when: no line says "total", two of them disagree, there are no
    // cents (a misread decimal point turns 29.30 into 2930), or it
    // doesn't fit the subtotal or the prices of the items.
    sure:
      Boolean(pick) && best >= 80 && !pick.whole && !farOff &&
      new Set(top.map((f) => f.amount)).size === 1 &&
      !found.some((f) => f.score > 0 && f.amount > pick.amount),
    choices,
  };
}
