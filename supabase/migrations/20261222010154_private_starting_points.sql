-- A day's starting point is usually where someone is staying (a hotel, or
-- a home address). Only the people on the trip see it now: not visitors to
-- a public or followers-only trip, and not people with a view link.

-- Everything in trip_days is planning detail (starting point, start time,
-- travel settings) that no page shows to outsiders, so the whole row goes
-- to members only. Stops (trip_items) stay visible with the trip.
drop policy "days visible with trip" on public.trip_days;
create policy "members read days" on public.trip_days
  for select to authenticated using (public.is_trip_member(trip_id));

-- Both kinds of view link, unchanged except that days no longer include
-- start_place.
create or replace function public.trip_by_share_link(p_token text)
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
      select jsonb_agg(jsonb_build_object('day', d.day, 'start_time', d.start_time) order by d.day)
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

create or replace function public.guest_share_by_token(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'guest', true,
    'updated_at', g.updated_at,
    'expires_at', g.expires_at,
    'trip', jsonb_build_object(
      'title', g.plan #>> '{trip,title}',
      'destination', g.plan #>> '{trip,destination}',
      'place_id', g.plan #>> '{trip,place_id}',
      'start_date', g.plan #>> '{trip,start_date}',
      'end_date', g.plan #>> '{trip,end_date}',
      'activity_profile', g.plan #> '{trip,activity_profile}'
    ),
    'owner', null,
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d ->> 'day', 'start_time', d -> 'start_time'))
      from jsonb_array_elements(coalesce(g.plan -> 'days', '[]')) d
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', i ->> 'day', 'position', i -> 'position', 'place_id', i ->> 'place_id',
          'name', i ->> 'name', 'category', i ->> 'category', 'time_block', i ->> 'time_block',
          'fixed_time', i -> 'fixed_time', 'lat', i -> 'lat', 'lng', i -> 'lng',
          'place', coalesce(i -> 'place', '{}') - 'booked' - 'bookedVia' - 'note' - 'notes'
                   - 'confirmation' - 'bookingRef' - 'price' - 'cost'
        )
        order by i ->> 'day', (i ->> 'position')::integer
      )
      from jsonb_array_elements(coalesce(g.plan -> 'items', '[]')) i
    ), '[]'::jsonb)
  )
  from public.guest_shares g
  where g.token = p_token
    and g.revoked_at is null
    and g.claimed_at is null
    and g.expires_at > now();
$$;
