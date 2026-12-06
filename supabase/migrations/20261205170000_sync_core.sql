-- Hybrid Athlete · cloud sync (Phase 2)
--
-- What this creates: one table per kind of data the app syncs. Each row is one record
-- (a profile, a workout log, a weigh-in, …) stored as JSON in `data`, owned by one account
-- (`user_id`), and grouped by athlete profile (`profile_id`) where that applies.
--
-- Safety:
--   * Additive only: "create … if not exists" / "create or replace". Nothing is dropped or altered.
--   * Row-level security on every table: an account can only see and change its own rows.
--   * There is no DELETE permission at all. The app deletes by setting `deleted_at`
--     (a tombstone), so a sync bug can never erase workout history.
--   * Last-write-wins is enforced in the database: an update carrying an older `updated_at`
--     than the stored row is ignored, so a phone that was offline can't overwrite newer data.
--   * The anonymous (signed-out) role gets no access to these tables.

-- ---------------------------------------------------------------------------
-- Trigger: stamp server time for incremental pulls; enforce last-write-wins.
-- ---------------------------------------------------------------------------
create or replace function public.ha_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- a phone with its clock set ahead can't stamp rows in the future and "win" every conflict:
  -- anything more than 5 minutes ahead of the server is clamped to the server's time
  if new.updated_at > now() + interval '5 minutes' then
    new.updated_at := now();
  end if;
  if tg_op = 'UPDATE' then
    -- an older write never replaces a newer one (the update is skipped, not an error)
    if new.updated_at < old.updated_at then
      return null;
    end if;
    -- owner and creation time can't be changed
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Athlete profiles under an account (e.g. Luciano, an activity-only profile for the dog).
create table if not exists public.profiles (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 100),
  data              jsonb       not null check (octet_length(data::text) < 100000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

-- Goals, sports, equipment, rules/constraints — one row per profile (id = profile id).
create table if not exists public.training_profiles (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 100),
  profile_id        text        not null,
  data              jsonb       not null check (octet_length(data::text) < 200000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- The current program of each profile (id = profile id).
create table if not exists public.programs (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 100),
  profile_id        text        not null,
  data              jsonb       not null check (octet_length(data::text) < 2000000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- Earlier program versions (id = "<profile id>:<version number>"). Written once, never edited.
create table if not exists public.program_versions (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 120),
  profile_id        text        not null,
  data              jsonb       not null check (octet_length(data::text) < 2000000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- Workout and activity logs (id = the log's own id, unchanged from the app).
create table if not exists public.logs (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 200),
  profile_id        text        not null,
  data              jsonb       not null check (octet_length(data::text) < 500000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- Bodyweight entries (id = "<profile id>:<date>"; one per day, like the app).
create table if not exists public.weigh_ins (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 120),
  profile_id        text        not null,
  data              jsonb       not null check (octet_length(data::text) < 10000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- Exercises you added or edited. Shared by every profile in the account, so no profile_id.
create table if not exists public.custom_exercises (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 120),
  data              jsonb       not null check (octet_length(data::text) < 50000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

-- Smaller per-profile settings, one row per key so two phones changing different things don't
-- overwrite each other: "overrides:<date>" (a changed day in the Week view), "runTemplates",
-- "runDefaults", "prefs". (id = "<profile id>:<key>")
create table if not exists public.profile_settings (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null check (char_length(id) between 1 and 160),
  profile_id        text        not null,
  key               text        not null check (char_length(key) between 1 and 60),
  data              jsonb       not null check (octet_length(data::text) < 200000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null,
  deleted_at        timestamptz,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, profile_id) references public.profiles (user_id, id)
);

-- ---------------------------------------------------------------------------
-- Same rules for every table: permissions, row-level security, trigger, pull index.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'training_profiles', 'programs', 'program_versions',
    'logs', 'weigh_ins', 'custom_exercises', 'profile_settings'
  ] loop
    -- signed-out visitors get nothing; signed-in users may read/insert/update, never delete
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke all on table public.%I from authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);

    execute format('alter table public.%I enable row level security', t);

    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': read own rows') then
      execute format(
        'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
        t || ': read own rows', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': add own rows') then
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
        t || ': add own rows', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': change own rows') then
      execute format(
        'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
        t || ': change own rows', t);
    end if;

    execute format(
      'create or replace trigger %I before insert or update on public.%I for each row execute function public.ha_touch()',
      t || '_touch', t);
    execute format(
      'create index if not exists %I on public.%I (user_id, server_updated_at)',
      t || '_pull_idx', t);
  end loop;
end;
$$;
