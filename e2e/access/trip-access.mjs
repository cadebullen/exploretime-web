// QA: who can reach which trips. An adversarial pass over the database rules,
// separate from supabase/tests/rls.mjs (the backend agent's own checks): each
// check is something a stranger or a lower role tries and must NOT manage.
// Runs every migration on an in-memory Postgres (PGlite); no real data.
//   npm run test:access
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { readdirSync, readFileSync } from "node:fs";

const db = new PGlite({ extensions: { citext } });
const dir = new URL("../../supabase/migrations/", import.meta.url);
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(new URL(f, dir), "utf8"));
}

// Owner Ana; on her private trip: Ben edits, Cy suggests, Dee views.
// Eve is a stranger. null = signed out.
const id = (c) => `00000000-0000-0000-0000-00000000000${c}`;
const [ANA, BEN, CY, DEE, EVE] = ["a", "b", "c", "d", "e"].map(id);
await db.exec(`insert into auth.users (id, email) values
  ('${ANA}','ana@qa.test'),('${BEN}','ben@qa.test'),('${CY}','cy@qa.test'),('${DEE}','dee@qa.test'),('${EVE}','eve@qa.test')`);

async function as(user, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try { return await db.query(sql); } finally { await db.exec("reset role"); }
}

const results = [];
const record = (ok, label, detail = "") => {
  results.push({ ok, label });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? ` (${detail})` : ""}`);
};
// The attempt must fail with an error, or change/return nothing.
async function denied(label, user, sql) {
  try {
    const r = await as(user, sql);
    const n = r.affectedRows || r.rows.length;
    record(n === 0, label, n ? `got ${n} row(s)` : "0 rows");
  } catch (e) {
    record(true, label, e.message.slice(0, 60));
  }
}
const one = async (user, sql) => (await as(user, sql)).rows[0];

// ── Setup ──────────────────────────────────────────────────────────────
const trip = (owner, vis) =>
  one(owner, `insert into public.trips (destination, start_date, end_date, visibility)
    values ('Lisbon, Portugal', '2027-03-01', '2027-03-03', '${vis}') returning id`).then((r) => r.id);
const P = await trip(ANA, "private");   // shared with Ben, Cy, Dee
const Q = await trip(ANA, "public");    // Ana's public trip
const R = await trip(BEN, "private");   // Ben's own trip
// Stops carry the whole local stop as `place`, as lib/sync.js itemRow() sends it.
const stop = (t, name) => one(ANA, `insert into public.trip_items (trip_id, day, name, place) values ('${t}', '2027-03-01', '${name}',
  '{"name":"${name}","note":"door code 4821","booked":true,"bookedVia":"Booking.com ref ABC123"}') returning id`).then((r) => r.id);
const pStop = await stop(P, "Hotel Avenida");
await stop(Q, "Hotel Avenida");
await as(ANA, `insert into public.trip_data (trip_id, kind, value) values ('${P}', 'budget', '{"total":2400}'), ('${Q}', 'budget', '{"total":900}')`);

for (const [who, role] of [[BEN, "editor"], [CY, "suggester"], [DEE, "viewer"]]) {
  const { token } = await one(ANA, `insert into public.trip_invites (trip_id, role) values ('${P}', '${role}') returning token`);
  await as(who, `select public.accept_invite('${token}')`);
}
const { token: spareInvite } = await one(ANA, `insert into public.trip_invites (trip_id, role) values ('${P}', 'editor') returning token`);
const { token: link } = await one(ANA, `insert into public.trip_share_links (trip_id) values ('${Q}') returning token`);

// ── Strangers and signed-out visitors can't see a private trip ─────────
console.log("— Private trip, from outside");
for (const [who, name] of [[EVE, "stranger"], [null, "signed-out"]]) {
  for (const t of ["trips", "trip_days", "trip_items", "trip_data", "trip_members", "trip_invites", "trip_suggestions", "trip_share_links"]) {
    const col = t === "trips" ? "id" : "trip_id";
    await denied(`${name} can't read ${t}`, who, `select * from public.${t} where ${col} = '${P}'`);
  }
}
await denied("stranger can't learn the owner's role for it", EVE, `select 1 where public.trip_role_of('${P}') is not null`);

// ── Lower roles can't climb ────────────────────────────────────────────
console.log("\n— Roles");
await denied("viewer can't read invite tokens (would let them join as editor)", DEE, `select token from public.trip_invites where trip_id='${P}'`);
await denied("suggester can't read invite tokens", CY, `select token from public.trip_invites where trip_id='${P}'`);
await denied("editor can't read invite tokens", BEN, `select token from public.trip_invites where trip_id='${P}'`);
await denied("viewer can't make themself editor", DEE, `update public.trip_members set role='editor' where trip_id='${P}' and user_id='${DEE}' returning 1`);
await denied("editor can't change someone's role", BEN, `update public.trip_members set role='editor' where trip_id='${P}' and user_id='${DEE}' returning 1`);
await denied("suggester can't remove someone", CY, `delete from public.trip_members where trip_id='${P}' and user_id='${BEN}' returning 1`);
await denied("stranger can't add themself as a member", EVE, `insert into public.trip_members (trip_id, user_id, role) values ('${P}', '${EVE}', 'editor')`);
await denied("editor can't create invites", BEN, `insert into public.trip_invites (trip_id, role) values ('${P}', 'editor') returning 1`);
await denied("editor can't make a public view link", BEN, `insert into public.trip_share_links (trip_id) values ('${P}') returning 1`);
await denied("stranger can't make a view link to it", EVE, `insert into public.trip_share_links (trip_id) values ('${P}') returning 1`);
await denied("viewer can't suggest", DEE, `insert into public.trip_suggestions (trip_id, kind, message) values ('${P}', 'comment', 'hi') returning 1`);
await denied("suggester can't post as someone else", CY, `insert into public.trip_suggestions (trip_id, author_id, kind, message) values ('${P}', '${DEE}', 'comment', 'from Dee?') returning 1`);
const { id: sug } = await one(CY, `insert into public.trip_suggestions (trip_id, kind, item_id) values ('${P}', 'remove_stop', '${pStop}') returning id`);
await denied("suggester can't accept their own suggestion", CY, `select public.decide_suggestion('${sug}', true)`);
await denied("viewer can't accept a suggestion", DEE, `select public.decide_suggestion('${sug}', true)`);
await denied("stranger can't accept a suggestion", EVE, `select public.decide_suggestion('${sug}', true)`);
await denied("suggester can't change a suggestion's status directly", CY, `update public.trip_suggestions set status='accepted' where id='${sug}' returning 1`);

// ── Writes that sneak data across trips ────────────────────────────────
console.log("\n— Writes");
await denied("stranger can't save changes to it", EVE, `select public.apply_trip_changes('${P}', p_data => '[{"kind":"x","value":1}]')`);
await denied("viewer can't save changes", DEE, `select public.apply_trip_changes('${P}', p_items => '[{"day":"2027-03-01","client_key":"k","position":0,"place":{"name":"x"}}]')`);
await denied("editor can't move a stop into a trip they can't edit", BEN, `update public.trip_items set trip_id='${Q}' where id='${pStop}' returning 1`);
await denied("owner can't push a stop into someone else's trip", ANA, `update public.trip_items set trip_id='${R}' where id='${pStop}' returning 1`);
await denied("owner can't push trip data into someone else's trip", ANA, `update public.trip_data set trip_id='${R}' where trip_id='${P}' returning 1`);
await denied("editor can't push trip data into the owner's other trip", BEN, `update public.trip_data set trip_id='${Q}' where trip_id='${P}' returning 1`);
await denied("stranger can't add a stop", EVE, `insert into public.trip_items (trip_id, day, name) values ('${P}', '2027-03-01', 'spam') returning 1`);
{
  // sync_trip with Ana's trip id or legacy id must not touch her trip.
  const before = (await one(ANA, `select destination from public.trips where id='${P}'`)).destination;
  try {
    await as(EVE, `select public.sync_trip('{"id":"${P}","legacy_id":"x","destination":"Hacked","start_date":"2027-03-01","end_date":"2027-03-02"}')`);
  } catch { /* an error is fine too */ }
  const after = (await one(ANA, `select destination from public.trips where id='${P}'`)).destination;
  record(after === before, "stranger's sync_trip can't overwrite her trip", after);
}

// ── Leaving and removal take access away ───────────────────────────────
console.log("\n— Removal");
await as(ANA, `delete from public.trip_members where trip_id='${P}' and user_id='${DEE}'`);
await denied("removed viewer no longer sees the trip", DEE, `select id from public.trips where id='${P}'`);
await denied("removed viewer no longer sees its stops", DEE, `select id from public.trip_items where trip_id='${P}'`);
await as(ANA, `update public.trip_invites set revoked_at=now() where token='${spareInvite}'`);
await denied("a turned-off invite can't be used", EVE, `select public.accept_invite('${spareInvite}')`);
await denied("…and didn't add the stranger", ANA, `select 1 from public.trip_members where trip_id='${P}' and user_id='${EVE}'`);

// ── Public trips and links: what outsiders can see ─────────────────────
console.log("\n— Public trip and view links");
await denied("stranger can't read a public trip's budget", EVE, `select * from public.trip_data where trip_id='${Q}'`);
await denied("signed-out can't read a public trip's budget", null, `select * from public.trip_data where trip_id='${Q}'`);
{
  const viaLink = JSON.stringify((await one(null, `select public.trip_by_share_link('${link}') t`)).t);
  record(!/door code|ABC123|bookedVia/.test(viaLink), "view link hides stop notes and booking details");
  for (const [who, name] of [[EVE, "stranger"], [null, "signed-out"]]) {
    const rows = (await as(who, `select place from public.trip_items where trip_id='${Q}'`)).rows;
    const leaked = rows.some((r) => /door code|ABC123/.test(JSON.stringify(r.place)));
    record(!leaked, `${name} can't read stop notes and booking details on a public trip`, leaked ? "visible in trip_items.place" : "");
  }
}

// ── QA-001 and its neighbours: every private stop field, every way in ───
console.log("\n— Private stop fields");
{
  const SECRET = /s3cret/;
  const place = JSON.stringify({ name: "Hotel", ...Object.fromEntries(
    ["booked", "bookedVia", "note", "notes", "confirmation", "bookingRef", "price", "cost"].map((k) => [k, `s3cret-${k}`])) });
  const F = await trip(ANA, "followers");
  await as(EVE, `insert into public.follows (follower_id, followee_id) values ('${EVE}', '${ANA}')`);
  // Saved the way the app saves (new, then again over the top), and by a plain update.
  const save = (t) => as(ANA, `select public.apply_trip_changes('${t}', p_items => '${JSON.stringify([
    { day: "2027-03-02", client_key: "s#0", position: 0, name: "Hotel", place: JSON.parse(place) }])}')`);
  for (const t of [Q, F]) {
    await save(t);
    await save(t);
    await as(ANA, `update public.trip_items set place = place || '${place}' where trip_id='${t}'`);
  }
  await as(ANA, `select public.sync_trip('{"legacy_id":"s","destination":"Porto","start_date":"2027-03-01","end_date":"2027-03-02","visibility":"public","client":{"id":"s"}}',
    '[]', '[{"day":"2027-03-01","client_key":"s#0","position":0,"name":"Hotel","place":${place}}]')`);

  const seen = async (who, sql) => {
    try { const r = await as(who, sql); return { rows: r.rows.length, text: JSON.stringify(r.rows) }; }
    catch { return { rows: 0, text: "" }; }
  };
  for (const [who, name, min] of [[EVE, "follower", 4], [CY, "outsider", 3], [null, "signed-out", 3]]) {
    const items = await seen(who, `select * from public.trip_items where trip_id <> '${P}'`);
    record(items.rows >= min && !SECRET.test(items.text), `${name} sees the stops but none of the 8 private fields`, `${items.rows} stops`);
    const priv = await seen(who, `select * from public.trip_item_private where item_id in (select id from public.trip_items where trip_id <> '${P}')`);
    record(priv.rows === 0, `${name} can't read trip_item_private`);
  }
  const owner = await seen(ANA, `select fields from public.trip_item_private p join public.trip_items i on i.id = p.item_id where i.trip_id='${Q}' and client_key='s#0'`);
  record((owner.text.match(/s3cret/g) ?? []).length === 8, "the owner still has all 8 after saving three ways");
  const ben = await seen(BEN, `select fields from public.trip_item_private where item_id='${pStop}'`);
  record(/4821/.test(ben.text), "a member still sees the notes on a shared trip");
  await denied("removed viewer can't read the shared trip's notes", DEE, `select * from public.trip_item_private where item_id='${pStop}'`);
  await denied("owner of another trip can't write someone's notes", BEN, `insert into public.trip_item_private (item_id, fields) values ('${pStop}', '{}') returning 1`);
}
for (const [sql, how] of [
  [`update public.trips set visibility='public' where id='${P}' returning 1`, "directly"],
  [`update public.trips set client = coalesce(client,'{}') || '{"visibility":"public"}' where id='${P}' returning 1`, "through the owner's saved copy"],
]) await denied(`editor can't make the trip public ${how}`, BEN, sql);
{
  await as(BEN, `select public.apply_trip_changes('${P}', p_trip => '{"destination":"Lisbon, Portugal","start_date":"2027-03-01","end_date":"2027-03-03","visibility":"public","client":{"visibility":"public"}}')`).catch(() => {});
  const v = (await one(ANA, `select visibility from public.trips where id='${P}'`)).visibility;
  record(v === "private", "…or by saving it through the app's function", v);
}

// ── Starting points (often a hotel or home address) ───────────────────
console.log("\n— Starting points");
{
  const F = await trip(ANA, "followers");
  for (const t of [P, Q, F]) await as(ANA, `insert into public.trip_days (trip_id, day, start_place, meta)
    values ('${t}', '2027-03-01', '{"name":"h0me address"}', '{"startTime":540}')
    on conflict (trip_id, day) do update set start_place = excluded.start_place`);
  for (const [who, name] of [[EVE, "follower"], [CY, "outsider"], [null, "signed-out"]]) {
    await denied(`${name} can't read starting points on public or followers-only trips`, who, `select * from public.trip_days where trip_id in ('${Q}', '${F}')`);
  }
  const viaLink = JSON.stringify((await one(null, `select public.trip_by_share_link('${link}') t`)).t);
  record(!/h0me/.test(viaLink), "view link hides the starting point");
  record((await as(BEN, `select 1 from public.trip_days where trip_id='${P}' and start_place::text like '%h0me%'`)).rows.length === 1, "a member still sees it on a shared trip");
}

// ── Other people's private tables ──────────────────────────────────────
console.log("\n— Private tables");
await denied("stranger can't read guest share copies", EVE, `select * from public.guest_shares`);
await denied("signed-out can't read guest share copies", null, `select * from public.guest_shares`);
await denied("users can't read reports", EVE, `select * from public.reports`);
await denied("users can't read others' settings", EVE, `select * from public.user_settings where user_id='${ANA}'`);
await denied("users can't create settings for someone else", EVE, `insert into public.user_settings (user_id) values ('${ANA}') returning 1`);
await denied("users can't read others' notifications", EVE, `select * from public.notifications where user_id='${ANA}'`);
await denied("users can't read error reports", EVE, `select * from public.app_errors`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} access checks hold`);
if (failed.length) {
  console.log("Failed:\n" + failed.map((f) => `  ✗ ${f.label}`).join("\n"));
  process.exit(1);
}
