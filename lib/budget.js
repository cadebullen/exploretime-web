// Budget math for a trip: currency conversion between the trip's local
// currency and your home currency, and who owes whom for shared costs.

// rate: how much 1 unit of `local` is in `home`. null while unknown.
export function makeConverter(local, home, rate) {
  return (amount, from, to) => {
    if (from === to) return amount;
    if (!rate) return null;
    if (from === local && to === home) return amount * rate;
    if (from === home && to === local) return amount / rate;
    return null;
  };
}

// Each shared expense is split equally between everyone. Positive balance:
// that person gets money back; negative: they owe.
//   expenses: [{ amount, currency, paidBy, split }], people: [{ id }]
export function balances(expenses, people, toShown = (e) => e.amount) {
  const out = Object.fromEntries(people.map((p) => [p.id, 0]));
  if (people.length < 2) return out;
  for (const e of expenses) {
    if (!e.split) continue;
    const amt = toShown(e) ?? 0;
    const share = amt / people.length;
    for (const p of people) out[p.id] -= share;
    out[e.paidBy] = (out[e.paidBy] ?? 0) + amt;
  }
  return out;
}

export function totalBy(expenses, key, toShown = (e) => e.amount) {
  const out = {};
  for (const e of expenses) out[e[key]] = (out[e[key]] ?? 0) + (toShown(e) ?? 0);
  return out;
}
