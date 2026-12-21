-- Notifications (in-app, plus email when switched on), account settings,
-- and reports on community posts.
--
-- Notifications are written by the database itself (triggers below), never
-- by users, so nobody can send fake ones. Each user reads and marks their
-- own. Email: /api/notifications/flush claims unsent ones with
-- claim_notification_emails() and sends them through Resend.

-- ── Notifications ────────────────────────────────────────────────────────

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,  -- who it's for
  actor_id    uuid references public.profiles (id) on delete set null,          -- who did it
  kind        text not null check (kind in
                ('suggestion', 'suggestion_decided', 'member_joined', 'follow', 'like', 'comment')),
  trip_id     uuid references public.trips (id) on delete cascade,
  post_id     uuid references public.posts (id) on delete cascade,
  data        jsonb not null default '{}' check (pg_column_size(data) <= 2000),
  read_at     timestamptz,
  emailed_at  timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_email_idx on public.notifications (created_at) where emailed_at is null and read_at is null;

alter table public.notifications enable row level security;

create policy "read your own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy "mark your own notifications read" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "clear your own notifications" on public.notifications
  for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Adds one notification, skipping notifying people about their own actions
-- and repeats (unlike + like again) within a day.
create function public.notify(
  p_user uuid, p_actor uuid, p_kind text,
  p_trip uuid default null, p_post uuid default null, p_data jsonb default '{}'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_kind in ('follow', 'like') and exists (
    select 1 from public.notifications n
    where n.user_id = p_user and n.actor_id is not distinct from p_actor and n.kind = p_kind
      and n.post_id is not distinct from p_post and n.created_at > now() - interval '1 day'
  ) then return; end if;
  insert into public.notifications (user_id, actor_id, kind, trip_id, post_id, data)
  values (p_user, p_actor, p_kind, p_trip, p_post, coalesce(p_data, '{}'));
end;
$$;

revoke all on function public.notify(uuid, uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;

-- A short label for a trip in notifications: its title, or the destination.
create function public.trip_label(p_trip uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('trip', coalesce(nullif(t.title, ''), t.destination))
  from public.trips t where t.id = p_trip;
$$;

revoke all on function public.trip_label(uuid) from public, anon, authenticated;

-- New suggestion → the owner and editors (not the author).
create function public.on_suggestion_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_data jsonb;
  r record;
begin
  select owner_id into v_owner from public.trips where id = new.trip_id;
  v_data := coalesce(public.trip_label(new.trip_id), '{}')
    || jsonb_build_object('suggestion_id', new.id, 'suggestion_kind', new.kind, 'day', new.day)
    || case when new.message is not null then jsonb_build_object('message', left(new.message, 140)) else '{}' end;
  perform public.notify(v_owner, new.author_id, 'suggestion', new.trip_id, null, v_data);
  for r in select user_id from public.trip_members where trip_id = new.trip_id and role = 'editor' loop
    perform public.notify(r.user_id, new.author_id, 'suggestion', new.trip_id, null, v_data);
  end loop;
  return null;
end;
$$;

create trigger trip_suggestions_notify after insert on public.trip_suggestions
  for each row execute function public.on_suggestion_created();

-- Suggestion accepted or declined → its author. Comments are "decided" to
-- mark them read, so those don't notify. Either way, the "new suggestion"
-- notifications for it are marked read for everyone: it's been handled.
create function public.on_suggestion_decided()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status <> 'pending' then
    update public.notifications set read_at = coalesce(read_at, now())
    where kind = 'suggestion' and trip_id = new.trip_id and data ->> 'suggestion_id' = new.id::text;
  end if;
  if old.status = 'pending' and new.status <> 'pending' and new.kind <> 'comment' then
    perform public.notify(new.author_id, new.decided_by, 'suggestion_decided', new.trip_id, null,
      coalesce(public.trip_label(new.trip_id), '{}')
      || jsonb_build_object('suggestion_id', new.id, 'suggestion_kind', new.kind, 'accepted', new.status = 'accepted'));
  end if;
  return null;
end;
$$;

create trigger trip_suggestions_decided_notify after update of status on public.trip_suggestions
  for each row execute function public.on_suggestion_decided();

-- A withdrawn suggestion takes its notifications with it.
create function public.on_suggestion_withdrawn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications
  where kind = 'suggestion' and trip_id = old.trip_id and data ->> 'suggestion_id' = old.id::text;
  return null;
end;
$$;

create trigger trip_suggestions_withdrawn_notify after delete on public.trip_suggestions
  for each row execute function public.on_suggestion_withdrawn();

-- Someone joined a trip → its owner.
create function public.on_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify((select owner_id from public.trips where id = new.trip_id), new.user_id,
    'member_joined', new.trip_id, null,
    coalesce(public.trip_label(new.trip_id), '{}') || jsonb_build_object('role', new.role));
  return null;
end;
$$;

create trigger trip_members_notify after insert on public.trip_members
  for each row execute function public.on_member_joined();

-- Follows, likes and comments → the person followed / the post's author.
create function public.on_social_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'follows' then
    perform public.notify(new.followee_id, new.follower_id, 'follow');
  elsif tg_table_name = 'post_likes' then
    perform public.notify((select author_id from public.posts where id = new.post_id), new.user_id, 'like', null, new.post_id);
  elsif tg_table_name = 'post_comments' then
    perform public.notify((select author_id from public.posts where id = new.post_id), new.author_id, 'comment', null, new.post_id,
      jsonb_build_object('comment_id', new.id, 'comment', left(new.body, 140)));
  end if;
  return null;
end;
$$;

create trigger follows_notify after insert on public.follows
  for each row execute function public.on_social_activity();
create trigger post_likes_notify after insert on public.post_likes
  for each row execute function public.on_social_activity();
create trigger post_comments_notify after insert on public.post_comments
  for each row execute function public.on_social_activity();

revoke all on function public.on_suggestion_created() from public, anon, authenticated;
revoke all on function public.on_suggestion_decided() from public, anon, authenticated;
revoke all on function public.on_suggestion_withdrawn() from public, anon, authenticated;
revoke all on function public.on_member_joined() from public, anon, authenticated;
revoke all on function public.on_social_activity() from public, anon, authenticated;

-- ── Settings ─────────────────────────────────────────────────────────────
-- One row per account, created on first save. Missing keys mean defaults.
--   email:  { enabled, suggestion, suggestion_decided, member_joined, follow, like, comment }
--           defaults: enabled, and on for trip events and comments, off for follows and likes
--   prefs:  anything the app wants to keep with the account (the Notifications
--           page choices, …), up to 4 KB
--   default_visibility: what a new trip starts as

create table public.user_settings (
  user_id             uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  email               jsonb not null default '{}' check (jsonb_typeof(email) = 'object' and pg_column_size(email) <= 1000),
  prefs               jsonb not null default '{}' check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) <= 4000),
  default_visibility  public.trip_visibility not null default 'private',
  updated_at          timestamptz not null default now()
);

create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

alter table public.user_settings enable row level security;

create policy "read your own settings" on public.user_settings
  for select to authenticated using (user_id = auth.uid());
create policy "create your own settings" on public.user_settings
  for insert to authenticated with check (user_id = auth.uid());
create policy "change your own settings" on public.user_settings
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.user_settings to authenticated;
grant insert (user_id, email, prefs, default_visibility) on public.user_settings to authenticated;
grant update (email, prefs, default_visibility) on public.user_settings to authenticated;

-- Would this person like an email for this kind of notification?
create function public.wants_email(p_email jsonb, p_kind text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce((p_email ->> 'enabled')::boolean, true)
     and coalesce((p_email ->> p_kind)::boolean, p_kind not in ('follow', 'like'));
$$;

-- ── Email delivery (server only) ─────────────────────────────────────────
-- Claims up to p_limit unread, unsent notifications from the last two days
-- that their person wants by email, marks them sent, and returns them with
-- the address and names. Two servers flushing at once never get the same
-- rows. release_notification_emails() un-claims them if sending fails.

create function public.claim_notification_emails(p_limit int default 100)
returns table (
  id uuid, user_id uuid, email text, recipient_name text, actor_name text,
  kind text, trip_id uuid, post_id uuid, data jsonb, created_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select n.id
    from public.notifications n
    left join public.user_settings s on s.user_id = n.user_id
    where n.emailed_at is null and n.read_at is null
      and n.created_at > now() - interval '2 days'
      and public.wants_email(coalesce(s.email, '{}'), n.kind)
    order by n.created_at
    limit least(greatest(p_limit, 1), 500)
    for update of n skip locked
  ), claimed as (
    update public.notifications n set emailed_at = now()
    from due where n.id = due.id
    returning n.*
  )
  select c.id, c.user_id, u.email::text, rp.display_name, ap.display_name,
         c.kind, c.trip_id, c.post_id, c.data, c.created_at
  from claimed c
  join auth.users u on u.id = c.user_id
  left join public.profiles rp on rp.id = c.user_id
  left join public.profiles ap on ap.id = c.actor_id
  where u.email is not null;
$$;

create function public.release_notification_emails(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set emailed_at = null where id = any (p_ids);
$$;

revoke all on function public.claim_notification_emails(int) from public, anon, authenticated;
revoke all on function public.release_notification_emails(uuid[]) from public, anon, authenticated;

-- ── Reports on posts ─────────────────────────────────────────────────────
-- Users can file a report; only the server (secret key) can read them.
-- Review in Supabase → Table editor → reports.

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  text not null check (target_type in ('post', 'comment', 'trip', 'profile')),
  target_id    uuid not null,
  reason       text not null check (reason in ('spam', 'harassment', 'misleading', 'unsafe', 'other')),
  details      text check (char_length(details) <= 1000),
  created_at   timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

create index reports_target_idx on public.reports (target_type, target_id);

alter table public.reports enable row level security;

create policy "file a report as yourself" on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

grant insert (reporter_id, target_type, target_id, reason, details) on public.reports to authenticated;

-- ── Clean-up (server only, from the daily cron) ──────────────────────────
-- Keeps what the privacy policy promises: notifications for a year, error
-- reports for 90 days, expired guest links and old rate-limit windows gone.

create function public.purge_old_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int; e int; g int; r int;
begin
  delete from public.notifications where created_at < now() - interval '12 months';
  get diagnostics n = row_count;
  delete from public.app_errors where last_seen < now() - interval '90 days';
  get diagnostics e = row_count;
  delete from public.guest_shares where expires_at < now();
  get diagnostics g = row_count;
  delete from public.rate_limits where reset_at < now() - interval '1 hour';
  get diagnostics r = row_count;
  return jsonb_build_object('notifications', n, 'errors', e, 'guest_links', g, 'rate_limits', r);
end;
$$;

revoke all on function public.purge_old_data() from public, anon, authenticated;

-- ── Server role and live updates ─────────────────────────────────────────

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_notification_emails(int) to service_role;
    grant execute on function public.release_notification_emails(uuid[]) to service_role;
    grant select, update, delete on public.reports to service_role;
    grant execute on function public.purge_old_data() to service_role;
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
