// An in-memory stand-in for the Supabase account, for the sync tests.
// Follows the same rules as the real database functions (sync_trip,
// apply_trip_changes) closely enough to test merging, and sends Realtime
// events to subscribed clients like Supabase does.
//
//   const server = new FakeServer();
//   const sb = server.client();      // one browser's supabase client
//   sb.signIn("user-1");
//   server.offline = true;           // every call fails

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

// What the real database does to JSON: object keys come back reordered.
function jsonb(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(jsonb);
  return Object.fromEntries(Object.keys(v).sort().reverse().map((k) => [k, jsonb(v[k])]));
}
const clone = (v) => (v === undefined ? undefined : jsonb(JSON.parse(JSON.stringify(v))));

export class FakeServer {
  constructor() {
    this.trips = new Map(); // id -> row (with trip_days, trip_items, trip_data arrays)
    this.channels = new Set();
    this.offline = false;
    this.calls = [];
    this.clock = Date.parse("2026-12-11T00:00:00Z");
  }

  now() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  tripsOf(userId) {
    return [...this.trips.values()].filter((t) => t.owner_id === userId);
  }

  byLegacy(userId, legacyId) {
    return this.tripsOf(userId).find((t) => t.legacy_id === legacyId);
  }

  emit(eventType, row) {
    const payload = {
      eventType,
      new: eventType === "DELETE" ? {} : { id: row.id, legacy_id: row.legacy_id, owner_id: row.owner_id, updated_at: row.updated_at },
      old: { id: row.id },
    };
    for (const ch of this.channels) {
      if (ch.owner === row.owner_id) setTimeout(() => ch.handler(clone(payload)), 0);
    }
  }

  // ── The two database functions ─────────────────────────────────────────

  syncTrip(userId, snap) {
    const p = clone(snap);
    let row = this.byLegacy(userId, p.p_trip.legacy_id);
    const isNew = !row;
    if (isNew) {
      row = { id: uuid(), owner_id: userId, legacy_id: p.p_trip.legacy_id, visibility: "private", trip_days: [], trip_items: [], trip_data: [], copied_from: null };
      this.trips.set(row.id, row);
    }
    Object.assign(row, {
      destination: p.p_trip.destination,
      place_id: p.p_trip.place_id,
      start_date: p.p_trip.start_date,
      end_date: p.p_trip.end_date,
      visibility: p.p_trip.visibility ?? row.visibility,
      activity_profile: p.p_trip.activity_profile,
      client: p.p_trip.client,
    });
    row.trip_days = p.p_days;
    const keep = [];
    for (const it of p.p_items) {
      const old = row.trip_items.find((x) => x.day === it.day && x.client_key === it.client_key);
      keep.push({ ...it, id: old?.id ?? uuid() });
    }
    row.trip_items = keep;
    row.trip_data = p.p_data;
    row.updated_at = this.now();
    this.emit(isNew ? "INSERT" : "UPDATE", row);
    return row.id;
  }

  applyChanges(userId, args) {
    const a = clone(args);
    const row = this.trips.get(a.p_trip_id);
    if (!row || row.owner_id !== userId) return { error: { code: "P0002", message: "trip not found" } };
    if (a.p_trip) {
      Object.assign(row, {
        destination: a.p_trip.destination,
        place_id: a.p_trip.place_id,
        start_date: a.p_trip.start_date,
        end_date: a.p_trip.end_date,
        visibility: a.p_trip.visibility ?? row.visibility,
        client: a.p_trip.client,
      });
    }
    if (a.p_profile_set) row.activity_profile = a.p_profile;
    row.trip_days = row.trip_days.filter((d) => !(a.p_day_deletes ?? []).includes(d.day));
    for (const d of a.p_days ?? []) {
      row.trip_days = row.trip_days.filter((x) => x.day !== d.day).concat([d]);
    }
    row.trip_items = row.trip_items.filter((i) => !(a.p_item_deletes ?? []).includes(i.id));
    const saved = [];
    for (const it of a.p_items ?? []) {
      const old = row.trip_items.find((x) => x.day === it.day && x.client_key === it.client_key);
      const id = old?.id ?? uuid();
      row.trip_items = row.trip_items.filter((x) => x !== old).concat([{ ...it, id }]);
      saved.push({ id, day: it.day, client_key: it.client_key });
    }
    row.trip_data = row.trip_data.filter((x) => !(a.p_data_deletes ?? []).includes(x.kind));
    for (const x of a.p_data ?? []) {
      row.trip_data = row.trip_data.filter((y) => y.kind !== x.kind).concat([x]);
    }
    row.updated_at = this.now();
    this.emit("UPDATE", row);
    return { data: clone({ updated_at: row.updated_at, items: saved }), error: null };
  }

  deleteByLegacy(userId, legacyId) {
    const row = this.byLegacy(userId, legacyId);
    if (row) {
      this.trips.delete(row.id);
      this.emit("DELETE", row);
    }
  }

  // ── A supabase client for one browser ──────────────────────────────────

  client() {
    const server = this;
    let listener = null;
    let userId = null;
    const fail = () => ({ data: null, error: { message: "offline" } });
    const sortedRow = (row) => ({ ...clone(row), trip_items: clone([...row.trip_items].sort((x, y) => x.day.localeCompare(y.day) || x.position - y.position)) });

    const sb = {
      server,
      get userId() {
        return userId;
      },
      auth: {
        onAuthStateChange(fn) {
          listener = fn;
          return { data: { subscription: { unsubscribe() {} } } };
        },
        async signOut() {
          userId = null;
          listener?.("SIGNED_OUT", null);
        },
      },
      signIn(id) {
        userId = id;
        listener?.("SIGNED_IN", { user: { id } });
      },
      async rpc(name, args) {
        server.calls.push(name);
        if (server.offline) return fail();
        if (name === "sync_trip") return { data: server.syncTrip(userId, args), error: null };
        if (name === "apply_trip_changes") return server.applyChanges(userId, args);
        throw new Error(`unexpected rpc ${name}`);
      },
      from(table) {
        if (table !== "trips") throw new Error(`unexpected table ${table}`);
        return {
          select: () => ({
            eq: (col, val) => ({
              order: async () =>
                server.offline ? fail() : { data: server.tripsOf(val).map(sortedRow), error: null },
              maybeSingle: async () => {
                if (server.offline) return fail();
                const row = server.trips.get(val);
                return { data: row && row.owner_id === userId ? sortedRow(row) : null, error: null };
              },
            }),
          }),
          delete: () => ({
            eq: async (col, val) => {
              if (server.offline) return fail();
              server.deleteByLegacy(userId, val);
              return { error: null };
            },
          }),
        };
      },
      channel() {
        const ch = { owner: userId, handler: () => {} };
        return {
          on(_kind, filter, handler) {
            ch.owner = filter.filter.replace("owner_id=eq.", "");
            ch.handler = handler;
            return this;
          },
          subscribe() {
            server.channels.add(ch);
            this._ch = ch;
            return this;
          },
        };
      },
      removeChannel(c) {
        server.channels.delete(c?._ch);
      },
    };
    return sb;
  }
}
