-- Invitation-first onboarding for the isolated IBS preview tester programme.
-- A tester place is reserved when the administrator sends an invitation.
-- Workspace access is granted only after the invitee creates a password and activates the account.

alter table public.ibs_preview_tester_registrations
  add column if not exists activated_at timestamptz;

-- Existing approved or suspended records were created through the former
-- confirmed-account approval workflow, so preserve their activation history.
update public.ibs_preview_tester_registrations
set activated_at = coalesce(approved_at, updated_at, created_at)
where status in ('approved', 'suspended')
  and user_id is not null
  and activated_at is null;

alter table public.ibs_preview_tester_registrations
  drop constraint if exists ibs_preview_tester_registrations_status_check;

alter table public.ibs_preview_tester_registrations
  add constraint ibs_preview_tester_registrations_status_check
  check (status in ('pending', 'inviting', 'invited', 'approved', 'declined', 'suspended', 'revoked'));

create or replace function private.ibs_preview_submit_registration(
  p_email text,
  p_full_name text,
  p_church_or_ministry text default null,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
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
    'message', 'Your access request has been received. The administrator will review it. If approved, you will receive an invitation to create your IBS account.'
  );
end;
$$;

create or replace function private.ibs_preview_admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_max integer;
  v_used integer;
  v_pending integer;
  v_invited integer;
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
  where status in ('inviting', 'invited', 'approved', 'suspended');

  select count(*) into v_pending
  from public.ibs_preview_tester_registrations
  where status = 'pending';

  select count(*) into v_invited
  from public.ibs_preview_tester_registrations
  where status in ('inviting', 'invited');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'full_name', full_name, 'email', email,
    'church_or_ministry', church_or_ministry, 'message', message,
    'status', status, 'created_at', created_at
  ) order by created_at desc), '[]'::jsonb)
  into v_registrations
  from public.ibs_preview_tester_registrations;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'email', email, 'status', status,
    'invited_at', approved_at,
    'activated_at', activated_at
  ) order by coalesce(activated_at, approved_at) desc nulls last), '[]'::jsonb)
  into v_testers
  from public.ibs_preview_tester_registrations
  where status in ('invited', 'approved', 'suspended', 'revoked');

  return jsonb_build_object(
    'maxTesters', coalesce(v_max, 10),
    'seatsUsed', coalesce(v_used, 0),
    'activeTesters', (select count(*) from public.ibs_preview_tester_registrations where status = 'approved'),
    'invitedTesters', coalesce(v_invited, 0),
    'pendingRegistrations', coalesce(v_pending, 0),
    'registrations', v_registrations,
    'testers', v_testers
  );
end;
$$;

-- Approval can no longer be completed by the old direct RPC. The secure
-- invitation function performs approval, and account activation completes it.
create or replace function private.ibs_preview_admin_review_registration(
  p_registration_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_registration public.ibs_preview_tester_registrations%rowtype;
begin
  if not public.ibs_preview_is_admin() then
    raise exception 'Administrator access is required.';
  end if;
  if p_action <> 'decline' then
    raise exception 'Use the secure invitation workflow to approve a registration.';
  end if;

  select * into v_registration
  from public.ibs_preview_tester_registrations
  where id = p_registration_id
  for update;

  if not found then
    raise exception 'This registration was not found.';
  end if;
  if v_registration.status <> 'pending' then
    raise exception 'This registration has already been reviewed.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'declined', updated_at = now()
  where id = p_registration_id;

  return jsonb_build_object('ok', true, 'message', 'Registration declined.');
end;
$$;

create or replace function private.ibs_preview_has_workspace_access()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private, auth
as $$
  select public.ibs_preview_is_admin() or exists (
    select 1
    from public.ibs_preview_tester_registrations r
    where r.user_id = auth.uid()
      and r.status = 'approved'
  );
$$;

create or replace function private.ibs_preview_admin_set_tester_status(
  p_registration_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_registration public.ibs_preview_tester_registrations%rowtype;
  v_max integer;
  v_used integer;
begin
  if not public.ibs_preview_is_admin() then
    raise exception 'Administrator access is required.';
  end if;
  if p_status not in ('approved', 'suspended', 'revoked') then
    raise exception 'Unsupported tester account status.';
  end if;

  perform 1 from public.ibs_preview_tester_settings where id = true for update;
  select * into v_registration
  from public.ibs_preview_tester_registrations
  where id = p_registration_id
  for update;

  if not found or v_registration.user_id is null then
    raise exception 'The tester account was not found.';
  end if;
  if v_registration.status not in ('invited', 'approved', 'suspended', 'revoked') then
    raise exception 'Only an invited or active tester account can be changed here.';
  end if;

  if p_status = 'approved' and v_registration.activated_at is null then
    raise exception 'An invitation cannot be manually activated. The applicant must create a password and complete invitation activation first.';
  end if;

  -- Restoring a previously activated, revoked tester consumes a reserved seat.
  if v_registration.status = 'revoked' and p_status <> 'revoked' then
    select max_testers into v_max
    from public.ibs_preview_tester_settings where id = true;
    select count(*) into v_used
    from public.ibs_preview_tester_registrations
    where status in ('inviting', 'invited', 'approved', 'suspended');
    if v_used >= coalesce(v_max, 10) then
      raise exception 'The ten-person test cohort is full. No additional place can be restored.';
    end if;
  end if;

  update public.ibs_preview_tester_registrations
  set status = p_status, updated_at = now()
  where id = p_registration_id;

  return jsonb_build_object('ok', true, 'message', 'Tester account status updated.');
end;
$$;

-- The reservation function serializes approvals through the settings row so
-- concurrent administrator actions cannot exceed the tester limit.
create or replace function private.ibs_preview_reserve_registration_invitation(
  p_registration_id uuid,
  p_admin_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_registration public.ibs_preview_tester_registrations%rowtype;
  v_max integer;
  v_used integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'The invitation reservation service is not authorised.';
  end if;
  if p_admin_user_id is null then
    raise exception 'The administrator identity is required.';
  end if;

  perform 1 from public.ibs_preview_tester_settings where id = true for update;
  select * into v_registration
  from public.ibs_preview_tester_registrations
  where id = p_registration_id
  for update;

  if not found then
    raise exception 'This registration was not found.';
  end if;
  if v_registration.status <> 'pending' then
    raise exception 'This registration has already been reviewed.';
  end if;

  select max_testers into v_max
  from public.ibs_preview_tester_settings where id = true;
  select count(*) into v_used
  from public.ibs_preview_tester_registrations
  where status in ('inviting', 'invited', 'approved', 'suspended');

  if v_used >= coalesce(v_max, 10) then
    raise exception 'The ten-person test cohort is full. No additional place can be reserved.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'inviting',
      approved_at = now(),
      approved_by = p_admin_user_id,
      updated_at = now()
  where id = p_registration_id;

  return jsonb_build_object(
    'id', v_registration.id,
    'email', v_registration.email,
    'full_name', v_registration.full_name
  );
end;
$$;

create or replace function private.ibs_preview_finish_registration_invitation(
  p_registration_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_registration public.ibs_preview_tester_registrations%rowtype;
  v_email text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'The invitation service is not authorised.';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = p_user_id;

  if v_email is null then
    raise exception 'The invited authentication account could not be found.';
  end if;

  select * into v_registration
  from public.ibs_preview_tester_registrations
  where id = p_registration_id
  for update;

  if not found or v_registration.status <> 'inviting' then
    raise exception 'The reserved invitation could not be finalised.';
  end if;
  if v_registration.email <> v_email then
    raise exception 'The invitation email does not match the registration.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'invited',
      user_id = p_user_id,
      updated_at = now()
  where id = p_registration_id;

  return jsonb_build_object('ok', true, 'message', 'Invitation recorded.');
end;
$$;

create or replace function private.ibs_preview_release_registration_invitation(
  p_registration_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'The invitation service is not authorised.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'pending',
      approved_at = null,
      approved_by = null,
      user_id = null,
      updated_at = now()
  where id = p_registration_id
    and status = 'inviting';

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function private.ibs_preview_activate_invited_tester(
  p_registration_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_email text;
  v_confirmed_at timestamptz;
  v_registration public.ibs_preview_tester_registrations%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'The account activation service is not authorised.';
  end if;

  select lower(u.email), u.email_confirmed_at
    into v_email, v_confirmed_at
  from auth.users u
  where u.id = p_user_id;

  if v_email is null or v_confirmed_at is null then
    raise exception 'Confirm your email address before activating your IBS account.';
  end if;

  select * into v_registration
  from public.ibs_preview_tester_registrations
  where user_id = p_user_id and email = v_email
  for update;

  if not found then
    raise exception 'No IBS invitation was found for this account.';
  end if;

  if v_registration.status = 'approved' then
    return jsonb_build_object('ok', true, 'alreadyActive', true, 'message', 'Your IBS tester account is already active.');
  end if;

  if v_registration.status <> 'invited' then
    raise exception 'This IBS invitation is no longer active. Contact the administrator.';
  end if;

  update public.ibs_preview_tester_registrations
  set status = 'approved',
      activated_at = coalesce(activated_at, now()),
      updated_at = now()
  where id = v_registration.id;

  return jsonb_build_object('ok', true, 'message', 'Your IBS tester account is now active.');
end;
$$;

create or replace function public.ibs_preview_reserve_registration_invitation(
  p_registration_id uuid,
  p_admin_user_id uuid
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_reserve_registration_invitation(p_registration_id, p_admin_user_id); $$;

create or replace function public.ibs_preview_finish_registration_invitation(
  p_registration_id uuid,
  p_user_id uuid
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_finish_registration_invitation(p_registration_id, p_user_id); $$;

create or replace function public.ibs_preview_release_registration_invitation(
  p_registration_id uuid
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_release_registration_invitation(p_registration_id); $$;

create or replace function public.ibs_preview_activate_invited_tester(
  p_registration_id uuid,
  p_user_id uuid
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_activate_invited_tester(p_registration_id, p_user_id); $$;

grant usage on schema private to service_role;

revoke all on function private.ibs_preview_reserve_registration_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function private.ibs_preview_finish_registration_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function private.ibs_preview_release_registration_invitation(uuid) from public, anon, authenticated;
revoke all on function private.ibs_preview_activate_invited_tester(uuid, uuid) from public, anon, authenticated;

grant execute on function private.ibs_preview_reserve_registration_invitation(uuid, uuid) to service_role;
grant execute on function private.ibs_preview_finish_registration_invitation(uuid, uuid) to service_role;
grant execute on function private.ibs_preview_release_registration_invitation(uuid) to service_role;
grant execute on function private.ibs_preview_activate_invited_tester(uuid, uuid) to service_role;

revoke all on function public.ibs_preview_reserve_registration_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.ibs_preview_finish_registration_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.ibs_preview_release_registration_invitation(uuid) from public, anon, authenticated;
revoke all on function public.ibs_preview_activate_invited_tester(uuid, uuid) from public, anon, authenticated;

grant execute on function public.ibs_preview_reserve_registration_invitation(uuid, uuid) to service_role;
grant execute on function public.ibs_preview_finish_registration_invitation(uuid, uuid) to service_role;
grant execute on function public.ibs_preview_release_registration_invitation(uuid) to service_role;
grant execute on function public.ibs_preview_activate_invited_tester(uuid, uuid) to service_role;
