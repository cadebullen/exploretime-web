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

console.log("\n— Cascade");
await db.exec(`delete from auth.users where id='${A}'`);
const left = await db.query(`select count(*)::int n from public.trips where owner_id = '${A}'`);
console.log(`${left.rows[0].n === 0 ? "✓" : "✗"} deleting a user removes their trips`);
if (left.rows[0].n !== 0) fails++;

console.log(fails ? `\n${fails} FAILED` : "\nAll checks passed");
process.exit(fails ? 1 : 0);
