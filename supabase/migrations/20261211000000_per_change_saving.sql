-- Database-first trips: save each change on its own, and tell other devices
-- the moment a trip changes.
--
-- Until now the browser sent the whole trip after every edit (sync_trip).
-- That's fine for one person on one device, but if two devices (or, soon,
-- two people) edit the same trip, the later save overwrote everything the
-- other one did. apply_trip_changes() saves only what changed: one stop,
-- one day's starting point, one checklist. Edits to different stops never
-- clash; two edits to the same stop keep the later one.
--
-- sync_trip() stays for creating a trip the first time.

-- ── apply_trip_changes ───────────────────────────────────────────────────
-- p_trip:     the trip's own fields, if they changed (same keys as sync_trip)
-- p_profile:  trip style (activity_profile); applied when p_profile_set
-- p_days / p_day_deletes:     starting points and start times, by day
-- p_items / p_item_deletes:   stops (upsert by day + client_key, delete by id)
-- p_data / p_data_deletes:    other trip data, by kind
-- Returns { updated_at, items: [{ id, day, client_key }] } so the browser
-- learns the ids of stops it just added.

create function public.apply_trip_changes(
  p_trip_id      uuid,
  p_trip         jsonb   default null,
  p_profile      jsonb   default null,
  p_profile_set  boolean default false,
  p_days         jsonb   default '[]',
  p_day_deletes  date[]  default '{}',
  p_items        jsonb   default '[]',
  p_item_deletes uuid[]  default '{}',
  p_data         jsonb   default '[]',
  p_data_deletes text[]  default '{}'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_items   jsonb;
  v_updated timestamptz;
  v_from    uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Owners only for now; editors join here when invites arrive.
  if not public.owns_trip(p_trip_id) then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;

  if p_trip is not null then
    if (p_trip ->> 'copied_from') ~ '^[0-9a-fA-F-]{36}$'
       and public.can_view_trip((p_trip ->> 'copied_from')::uuid) then
      v_from := (p_trip ->> 'copied_from')::uuid;
    end if;
    update public.trips t set
      destination = p_trip ->> 'destination',
      place_id    = p_trip ->> 'place_id',
      start_date  = (p_trip ->> 'start_date')::date,
      end_date    = (p_trip ->> 'end_date')::date,
      visibility  = coalesce((p_trip ->> 'visibility')::public.trip_visibility, t.visibility),
      client      = p_trip -> 'client',
      copied_from = coalesce(t.copied_from, v_from)
    where t.id = p_trip_id;
  end if;

  if p_profile_set then
    update public.trips set activity_profile = p_profile where id = p_trip_id;
  end if;

  delete from public.trip_days where trip_id = p_trip_id and day = any (p_day_deletes);
  insert into public.trip_days (trip_id, day, start_place, start_time, meta)
  select p_trip_id, d.day, d.start_place, d.start_time, d.meta
  from jsonb_to_recordset(p_days)
    as d(day date, start_place jsonb, start_time smallint, meta jsonb)
  on conflict (trip_id, day) do update set
    start_place = excluded.start_place,
    start_time  = excluded.start_time,
    meta        = excluded.meta;

  delete from public.trip_items where trip_id = p_trip_id and id = any (p_item_deletes);
  with saved as (
    insert into public.trip_items
      (trip_id, day, client_key, position, place_id, name, category, interest,
       time_block, fixed_time, lat, lng, place)
    select p_trip_id, i.day, i.client_key, i.position, i.place_id, i.name, i.category,
           i.interest, i.time_block, i.fixed_time, i.lat, i.lng, coalesce(i.place, '{}')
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
      place      = excluded.place
    returning id, day, client_key
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'day', day, 'client_key', client_key)), '[]')
  into v_items from saved;

  delete from public.trip_data where trip_id = p_trip_id and kind = any (p_data_deletes);
  insert into public.trip_data (trip_id, kind, value)
  select p_trip_id, x.kind, x.value
  from jsonb_to_recordset(p_data) as x(kind text, value jsonb)
  on conflict (trip_id, kind) do update set value = excluded.value;

  select updated_at into v_updated from public.trips where id = p_trip_id;
  return jsonb_build_object('updated_at', v_updated, 'items', v_items);
end;
$$;

revoke all on function public.apply_trip_changes(uuid, jsonb, jsonb, boolean, jsonb, date[], jsonb, uuid[], jsonb, text[])
  from public, anon;
grant execute on function public.apply_trip_changes(uuid, jsonb, jsonb, boolean, jsonb, date[], jsonb, uuid[], jsonb, text[])
  to authenticated;

-- ── Any change to a trip's stops, days or data bumps trips.updated_at ────
-- So "the trip changed" is one signal on one table: devices watch trips
-- (through Realtime) and fetch the trip when its updated_at moves.

create function public.touch_parent_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid := coalesce(new.trip_id, old.trip_id);
begin
  -- now() is fixed for the transaction, so a save touching many stops
  -- updates the trip once.
  update public.trips set updated_at = now()
  where id = v_trip and updated_at is distinct from now();
  return null;
end;
$$;

revoke all on function public.touch_parent_trip() from public, anon, authenticated;

create trigger trip_items_touch_trip after insert or update or delete on public.trip_items
  for each row execute function public.touch_parent_trip();
create trigger trip_days_touch_trip after insert or update or delete on public.trip_days
  for each row execute function public.touch_parent_trip();
create trigger trip_data_touch_trip after insert or update or delete on public.trip_data
  for each row execute function public.touch_parent_trip();

-- ── Realtime ─────────────────────────────────────────────────────────────
-- Devices subscribe to changes on trips they can see (row-level security
-- applies to Realtime too). Skipped where the publication doesn't exist,
-- e.g. in the test database.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trips'
     ) then
    alter publication supabase_realtime add table public.trips;
  end if;
end;
$$;
