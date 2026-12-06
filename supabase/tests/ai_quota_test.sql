-- AI quota tests (local only: `supabase test db`). Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, aud, role, instance_id)
values ('44444444-4444-4444-4444-444444444444', 'ai-a@pgtap.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
       ('55555555-5555-5555-5555-555555555555', 'ai-b@pgtap.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

create function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select ok(public.ai_take_quota('ask') > 0, 'a signed-in user can take a request from the quota');
select lives_ok($$ select public.ai_finish((select max(id) from public.ai_requests), 'ok', 1200, 800, 'claude-opus-5-5') $$, 'the request can be marked finished');
select is((select output_tokens from public.ai_requests order by id desc limit 1), 800, 'token use is recorded');
select throws_ok($$ insert into public.ai_requests (task) values ('sneaky') $$, '42501', null, 'users cannot write usage rows directly');
select throws_ok($$ delete from public.ai_requests $$, '42501', null, 'users cannot delete usage rows');
-- burn the rest of the hourly quota (15)
select public.ai_take_quota('ask') from generate_series(1, 14);
select throws_ok($$ select public.ai_take_quota('ask') $$, 'P0001', 'rate_limited', 'the 16th request in an hour is refused');

select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select is((select count(*)::int from public.ai_requests), 0, 'another account cannot see this usage');
select ok(public.ai_take_quota('review') > 0, 'another account has its own quota');
select lives_ok($$ select public.ai_finish((select min(id) from public.ai_requests where task = 'ask'), 'hacked', 0, 0, 'x') $$, 'finishing someone else''s request is a no-op');

reset role;
select is((select count(*)::int from public.ai_requests where status = 'hacked'), 0, 'no other account''s row was changed');
select * from finish();
rollback;
