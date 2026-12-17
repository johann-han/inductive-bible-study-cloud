-- Isolated IBS preview tester registration and approval controls.
-- This migration is intended for the dedicated "IBS Azure Preview" Supabase project only.

create table if not exists public.ibs_preview_tester_settings (
  id boolean primary key default true check (id = true),
  max_testers integer not null default 10 check (max_testers between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.ibs_preview_tester_settings (id, max_testers)
values (true, 10)
on conflict (id) do nothing;

create table if not exists public.ibs_preview_tester_registrations (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  church_or_ministry text,
  message text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'suspended', 'revoked')),
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  constraint ibs_preview_registration_email_lower check (email = lower(email))
);

create index if not exists ibs_preview_tester_registrations_status_created_idx
  on public.ibs_preview_tester_registrations (status, created_at desc);

alter table public.ibs_preview_tester_settings enable row level security;
alter table public.ibs_preview_tester_registrations enable row level security;

revoke all on public.ibs_preview_tester_settings from anon, authenticated;
revoke all on public.ibs_preview_tester_registrations from anon, authenticated;

create or replace function public.ibs_preview_is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid()
      and lower(u.email) = 'ibs-admin@woordvanlewe.co.za'
      and u.email_confirmed_at is not null
  );
$$;

create or replace function public.ibs_preview_submit_registration(
  p_email text,
  p_full_name text,
  p_church_or_ministry text default null,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_existing_status text;
begin
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Enter your name (2–120 characters).';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address.';
  end if;
  if length(coalesce(p_church_or_ministry, '')) > 160 or length(coalesce(p_message, '')) > 600 then
    raise exception 'Please shorten the ministry or message field.';
  end if;

  select status into v_existing_status
  from public.ibs_preview_tester_registrations
  where email = v_email
  for update;

  if v_existing_status is not null and v_existing_status <> 'pending' then
    raise exception 'A registration for this email address has already been reviewed. Contact the administrator if you need assistance.';
  end if;

  insert into public.ibs_preview_tester_registrations (
    email, full_name, church_or_ministry, message, status, updated_at
  ) values (
    v_email, v_name, nullif(trim(coalesce(p_church_or_ministry, '')), ''),
    nullif(trim(coalesce(p_message, '')), ''), 'pending', now()
  )
  on conflict (email) do update set
    full_name = excluded.full_name,
    church_or_ministry = excluded.church_or_ministry,
    message = excluded.message,
    updated_at = now()
  where public.ibs_preview_tester_registrations.status = 'pending';

  return jsonb_build_object(
    'ok', true,
    'message', 'Your registration has been received. Confirm your email address and wait for administrator approval.'
  );
end;
$$;

create or replace function public.ibs_preview_admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_max integer;
  v_used integer;
  v_pending integer;
  v_registrations jsonb;
  v_testers jsonb;
begin
  if not public.ibs_preview_is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select max_testers into v_max
  from public.ibs_preview_tester_settings where id = true;

  select count(*) into v_used
  from public.ibs_preview_tester_registrations
  where status in ('approved', 'suspended');

  select count(*) into v_pending
  from public.ibs_preview_tester_registrations
  where status = 'pending';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'full_name', full_name, 'email', email,
    'church_or_ministry', church_or_ministry, 'message', message,
    'status', status, 'created_at', created_at
  ) order by created_at desc), '[]'::jsonb)
  into v_registrations
  from public.ibs_preview_tester_registrations;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'email', email, 'status', status,
    'activated_at', approved_at
  ) order by approved_at desc nulls last), '[]'::jsonb)
  into v_testers
  from public.ibs_preview_tester_registrations
  where status in ('approved', 'suspended', 'revoked');

  return jsonb_build_object(
    'maxTesters', coalesce(v_max, 10),
    'seatsUsed', coalesce(v_used, 0),
    'activeTesters', (select count(*) from public.ibs_preview_tester_registrations where status = 'approved'),
    'pendingRegistrations', coalesce(v_pending, 0),
    'registrations', v_registrations,
    'testers', v_testers
  );
end;
$$;

create or replace function public.ibs_preview_admin_review_registration(
  p_registration_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_registration public.ibs_preview_tester_registrations%rowtype;
  v_user_id uuid;
  v_max integer;
  v_used integer;
begin
  if not public.ibs_preview_is_admin() then
    raise exception 'Administrator access is required.';
  end if;
  if p_action not in ('approve', 'decline') then
    raise exception 'Unsupported registration action.';
  end if;

  perform 1 from public.ibs_preview_tester_settings where id = true for update;
  select * into v_registration
  from public.ibs_preview_tester_registrations
  where id = p_registration_id
  for update;

  if not found then raise exception 'This registration was not found.'; end if;
  if v_registration.status <> 'pending' then
    raise exception 'This registration has already been reviewed.';
  end if;

  if p_action = 'decline' then
    update public.ibs_preview_tester_registrations
    set status = 'declined', updated_at = now()
    where id = p_registration_id;
    return jsonb_build_object('ok', true, 'message', 'Registration declined.');
  end if;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = v_registration.email
    and u.email_confirmed_at is not null
  limit 1;

  if v_user_id is null then
    raise exception 'The applicant must create an account and confirm the registered email address before approval.';
  end if;

  select max_testers into v_max
  from public.ibs_preview_tester_settings where id = true;
  select count(*) into v_used
  from public.ibs_preview_tester_registrations
  where status in ('approved', 'suspended');

  if v_used >= coalesce(v_max, 10) then
    raise exception 'The ten-person test cohort is full. No additional place can be approved.';
  end if;

  if exists (
    select 1 from public.ibs_preview_tester_registrations
    where user_id = v_user_id and status in ('approved', 'suspended')
  ) then
    raise exception 'This account already has a tester place.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'approved',
      user_id = v_user_id,
      approved_at = now(),
      approved_by = auth.uid(),
      updated_at = now()
  where id = p_registration_id;

  return jsonb_build_object('ok', true, 'message', 'The tester account has been approved.');
end;
$$;

create or replace function public.ibs_preview_has_workspace_access()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select public.ibs_preview_is_admin() or exists (
    select 1 from public.ibs_preview_tester_registrations r
    where r.user_id = auth.uid() and r.status = 'approved'
  );
$$;

revoke all on function public.ibs_preview_is_admin() from public, anon, authenticated;
revoke all on function public.ibs_preview_submit_registration(text, text, text, text) from public;
revoke all on function public.ibs_preview_admin_dashboard() from public, anon, authenticated;
revoke all on function public.ibs_preview_admin_review_registration(uuid, text) from public, anon, authenticated;
revoke all on function public.ibs_preview_has_workspace_access() from public, anon, authenticated;

grant execute on function public.ibs_preview_submit_registration(text, text, text, text) to anon, authenticated;
grant execute on function public.ibs_preview_admin_dashboard() to authenticated;
grant execute on function public.ibs_preview_admin_review_registration(uuid, text) to authenticated;
grant execute on function public.ibs_preview_has_workspace_access() to authenticated;
