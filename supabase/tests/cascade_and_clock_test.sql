-- Clock-skew clamp + account deletion (local only: `supabase test db`). Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, aud, role, instance_id)
values ('33333333-3333-3333-3333-333333333333', 'clock-c@pgtap.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

-- ---- clock skew: a phone 70 years ahead can't stamp the future
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
set local role authenticated;
insert into public.profiles (id, data, updated_at) values ('pC', '{"name":"C"}', '2026-12-01');
insert into public.logs (id, profile_id, data, updated_at) values ('future', 'pC', '{"v":1}', '2099-01-01');
select ok((select updated_at <= now() + interval '5 minutes' from public.logs where id = 'future'), 'insert: future updated_at is clamped to server time');
insert into public.logs (id, profile_id, data, updated_at) values ('soon', 'pC', '{"v":1}', now() + interval '3 minutes');
select ok((select updated_at > now() + interval '2 minutes' from public.logs where id = 'soon'), 'insert: small clock differences (< 5 min) are kept as sent');
update public.logs set data = '{"v":2}', updated_at = '2099-06-01' where id = 'future';
select is((select data->>'v' from public.logs where id = 'future'), '2', 'update: a future-stamped write is accepted but clamped');
select ok((select updated_at <= now() + interval '5 minutes' from public.logs where id = 'future'), 'update: future updated_at is clamped to server time');

-- ---- account deletion removes every row in every table, without FK errors
insert into public.training_profiles (id, profile_id, data, updated_at) values ('pC', 'pC', '{}', now());
insert into public.programs (id, profile_id, data, updated_at) values ('pC', 'pC', '{}', now());
insert into public.program_versions (id, profile_id, data, updated_at) values ('pC:1:0', 'pC', '{}', now());
insert into public.weigh_ins (id, profile_id, data, updated_at) values ('pC:2026-12-01', 'pC', '{"value":180}', now());
insert into public.custom_exercises (id, data, updated_at) values ('x_c', '{}', now());
insert into public.profile_settings (id, profile_id, key, data, updated_at) values ('pC:prefs', 'pC', 'prefs', '{}', now());
reset role;
select is((select (select count(*) from public.profiles where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.training_profiles where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.programs where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.program_versions where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.logs where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.weigh_ins where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.custom_exercises where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.profile_settings where user_id = '33333333-3333-3333-3333-333333333333'))::int, 9, 'account has rows in all 8 tables');
select lives_ok($$ delete from auth.users where id = '33333333-3333-3333-3333-333333333333' $$, 'deleting the account raises no foreign-key error');
select is((select (select count(*) from public.profiles where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.training_profiles where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.programs where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.program_versions where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.logs where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.weigh_ins where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.custom_exercises where user_id = '33333333-3333-3333-3333-333333333333')
  + (select count(*) from public.profile_settings where user_id = '33333333-3333-3333-3333-333333333333'))::int, 0, 'every row of the deleted account is gone from all 8 tables');

select * from finish();
rollback;
