-- Two access fixes.
--
-- 1. Notes and booking details on stops were saved inside trip_items.place,
--    which anyone can read on a public trip (QA-001). They now live in
--    trip_item_private, readable only by the people on the trip.
-- 2. An editor could change who sees a trip by updating trips directly
--    (apply_trip_changes already kept that to the owner).

-- 1 ─────────────────────────────────────────────────────────────────────

-- The stop fields only people on the trip may see. Same list as
-- PRIVATE_STOP_FIELDS in lib/guestShare.js and trip_by_share_link().
create function public.private_stop_fields()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['booked', 'bookedVia', 'note', 'notes',
               'confirmation', 'bookingRef', 'price', 'cost'];
$$;

revoke all on function public.private_stop_fields() from public, anon, authenticated;

create table public.trip_item_private (
  item_id  uuid primary key references public.trip_items (id) on delete cascade,
  fields   jsonb not null
);

alter table public.trip_item_private enable row level security;

create policy "members read private stop fields" on public.trip_item_private
  for select to authenticated using (
    exists (
      select 1 from public.trip_items i
      where i.id = item_id and public.is_trip_member(i.trip_id)
    )
  );

-- Read only: the trigger below is the one thing that writes it.
revoke all on public.trip_item_private from anon, authenticated;
grant select on public.trip_item_private to authenticated;

-- Writers keep sending the whole stop as `place`; this moves the private
-- fields out before the transaction ends, so nobody else ever sees them
-- there. It runs after the write, not before: with insert … on conflict, a
-- "before insert" trigger would strip the fields from `excluded` and the
-- update would lose them.
create function public.split_private_stop_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields jsonb;
begin
  -- Our own update of trip_items below.
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  select jsonb_object_agg(e.key, e.value) into v_fields
  from jsonb_each(case when jsonb_typeof(new.place) = 'object' then new.place else '{}' end) e
  where e.key = any (public.private_stop_fields());

  if v_fields is null then
    delete from public.trip_item_private where item_id = new.id;
  else
    insert into public.trip_item_private (item_id, fields)
    values (new.id, v_fields)
    on conflict (item_id) do update set fields = excluded.fields;
    update public.trip_items
    set place = place - public.private_stop_fields()
    where id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function public.split_private_stop_fields() from public, anon, authenticated;

create trigger trip_items_split_private
  after insert or update of place on public.trip_items
  for each row execute function public.split_private_stop_fields();

-- Stops saved before this.
update public.trip_items set place = place
where place ?| public.private_stop_fields();

-- Accepting an edit rewrites the whole stop, so it has to start from the
-- private fields too, or a suggested time would wipe the booking. Otherwise
-- unchanged from 20261220000000_trip_sharing.sql.
create or replace function public.decide_suggestion(p_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        public.trip_suggestions;
  v_stop   jsonb;
  v_base   text;
  v_n      integer;
  v_pos    integer;
  v_item   uuid;
  v_place  jsonb;
  v_tb     text;
begin
  select * into s from public.trip_suggestions where id = p_id for update;
  if not found or not public.can_edit_trip(s.trip_id) then
    raise exception 'suggestion not found' using errcode = 'P0002';
  end if;
  if s.status <> 'pending' then
    raise exception 'already decided' using errcode = '22023';
  end if;

  if p_accept then
    if s.kind = 'add_stop' then
      v_stop := s.payload -> 'stop';
      -- Same stop key scheme as the browser: place id + occurrence that day.
      v_base := left(coalesce(v_stop ->> 'id', v_stop ->> 'name', 'stop'), 300);
      select count(*) into v_n from public.trip_items
        where trip_id = s.trip_id and day = s.day and client_key like replace(replace(v_base, '%', '\%'), '_', '\_') || '#%';
      v_pos := coalesce((s.payload ->> 'position')::integer,
                        (select coalesce(max(position) + 1, 0) from public.trip_items
                         where trip_id = s.trip_id and day = s.day));
      v_tb := v_stop ->> 'timeBlock';
      insert into public.trip_items
        (trip_id, day, client_key, position, place_id, name, category, interest,
         time_block, fixed_time, lat, lng, place)
      values (
        s.trip_id, s.day, v_base || '#' || v_n, v_pos,
        left(v_stop ->> 'id', 300),
        left(coalesce(v_stop ->> 'name', 'Untitled stop'), 200),
        left(v_stop ->> 'category', 40),
        left(v_stop ->> 'interest', 40),
        case when v_tb in ('Morning', 'Afternoon', 'Evening') then v_tb::public.time_block end,
        case when (v_stop ->> 'fixedTime') ~ '^\d{1,4}$' and (v_stop ->> 'fixedTime')::integer < 1440
             then (v_stop ->> 'fixedTime')::smallint end,
        case when jsonb_typeof(v_stop #> '{location,lat}') = 'number'
             and abs((v_stop #>> '{location,lat}')::float8) <= 90 then (v_stop #>> '{location,lat}')::float8 end,
        case when jsonb_typeof(v_stop #> '{location,lng}') = 'number'
             and abs((v_stop #>> '{location,lng}')::float8) <= 180 then (v_stop #>> '{location,lng}')::float8 end,
        v_stop
      )
      returning id into v_item;

    elsif s.kind = 'edit_stop' then
      if s.item_id is null then
        raise exception 'that stop was removed' using errcode = '22023';
      end if;
      -- Only these fields can be suggested.
      select i.place || coalesce(p.fields, '{}') || jsonb_strip_nulls(jsonb_build_object(
               'note', s.payload #> '{changes,note}',
               'timeBlock', s.payload #> '{changes,timeBlock}',
               'fixedTime', s.payload #> '{changes,fixedTime}',
               'name', s.payload #> '{changes,name}'))
        into v_place
        from public.trip_items i
        left join public.trip_item_private p on p.item_id = i.id
        where i.id = s.item_id;
      v_tb := v_place ->> 'timeBlock';
      update public.trip_items set
        place      = v_place,
        name       = left(coalesce(v_place ->> 'name', name), 200),
        time_block = case when v_tb in ('Morning', 'Afternoon', 'Evening') then v_tb::public.time_block else time_block end,
        fixed_time = case when (v_place ->> 'fixedTime') ~ '^\d{1,4}$' and (v_place ->> 'fixedTime')::integer < 1440
                          then (v_place ->> 'fixedTime')::smallint else fixed_time end
      where id = s.item_id;
      v_item := s.item_id;

    elsif s.kind = 'remove_stop' then
      if s.item_id is not null then
        delete from public.trip_items where id = s.item_id;
      end if;
    end if;
  end if;

  update public.trip_suggestions
  set status = case when p_accept then 'accepted' else 'declined' end,
      decided_by = (select auth.uid()),
      decided_at = now()
  where id = p_id;

  return jsonb_build_object('status', case when p_accept then 'accepted' else 'declined' end,
                            'item_id', v_item);
end;
$$;

-- 2 ─────────────────────────────────────────────────────────────────────

-- `client` holds the owner's copy of the setting, which their browser sends
-- back on the next save, so it's guarded as well.
create function public.guard_trip_visibility()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) <> old.owner_id
     and (new.visibility is distinct from old.visibility
          or new.client ->> 'visibility' is distinct from old.client ->> 'visibility') then
    raise exception 'only the owner can change who sees the trip' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_trip_visibility() from public, anon, authenticated;

create trigger trips_guard_visibility
  before update of visibility, client on public.trips
  for each row execute function public.guard_trip_visibility();
