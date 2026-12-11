// A tiny in-memory stand-in for the supabase-js query builder, enough for
// the sync code: select/eq/order/maybeSingle/single, insert, upsert
// (onConflict), delete. Each table is an array of rows.
let seq = 0;
export function fakeSupabase(tables = {}) {
  const db = { trips: [], trip_days: [], trip_items: [], ...tables };
  const calls = [];
  const from = (name) => {
    db[name] ??= [];
    let op = "select";
    let payload = null;
    let opts = {};
    const filters = [];
    const orders = [];
    let single = false;
    const q = {
      select() { return q; },
      eq(col, val) { filters.push((r) => r[col] === val); return q; },
      order(col) { orders.push(col); return q; },
      insert(rows) { op = "insert"; payload = rows; return q; },
      upsert(row, o) { op = "upsert"; payload = row; opts = o ?? {}; return q; },
      delete() { op = "delete"; return q; },
      update(row) { op = "update"; payload = row; return q; },
      single() { single = true; return q; },
      maybeSingle() { single = "maybe"; return q; },
      then(resolve, reject) {
        try { resolve(run()); } catch (e) { reject(e); }
      },
    };
    const now = () => new Date(Date.now() + ++seq).toISOString();
    function run() {
      calls.push({ table: name, op });
      const rows = db[name];
      if (op === "insert") {
        const list = (Array.isArray(payload) ? payload : [payload]).map((r) => ({ id: `id${++seq}`, ...r }));
        rows.push(...list);
        return { data: list, error: null };
      }
      if (op === "upsert") {
        const keys = (opts.onConflict ?? "id").split(",");
        let row = rows.find((r) => keys.every((k) => r[k] === payload[k]));
        if (row) Object.assign(row, payload, { updated_at: now() });
        else rows.push((row = { id: `id${++seq}`, ...payload, updated_at: now() }));
        return { data: single ? row : [row], error: null };
      }
      let hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "delete") {
        db[name] = rows.filter((r) => !hit.includes(r));
        return { data: null, error: null };
      }
      if (op === "update") {
        hit.forEach((r) => Object.assign(r, payload));
        return { data: hit, error: null };
      }
      for (const col of [...orders].reverse()) hit = [...hit].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0));
      if (single) return { data: hit[0] ?? null, error: null };
      return { data: hit, error: null };
    }
    return q;
  };
  return { from, db, calls };
}
