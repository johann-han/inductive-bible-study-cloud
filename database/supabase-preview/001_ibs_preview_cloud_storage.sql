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

-- A JWT is accepted only when it records a password sign-in as the
-- primary method. Token refresh and the supported MFA follow-up methods may
-- follow password, matching the server-side hasPasswordAuthMethod check.
create or replace function public.ibs_preview_has_password_auth()
returns boolean
language plpgsql
stable
security invoker
set search_path = pg_catalog, auth
as $$
declare
  v_amr jsonb := auth.jwt() -> 'amr';
  v_entry jsonb;
  v_method text;
  v_methods text[] := array[]::text[];
  v_password_index integer;
  v_index integer;
begin
  if jsonb_typeof(v_amr) <> 'array' then
    return false;
  end if;

  for v_entry in
    select item from jsonb_array_elements(v_amr) as entries(item)
  loop
    if jsonb_typeof(v_entry) = 'string' then
      v_method := v_entry #>> '{}';
    elsif jsonb_typeof(v_entry) = 'object' then
      v_method := v_entry ->> 'method';
    else
      v_method := null;
    end if;
    v_methods := array_append(v_methods, v_method);
  end loop;

  v_password_index := array_position(v_methods, 'password');
  if v_password_index is null then
    return false;
  end if;

  if v_password_index > 1 then
    for v_index in 1..(v_password_index - 1)
    loop
      if coalesce(v_methods[v_index], '') not in (
        'token_refresh',
        'totp',
        'mfa/totp',
        'mfa/phone',
        'mfa/webauthn',
        'mfa/recovery_code'
      ) then
        return false;
      end if;
    end loop;
  end if;

  return true;
end;
$$;

-- This small boolean wrapper allows RLS to enforce the administrator-only
-- sermon rule without exposing the private registration implementation.
create or replace function public.ibs_preview_can_use_sermon_storage()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select public.ibs_preview_is_admin();
$$;

revoke all on function public.ibs_preview_has_password_auth() from public, anon, authenticated;
revoke all on function public.ibs_preview_can_use_sermon_storage() from public, anon, authenticated;
grant execute on function public.ibs_preview_has_password_auth() to authenticated;
grant execute on function public.ibs_preview_can_use_sermon_storage() to authenticated;

alter table public.study_records enable row level security;
alter table public.kerygma_sermons enable row level security;

drop policy if exists "Users can read their own studies" on public.study_records;
drop policy if exists "Users can insert their own studies" on public.study_records;
drop policy if exists "Users can update their own studies" on public.study_records;
drop policy if exists "Users can delete their own studies" on public.study_records;

create policy "Users can read their own studies"
  on public.study_records for select to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "Users can insert their own studies"
  on public.study_records for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_has_workspace_access())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "Users can update their own studies"
  on public.study_records for update to authenticated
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

drop policy if exists "Users can read their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can insert their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can update their own Kerygma sermons" on public.kerygma_sermons;
drop policy if exists "Users can delete their own Kerygma sermons" on public.kerygma_sermons;

create policy "Users can read their own Kerygma sermons"
  on public.kerygma_sermons for select to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_can_use_sermon_storage())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "Users can insert their own Kerygma sermons"
  on public.kerygma_sermons for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_can_use_sermon_storage())
    and (select public.ibs_preview_has_password_auth())
  );

create policy "Users can update their own Kerygma sermons"
  on public.kerygma_sermons for update to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_can_use_sermon_storage())
    and (select public.ibs_preview_has_password_auth())
  )
  with check (
    (select auth.uid()) = user_id
    and (select public.ibs_preview_can_use_sermon_storage())
    and (select public.ibs_preview_has_password_auth())
  );

revoke all on table public.study_records from public, anon;
revoke all on table public.kerygma_sermons from public, anon;
revoke delete on table public.study_records from authenticated;
revoke delete on table public.kerygma_sermons from authenticated;
grant select, insert, update on table public.study_records to authenticated;
grant select, insert, update on table public.kerygma_sermons to authenticated;

commit;
