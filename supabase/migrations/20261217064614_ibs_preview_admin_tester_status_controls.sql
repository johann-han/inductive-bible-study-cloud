-- Add administrator suspension and revocation controls for isolated preview testers.
create or replace function public.ibs_preview_admin_set_tester_status(
  p_registration_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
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
  if v_registration.status not in ('approved', 'suspended', 'revoked') then
    raise exception 'Only an approved tester account can be changed here.';
  end if;

  if p_status in ('approved', 'suspended') and v_registration.status = 'revoked' then
    select max_testers into v_max
    from public.ibs_preview_tester_settings where id = true;
    select count(*) into v_used
    from public.ibs_preview_tester_registrations
    where status in ('approved', 'suspended');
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

revoke all on function public.ibs_preview_admin_set_tester_status(uuid, text) from public, anon, authenticated;
grant execute on function public.ibs_preview_admin_set_tester_status(uuid, text) to authenticated;
