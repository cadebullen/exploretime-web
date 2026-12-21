-- 1. View-only links for people who aren't signed in.
-- 2. Rate limits that hold across every server.

-- ── Guest view links ─────────────────────────────────────────────────────
-- A signed-out visitor's trip lives only in their browser, so sharing it
-- uploads a read-only copy of the plan (POST /api/guest-share). The link
-- shows that copy; sharing again refreshes it. The browser keeps a private
-- manage key that can refresh or turn the link off (only its hash is
-- stored). Links expire 90 days after the last refresh. If the person signs
-- in later, the same link becomes a live trip_share_links link.
--
-- Nobody writes this table directly: only the server route, with the
-- secret key, after checking and rate-limiting each upload.

create table public.guest_shares (
  token        text primary key check (token ~ '^[0-9a-f]{32}$'),
  manage_hash  text not null check (manage_hash ~ '^[0-9a-f]{64}$'),
  plan         jsonb not null check (pg_column_size(plan) <= 300000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '90 days',
  revoked_at   timestamptz,
  claimed_at   timestamptz
);

create index guest_shares_expires_idx on public.guest_shares (expires_at);

alter table public.guest_shares enable row level security; -- no policies, no grants

-- The plan behind a guest link, in the same shape as trip_by_share_link(),
-- or null when the link is wrong, turned off or expired. Notes and booking
-- details are stripped again here, whatever was uploaded.
create function public.guest_share_by_token(p_token text)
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
      select jsonb_agg(jsonb_build_object('day', d ->> 'day', 'start_place', d -> 'start_place',
                                          'start_time', d -> 'start_time'))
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

revoke all on function public.guest_share_by_token(text) from public;
grant execute on function public.guest_share_by_token(text) to anon, authenticated;

-- ── Rate limits ──────────────────────────────────────────────────────────
-- Fixed-window counters, one row per (bucket, client). The API routes call
-- hit_rate_limit() with the secret key; nobody else can.

create table public.rate_limits (
  key       text primary key check (char_length(key) <= 200),
  count     integer not null,
  reset_at  timestamptz not null
);

alter table public.rate_limits enable row level security; -- no policies, no grants

-- Counts one request. Returns { allowed, retry_after (seconds) }.
create function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.rate_limits;
begin
  insert into public.rate_limits as r (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    count    = case when r.reset_at <= now() then 1 else r.count + 1 end,
    reset_at = case when r.reset_at <= now() then now() + make_interval(secs => p_window_seconds)
                    else r.reset_at end
  returning * into v;

  -- Now and then, clear out old windows so the table stays small.
  if random() < 0.01 then
    delete from public.rate_limits where reset_at < now() - interval '1 hour';
  end if;

  return jsonb_build_object(
    'allowed', v.count <= p_limit,
    'retry_after', greatest(ceil(extract(epoch from v.reset_at - now()))::integer, 1)
  );
end;
$$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
-- service_role (the secret key) gets it through Supabase's defaults for
-- service_role; granted explicitly where that role exists.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;
    grant select, insert, update, delete on public.guest_shares to service_role;
    grant select, insert on public.trip_share_links to service_role;
  end if;
end;
$$;
