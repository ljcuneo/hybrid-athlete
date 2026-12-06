-- Hybrid Athlete · AI usage limits (Phase 3)
--
-- One row per AI request, so each account is limited to a fair number of requests
-- (15 per hour, 40 per day) and token use is recorded. Rows are written ONLY through the two
-- functions below, which run as the signed-in user's own account (auth.uid()); the app and the
-- Edge Function never need the service-role key.
--
-- Safety: additive only ("if not exists" / "or replace"); nothing for signed-out visitors;
-- users can read their own usage rows but can't write or delete them directly.

create table if not exists public.ai_requests (
  id            bigint generated always as identity primary key,
  user_id       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  task          text        not null check (char_length(task) between 1 and 20),
  status        text        not null default 'started' check (char_length(status) <= 20),
  input_tokens  integer,
  output_tokens integer,
  model         text        check (char_length(model) <= 60),
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);

create index if not exists ai_requests_user_time_idx on public.ai_requests (user_id, created_at);

revoke all on table public.ai_requests from anon;
revoke all on table public.ai_requests from authenticated;
grant select on table public.ai_requests to authenticated;
alter table public.ai_requests enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ai_requests' and policyname = 'ai_requests: read own rows') then
    create policy "ai_requests: read own rows" on public.ai_requests for select to authenticated using (user_id = (select auth.uid()));
  end if;
end;
$$;

-- Take one request from the caller's quota, or fail with 'rate_limited'.
-- Returns the request id (passed back to ai_finish).
create or replace function public.ai_take_quota(p_task text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  n_hour integer;
  n_day  integer;
  new_id bigint;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  -- one request at a time per account while counting, so parallel taps can't exceed the limit
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select count(*) filter (where created_at > now() - interval '1 hour'),
         count(*)
    into n_hour, n_day
    from public.ai_requests
   where user_id = uid and created_at > now() - interval '1 day';
  if n_hour >= 15 or n_day >= 40 then
    raise exception 'rate_limited' using errcode = 'P0001',
      detail = format('%s in the last hour, %s in the last day', n_hour, n_day);
  end if;
  insert into public.ai_requests (user_id, task) values (uid, left(p_task, 20)) returning id into new_id;
  return new_id;
end;
$$;

-- Record how a request ended (only for the caller's own request).
create or replace function public.ai_finish(p_id bigint, p_status text, p_input_tokens integer, p_output_tokens integer, p_model text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_requests
     set status = left(p_status, 20), input_tokens = p_input_tokens, output_tokens = p_output_tokens,
         model = left(p_model, 60), finished_at = now()
   where id = p_id and user_id = auth.uid();
end;
$$;

revoke all on function public.ai_take_quota(text) from public, anon;
revoke all on function public.ai_finish(bigint, text, integer, integer, text) from public, anon;
grant execute on function public.ai_take_quota(text) to authenticated;
grant execute on function public.ai_finish(bigint, text, integer, integer, text) to authenticated;
