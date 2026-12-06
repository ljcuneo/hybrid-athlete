-- Row-level security tests (local only: `supabase test db`). Runs in a transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- two accounts
insert into auth.users (id, email, aud, role, instance_id)
values ('11111111-1111-1111-1111-111111111111', 'rls-a@pgtap.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
       ('22222222-2222-2222-2222-222222222222', 'rls-b@pgtap.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

create function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

-- ---- account A writes its own data
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok($$ insert into public.profiles (id, data, updated_at) values ('pA', '{"name":"Luciano"}', '2026-12-01') $$, 'A can create its own profile');
select lives_ok($$ insert into public.logs (id, profile_id, data, updated_at) values ('log1', 'pA', '{"date":"2026-12-01","sets":3}', '2026-12-01') $$, 'A can save a log in its profile');
select lives_ok($$ insert into public.programs (id, profile_id, data, updated_at) values ('pA', 'pA', '{"version":1}', '2026-12-01') $$, 'A can save its program');
select lives_ok($$ insert into public.custom_exercises (id, data, updated_at) values ('x_frog', '{"name":"Frog pump"}', '2026-12-01') $$, 'A can add a custom exercise');
select is((select user_id::text from public.logs where id = 'log1'), '11111111-1111-1111-1111-111111111111', 'user_id defaults to the signed-in account');
select throws_ok($$ insert into public.logs (user_id, id, profile_id, data, updated_at) values ('22222222-2222-2222-2222-222222222222', 'sneaky', 'pA', '{}', now()) $$,
  '42501', null, 'A cannot write a row as account B');
select throws_ok($$ delete from public.logs where id = 'log1' $$, '42501', null, 'nobody can hard-delete (tombstones only)');
update public.logs set user_id = '22222222-2222-2222-2222-222222222222' where id = 'log1';
select is((select user_id::text from public.logs where id = 'log1'), '11111111-1111-1111-1111-111111111111', 'A cannot hand a row to another account (owner stays A)');

-- ---- last-write-wins
update public.logs set data = '{"date":"2026-12-01","sets":1}', updated_at = '2026-11-30' where id = 'log1';
select is((select data->>'sets' from public.logs where id = 'log1'), '3', 'an older write is ignored');
update public.logs set data = '{"date":"2026-12-01","sets":5}', updated_at = '2026-12-02' where id = 'log1';
select is((select data->>'sets' from public.logs where id = 'log1'), '5', 'a newer write wins');
select ok((select server_updated_at > created_at from public.logs where id = 'log1'), 'server_updated_at moves on every accepted write');
update public.logs set deleted_at = '2026-12-03', updated_at = '2026-12-03' where id = 'log1';
select is((select count(*)::int from public.logs where id = 'log1' and deleted_at is not null), 1, 'delete = tombstone, the row is kept');

-- ---- account B sees and changes nothing of A's
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.profiles), 0, 'B cannot see A''s profiles');
select is((select count(*)::int from public.logs), 0, 'B cannot see A''s logs');
select is((select count(*)::int from public.programs), 0, 'B cannot see A''s program');
select is((select count(*)::int from public.custom_exercises), 0, 'B cannot see A''s custom exercises');
update public.logs set data = '{"hacked":true}', updated_at = '2030-01-01' where id = 'log1';
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select is((select data->>'hacked' from public.logs where id = 'log1'), null, 'B''s update of A''s log changed nothing');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select throws_ok($$ insert into public.logs (id, profile_id, data, updated_at) values ('log2', 'pA', '{}', now()) $$,
  '23503', null, 'B cannot attach a log to A''s profile');
select lives_ok($$ insert into public.profiles (id, data, updated_at) values ('pA', '{"name":"Wife"}', now()) $$, 'B can use the same profile id in its own account');
select is((select count(*)::int from public.profiles), 1, 'B now sees only its own profile');

-- ---- signed-out visitors
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.logs $$, '42501', null, 'signed-out visitors cannot read logs');
select throws_ok($$ insert into public.profiles (id, data, updated_at) values ('x', '{}', now()) $$, '42501', null, 'signed-out visitors cannot write');

select * from finish();
rollback;
