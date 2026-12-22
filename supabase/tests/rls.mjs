// Applies every migration to an in-memory Postgres (PGlite) with a stand-in
// for Supabase's auth schema, then checks the row-level security rules as
// different users. Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { readdirSync, readFileSync } from "node:fs";

const db = new PGlite({ extensions: { citext } });
const dir = new URL("../migrations/", import.meta.url);
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

// Minimal stand-in for Supabase's auth schema and API roles.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
for (const f of migrations) await db.exec(readFileSync(new URL(f, dir), "utf8"));
console.log(`✓ ${migrations.length} migration(s) applied`);

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";
await db.exec(`
  insert into auth.users values
   ('${A}','ana@x.com','{"full_name":"Ana","avatar_url":"http://a"}'),
   ('${B}','ben@x.com','{"name":"Ben"}'),
   ('${C}','cy@x.com','{}');
`);

let fails = 0;
async function as(user, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
async function expectRows(label, user, sql, n) {
  try {
    const r = await as(user, sql);
    const ok = r.rows.length === n || r.affectedRows === n;
    if (!ok) fails++;
    console.log(`${ok ? "✓" : "✗"} ${label} (${r.rows.length || r.affectedRows || 0}, want ${n})`);
    return r;
  } catch (e) { fails++; console.log(`✗ ${label}: ${e.message}`); }
}
async function expectError(label, user, sql) {
  try { await as(user, sql); fails++; console.log(`✗ ${label}: no error`); }
  catch (e) { console.log(`✓ ${label} — ${e.message.slice(0, 70)}`); }
}

const p = await db.query("select display_name, avatar_url from public.profiles order by id");
console.log("✓ profiles from sign-up:", p.rows.map((r) => r.display_name).join(", "));

// Ana: one private, one followers-only, one public trip.
const ins = (vis) => `insert into public.trips (destination, start_date, end_date, visibility)
  values ('Lisbon, Portugal', '2027-01-10', '2027-01-14', '${vis}') returning id`;
const priv = (await as(A, ins("private"))).rows[0].id;
const foll = (await as(A, ins("followers"))).rows[0].id;
const pub  = (await as(A, ins("public"))).rows[0].id;
await as(A, `insert into public.trip_items (trip_id, day, name, place_id, time_block)
  values ('${pub}','2027-01-10','Belém Tower','ChIJabc','Morning'),('${priv}','2027-01-10','Secret bar','ChIJdef','Evening')`);
await as(B, `insert into public.follows (follower_id, followee_id) values ('${B}','${A}')`);

console.log("\n— Trip visibility");
await expectRows("owner sees all 3", A, "select id from public.trips", 3);
await expectRows("follower sees public + followers", B, "select id from public.trips", 2);
await expectRows("stranger sees public only", C, "select id from public.trips", 1);
await expectRows("signed-out sees public only", null, "select id from public.trips", 1);
await expectRows("stranger can't see private items", C, `select id from public.trip_items where trip_id='${priv}'`, 0);
await expectRows("signed-out sees public items", null, `select id from public.trip_items where trip_id='${pub}'`, 1);

console.log("\n— Writes");
await expectRows("stranger can't edit Ana's trip", C, `update public.trips set destination='Hacked' where id='${pub}'`, 0);
await expectRows("stranger can't delete Ana's trip", C, `delete from public.trips where id='${pub}'`, 0);
await expectError("can't create a trip owned by someone else", C,
  `insert into public.trips (owner_id, destination, start_date, end_date) values ('${A}','X','2027-01-01','2027-01-02')`);
await expectError("can't add items to someone else's trip", C,
  `insert into public.trip_items (trip_id, day, name) values ('${pub}','2027-01-10','Spam')`);
await expectError("owner can't hand a trip to someone else", A, `update public.trips set owner_id='${C}' where id='${pub}'`);
await expectError("signed-out can't write", null,
  `insert into public.trips (destination, start_date, end_date) values ('X','2027-01-01','2027-01-02')`);
await expectError("end before start rejected", A,
  `insert into public.trips (destination, start_date, end_date) values ('X','2027-01-05','2027-01-01')`);

console.log("\n— Profiles");
await expectRows("user edits own profile", B, `update public.profiles set username='ben_travels' where id='${B}'`, 1);
await expectRows("can't edit someone else's profile", C, `update public.profiles set bio='x' where id='${A}'`, 0);
await expectError("bad username rejected", B, `update public.profiles set username='no spaces!' where id='${B}'`);
await expectError("can't insert profiles via API", C, `insert into public.profiles (id) values (gen_random_uuid())`);

console.log("\n— Reviews & rankings");
await as(B, `insert into public.reviews (trip_id, rating, body) values ('${pub}', 5, 'Great plan')`);
await as(C, `insert into public.reviews (trip_id, rating) values ('${pub}', 4)`);
await as(A, `insert into public.reviews (trip_id, rating) values ('${pub}', 5)`); // owner — excluded from ranking
const item = (await as(A, `select id from public.trip_items where trip_id='${pub}'`)).rows[0].id;
await expectRows("item review", C, `insert into public.reviews (trip_id, trip_item_id, rating) values ('${pub}','${item}',3) returning id`, 1);
await expectError("one plan review per person", B, `insert into public.reviews (trip_id, rating) values ('${pub}', 1)`);
await expectError("can't review a private trip you can't see", C, `insert into public.reviews (trip_id, rating) values ('${priv}', 1)`);
await expectError("item must belong to the trip", B, `insert into public.reviews (trip_id, trip_item_id, rating) values ('${foll}','${item}',2)`);
await expectError("rating 1–5 only", B, `insert into public.reviews (trip_id, trip_item_id, rating) values ('${pub}','${item}',6)`);
await expectError("can't review as someone else", C, `insert into public.reviews (author_id, trip_id, trip_item_id, rating) values ('${B}','${pub}','${item}',5)`);
const rank = await expectRows("ranking visible signed-out", null, "select * from public.trip_rankings", 1);
if (rank) {
  const r = rank.rows[0];
  const ok = r.review_count === 2 && Number(r.avg_rating) === 4.5;
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} ranking ignores owner's review: count=${r.review_count} avg=${r.avg_rating} score=${r.score}`);
}

console.log("\n— Community");
await expectRows("post", B, `insert into public.posts (body, tags) values ('Lisbon tips', '{food}') returning id`, 1);
await expectError("can't link a private trip to a post", C, `insert into public.posts (body, trip_id) values ('look', '${priv}')`);
await expectRows("feed visible signed-out", null, "select id from public.posts", 1);
const post = (await as(B, "select id from public.posts")).rows[0].id;
await expectRows("like", C, `insert into public.post_likes (post_id) values ('${post}') returning post_id`, 1);
await expectError("can't like twice", C, `insert into public.post_likes (post_id) values ('${post}')`);
await expectRows("can't delete others' posts", C, `delete from public.posts where id='${post}'`, 0);
await expectError("can't follow as someone else", C, `insert into public.follows values ('${A}','${B}')`);

console.log("\n— Trip data (sync)");
await expectRows("owner saves trip data", A, `insert into public.trip_data (trip_id, kind, value) values ('${pub}', 'budget', '{"expenses":[{"amount":40}]}') returning kind`, 1);
await expectRows("owner reads it back", A, `select kind from public.trip_data where trip_id='${pub}'`, 1);
await expectRows("others can't read it, even on a public trip", B, `select kind from public.trip_data`, 0);
await expectError("signed-out can't read it", null, `select kind from public.trip_data`);
await expectError("others can't write it", C, `insert into public.trip_data (trip_id, kind, value) values ('${pub}', 'budget', '{}')`);
await expectError("kind must be a simple key", A, `insert into public.trip_data (trip_id, kind, value) values ('${pub}', 'bad kind!', '{}')`);
await expectRows("trip keeps the browser's own object", A, `update public.trips set client='{"id":"trip_x","destination":"Lisbon"}' where id='${pub}' returning id`, 1);

console.log("\n— sync_trip");
const syncArgs = (dest, items) => `select public.sync_trip(
  '{"legacy_id":"trip_local1","destination":"${dest}","place_id":"ChIJlis","start_date":"2027-03-01","end_date":"2027-03-03","client":{"id":"trip_local1"}}',
  '[{"day":"2027-03-01","start_place":{"name":"Hotel"},"start_time":540,"meta":{"startTime":540}}]',
  '${JSON.stringify(items)}',
  '[{"kind":"checklist","value":{"done":{"passport":true}}}]') as id`;
const stopA = { day: "2027-03-01", client_key: "ChIJa#0", position: 0, place_id: "ChIJa", name: "Castle", place: { id: "ChIJa" } };
const stopB = { day: "2027-03-01", client_key: "ChIJb#0", position: 1, place_id: "ChIJb", name: "Market", place: { id: "ChIJb" } };
const first = await expectRows("creates a trip from the browser copy", B, syncArgs("Lisbon", [stopA, stopB]), 1);
const tid = first?.rows[0].id;
const before = (await as(B, `select id, client_key from public.trip_items where trip_id='${tid}' order by position`)).rows;
await as(C, `update public.trips set visibility='public' where id='${tid}'`); // no effect: not C's trip
await as(B, `update public.trips set visibility='public' where id='${tid}'`);
await as(C, `insert into public.reviews (trip_id, trip_item_id, rating) values ('${tid}', '${before[0].id}', 5)`);
// Reorder (B first), rename the trip, drop nothing.
const again = await expectRows("same browser id updates the same trip", B, syncArgs("Lisbon, Portugal", [{ ...stopB, position: 0 }, { ...stopA, position: 1 }]), 1);
const same = again?.rows[0].id === tid;
if (!same) fails++;
console.log(`${same ? "✓" : "✗"} no duplicate trip`);
const after = (await as(B, `select id, client_key, position from public.trip_items where trip_id='${tid}'`)).rows;
const castle = after.find((r) => r.client_key === "ChIJa#0");
const kept = castle?.id === before[0].id && castle.position === 1;
if (!kept) fails++;
console.log(`${kept ? "✓" : "✗"} reordered stop keeps its id`);
await expectRows("stop review survives the sync", C, `select id from public.reviews where trip_item_id='${before[0].id}'`, 1);
await expectRows("visibility set in the app is kept", null, `select id from public.trips where id='${tid}'`, 1);
await as(B, `select public.sync_trip('{"legacy_id":"trip_local1","destination":"Lisbon","start_date":"2027-03-01","end_date":"2027-03-03","visibility":"private"}')`);
await expectRows("visibility from the browser copy applies", null, `select id from public.trips where id='${tid}'`, 0);
await as(B, `update public.trips set visibility='public' where id='${tid}'`);
await as(B, syncArgs("Lisbon, Portugal", [stopB]));
await expectRows("removed stop is deleted", B, `select id from public.trip_items where trip_id='${tid}'`, 1);
await expectRows("days and data saved", B, `select 1 from public.trip_days d join public.trip_data x using (trip_id) where trip_id='${tid}'`, 1);
await expectError("signed-out can't sync", null, syncArgs("X", []));
const theirs = await as(C, syncArgs("Porto", []));
const separate = theirs.rows[0].id !== tid;
if (!separate) fails++;
console.log(`${separate ? "✓" : "✗"} same browser id from another user is a separate trip`);

console.log("\n— Feed & notifications (one call)");
{
  const fp = await expectRows("feed page works signed-out", null, "select public.feed_page() as f", 1);
  const posts = fp?.rows[0].f ?? [];
  const p0 = posts[0] ?? {};
  const shaped = posts.length >= 1 && p0.author?.id && Array.isArray(p0.likes) && Array.isArray(p0.comments);
  if (!shaped) fails++;
  console.log(`${shaped ? "✓" : "✗"} posts come with author, likes and comments`);
  const tagged = (await as(null, "select public.feed_page(p_tag => 'food') as f")).rows[0].f.length;
  const none = (await as(null, "select public.feed_page(p_tag => 'nope') as f")).rows[0].f.length;
  const ok = tagged >= 1 && none === 0;
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} tag filter (${tagged} / ${none})`);
  const capped = (await as(null, "select jsonb_array_length(public.feed_page(p_limit => 100000)) n")).rows[0].n <= 50;
  if (!capped) fails++;
  console.log(`${capped ? "✓" : "✗"} page size capped`);

  // B's post was liked by C earlier; C also follows nobody. Add a comment by C.
  const postId = (await as(B, "select id from public.posts limit 1")).rows[0].id;
  await as(C, `insert into public.post_comments (post_id, body) values ('${postId}', 'Nice!')`);
  await as(C, `insert into public.follows (follower_id, followee_id) values ('${C}', '${B}')`);
  const act = (await as(B, "select public.my_activity() a")).rows[0].a;
  const kinds = act.map((e) => e.kind).sort().join(",");
  const actOk = kinds === "comment,follow,like" && act.every((e) => e.who?.id === C);
  if (!actOk) fails++;
  console.log(`${actOk ? "✓" : "✗"} my_activity: ${kinds}`);
  const theirs = (await as(C, "select public.my_activity() a")).rows[0].a.length === 0;
  if (!theirs) fails++;
  console.log(`${theirs ? "✓" : "✗"} activity is only about your own posts`);
  await expectError("signed-out can't read activity", null, "select public.my_activity()");
}

console.log("\n— Copies");
{
  // C copies B's public trip (tid from the sync_trip tests).
  const copy = (src, legacy) => `select public.sync_trip('{"legacy_id":"${legacy}","destination":"Lisbon","start_date":"2027-05-01","end_date":"2027-05-03","copied_from":"${src}"}') id`;
  await as(C, copy(tid, "trip_copy1"));
  await as(C, copy(tid, "trip_copy2")); // same person again: still one
  await as(B, copy(tid, "trip_selfcopy")); // owner copying own trip: not counted
  const n = (await as(null, `select copy_count from public.trips where id='${tid}'`)).rows[0]?.copy_count;
  if (n !== 1) fails++;
  console.log(`${n === 1 ? "✓" : "✗"} copy_count counts different people (${n})`);
  await expectError("owners can't set copy_count themselves", B, `update public.trips set copy_count = 999 where id='${tid}'`);
  await expectError("…or insert with one", B, `insert into public.trips (destination, start_date, end_date, copy_count) values ('X','2027-01-01','2027-01-02', 5)`);
  await expectError("who copied stays private", B, "select * from public.trip_copies");
  await as(B, `update public.trips set visibility='private' where id='${tid}'`);
  await as(C, copy(tid, "trip_copy3")); // can't see it now
  const still = (await as(B, `select copy_count from public.trips where id='${tid}'`)).rows[0].copy_count;
  const priv = (await as(C, `select copied_from from public.trips where legacy_id='trip_copy3'`)).rows[0]?.copied_from;
  const hidden = still === 1 && priv === null;
  if (!hidden) fails++;
  console.log(`${hidden ? "✓" : "✗"} copying a trip you can't see doesn't link or count`);
  await as(B, `update public.trips set visibility='public' where id='${tid}'`);
}

console.log("\n— View-only share links");
{
  const link = await expectRows("owner makes a link", B, `insert into public.trip_share_links (trip_id) values ('${tid}') returning token`, 1);
  const token = link?.rows[0].token;
  await as(B, `update public.trips set visibility='private' where id='${tid}'`);
  // Stop with private details, to check they're stripped.
  await as(B, `select public.sync_trip('{"legacy_id":"trip_local1","destination":"Lisbon, Portugal","start_date":"2027-03-01","end_date":"2027-03-03"}', '[]',
    '[{"day":"2027-03-01","client_key":"ChIJb#0","position":0,"place_id":"ChIJb","name":"Market","place":{"id":"ChIJb","name":"Market","booked":true,"note":"door code 1234","bookedVia":"OpenTable"}}]',
    '[{"kind":"budget","value":{"budget":900}}]')`);
  const got = (await as(null, `select public.trip_by_share_link('${token}') t`)).rows[0].t;
  const ok = got?.trip?.destination === "Lisbon, Portugal" && got.items.length === 1;
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} anyone with the link sees the plan of a private trip`);
  const place = got?.items[0]?.place ?? {};
  const clean = !("note" in place) && !("booked" in place) && !("bookedVia" in place) && place.name === "Market"
    && !JSON.stringify(got).includes("900") && !("visibility" in got.trip);
  if (!clean) fails++;
  console.log(`${clean ? "✓" : "✗"} no notes, bookings or budget in the shared plan`);
  const wrong = (await as(null, `select public.trip_by_share_link('00000000000000000000000000000000') t`)).rows[0].t;
  if (wrong !== null) fails++;
  console.log(`${wrong === null ? "✓" : "✗"} a wrong token gets nothing`);
  await expectError("others can't make links to your trip", C, `insert into public.trip_share_links (trip_id) values ('${tid}')`);
  await expectRows("others can't list your links", C, `select token from public.trip_share_links`, 0);
  await expectRows("others can't turn your link off", C, `update public.trip_share_links set revoked_at = now() where token='${token}'`, 0);
  await expectRows("owner turns it off", B, `update public.trip_share_links set revoked_at = now() where token='${token}' returning token`, 1);
  const off = (await as(null, `select public.trip_by_share_link('${token}') t`)).rows[0].t;
  if (off !== null) fails++;
  console.log(`${off === null ? "✓" : "✗"} a turned-off link stops working`);
  await expectError("owners can't change a link's trip", B, `update public.trip_share_links set trip_id = gen_random_uuid() where token='${token}'`);
}

console.log("\n— Per-change saving");
{
  const mk = (await as(C, `select public.sync_trip('{"legacy_id":"trip_pc","destination":"Rome","start_date":"2027-06-01","end_date":"2027-06-03"}',
    '[]', '[{"day":"2027-06-01","client_key":"ChIJa#0","position":0,"place_id":"ChIJa","name":"Colosseum","place":{"id":"ChIJa","name":"Colosseum"}},{"day":"2027-06-01","client_key":"ChIJb#0","position":1,"place_id":"ChIJb","name":"Forum","place":{"id":"ChIJb","name":"Forum"}}]') id`)).rows[0].id;
  const items0 = (await as(C, `select id, client_key from public.trip_items where trip_id='${mk}' order by position`)).rows;
  const t0 = (await as(C, `select updated_at from public.trips where id='${mk}'`)).rows[0].updated_at;

  // Device 1 edits the Colosseum; device 2 adds a stop. Neither sends the whole trip.
  await as(C, `select public.apply_trip_changes('${mk}', p_items => '[{"day":"2027-06-01","client_key":"ChIJa#0","position":0,"place_id":"ChIJa","name":"Colosseum (8am)","place":{"id":"ChIJa","name":"Colosseum (8am)"}}]')`);
  const r = (await as(C, `select public.apply_trip_changes('${mk}', p_items => '[{"day":"2027-06-02","client_key":"ChIJc#0","position":0,"place_id":"ChIJc","name":"Vatican","place":{"id":"ChIJc","name":"Vatican"}}]', p_data => '[{"kind":"checklist","value":{"done":{"tickets":true}}}]') r`)).rows[0].r;
  const rows = (await as(C, `select id, client_key, name from public.trip_items where trip_id='${mk}' order by day, position`)).rows;
  const ok = rows.length === 3 && rows[0].name === "Colosseum (8am)" && rows[0].id === items0[0].id && rows[2].name === "Vatican";
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} edits to different stops both survive, ids kept`);
  const gotId = r.items.length === 1 && r.items[0].client_key === "ChIJc#0" && r.items[0].id === rows[2].id;
  if (!gotId) fails++;
  console.log(`${gotId ? "✓" : "✗"} returns the new stop's id`);
  const bumped = Date.parse(r.updated_at) >= Date.parse(t0);
  if (!bumped) fails++;
  console.log(`${bumped ? "✓" : "✗"} a stop change bumps the trip's updated_at (for live updates)`);

  await as(C, `select public.apply_trip_changes('${mk}', p_item_deletes => array['${items0[1].id}']::uuid[], p_data_deletes => array['checklist'],
    p_days => '[{"day":"2027-06-01","start_place":{"name":"Hotel"},"start_time":540,"meta":{"startTime":540}}]',
    p_trip => '{"destination":"Rome, Italy","start_date":"2027-06-01","end_date":"2027-06-04","client":{"id":"trip_pc","destination":"Rome, Italy"}}',
    p_profile => '{"vibe":"chill"}', p_profile_set => true)`);
  const after = (await as(C, `select t.destination, t.end_date::text e, t.activity_profile->>'vibe' v, t.visibility,
    (select count(*)::int from public.trip_items where trip_id=t.id) n,
    (select count(*)::int from public.trip_data where trip_id=t.id) d,
    (select start_time from public.trip_days where trip_id=t.id) st
    from public.trips t where id='${mk}'`)).rows[0];
  const ok2 = after.destination === "Rome, Italy" && after.e === "2027-06-04" && after.v === "chill" && after.n === 2 && after.d === 0 && after.st === 540 && after.visibility === "private";
  if (!ok2) fails++;
  console.log(`${ok2 ? "✓" : "✗"} deletes, days, trip fields and trip style apply; visibility untouched`);

  await expectError("others can't change your trip", B, `select public.apply_trip_changes('${mk}', p_data => '[{"kind":"x","value":1}]')`);
  await expectError("signed-out can't either", null, `select public.apply_trip_changes('${mk}')`);
  await expectRows("…or touch its stops directly", B, `update public.trip_items set name='x' where trip_id='${mk}' returning id`, 0);
}

console.log("\n— Sharing: invites and roles");
{
  const D = "00000000-0000-0000-0000-00000000000d";
  const E = "00000000-0000-0000-0000-00000000000e";
  await db.exec(`insert into auth.users values ('${D}','dee@x.com','{"name":"Dee"}'), ('${E}','eve@x.com','{"name":"Eve"}')`);
  // B's trip "Lisbon" (tid), made private for these checks.
  await as(B, `update public.trips set visibility='private' where id='${tid}'`);
  const stopId = (await as(B, `select id from public.trip_items where trip_id='${tid}' limit 1`)).rows[0].id;

  const invite = async (role, extra = "") =>
    (await as(B, `insert into public.trip_invites (trip_id, role${extra ? ", " + extra.split("=")[0] : ""}) values ('${tid}', '${role}'${extra ? ", " + extra.split("=")[1] : ""}) returning token`)).rows[0].token;
  const editT = await invite("editor");
  const sugT = await invite("suggester");
  const viewT = await invite("viewer", "max_uses=1");

  const prev = (await as(null, `select public.invite_preview('${editT}') p`)).rows[0].p;
  const pOk = prev.valid === true && prev.role === "editor" && prev.trip.destination && prev.owner?.display_name === "Ben"
    && "place_id" in prev.trip;
  if (!pOk) fails++;
  console.log(`${pOk ? "✓" : "✗"} invite preview works signed out (who, where, which role)`);
  await expectError("signed-out can't accept", null, `select public.accept_invite('${editT}')`);
  await expectError("others can't create invites to your trip", C, `insert into public.trip_invites (trip_id, role) values ('${tid}', 'editor')`);
  await expectError("…or fake a used-up count", B, `insert into public.trip_invites (trip_id, role, uses) values ('${tid}', 'editor', 5)`);

  await as(C, `select public.accept_invite('${editT}')`);
  await as(D, `select public.accept_invite('${sugT}')`);
  await as(E, `select public.accept_invite('${viewT}')`);
  await expectError("a one-use invite can't be used twice", A, `select public.accept_invite('${viewT}')`);
  const used = (await as(null, `select public.invite_preview('${viewT}') p`)).rows[0].p;
  const usedOk = used.valid === false && used.reason === "used_up";
  if (!usedOk) fails++;
  console.log(`${usedOk ? "✓" : "✗"} preview explains why a link stopped working`);

  for (const [who, name] of [[C, "editor"], [D, "suggester"], [E, "viewer"]]) {
    const r = await as(who, `select id from public.trips where id='${tid}'`);
    if (r.rows.length !== 1) fails++;
    console.log(`${r.rows.length === 1 ? "✓" : "✗"} ${name} sees the private trip`);
  }
  await expectRows("members see each other", E, `select user_id from public.trip_members where trip_id='${tid}'`, 3);
  await expectRows("outsiders don't see members", A, `select user_id from public.trip_members where trip_id='${tid}'`, 0);
  await expectRows("members see the budget and checklist", E, `select kind from public.trip_data where trip_id='${tid}'`, 1);

  // Editor changes the plan, but can't change visibility.
  const ed = await expectRows("editor saves changes", C, `select public.apply_trip_changes('${tid}',
    p_trip => '{"destination":"Lisbon (group)","start_date":"2027-03-01","end_date":"2027-03-03","visibility":"public","client":{"id":"trip_local1","destination":"Lisbon (group)","visibility":"public"}}',
    p_data => '[{"kind":"checklist","value":{"done":{"tickets":true}}}]') r`, 1);
  const t = (await as(B, `select destination, visibility, client->>'visibility' cv from public.trips where id='${tid}'`)).rows[0];
  const visOk = t.destination === "Lisbon (group)" && t.visibility === "private" && t.cv !== "public";
  if (!visOk) fails++;
  console.log(`${visOk ? "✓" : "✗"} editor's change applied, visibility stays the owner's (${t.visibility})`);
  await expectError("suggester can't edit directly", D, `select public.apply_trip_changes('${tid}', p_data => '[{"kind":"x","value":1}]')`);
  await expectError("viewer can't edit directly", E, `select public.apply_trip_changes('${tid}', p_data => '[{"kind":"x","value":1}]')`);
  await expectRows("viewer can't touch stops", E, `update public.trip_items set name='x' where trip_id='${tid}' returning id`, 0);
  await expectRows("editor can't delete the trip", C, `delete from public.trips where id='${tid}' returning id`, 0);
  await expectError("editor can't take the trip over", C, `update public.trips set owner_id='${C}' where id='${tid}'`);

  console.log("\n— Sharing: suggestions");
  const day = "2027-03-01";
  const add = await expectRows("suggester suggests a stop", D, `insert into public.trip_suggestions (trip_id, kind, day, payload, message)
    values ('${tid}', 'add_stop', '${day}', '{"stop":{"id":"ChIJz","name":"Time Out Market","timeBlock":"Evening","location":{"lat":38.7,"lng":-9.14}}}', 'Dinner here?') returning id`, 1);
  const edit = await expectRows("…and an edit to a stop", D, `insert into public.trip_suggestions (trip_id, kind, item_id, payload)
    values ('${tid}', 'edit_stop', '${stopId}', '{"changes":{"note":"Go early","timeBlock":"Morning","owner_id":"hack"}}') returning id`, 1);
  await expectError("viewers can't suggest", E, `insert into public.trip_suggestions (trip_id, kind, message) values ('${tid}', 'comment', 'hi')`);
  await expectError("outsiders can't suggest", A, `insert into public.trip_suggestions (trip_id, kind, message) values ('${tid}', 'comment', 'hi')`);
  await expectError("can't suggest as someone else", D, `insert into public.trip_suggestions (trip_id, author_id, kind, message) values ('${tid}', '${C}', 'comment', 'hi')`);
  await expectError("edit needs a stop of this trip", D, `insert into public.trip_suggestions (trip_id, kind, payload) values ('${tid}', 'edit_stop', '{"changes":{}}')`);
  await expectRows("viewers see suggestions", E, `select id from public.trip_suggestions where trip_id='${tid}'`, 2);
  await expectError("suggesters can't approve", D, `select public.decide_suggestion('${add.rows[0].id}', true)`);

  const before = (await as(B, `select count(*)::int n from public.trip_items where trip_id='${tid}' and day='${day}'`)).rows[0].n;
  const res = (await as(C, `select public.decide_suggestion('${add.rows[0].id}', true) r`)).rows[0].r;
  const added = (await as(B, `select client_key, position, time_block, lat, name from public.trip_items where id='${res.item_id}'`)).rows[0];
  const addOk = res.status === "accepted" && added?.client_key === "ChIJz#0" && added.position === before && added.time_block === "Evening" && added.lat === 38.7;
  if (!addOk) fails++;
  console.log(`${addOk ? "✓" : "✗"} editor accepts: stop added at the end with the browser's key scheme`);
  await as(B, `update public.trip_items set place = place || '{"booked":true,"bookedVia":"OpenTable"}' where id='${stopId}'`);
  await as(B, `select public.decide_suggestion('${edit.rows[0].id}', true)`);
  const edited = (await as(B, `select place, time_block, p.fields from public.trip_items i left join public.trip_item_private p on p.item_id = i.id where i.id='${stopId}'`)).rows[0];
  const editOk = edited.fields?.note === "Go early" && edited.fields.bookedVia === "OpenTable"
    && edited.time_block === "Morning" && !("owner_id" in edited.place) && !("note" in edited.place);
  if (!editOk) fails++;
  console.log(`${editOk ? "✓" : "✗"} owner accepts an edit: only allowed fields change`);
  await expectError("a decided suggestion can't be decided again", B, `select public.decide_suggestion('${add.rows[0].id}', false)`);
  const rm = (await as(D, `insert into public.trip_suggestions (trip_id, kind, item_id) values ('${tid}', 'remove_stop', '${res.item_id}') returning id`)).rows[0].id;
  // The stop gets deleted another way first: the suggestion survives, pointing nowhere.
  await as(C, `select public.apply_trip_changes('${tid}', p_item_deletes => array['${res.item_id}']::uuid[])`);
  const orphan = (await as(D, `select item_id, status from public.trip_suggestions where id='${rm}'`)).rows[0];
  const orphanOk = orphan.item_id === null && orphan.status === "pending";
  if (!orphanOk) fails++;
  console.log(`${orphanOk ? "✓" : "✗"} deleting a stop with a pending suggestion works`);
  const dec = (await as(B, `select public.decide_suggestion('${rm}', true) r`)).rows[0].r;
  if (dec.status !== "accepted") fails++;
  console.log(`${dec.status === "accepted" ? "✓" : "✗"} accepting a removal of an already-removed stop is harmless`);

  console.log("\n— Private stop fields (QA-001) and who changes visibility");
  {
    const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? "✓" : "✗"} ${label}`); };
    const save = (who, place) => as(who, `select public.apply_trip_changes('${tid}', p_items => '${JSON.stringify([{ day, client_key: "priv#0", position: 9, name: "Hotel", place }])}')`);
    const read = async (who) => (await as(who, `select i.id, i.place, p.fields from public.trip_items i
      left join public.trip_item_private p on p.item_id = i.id where i.trip_id='${tid}' and i.client_key='priv#0'`)).rows[0];
    await save(B, { name: "Hotel", note: "door code 4821", booked: true });
    let r = await read(B);
    check(r.fields?.note === "door code 4821" && r.fields.booked === true && !("note" in r.place) && r.place.name === "Hotel", "a new stop's notes and booking are split off");
    await save(C, { name: "Hotel", note: "door code 9999" });
    r = await read(E);
    check(r.fields?.note === "door code 9999" && !("booked" in r.fields) && !("note" in r.place), "saving the stop again replaces them, and members see them");
    await as(B, `update public.trip_items set position = 3 where id='${r.id}'`);
    check((await read(B)).fields?.note === "door code 9999", "moving a stop keeps them");
    await as(B, `update public.trips set visibility='public' where id='${tid}'`);
    r = await read(A);
    check(r && !r.fields && !JSON.stringify(r.place).includes("9999"), "an outsider sees the public stop without them");
    await expectError("signed-out can't read the private table", null, `select * from public.trip_item_private`);
    await as(B, `update public.trips set visibility='private' where id='${tid}'`);
    await expectError("editors can't write the private table directly", C, `update public.trip_item_private set fields='{}'`);
    await save(B, { name: "Hotel" });
    check((await read(B)).fields === null, "clearing them removes them");
    await as(B, `delete from public.trip_items where id='${r.id}'`);
    await expectError("an editor can't make the trip public directly", C, `update public.trips set visibility='public' where id='${tid}'`);
    await expectError("…or through the saved copy the owner's browser sends back", C, `update public.trips set client = coalesce(client, '{}') || '{"visibility":"public"}' where id='${tid}'`);
    await expectRows("an editor can still change other trip fields", C, `update public.trips set title='Spring trip' where id='${tid}' returning id`, 1);
  }

  console.log("\n— Starting points (often the hotel) are for people on the trip");
  {
    const check = (ok, label) => { if (!ok) fails++; console.log(`${ok ? "✓" : "✗"} ${label}`); };
    await as(B, `select public.apply_trip_changes('${tid}', p_days => '[{"day":"${day}","start_place":{"name":"Hotel Avenida"},"start_time":540}]')`);
    const token = (await as(B, `insert into public.trip_share_links (trip_id) values ('${tid}') returning token`)).rows[0].token;
    const link = (await as(null, `select public.trip_by_share_link('${token}') t`)).rows[0].t;
    check(link.days.some((d) => d.day === day && d.start_time === 540) && link.items.length > 0
      && !JSON.stringify(link).includes("Hotel Avenida"), "a view link shows the plan and start time, not the starting point");
    await as(B, `delete from public.trip_share_links where token='${token}'`);
    for (const vis of ["public", "followers"]) {
      await as(B, `update public.trips set visibility='${vis}' where id='${tid}'`);
      if (vis === "followers") await as(A, `insert into public.follows (follower_id, followee_id) values ('${A}', '${B}') on conflict do nothing`);
      const items = (await as(A, `select id from public.trip_items where trip_id='${tid}'`)).rows.length;
      const days = (await as(A, `select * from public.trip_days where trip_id='${tid}'`)).rows.length;
      check(items > 0 && days === 0, `${vis} trip: an outsider sees the stops but not the starting points`);
    }
    await as(B, `update public.trips set visibility='private' where id='${tid}'`);
    for (const [who, name] of [[B, "owner"], [C, "editor"], [E, "viewer"]]) {
      const r = (await as(who, `select start_place from public.trip_days where trip_id='${tid}' and day='${day}'`)).rows[0];
      check(r?.start_place?.name === "Hotel Avenida", `the ${name} still sees them`);
    }
  }

  console.log("\n— Sharing: roles change, people leave");
  await expectRows("owner promotes the viewer", B, `update public.trip_members set role='editor' where trip_id='${tid}' and user_id='${E}' returning user_id`, 1);
  await expectRows("editors can't change roles", C, `update public.trip_members set role='viewer' where trip_id='${tid}' and user_id='${D}' returning user_id`, 0);
  await expectRows("a member leaves", D, `delete from public.trip_members where trip_id='${tid}' and user_id='${D}' returning user_id`, 1);
  await expectRows("…and can't see the private trip anymore", D, `select id from public.trips where id='${tid}'`, 0);
  await expectRows("members can't remove others", C, `delete from public.trip_members where trip_id='${tid}' and user_id='${E}' returning user_id`, 0);
  await expectRows("owner removes someone", B, `delete from public.trip_members where trip_id='${tid}' and user_id='${E}' returning user_id`, 1);
  await expectError("signed-out can't read members", null, `select * from public.trip_members`);
  // A lower-role invite doesn't demote an editor.
  await as(C, `select public.accept_invite('${sugT}')`);
  const role = (await as(C, `select role from public.trip_members where trip_id='${tid}' and user_id='${C}'`)).rows[0].role;
  if (role !== "editor") fails++;
  console.log(`${role === "editor" ? "✓" : "✗"} accepting a lower-role invite keeps the higher role`);
  await as(B, `update public.trip_invites set revoked_at = now() where token='${sugT}'`);
  await expectError("a turned-off invite stops working", A, `select public.accept_invite('${sugT}')`);
  const own = (await as(B, `select public.accept_invite('${editT}') id`)).rows[0].id;
  if (own !== tid) fails++;
  console.log(`${own === tid ? "✓" : "✗"} the owner opening their own link just gets the trip`);
  await as(B, `update public.trips set visibility='public' where id='${tid}'`);
}

console.log("\n— Guest view links & shared rate limits");
{
  const tok = "ab".repeat(16);
  // The server route writes with the secret key; here, as the database owner.
  await db.exec(`insert into public.guest_shares (token, manage_hash, plan) values ('${tok}', '${"c".repeat(64)}',
    '{"trip":{"destination":"Porto","start_date":"2027-05-01","end_date":"2027-05-03"},
      "days":[{"day":"2027-05-01","start_time":600,"start_place":{"name":"secret hotel"}}],
      "items":[{"day":"2027-05-01","position":1,"name":"Bridge","place":{"name":"Bridge","note":"secret","booked":true}},
               {"day":"2027-05-01","position":0,"name":"Café","place":{"name":"Café"}}]}')`);
  const g = (await as(null, `select public.guest_share_by_token('${tok}') g`)).rows[0].g;
  const ok = g?.guest === true && g.trip.destination === "Porto" && g.items[0].name === "Café" && g.owner === null;
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} anyone with a guest link sees the plan, in order`);
  const clean = !JSON.stringify(g).includes("secret") && !("booked" in g.items[1].place);
  if (!clean) fails++;
  console.log(`${clean ? "✓" : "✗"} notes and bookings stripped on the way out too`);
  await expectError("nobody reads guest_shares directly", B, "select * from public.guest_shares");
  await expectError("…or writes it", null, `insert into public.guest_shares (token, manage_hash, plan) values ('${"d".repeat(32)}', '${"e".repeat(64)}', '{}')`);
  await db.exec(`update public.guest_shares set expires_at = now() - interval '1 second' where token='${tok}'`);
  const gone = (await as(null, `select public.guest_share_by_token('${tok}') g`)).rows[0].g;
  if (gone !== null) fails++;
  console.log(`${gone === null ? "✓" : "✗"} an expired guest link stops working`);

  await expectError("nobody calls hit_rate_limit but the server", B, "select public.hit_rate_limit('x', 1, 60)");
  await expectError("…not signed out either", null, "select public.hit_rate_limit('x', 1, 60)");
  const hit = async () => (await db.query("select public.hit_rate_limit('k:1.2.3.4', 2, 60) r")).rows[0].r;
  const r1 = await hit(), r2 = await hit(), r3 = await hit();
  const rlOk = r1.allowed && r2.allowed && !r3.allowed && r3.retry_after >= 1;
  if (!rlOk) fails++;
  console.log(`${rlOk ? "✓" : "✗"} rate limit counts across calls (${[r1, r2, r3].map((r) => r.allowed).join(", ")})`);
  await db.exec("update public.rate_limits set reset_at = now() - interval '1 second'");
  const fresh = await hit();
  if (!fresh.allowed) fails++;
  console.log(`${fresh.allowed ? "✓" : "✗"} a new window starts fresh`);
}

console.log("\n— Notifications, settings, reports");
{
  const D = "00000000-0000-0000-0000-00000000000d";
  const check = (label, ok) => { if (!ok) fails++; console.log(`${ok ? "✓" : "✗"} ${label}`); };
  const kinds = async (who) => (await as(who, "select kind, actor_id, data from public.notifications")).rows;
  const bN = await kinds(B), cN = await kinds(C), dN = await kinds(D), aN = await kinds(A);
  check("owner hears when people join their trip", bN.filter((n) => n.kind === "member_joined").length >= 3);
  check("…and when someone suggests", bN.some((n) => n.kind === "suggestion" && n.actor_id === D && n.data.trip));
  check("editors hear about suggestions too", cN.some((n) => n.kind === "suggestion"));
  check("authors hear back when a suggestion is decided", dN.some((n) => n.kind === "suggestion_decided" && typeof n.data.accepted === "boolean"));
  const handled = (await as(C, "select data->>'suggestion_id' s, read_at from public.notifications where kind='suggestion'")).rows;
  const decidedIds = (await db.query("select id::text from public.trip_suggestions where status <> 'pending'")).rows.map((r) => r.id);
  check("a handled suggestion is marked read for every editor", handled.filter((n) => decidedIds.includes(n.s)).every((n) => n.read_at));
  const sid = (await as(C, `insert into public.trip_suggestions (trip_id, kind, message) select trip_id, 'comment', 'oops' from public.trip_members where user_id='${C}' limit 1 returning id`)).rows[0].id;
  check("…the owner was told", (await db.query(`select 1 from public.notifications where data->>'suggestion_id'='${sid}'`)).rows.length > 0);
  await as(C, `delete from public.trip_suggestions where id='${sid}'`);
  check("a withdrawn suggestion takes its notifications with it", (await db.query(`select 1 from public.notifications where data->>'suggestion_id'='${sid}'`)).rows.length === 0);
  check("nobody is notified about their own suggestion", !dN.some((n) => n.kind === "suggestion"));
  check("follows notify the person followed", aN.some((n) => n.kind === "follow" && n.actor_id === B));
  await expectRows("you only see your own", A, `select id from public.notifications where user_id <> '${A}'`, 0);
  await expectError("users can't create notifications", A, `insert into public.notifications (user_id, kind) values ('${B}', 'follow')`);
  await expectError("…or call the internal helper", A, `select public.notify('${B}', '${A}', 'follow')`);
  await expectRows("mark yours read", A, `update public.notifications set read_at = now() where user_id = '${A}'`, aN.length);
  await expectError("…but can't rewrite them", A, `update public.notifications set kind = 'like'`);
  await expectRows("can't mark someone else's read", A, `update public.notifications set read_at = now() where user_id = '${B}'`, 0);
  // Unfollow + follow again within a day: one notification, not two.
  await as(B, `delete from public.follows where follower_id='${B}' and followee_id='${A}'`);
  await as(B, `insert into public.follows (follower_id, followee_id) values ('${B}','${A}')`);
  check("repeat follows don't pile up", (await kinds(A)).filter((n) => n.kind === "follow").length === 1);

  await expectRows("save your settings", B, `insert into public.user_settings (email, prefs) values ('{"member_joined": false}', '{"tripSoon": false}') returning user_id`, 1);
  await expectError("…not someone else's", C, `insert into public.user_settings (user_id) values ('${B}')`);
  await expectRows("settings are private", C, `select * from public.user_settings`, 0);
  const w = (await db.query(`select public.wants_email('{}', 'comment') a, public.wants_email('{}', 'like') b,
    public.wants_email('{"enabled": false}', 'comment') c, public.wants_email('{"like": true}', 'like') d`)).rows[0];
  check("email defaults: comments on, likes off, master switch wins", w.a && !w.b && !w.c && w.d);

  await expectError("users can't claim emails", B, "select * from public.claim_notification_emails()");
  const claimed = (await db.query("select * from public.claim_notification_emails(500)")).rows;
  check("the server gets due emails with the address", claimed.length > 0 && claimed.every((r) => r.email?.includes("@")));
  check("…respecting each person's email settings", !claimed.some((r) => r.user_id === B && r.kind === "member_joined"));
  check("…and skipping ones already read in the app", !claimed.some((r) => r.user_id === A));
  check("each email goes out once", (await db.query("select * from public.claim_notification_emails(500)")).rows.length === 0);
  await db.query("select public.release_notification_emails($1)", [[claimed[0].id]]);
  check("a failed send can be retried", (await db.query("select id from public.claim_notification_emails(500)")).rows.length === 1);

  const post = (await as(C, `insert into public.posts (body) values ('Great trip') returning id`)).rows[0].id;
  await expectRows("report a post", B, `insert into public.reports (target_type, target_id, reason) values ('post', '${post}', 'spam')`, 1);
  await expectError("…once", B, `insert into public.reports (target_type, target_id, reason) values ('post', '${post}', 'spam')`);
  await expectError("users can't run the clean-up", B, "select public.purge_old_data()");
  await db.exec(`update public.notifications set created_at = now() - interval '13 months' where user_id='${A}'`);
  const purged = (await db.query("select public.purge_old_data() r")).rows[0].r;
  check("the clean-up removes year-old notifications", purged.notifications > 0 && (await db.query(`select 1 from public.notifications where user_id='${A}'`)).rows.length === 0);
  await expectError("reports aren't readable by users", B, "select * from public.reports");
  await expectError("…and can't be filed as someone else", B, `insert into public.reports (reporter_id, target_type, target_id, reason) values ('${C}', 'post', '${post}', 'spam')`);
}

console.log("\n— Error monitoring");
{
  const row = (msg) => `'{"fingerprint":"${"f".repeat(40)}","source":"client","message":"${msg}","path":"/trips"}'`;
  await db.query(`select public.record_app_error(${row("boom")})`);
  await db.query(`select public.record_app_error(${row("boom")})`);
  const r = (await db.query("select count, message from public.app_errors")).rows[0];
  const ok = r.count === 2 && r.message === "boom";
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} the same error is counted, not duplicated`);
  await expectError("signed-in users can't read errors", B, "select * from public.app_errors");
  await expectError("…or write them", null, `select public.record_app_error(${row("spam")})`);
}

console.log("\n— Cascade");
await db.exec(`delete from auth.users where id='${A}'`);
const left = await db.query(`select count(*)::int n from public.trips where owner_id = '${A}'`);
console.log(`${left.rows[0].n === 0 ? "✓" : "✗"} deleting a user removes their trips`);
if (left.rows[0].n !== 0) fails++;

console.log(fails ? `\n${fails} FAILED` : "\nAll checks passed");
process.exit(fails ? 1 : 0);
