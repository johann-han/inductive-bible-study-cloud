-- Keep SECURITY DEFINER implementation functions outside the exposed public API schema.
-- Public RPCs are SECURITY INVOKER wrappers; privileged operations are guarded in private functions.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

alter function public.ibs_preview_is_admin() set schema private;
alter function public.ibs_preview_submit_registration(text, text, text, text) set schema private;
alter function public.ibs_preview_admin_dashboard() set schema private;
alter function public.ibs_preview_admin_review_registration(uuid, text) set schema private;
alter function public.ibs_preview_has_workspace_access() set schema private;
alter function public.ibs_preview_admin_set_tester_status(uuid, text) set schema private;

create or replace function public.ibs_preview_is_admin()
returns boolean language sql stable security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_is_admin(); $$;

create or replace function public.ibs_preview_submit_registration(
  p_email text, p_full_name text, p_church_or_ministry text default null, p_message text default null
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_submit_registration(p_email, p_full_name, p_church_or_ministry, p_message); $$;

create or replace function public.ibs_preview_admin_dashboard()
returns jsonb language sql stable security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_admin_dashboard(); $$;

create or replace function public.ibs_preview_admin_review_registration(
  p_registration_id uuid, p_action text
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_admin_review_registration(p_registration_id, p_action); $$;

create or replace function public.ibs_preview_has_workspace_access()
returns boolean language sql stable security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_has_workspace_access(); $$;

create or replace function public.ibs_preview_admin_set_tester_status(
  p_registration_id uuid, p_status text
)
returns jsonb language sql security invoker
set search_path = pg_catalog, public, private, auth
as $$ select private.ibs_preview_admin_set_tester_status(p_registration_id, p_status); $$;

revoke all on function public.ibs_preview_is_admin() from public, anon, authenticated;
revoke all on function public.ibs_preview_submit_registration(text, text, text, text) from public;
revoke all on function public.ibs_preview_admin_dashboard() from public, anon, authenticated;
revoke all on function public.ibs_preview_admin_review_registration(uuid, text) from public, anon, authenticated;
revoke all on function public.ibs_preview_has_workspace_access() from public, anon, authenticated;
revoke all on function public.ibs_preview_admin_set_tester_status(uuid, text) from public, anon, authenticated;

grant execute on function public.ibs_preview_submit_registration(text, text, text, text) to anon, authenticated;
grant execute on function public.ibs_preview_admin_dashboard() to authenticated;
grant execute on function public.ibs_preview_admin_review_registration(uuid, text) to authenticated;
grant execute on function public.ibs_preview_has_workspace_access() to authenticated;
grant execute on function public.ibs_preview_admin_set_tester_status(uuid, text) to authenticated;
