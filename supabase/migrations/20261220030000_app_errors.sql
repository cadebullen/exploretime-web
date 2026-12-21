-- Errors from the app, in the browser and on the server, so problems show
-- up for us instead of silently. Browse them in Supabase → Table editor →
-- app_errors (most frequent first: order by count desc). Messages are
-- scrubbed of links' secret tokens, emails and keys before they're stored.
-- Only the server (secret key) writes or reads this table.

create table public.app_errors (
  fingerprint  text primary key check (char_length(fingerprint) = 40),
  source       text not null check (source in ('client', 'server')),
  message      text not null check (char_length(message) <= 1000),
  stack        text check (char_length(stack) <= 4000),
  path         text check (char_length(path) <= 300),
  context      jsonb check (pg_column_size(context) <= 4000),
  user_agent   text check (char_length(user_agent) <= 300),
  count        integer not null default 1,
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now()
);

create index app_errors_recent_idx on public.app_errors (last_seen desc);

alter table public.app_errors enable row level security; -- no policies, no grants

-- Records one occurrence: a new row, or count + 1 on the same error.
create function public.record_app_error(p jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_errors as e
    (fingerprint, source, message, stack, path, context, user_agent)
  values (
    p ->> 'fingerprint', p ->> 'source', left(p ->> 'message', 1000), left(p ->> 'stack', 4000),
    left(p ->> 'path', 300), p -> 'context', left(p ->> 'user_agent', 300)
  )
  on conflict (fingerprint) do update set
    count      = e.count + 1,
    last_seen  = now(),
    path       = excluded.path,
    context    = excluded.context,
    user_agent = excluded.user_agent;
$$;

revoke all on function public.record_app_error(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.record_app_error(jsonb) to service_role;
    grant select, delete on public.app_errors to service_role;
  end if;
end;
$$;
