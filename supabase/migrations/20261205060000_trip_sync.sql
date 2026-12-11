-- Storage sync: lets every trip in the browser's local storage live in
-- Supabase too, so signed-in users get their trips on any device.
--
-- - trips.client / trip_days.meta keep the browser's own objects as-is, so a
--   trip pulled onto another device comes back exactly as it was saved.
-- - trip_data holds the other per-trip data the pages keep under
--   tripData:<tripId>:<kind> (checklist, budget, travelers, ratings, tips,
--   ideas, bookingOwners, today:<date>, …).

alter table public.trips
  add column client jsonb check (pg_column_size(client) <= 16384);

alter table public.trip_days
  add column meta jsonb check (pg_column_size(meta) <= 8192);

create table public.trip_data (
  trip_id     uuid not null references public.trips (id) on delete cascade,
  kind        text not null check (kind ~ '^[A-Za-z0-9_:.-]{1,80}$'),
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (trip_id, kind),
  check (pg_column_size(value) <= 262144)
);

create trigger trip_data_touch before update on public.trip_data
  for each row execute function public.touch_updated_at();

alter table public.trip_data enable row level security;

-- Owner only, even on public trips: budgets, expenses and checklists are
-- personal. Share pieces of it deliberately later (e.g. a public tips list).
create policy "owners read trip data" on public.trip_data
  for select to authenticated using (public.owns_trip(trip_id));
create policy "owners write trip data" on public.trip_data
  for all to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));

grant select, insert, update, delete on public.trip_data to authenticated;

-- ── Stable keys for stops ────────────────────────────────────────────────
-- The browser has no row ids for stops, so each gets a key from its place
-- id and how many times that place already appears that day ("ChIJ…#0").
-- Syncing updates rows by this key instead of replacing them, so a stop
-- keeps its id (and its reviews) when the day is reordered or edited.

alter table public.trip_items
  add column client_key text check (char_length(client_key) <= 320);

create unique index trip_items_client_key
  on public.trip_items (trip_id, day, client_key);

-- ── sync_trip: save one whole trip from the browser in one transaction ───
-- Runs as the caller (security invoker), so row-level security still
-- decides what they may write. Visibility comes from the browser copy
-- (set by the Share dialog); when the copy has none, it isn't changed.

create function public.sync_trip(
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
  v_uid uuid := (select auth.uid());
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if coalesce(p_trip ->> 'legacy_id', '') = '' then
    raise exception 'legacy_id is required';
  end if;

  insert into public.trips as t
    (owner_id, legacy_id, destination, place_id, start_date, end_date,
     visibility, activity_profile, client)
  values
    (v_uid, p_trip ->> 'legacy_id', p_trip ->> 'destination', p_trip ->> 'place_id',
     (p_trip ->> 'start_date')::date, (p_trip ->> 'end_date')::date,
     coalesce((p_trip ->> 'visibility')::public.trip_visibility, 'private'),
     p_trip -> 'activity_profile', p_trip -> 'client')
  on conflict (owner_id, legacy_id) do update set
    destination      = excluded.destination,
    place_id         = excluded.place_id,
    start_date       = excluded.start_date,
    end_date         = excluded.end_date,
    visibility       = coalesce((p_trip ->> 'visibility')::public.trip_visibility, t.visibility),
    activity_profile = excluded.activity_profile,
    client           = excluded.client
  returning t.id into v_id;

  -- Days: small, nothing references them, so replace.
  delete from public.trip_days where trip_id = v_id;
  insert into public.trip_days (trip_id, day, start_place, start_time, meta)
  select v_id, d.day, d.start_place, d.start_time, d.meta
  from jsonb_to_recordset(p_days)
    as d(day date, start_place jsonb, start_time smallint, meta jsonb);

  -- Stops: update in place by client_key, add new ones, remove the rest.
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

  -- Other per-trip data: replace.
  delete from public.trip_data where trip_id = v_id;
  insert into public.trip_data (trip_id, kind, value)
  select v_id, x.kind, x.value
  from jsonb_to_recordset(p_data) as x(kind text, value jsonb);

  return v_id;
end;
$$;

revoke all on function public.sync_trip(jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.sync_trip(jsonb, jsonb, jsonb, jsonb) to authenticated;
