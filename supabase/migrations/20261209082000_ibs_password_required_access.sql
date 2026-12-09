-- Require a real password credential before an IBS account can access the workspace.
-- This function reads the private Supabase Auth schema and can report only the
-- password status of the JWT-authenticated user represented by auth.uid().

create or replace function public.ibs_user_has_password(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and auth.uid() = p_user_id and exists (
    select 1
    from auth.users u
    where u.id = p_user_id
      and coalesce(u.encrypted_password, '') <> ''
  );
$$;

revoke all on function public.ibs_user_has_password(uuid) from public, anon, authenticated;
grant execute on function public.ibs_user_has_password(uuid) to authenticated;
