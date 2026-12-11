-- Faster community feed and notifications, copy counts for Top trips, and
-- view-only share links for trips.

-- ── Indexes for notifications ────────────────────────────────────────────
-- "Who followed / liked me in the last 30 days" filters by these pairs.

drop index if exists public.follows_followee_idx;
create index follows_followee_idx on public.follows (followee_id, created_at desc);
create index post_likes_post_idx on public.post_likes (post_id, created_at desc);
-- post_comments already has (post_id, created_at).

-- ── feed_page: a page of the community feed in one call ──────────────────
-- Same shape lib/social.js feed() returned from 4–5 queries: each post with
-- its author, linked trip (null if the reader can't see it), the ids of
-- people who liked it, and its comments with their authors. Runs as the
-- caller, so row-level security still applies.

create function public.feed_page(
  p_tag         text        default null,
  p_destination text        default null,
  p_author_ids  uuid[]      default null,
  p_before      timestamptz default null,
  p_limit       integer     default 20
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with page as (
    select p.*
    from public.posts p
    where (p_tag is null or p.tags @> array[p_tag])
      and (p_destination is null or p.destination ilike '%' || p_destination || '%')
      and (p_author_ids is null or p.author_id = any (p_author_ids))
      and (p_before is null or p.created_at < p_before)
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  )
  select coalesce(jsonb_agg(
    to_jsonb(page) || jsonb_build_object(
      'author', (
        select to_jsonb(a) from (
          select pr.id, pr.username, pr.display_name, pr.avatar_url, pr.bio,
                 pr.home_city, pr.interests, pr.created_at
          from public.profiles pr where pr.id = page.author_id
        ) a
      ),
      'trip', (
        select to_jsonb(t) from (
          select tr.id, tr.owner_id, tr.title, tr.destination, tr.place_id,
                 tr.start_date, tr.end_date, tr.visibility, tr.created_at
          from public.trips tr where tr.id = page.trip_id
        ) t
      ),
      'likes', coalesce((
        select jsonb_agg(l.user_id order by l.created_at)
        from public.post_likes l where l.post_id = page.id
      ), '[]'::jsonb),
      'comments', coalesce((
        select jsonb_agg(
          to_jsonb(c) || jsonb_build_object('author', (
            select to_jsonb(ca) from (
              select pr.id, pr.username, pr.display_name, pr.avatar_url
              from public.profiles pr where pr.id = c.author_id
            ) ca
          ))
          order by c.created_at
        )
        from public.post_comments c where c.post_id = page.id
      ), '[]'::jsonb)
    )
    order by page.created_at desc
  ), '[]'::jsonb)
  from page;
$$;

grant execute on function public.feed_page(text, text, uuid[], timestamptz, integer)
  to anon, authenticated;

-- ── my_activity: notifications in one call ───────────────────────────────
-- New followers, and likes and comments on my posts, since p_since.

create function public.my_activity(p_since timestamptz default now() - interval '30 days')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  events as (
    select 'follow' as kind, f.created_at as at, f.follower_id as who,
           null::uuid as post_id, null::text as body
    from public.follows f, me
    where f.followee_id = me.id and f.created_at >= p_since
    union all
    select 'like', l.created_at, l.user_id, l.post_id, null
    from public.post_likes l
    join public.posts p on p.id = l.post_id, me
    where p.author_id = me.id and l.user_id <> me.id and l.created_at >= p_since
    union all
    select 'comment', c.created_at, c.author_id, c.post_id, c.body
    from public.post_comments c
    join public.posts p on p.id = c.post_id, me
    where p.author_id = me.id and c.author_id <> me.id and c.created_at >= p_since
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'kind', e.kind,
      'at', e.at,
      'post_id', e.post_id,
      'body', e.body,
      'post', (select left(p.body, 60) from public.posts p where p.id = e.post_id),
      'who', (
        select to_jsonb(w) from (
          select pr.id, pr.username, pr.display_name, pr.avatar_url
          from public.profiles pr where pr.id = e.who
        ) w
      )
    )
    order by e.at desc
  ), '[]'::jsonb)
  from (select * from events order by at desc limit 200) e;
$$;

revoke all on function public.my_activity(timestamptz) from public, anon;
grant execute on function public.my_activity(timestamptz) to authenticated;

-- ── Copies ───────────────────────────────────────────────────────────────
-- When someone copies a shared trip into their own trips, the copy records
-- where it came from. The original's copy_count is the number of different
-- people who copied it (copying your own trip, or copying twice, doesn't
-- count). Who copied stays private: trip_copies isn't exposed.

alter table public.trips
  add column copied_from uuid references public.trips (id) on delete set null,
  add column copy_count  integer not null default 0;

create table public.trip_copies (
  source_trip_id uuid not null references public.trips (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (source_trip_id, user_id)
);
alter table public.trip_copies enable row level security; -- no policies, no grants

create function public.record_trip_copy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if new.copied_from is null
     or (tg_op = 'UPDATE' and new.copied_from is not distinct from old.copied_from) then
    return new;
  end if;
  select owner_id into v_owner from public.trips where id = new.copied_from;
  -- Only a trip the copier can see counts (auth.uid() is still the caller).
  if v_owner is null or v_owner = new.owner_id
     or not public.can_view_trip(new.copied_from) then
    return new;
  end if;
  insert into public.trip_copies (source_trip_id, user_id)
  values (new.copied_from, new.owner_id)
  on conflict do nothing;
  if found then
    update public.trips set copy_count = copy_count + 1 where id = new.copied_from;
  end if;
  return new;
end;
$$;

create trigger trips_record_copy
  after insert or update of copied_from on public.trips
  for each row execute function public.record_trip_copy();

-- copy_count is kept by the trigger only: people write trips through
-- column-level grants that leave it out (before, every column was writable).
revoke insert, update on public.trips from authenticated;
grant insert (owner_id, legacy_id, title, destination, place_id, lat, lng,
              start_date, end_date, visibility, cover_photo, activity_profile,
              client, copied_from)
  on public.trips to authenticated;
grant update (title, destination, place_id, lat, lng, start_date, end_date,
              visibility, cover_photo, activity_profile, client, copied_from)
  on public.trips to authenticated;

-- Rankings gain the copy count (columns can only be added at the end).
create or replace view public.trip_rankings
with (security_invoker = true)
as
select
  t.id as trip_id,
  t.owner_id,
  t.destination,
  t.place_id,
  count(r.id)::integer as review_count,
  round(avg(r.rating), 2) as avg_rating,
  round((sum(r.rating) + 3.5 * 5) / (count(r.id) + 5), 3) as score,
  t.copy_count
from public.trips t
join public.reviews r
  on r.trip_id = t.id
 and r.trip_item_id is null
 and r.author_id <> t.owner_id
where t.visibility = 'public'
group by t.id;

-- sync_trip also saves copied_from (from the browser copy's copiedFrom),
-- but only when the source is a trip the user can see.
create or replace function public.sync_trip(
  p_trip  jsonb,
  p_days  jsonb default '[]',
  p_items jsonb default '[]',
  p_data  jsonb default '[]'
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_id   uuid;
  v_from uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if coalesce(p_trip ->> 'legacy_id', '') = '' then
    raise exception 'legacy_id is required';
  end if;

  if (p_trip ->> 'copied_from') ~ '^[0-9a-fA-F-]{36}$'
     and public.can_view_trip((p_trip ->> 'copied_from')::uuid) then
    v_from := (p_trip ->> 'copied_from')::uuid;
  end if;

  insert into public.trips as t
    (owner_id, legacy_id, destination, place_id, start_date, end_date,
     visibility, activity_profile, client, copied_from)
  values
    (v_uid, p_trip ->> 'legacy_id', p_trip ->> 'destination', p_trip ->> 'place_id',
     (p_trip ->> 'start_date')::date, (p_trip ->> 'end_date')::date,
     coalesce((p_trip ->> 'visibility')::public.trip_visibility, 'private'),
     p_trip -> 'activity_profile', p_trip -> 'client', v_from)
  on conflict (owner_id, legacy_id) do update set
    destination      = excluded.destination,
    place_id         = excluded.place_id,
    start_date       = excluded.start_date,
    end_date         = excluded.end_date,
    visibility       = coalesce((p_trip ->> 'visibility')::public.trip_visibility, t.visibility),
    activity_profile = excluded.activity_profile,
    client           = excluded.client,
    copied_from      = coalesce(t.copied_from, excluded.copied_from)
  returning t.id into v_id;

  delete from public.trip_days where trip_id = v_id;
  insert into public.trip_days (trip_id, day, start_place, start_time, meta)
  select v_id, d.day, d.start_place, d.start_time, d.meta
  from jsonb_to_recordset(p_days)
    as d(day date, start_place jsonb, start_time smallint, meta jsonb);

  insert into public.trip_items
    (trip_id, day, client_key, position, place_id, name, category, interest,
     time_block, fixed_time, lat, lng, place)
  select v_id, i.day, i.client_key, i.position, i.place_id, i.name, i.category,
         i.interest, i.time_block, i.fixed_time, i.lat, i.lng,
         coalesce(i.place, '{}')
  from jsonb_to_recordset(p_items)
    as i(day date, client_key text, position integer, place_id text, name text,
         category text, interest text, time_block public.time_block,
         fixed_time smallint, lat double precision, lng double precision,
         place jsonb)
  on conflict (trip_id, day, client_key) do update set
    position   = excluded.position,
    place_id   = excluded.place_id,
    name       = excluded.name,
    category   = excluded.category,
    interest   = excluded.interest,
    time_block = excluded.time_block,
    fixed_time = excluded.fixed_time,
    lat        = excluded.lat,
    lng        = excluded.lng,
    place      = excluded.place;

  delete from public.trip_items ti
  where ti.trip_id = v_id
    and not exists (
      select 1 from jsonb_to_recordset(p_items) as i(day date, client_key text)
      where i.day = ti.day and i.client_key = ti.client_key
    );

  delete from public.trip_data where trip_id = v_id;
  insert into public.trip_data (trip_id, kind, value)
  select v_id, x.kind, x.value
  from jsonb_to_recordset(p_data) as x(kind text, value jsonb);

  return v_id;
end;
$$;

-- Postgres lets everyone run new functions, and Supabase can also grant
-- them to anon by default: keep signed-out visitors out of sync_trip.
revoke all on function public.sync_trip(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.sync_trip(jsonb, jsonb, jsonb, jsonb) to authenticated;
revoke all on function public.record_trip_copy() from public, anon, authenticated;

-- ── View-only share links ────────────────────────────────────────────────
-- A secret link to one trip's day-by-day plan, for people without an
-- account or who aren't followers. Shows destination, dates, starting
-- points and stops; never the budget, checklist or other trip data, and
-- drops booking details and private notes from stops. The owner can turn a
-- link off at any time.

create table public.trip_share_links (
  token       text primary key
              default replace(gen_random_uuid()::text, '-', '')
              check (token ~ '^[0-9a-f]{32}$'),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  created_by  uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

create index trip_share_links_trip_idx on public.trip_share_links (trip_id);

alter table public.trip_share_links enable row level security;

create policy "owners see their trip links" on public.trip_share_links
  for select to authenticated using (public.owns_trip(trip_id));
create policy "owners create trip links" on public.trip_share_links
  for insert to authenticated
  with check (public.owns_trip(trip_id) and created_by = (select auth.uid()));
create policy "owners turn trip links off" on public.trip_share_links
  for update to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));
create policy "owners delete trip links" on public.trip_share_links
  for delete to authenticated using (public.owns_trip(trip_id));

grant select, insert, delete on public.trip_share_links to authenticated;
grant update (revoked_at) on public.trip_share_links to authenticated;

-- Anyone holding a live token gets the plan. security definer because the
-- reader usually can't see the trip under row-level security; the token is
-- the permission, and only plan fields are returned.
create function public.trip_by_share_link(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'trip', jsonb_build_object(
      'id', t.id,
      'title', t.title,
      'destination', t.destination,
      'place_id', t.place_id,
      'start_date', t.start_date,
      'end_date', t.end_date,
      'activity_profile', t.activity_profile
    ),
    'owner', (
      select jsonb_build_object('username', pr.username, 'display_name', pr.display_name,
                                'avatar_url', pr.avatar_url)
      from public.profiles pr where pr.id = t.owner_id
    ),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'start_place', d.start_place,
                                          'start_time', d.start_time) order by d.day)
      from public.trip_days d where d.trip_id = t.id
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', i.id, 'day', i.day, 'position', i.position, 'place_id', i.place_id,
          'name', i.name, 'category', i.category, 'time_block', i.time_block,
          'fixed_time', i.fixed_time, 'lat', i.lat, 'lng', i.lng,
          'place', i.place - 'booked' - 'bookedVia' - 'note' - 'notes'
                           - 'confirmation' - 'bookingRef' - 'price' - 'cost'
        )
        order by i.day, i.position
      )
      from public.trip_items i where i.trip_id = t.id
    ), '[]'::jsonb)
  )
  from public.trip_share_links l
  join public.trips t on t.id = l.trip_id
  where l.token = p_token
    and l.revoked_at is null;
$$;

revoke all on function public.trip_by_share_link(text) from public;
-- (anon and authenticated get it back on the next line: the link is meant
-- for people without an account.)
grant execute on function public.trip_by_share_link(text) to anon, authenticated;
