begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

-- Synthetic accounts and records exist only inside this rolled-back local test.
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'ibs-local-user-one@example.invalid'),
  ('10000000-0000-4000-8000-000000000002', 'ibs-local-user-two@example.invalid');

insert into public.study_records (user_id, book, chapter, sections)
values
  ('10000000-0000-4000-8000-000000000001', 'Genesis', 1, '{"observe":"User one local test"}'),
  ('10000000-0000-4000-8000-000000000002', 'Genesis', 1, '{"observe":"User two local test"}');

insert into public.kerygma_sermons (user_id, sermon_id, sermon_data)
values
  ('10000000-0000-4000-8000-000000000001', 'ibs-local-sermon-one', '{"title":"User one local test"}'),
  ('10000000-0000-4000-8000-000000000002', 'ibs-local-sermon-two', '{"title":"User two local test"}');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.study_records'::regclass),
  'study_records has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.kerygma_sermons'::regclass),
  'kerygma_sermons has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.ibs_access_requests'::regclass),
  'ibs_access_requests has row-level security enabled'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select is(
  (select count(*) from public.study_records),
  1::bigint,
  'User one sees only their own study record'
);
select is(
  (select count(*) from public.kerygma_sermons),
  1::bigint,
  'User one sees only their own sermon'
);
select lives_ok(
  $$insert into public.study_records (user_id, book, chapter, sections)
    values ('10000000-0000-4000-8000-000000000001', 'Exodus', 1, '{"observe":"Own record"}')$$,
  'User one can create their own study record'
);
select throws_ok(
  $$insert into public.study_records (user_id, book, chapter, sections)
    values ('10000000-0000-4000-8000-000000000002', 'Exodus', 1, '{"observe":"Other user"}')$$,
  '42501',
  'new row violates row-level security policy for table "study_records"',
  'User one cannot create another user study record'
);
select throws_ok(
  $$insert into public.kerygma_sermons (user_id, sermon_id, sermon_data)
    values ('10000000-0000-4000-8000-000000000002', 'forbidden-local-sermon', '{"title":"Other user"}')$$,
  '42501',
  'new row violates row-level security policy for table "kerygma_sermons"',
  'User one cannot create another user sermon'
);

-- UPDATE and DELETE against another user's rows must affect no rows.
update public.study_records
set sections = '{"observe":"tampered"}'
where user_id = '10000000-0000-4000-8000-000000000002'
  and book = 'Genesis' and chapter = 1;
delete from public.kerygma_sermons
where user_id = '10000000-0000-4000-8000-000000000002'
  and sermon_id = 'ibs-local-sermon-two';

reset role;

select is(
  (select sections ->> 'observe' from public.study_records
   where user_id = '10000000-0000-4000-8000-000000000002'
     and book = 'Genesis' and chapter = 1),
  'User two local test',
  'User one cannot update another user study record'
);
select is(
  (select count(*) from public.kerygma_sermons
   where user_id = '10000000-0000-4000-8000-000000000002'
     and sermon_id = 'ibs-local-sermon-two'),
  1::bigint,
  'User one cannot delete another user sermon'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select is(
  (select count(*) from public.study_records),
  1::bigint,
  'User two sees only their own study record'
);
select is(
  (select count(*) from public.kerygma_sermons),
  1::bigint,
  'User two sees only their own sermon'
);

reset role;

select ok(
  not has_table_privilege('anon', 'public.ibs_access_requests', 'select'),
  'anon has no SELECT privilege on invitation requests'
);
select ok(
  not has_table_privilege('authenticated', 'public.ibs_access_requests', 'select'),
  'authenticated has no SELECT privilege on invitation requests'
);

select * from finish();
rollback;
