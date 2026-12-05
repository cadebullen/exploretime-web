-- ExploreTime initial schema: profiles, trips and their plans, reviews and
-- rankings, and the community feed.
--
-- Access model
-- - "Grant API access to new tables automatically" is OFF for this project,
--   so every table's grants are listed explicitly at the bottom.
-- - Row Level Security is on for every table. Policies use the helper
--   functions below, so "who can see a trip" is decided in one place.
-- - anon (signed-out visitors) can read public content only and never write.

create extension if not exists citext;

-- ── Types ────────────────────────────────────────────────────────────────

-- private: owner only · followers: owner + people who follow them · public: anyone
create type public.trip_visibility as enum ('private', 'followers', 'public');
create type public.time_block as enum ('Morning', 'Afternoon', 'Evening');

-- ── Shared trigger: keep updated_at current ──────────────────────────────

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Profiles ─────────────────────────────────────────────────────────────
-- One row per auth user, created automatically on sign-up (any provider).

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      citext unique
                check (username ~ '^[a-zA-Z0-9_]{3,30}$'),
  display_name  text check (char_length(display_name) <= 80),
  avatar_url    text check (char_length(avatar_url) <= 2000),
  bio           text check (char_length(bio) <= 500),
  home_city     text check (char_length(home_city) <= 120),
  -- Interest ids from lib/placeCategories.js, e.g. {museums,cafes,beauty}
  interests     text[] not null default '{}' check (cardinality(interests) <= 30),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Fills display name and avatar from whatever the sign-in provider sent
-- (Google, Apple, GitHub, … all use slightly different keys).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      new.raw_user_meta_data ->> 'user_name',
      split_part(new.email, '@', 1)
    ), 80),
    left(coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    ), 2000)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Follows ──────────────────────────────────────────────────────────────

create table public.follows (
  follower_id  uuid not null references public.profiles (id) on delete cascade,
  followee_id  uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee_idx on public.follows (followee_id);

-- ── Trips ────────────────────────────────────────────────────────────────
-- Mirrors the trip objects in lib/storage.js:
--   { id, destination, placeId, startDate, endDate }

create table public.trips (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid()
                   references public.profiles (id) on delete cascade,
  title            text check (char_length(title) <= 120),
  destination      text not null check (char_length(destination) between 1 and 200),
  place_id         text check (char_length(place_id) <= 300),      -- Google place id
  lat              double precision check (lat between -90 and 90),
  lng              double precision check (lng between -180 and 180),
  start_date       date not null,
  end_date         date not null,
  visibility       public.trip_visibility not null default 'private',
  cover_photo      text check (char_length(cover_photo) <= 2000),   -- Places photo name
  -- Was "tripActivityProfile" in localStorage: { vibe, budget, social, interests }
  activity_profile jsonb,
  -- Id the trip had in localStorage, so a one-time import can't duplicate it.
  legacy_id        text check (char_length(legacy_id) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_date >= start_date),
  check (end_date - start_date < 366),
  unique (owner_id, legacy_id)
);

create index trips_owner_idx on public.trips (owner_id, start_date desc);
create index trips_public_idx on public.trips (created_at desc) where visibility = 'public';
create index trips_place_idx on public.trips (place_id) where visibility = 'public';

create trigger trips_touch before update on public.trips
  for each row execute function public.touch_updated_at();

-- ── Trip days ────────────────────────────────────────────────────────────
-- Was "dayStart" (the hotel / starting point) and "dayMeta" ({ startTime }).

create table public.trip_days (
  trip_id      uuid not null references public.trips (id) on delete cascade,
  day          date not null,
  -- { id, name, address, location: { lat, lng } }
  start_place  jsonb,
  start_time   smallint check (start_time between 0 and 1439),     -- minutes after midnight
  notes        text check (char_length(notes) <= 2000),
  updated_at   timestamptz not null default now(),
  primary key (trip_id, day)
);

create trigger trip_days_touch before update on public.trip_days
  for each row execute function public.touch_updated_at();

-- ── Trip items (the activities in each day's plan) ───────────────────────
-- Was "dayActivities". Fields the app filters, sorts or reviews by are
-- columns; the rest of the place object (hours, photos, phone, …) is in `place`.

create table public.trip_items (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  day         date not null,
  position    integer not null default 0,
  place_id    text check (char_length(place_id) <= 300),
  name        text not null check (char_length(name) between 1 and 200),
  category    text check (char_length(category) <= 40),
  interest    text check (char_length(interest) <= 40),
  time_block  public.time_block,
  fixed_time  smallint check (fixed_time between 0 and 1439),
  lat         double precision check (lat between -90 and 90),
  lng         double precision check (lng between -180 and 180),
  place       jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (pg_column_size(place) <= 32768)
);

create index trip_items_trip_day_idx on public.trip_items (trip_id, day, position);
create index trip_items_place_idx on public.trip_items (place_id);

create trigger trip_items_touch before update on public.trip_items
  for each row execute function public.touch_updated_at();

-- ── Access helpers ───────────────────────────────────────────────────────
-- security definer so policies can check trips/follows without recursing
-- into those tables' own policies. They only answer yes/no.

create function public.can_view_trip(p_trip_id uuid)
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

create function public.owns_trip(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trips t
    where t.id = p_trip_id and t.owner_id = (select auth.uid())
  );
$$;

revoke all on function public.can_view_trip(uuid) from public;
revoke all on function public.owns_trip(uuid) from public;
grant execute on function public.can_view_trip(uuid) to anon, authenticated;
grant execute on function public.owns_trip(uuid) to anon, authenticated;

-- ── Reviews ──────────────────────────────────────────────────────────────
-- One table for both kinds:
--   item review → trip_item_id set (a stop in someone's plan)
--   plan review → trip_item_id null (the trip as a whole)
-- Each person reviews each target once; they can edit it.

create table public.reviews (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null default auth.uid()
                references public.profiles (id) on delete cascade,
  trip_id       uuid not null references public.trips (id) on delete cascade,
  trip_item_id  uuid references public.trip_items (id) on delete cascade,
  rating        smallint not null check (rating between 1 and 5),
  body          text check (char_length(body) <= 4000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index reviews_one_per_item
  on public.reviews (author_id, trip_item_id) where trip_item_id is not null;
create unique index reviews_one_per_plan
  on public.reviews (author_id, trip_id) where trip_item_id is null;
create index reviews_trip_idx on public.reviews (trip_id);
create index reviews_item_idx on public.reviews (trip_item_id);

create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

-- An item review must point at an item that belongs to the same trip.
create function public.check_review_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trip_item_id is not null and not exists (
    select 1 from public.trip_items i
    where i.id = new.trip_item_id and i.trip_id = new.trip_id
  ) then
    raise exception 'trip_item_id does not belong to trip_id';
  end if;
  return new;
end;
$$;

create trigger reviews_check_item before insert or update on public.reviews
  for each row execute function public.check_review_item();

-- ── Trip rankings ────────────────────────────────────────────────────────
-- Public trips ranked by their plan reviews. The owner's own review doesn't
-- count. `score` is a Bayesian average: a trip with two 5★ reviews doesn't
-- outrank one with fifty 4.8★ reviews (prior = 3.5★ worth 5 reviews).

create view public.trip_rankings
with (security_invoker = true)
as
select
  t.id as trip_id,
  t.owner_id,
  t.destination,
  t.place_id,
  count(r.id)::integer as review_count,
  round(avg(r.rating), 2) as avg_rating,
  round((sum(r.rating) + 3.5 * 5) / (count(r.id) + 5), 3) as score
from public.trips t
join public.reviews r
  on r.trip_id = t.id
 and r.trip_item_id is null
 and r.author_id <> t.owner_id
where t.visibility = 'public'
group by t.id;

-- ── Community feed ───────────────────────────────────────────────────────

create table public.posts (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid not null default auth.uid()
               references public.profiles (id) on delete cascade,
  trip_id      uuid references public.trips (id) on delete set null,
  body         text not null check (char_length(body) between 1 and 4000),
  -- Storage paths or Places photo names
  photos       text[] not null default '{}' check (cardinality(photos) <= 10),
  -- For feed filters: destination and interest tags
  destination  text check (char_length(destination) <= 200),
  place_id     text check (char_length(place_id) <= 300),
  tags         text[] not null default '{}' check (cardinality(tags) <= 20),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index posts_feed_idx on public.posts (created_at desc);
create index posts_author_idx on public.posts (author_id, created_at desc);
create index posts_place_idx on public.posts (place_id, created_at desc);
create index posts_tags_idx on public.posts using gin (tags);

create trigger posts_touch before update on public.posts
  for each row execute function public.touch_updated_at();

create table public.post_likes (
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index post_likes_user_idx on public.post_likes (user_id);

create table public.post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  author_id   uuid not null default auth.uid()
              references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

create index post_comments_post_idx on public.post_comments (post_id, created_at);

-- ── Row Level Security ───────────────────────────────────────────────────

alter table public.profiles      enable row level security;
alter table public.follows       enable row level security;
alter table public.trips         enable row level security;
alter table public.trip_days     enable row level security;
alter table public.trip_items    enable row level security;
alter table public.reviews       enable row level security;
alter table public.posts         enable row level security;
alter table public.post_likes    enable row level security;
alter table public.post_comments enable row level security;

-- Profiles: public; each user edits only their own.
create policy "profiles are public" on public.profiles
  for select using (true);
create policy "users update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Follows: public; you can only follow / unfollow as yourself.
create policy "follows are public" on public.follows
  for select using (true);
create policy "users follow as themselves" on public.follows
  for insert to authenticated with check (follower_id = (select auth.uid()));
create policy "users unfollow as themselves" on public.follows
  for delete to authenticated using (follower_id = (select auth.uid()));

-- Trips: visible per visibility; only the owner writes.
-- Same rule as can_view_trip(), but written against the row itself: on
-- INSERT … RETURNING (supabase-js .insert().select()) the new row isn't yet
-- visible to a function that queries the table, so the helper would refuse it.
create policy "trips visible per visibility" on public.trips
  for select using (
    visibility = 'public'
    or owner_id = (select auth.uid())
    or (
      visibility = 'followers'
      and exists (
        select 1 from public.follows f
        where f.follower_id = (select auth.uid())
          and f.followee_id = trips.owner_id
      )
    )
  );
create policy "owners create trips" on public.trips
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owners update trips" on public.trips
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners delete trips" on public.trips
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Trip days and items follow their trip.
create policy "days visible with trip" on public.trip_days
  for select using (public.can_view_trip(trip_id));
create policy "owners write days" on public.trip_days
  for all to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));

create policy "items visible with trip" on public.trip_items
  for select using (public.can_view_trip(trip_id));
create policy "owners write items" on public.trip_items
  for all to authenticated
  using (public.owns_trip(trip_id)) with check (public.owns_trip(trip_id));

-- Reviews: visible with the trip; anyone who can see a trip can review it,
-- as themselves; authors edit and delete their own.
create policy "reviews visible with trip" on public.reviews
  for select using (public.can_view_trip(trip_id));
create policy "users review visible trips" on public.reviews
  for insert to authenticated
  with check (author_id = (select auth.uid()) and public.can_view_trip(trip_id));
create policy "authors update reviews" on public.reviews
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and public.can_view_trip(trip_id));
create policy "authors delete reviews" on public.reviews
  for delete to authenticated using (author_id = (select auth.uid()));

-- Posts: public feed. A post may only link a trip its author can see.
create policy "posts are public" on public.posts
  for select using (true);
create policy "users post as themselves" on public.posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (trip_id is null or public.can_view_trip(trip_id))
  );
create policy "authors update posts" on public.posts
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (
    author_id = (select auth.uid())
    and (trip_id is null or public.can_view_trip(trip_id))
  );
create policy "authors delete posts" on public.posts
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "likes are public" on public.post_likes
  for select using (true);
create policy "users like as themselves" on public.post_likes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users unlike as themselves" on public.post_likes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "comments are public" on public.post_comments
  for select using (true);
create policy "users comment as themselves" on public.post_comments
  for insert to authenticated with check (author_id = (select auth.uid()));
create policy "authors delete comments" on public.post_comments
  for delete to authenticated using (author_id = (select auth.uid()));

-- ── Grants (auto-grant is off) ───────────────────────────────────────────
-- RLS above decides which rows; these decide which operations reach RLS at
-- all. Profiles can't be inserted or deleted through the API: the trigger
-- creates them and deleting the auth user removes them. Comments can't be
-- edited, only deleted.

grant usage on schema public to anon, authenticated;

grant select on
  public.profiles, public.follows, public.trips, public.trip_days,
  public.trip_items, public.reviews, public.trip_rankings,
  public.posts, public.post_likes, public.post_comments
to anon, authenticated;

grant update (username, display_name, avatar_url, bio, home_city, interests)
  on public.profiles to authenticated;
grant insert, delete on public.follows to authenticated;
grant insert, update, delete on public.trips to authenticated;
grant insert, update, delete on public.trip_days to authenticated;
grant insert, update, delete on public.trip_items to authenticated;
grant insert, update, delete on public.reviews to authenticated;
grant insert, update, delete on public.posts to authenticated;
grant insert, delete on public.post_likes to authenticated;
grant insert, delete on public.post_comments to authenticated;
