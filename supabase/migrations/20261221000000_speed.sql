-- Speed fixes from Supabase's performance advisor. No change to who can
-- see or do what.
--
-- 1. Policies that call auth.uid() bare re-run it for every row; wrapped in
--    (select …) it runs once per query.
-- 2. "Editors write …" policies were `for all`, which also covers reading,
--    so every read checked two policies. Split into insert/update/delete.
-- 3. Indexes on foreign keys, so deleting an account or a trip (which
--    clears or nulls these columns) doesn't scan whole tables, and lookups
--    by these columns are fast.

-- 1 ─────────────────────────────────────────────────────────────────────

alter policy "read your own notifications" on public.notifications
  using (user_id = (select auth.uid()));
alter policy "mark your own notifications read" on public.notifications
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "clear your own notifications" on public.notifications
  using (user_id = (select auth.uid()));

alter policy "read your own settings" on public.user_settings
  using (user_id = (select auth.uid()));
alter policy "create your own settings" on public.user_settings
  with check (user_id = (select auth.uid()));
alter policy "change your own settings" on public.user_settings
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter policy "file a report as yourself" on public.reports
  with check (reporter_id = (select auth.uid()));

-- 2 ─────────────────────────────────────────────────────────────────────

drop policy "editors write days" on public.trip_days;
create policy "editors add days" on public.trip_days
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "editors change days" on public.trip_days
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "editors remove days" on public.trip_days
  for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy "editors write items" on public.trip_items;
create policy "editors add items" on public.trip_items
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "editors change items" on public.trip_items
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "editors remove items" on public.trip_items
  for delete to authenticated using (public.can_edit_trip(trip_id));

drop policy "editors write trip data" on public.trip_data;
create policy "editors add trip data" on public.trip_data
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "editors change trip data" on public.trip_data
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "editors remove trip data" on public.trip_data
  for delete to authenticated using (public.can_edit_trip(trip_id));

-- 3 ─────────────────────────────────────────────────────────────────────

create index if not exists notifications_actor_idx on public.notifications (actor_id);
create index if not exists notifications_post_idx on public.notifications (post_id);
create index if not exists notifications_trip_idx on public.notifications (trip_id);
create index if not exists post_comments_author_idx on public.post_comments (author_id);
create index if not exists posts_trip_idx on public.posts (trip_id);
create index if not exists trip_copies_user_idx on public.trip_copies (user_id);
create index if not exists trip_invites_created_by_idx on public.trip_invites (created_by);
create index if not exists trip_members_invited_by_idx on public.trip_members (invited_by);
create index if not exists trip_share_links_created_by_idx on public.trip_share_links (created_by);
create index if not exists trip_suggestions_author_idx on public.trip_suggestions (author_id);
create index if not exists trip_suggestions_decided_by_idx on public.trip_suggestions (decided_by);
create index if not exists trip_suggestions_item_idx on public.trip_suggestions (item_id);
create index if not exists trips_copied_from_idx on public.trips (copied_from);
