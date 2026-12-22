-- IBS preview cloud storage tables.
-- Apply this script ONLY in the existing isolated "IBS Azure Preview" Supabase
-- project. Do not run it against the production Supabase project.
--
-- No data is copied, deleted or changed by this schema script.
-- Auth remains in Supabase; each row is owned by the verified auth.uid().
-- The legacy IBS/Kerygma services are unaffected.

begin;

create table if not exists public.study_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  book text not null check (length(btrim(book)) between 1 and 80),
  chapter integer not null check (chapter > 0),
  sections jsonb not null default '{"observe":"","interpret":"","apply":""}'::jsonb
    check (jsonb_typeof(sections) = 'object'),
  active_section text not null default 'observe'
    check (active_section in ('observe', 'interpret', 'apply')),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  primary key (user_id, book, chapter)
);

create table if not exists public.kerygma_sermons (
  user_id uuid not null references auth.users(id) on delete cascade,
  sermon_id text not null check (length(btrim(sermon_id)) between 1 and 191),
  sermon_data jsonb not null check (jsonb_typeof(sermon_data) = 'object'),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  primary key (user_id, sermon_id)
);

create index if not exists study_records_user_updated_at_idx
  on public.study_records (user_id, updated_at);

create index if not exists kerygma_sermons_user_updated_at_idx
  on public.kerygma_sermons (user_id, updated_at);

alter table public.study_records enable row level security;
alter table public.kerygma_sermons enable row level security;

drop policy if exists "Users can read their own studies" on public.study_records;
drop policy if exists "Users can insert their own studies" on public.study_records;
drop policy if exists "Users can update their own studies" on public.study_records;
drop policy if exists "Users can delete their own studies" on public.study_records;
drop policy if exists "Users can read their own studies" on public.study_records;
drop policy if exists "Users can insert their own studies" on public.study_records;
drop policy if exists "Users can update their own studies" on public.study_records;
drop policy if exists "Users can delete their own studies" on public.study_records;

create policy "Users can read their own studies"
  on public.study_records for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own studies"
  on public.study_records for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own studies"
  on public.study_records for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own studies"
  on public.study_records for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can insert their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can update their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can delete their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can read their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can insert their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can update their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can delete their own Kerygma sermons" on public.kerygma_sermons;

create policy "Users can read their own Kerygma sermons"
  on public.kerygma_sermons for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own Kerygma sermons"
  on public.kerygma_sermons for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own Kerygma sermons"
  on public.kerygma_sermons for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own Kerygma sermons"
  on public.kerygma_sermons for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.study_records from public, anon;
revoke all on table public.kerygma_sermons from public, anon;
grant select, insert, update, delete on table public.study_records to authenticated;
grant select, insert, update, delete on table public.kerygma_sermons to authenticated;

commit;
