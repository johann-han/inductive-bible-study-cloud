-- Isolated IBS preview write-path probes.
-- Apply ONLY to the isolated "IBS Azure Preview" Supabase project.
-- This table is separate from study_records and kerygma_sermons.
-- Probe rows contain synthetic test data only and are deleted by the test.
-- No existing study or sermon records are read, inserted, updated or deleted.

begin;

create table if not exists public.ibs_write_path_probes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  probe_token uuid not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ibs_write_path_probes_owner_token_unique unique (user_id, probe_token)
);

create index if not exists ibs_write_path_probes_user_created_idx
  on public.ibs_write_path_probes (user_id, created_at);

alter table public.ibs_write_path_probes enable row level security;

drop policy if exists "IBS users can read their own write probes" on public.ibs_write_path_probes;
drop policy if exists "IBS users can insert their own write probes" on public.ibs_write_path_probes;
drop policy if exists "IBS users can update their own write probes" on public.ibs_write_path_probes;
drop policy if exists "IBS users can delete their own write probes" on public.ibs_write_path_probes;

create policy "IBS users can read their own write probes"
  on public.ibs_write_path_probes for select to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "IBS users can insert their own write probes"
  on public.ibs_write_path_probes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "IBS users can update their own write probes"
  on public.ibs_write_path_probes for update to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  )
  with check (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

-- DELETE is deliberately limited to the authenticated owner's own probe rows.
-- The production study_records and kerygma_sermons tables remain non-deletable
-- by authenticated clients.
create policy "IBS users can delete their own write probes"
  on public.ibs_write_path_probes for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

revoke all on table public.ibs_write_path_probes from public, anon;
grant select, insert, update, delete on table public.ibs_write_path_probes to authenticated;

commit;
