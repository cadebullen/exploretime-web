-- Sharing a trip with fellow travelers, Google Docs style. Each person the
-- owner invites gets one role:
--
--   viewer     sees the trip (even a private one) and its live updates
--   suggester  sees it, and proposes changes the owner or an editor accepts
--   editor     sees and changes it directly, like the owner
--
-- Only the owner invites, changes roles, removes people and sets who can
-- see the trip. Invites are links (send them any way you like); accepting
-- one needs an account. Signed-out people can't join a trip: view-only
-- links (trip_share_links) are what they get.

create type public.trip_role as enum ('viewer', 'suggester', 'editor');

-- ── Members ──────────────────────────────────────────────────────────────

create table public.trip_members (
  trip_id     uuid not null references public.trips (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        public.trip_role not null,
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create index trip_members_user_idx on public.trip_members (user_id);

-- ── Who may do what (one place for every rule below) ─────────────────────

-- Whether the caller is on the trip, checked with the function's own
-- rights: access rules can use it even for people (signed out, say) who
-- can't read trip_members themselves.
create function public.is_on_trip(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.user_id = (select auth.uid())
  );
$$;

-- 'owner' | 'editor' | 'suggester' | 'viewer' | null for the caller.
create function public.trip_role_of(p_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.trips t
                 where t.id = p_trip_id and t.owner_id = (select auth.uid())) then 'owner'
    else (select m.role::text from public.trip_members m
          where m.trip_id = p_trip_id and m.user_id = (select auth.uid()))
  end;
$$;

create function public.can_edit_trip(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.trip_role_of(p_trip_id) in ('owner', 'editor'), false);
$$;

create function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.trip_role_of(p_trip_id) is not null;
$$;

-- Members (any role) can see the trip, on top of the visibility rules.
create or replace function public.can_view_trip(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and (
        t.visibility = 'public'
        or t.owner_id = (select auth.uid())
        or exists (
          select 1 from public.trip_members m
          where m.trip_id = t.id and m.user_id = (select auth.uid())
        )
        or (
          t.visibility = 'followers'
          and exists (
            select 1 from public.follows f
            where f.follower_id = (select auth.uid())
              and f.followee_id = t.owner_id
          )
        )
      )
  );
$$;

revoke all on function public.is_on_trip(uuid) from public;
grant execute on function public.is_on_trip(uuid) to anon, authenticated;
revoke all on function public.trip_role_of(uuid) from public;
revoke all on function public.can_edit_trip(uuid) from public;
revoke all on function public.is_trip_member(uuid) from public;
grant execute on function public.trip_role_of(uuid) to anon, authenticated;
grant execute on function public.can_edit_trip(uuid) to anon, authenticated;
grant execute on function public.is_trip_member(uuid) to anon, authenticated;

-- ── Access rules, updated for members ────────────────────────────────────

drop policy "trips visible per visibility" on public.trips;
create policy "trips visible per visibility" on public.trips
  for select using (
    visibility = 'public'
    or owner_id = (select auth.uid())
    or public.is_on_trip(id)
    or (
      visibility = 'followers'
      and exists (
        select 1 from public.follows f
        where f.follower_id = (select auth.uid())
          and f.followee_id = trips.owner_id
      )
    )
  );

-- Editors change the plan (through apply_trip_changes, which keeps
-- visibility and the trip's owner to the owner). Deleting stays owner-only.
drop policy "owners write days" on public.trip_days;
create policy "editors write days" on public.trip_days
  for all to authenticated
  using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

drop policy "owners write items" on public.trip_items;
create policy "editors write items" on public.trip_items
  for all to authenticated
  using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

-- Budget, checklist and the rest: shared with the trip's members (it's a
-- group trip), still hidden from everyone else, even on public trips.
drop policy "owners read trip data" on public.trip_data;
create policy "members read trip data" on public.trip_data
  for select to authenticated using (public.is_trip_member(trip_id));
drop policy "owners write trip data" on public.trip_data;
create policy "editors write trip data" on public.trip_data
  for all to authenticated
  using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

-- Members: you see the people on trips you're part of. The owner changes
-- roles and removes people; anyone can leave. Joining is only through
-- accept_invite().
alter table public.trip_members enable row level security;

create policy "members see each other" on public.trip_members
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "owners change roles" on public.trip_members
  for update to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));
create policy "owners remove people, anyone leaves" on public.trip_members
  for delete to authenticated
  using (public.owns_trip(trip_id) or user_id = (select auth.uid()));

grant select, delete on public.trip_members to authenticated;
grant update (role) on public.trip_members to authenticated;

-- ── Invites ──────────────────────────────────────────────────────────────
-- A link that adds whoever opens it (signed in) to the trip with a role.
-- Expires (14 days by default), can be limited to a number of uses, and
-- can be turned off.

create table public.trip_invites (
  token       text primary key
              default replace(gen_random_uuid()::text, '-', '')
              check (token ~ '^[0-9a-f]{32}$'),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  role        public.trip_role not null,
  created_by  uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  max_uses    integer check (max_uses between 1 and 100),
  uses        integer not null default 0,
  revoked_at  timestamptz,
  check (expires_at <= created_at + interval '90 days')
);

create index trip_invites_trip_idx on public.trip_invites (trip_id);

alter table public.trip_invites enable row level security;

create policy "owners see invites" on public.trip_invites
  for select to authenticated using (public.owns_trip(trip_id));
create policy "owners create invites" on public.trip_invites
  for insert to authenticated
  with check (public.owns_trip(trip_id) and created_by = (select auth.uid()) and uses = 0);
create policy "owners turn invites off" on public.trip_invites
  for update to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));
create policy "owners delete invites" on public.trip_invites
  for delete to authenticated using (public.owns_trip(trip_id));

grant select, delete on public.trip_invites to authenticated;
grant insert (trip_id, role, created_by, expires_at, max_uses) on public.trip_invites to authenticated;
grant update (revoked_at) on public.trip_invites to authenticated;

-- What an invite link is for, so the page can say "Ana invited you to
-- Lisbon as an editor" before anyone signs in. Works signed out; says
-- why a link doesn't work (expired / used up / turned off / unknown).
create function public.invite_preview(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'valid', i.revoked_at is null and i.expires_at > now()
             and (i.max_uses is null or i.uses < i.max_uses),
    'reason', case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.max_uses is not null and i.uses >= i.max_uses then 'used_up'
    end,
    'role', i.role,
    'expires_at', i.expires_at,
    'trip', jsonb_build_object('id', t.id, 'title', t.title, 'destination', t.destination,
                               'start_date', t.start_date, 'end_date', t.end_date),
    'owner', (select jsonb_build_object('display_name', p.display_name, 'username', p.username,
                                        'avatar_url', p.avatar_url)
              from public.profiles p where p.id = t.owner_id)
  )
  from public.trip_invites i
  join public.trips t on t.id = i.trip_id
  where i.token = p_token;
$$;

revoke all on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

-- Joins the trip with the invite's role and returns the trip id. If you're
-- already on it, you keep the higher of the two roles. The owner opening
-- their own link just gets the trip id.
create function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v     public.trip_invites;
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'sign in to accept an invite' using errcode = '42501';
  end if;
  select * into v from public.trip_invites where token = p_token for update;
  if not found then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  select owner_id into v_owner from public.trips where id = v.trip_id;
  if v_owner = v_uid then
    return v.trip_id;
  end if;
  if v.revoked_at is not null or v.expires_at <= now()
     or (v.max_uses is not null and v.uses >= v.max_uses) then
    raise exception 'this invite no longer works' using errcode = '22023';
  end if;

  insert into public.trip_members (trip_id, user_id, role, invited_by)
  values (v.trip_id, v_uid, v.role, v.created_by)
  on conflict (trip_id, user_id) do update
    set role = case
      when array_position(array['viewer','suggester','editor']::public.trip_role[], excluded.role)
         > array_position(array['viewer','suggester','editor']::public.trip_role[], public.trip_members.role)
      then excluded.role else public.trip_members.role end;

  update public.trip_invites set uses = uses + 1 where token = p_token;
  return v.trip_id;
end;
$$;

revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- ── Suggestions ──────────────────────────────────────────────────────────
-- Proposed changes to the plan, from suggesters (editors and the owner can
-- suggest too). The owner or an editor accepts or declines them; accepting
-- applies the change to the trip, which then syncs to everyone live.
--
--   add_stop     payload: { stop: <stop object>, position? }  + day
--   edit_stop    payload: { changes: { note?, timeBlock?, fixedTime?, name? } } + item_id
--   remove_stop  item_id
--   comment      just a message about the trip or a day

create table public.trip_suggestions (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  author_id   uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('add_stop', 'edit_stop', 'remove_stop', 'comment')),
  day         date,
  item_id     uuid references public.trip_items (id) on delete set null,
  payload     jsonb not null default '{}' check (pg_column_size(payload) <= 16384),
  message     text check (char_length(message) <= 1000),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  check (kind <> 'add_stop' or (day is not null and jsonb_typeof(payload -> 'stop') = 'object')),
  check (kind <> 'edit_stop' or jsonb_typeof(payload -> 'changes') = 'object')
  -- (item_id is required for edit/remove when suggesting; see the insert
  -- policy. It's a foreign key that clears itself if the stop is deleted.)
);

create index trip_suggestions_trip_idx on public.trip_suggestions (trip_id, status, created_at desc);

alter table public.trip_suggestions enable row level security;

create policy "members see suggestions" on public.trip_suggestions
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "suggesters and editors suggest" on public.trip_suggestions
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and status = 'pending'
    and public.trip_role_of(trip_id) in ('owner', 'editor', 'suggester')
    and (kind not in ('edit_stop', 'remove_stop') or item_id is not null)
    and (item_id is null or exists (
      select 1 from public.trip_items i where i.id = item_id and i.trip_id = trip_suggestions.trip_id
    ))
  );
create policy "authors withdraw, editors tidy up" on public.trip_suggestions
  for delete to authenticated
  using ((author_id = (select auth.uid()) and status = 'pending') or public.can_edit_trip(trip_id));

grant select, delete on public.trip_suggestions to authenticated;
grant insert (trip_id, author_id, kind, day, item_id, payload, message) on public.trip_suggestions to authenticated;

-- Accepts (applying the change) or declines a pending suggestion.
create function public.decide_suggestion(p_id uuid, p_accept boolean)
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
      select place || jsonb_strip_nulls(jsonb_build_object(
               'note', s.payload #> '{changes,note}',
               'timeBlock', s.payload #> '{changes,timeBlock}',
               'fixedTime', s.payload #> '{changes,fixedTime}',
               'name', s.payload #> '{changes,name}'))
        into v_place from public.trip_items where id = s.item_id;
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

revoke all on function public.decide_suggestion(uuid, boolean) from public, anon;
grant execute on function public.decide_suggestion(uuid, boolean) to authenticated;

-- ── Editors save through apply_trip_changes too ──────────────────────────
-- Same function, now for owners and editors. Visibility and copied_from
-- stay the owner's to change.

create or replace function public.apply_trip_changes(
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
  v_owner   boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.can_edit_trip(p_trip_id) then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;
  v_owner := public.owns_trip(p_trip_id);

  if p_trip is not null then
    if v_owner and (p_trip ->> 'copied_from') ~ '^[0-9a-fA-F-]{36}$'
       and public.can_view_trip((p_trip ->> 'copied_from')::uuid) then
      v_from := (p_trip ->> 'copied_from')::uuid;
    end if;
    update public.trips t set
      destination = p_trip ->> 'destination',
      place_id    = p_trip ->> 'place_id',
      start_date  = (p_trip ->> 'start_date')::date,
      end_date    = (p_trip ->> 'end_date')::date,
      visibility  = case when v_owner
                         then coalesce((p_trip ->> 'visibility')::public.trip_visibility, t.visibility)
                         else t.visibility end,
      -- An editor's copy of the trip object never changes the owner's
      -- visibility setting stored in it either.
      client      = case when v_owner then p_trip -> 'client'
                         else (p_trip -> 'client') - 'visibility'
                              || jsonb_strip_nulls(jsonb_build_object('visibility', t.client -> 'visibility')) end,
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

-- Editors aren't the trip's owner, so the trips "owners update trips"
-- policy would silently skip their changes to trip fields. Let editors
-- update trips too; the function above keeps visibility to the owner, and
-- the column grants keep everyone off owner_id and copy_count.
drop policy "owners update trips" on public.trips;
create policy "owners and editors update trips" on public.trips
  for update to authenticated
  using (public.can_edit_trip(id))
  with check (public.can_edit_trip(id));

-- ── Live updates for shared trips ────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                   and schemaname = 'public' and tablename = 'trip_members') then
      alter publication supabase_realtime add table public.trip_members;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                   and schemaname = 'public' and tablename = 'trip_suggestions') then
      alter publication supabase_realtime add table public.trip_suggestions;
    end if;
  end if;
end;
$$;
