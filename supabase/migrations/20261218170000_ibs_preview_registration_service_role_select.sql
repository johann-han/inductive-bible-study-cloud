-- The invitation Edge Function uses the Supabase service role for
-- administrator-only lookup of pending registrations. RLS remains enabled;
-- do not grant this table access to anon or authenticated clients.
grant select on table public.ibs_preview_tester_registrations to service_role;
