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

console.log("\n— Cascade");
await db.exec(`delete from auth.users where id='${A}'`);
const left = await db.query(`select count(*)::int n from public.trips where owner_id = '${A}'`);
console.log(`${left.rows[0].n === 0 ? "✓" : "✗"} deleting a user removes their trips`);
if (left.rows[0].n !== 0) fails++;

console.log(fails ? `\n${fails} FAILED` : "\nAll checks passed");
process.exit(fails ? 1 : 0);
