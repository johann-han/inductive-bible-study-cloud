-- New IBS production test-user programme.
-- Keep the roster, feedback and AI accounting server-only; browser roles receive no table privileges.
-- Default cohort: 10 approved test users, 5 AI requests/user/day, 10,000 neurons/day.
-- No existing study, sermon or production user records are modified.

create table if not exists public.ibs_tester_settings (
  id integer primary key check (id = 1),
  max_testers integer not null default 10 check (max_testers between 1 and 500),
  default_ai_requests_per_day integer not null default 5 check (default_ai_requests_per_day between 0 and 100),
  daily_neuron_budget integer not null default 10000 check (daily_neuron_budget between 0 and 100000000),
  updated_at timestamptz not null default now()
);

insert into public.ibs_tester_settings (id, max_testers, default_ai_requests_per_day, daily_neuron_budget)
values (1, 10, 5, 10000)
on conflict (id) do nothing;

create table if not exists public.ibs_tester_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (
    email = lower(btrim(email))
    and length(email) between 3 and 254
  ),
  user_id uuid null unique references auth.users(id) on delete set null,
  status text not null default 'invited'
    check (status in ('invited', 'active', 'suspended', 'revoked')),
  ai_requests_per_day integer not null default 5 check (ai_requests_per_day between 0 and 100),
  invited_at timestamptz not null default now(),
  activated_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ibs_tester_accounts_status_idx
  on public.ibs_tester_accounts (status, invited_at desc);

create table if not exists public.ibs_tester_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('bug', 'suggestion', 'study_workflow', 'ai_response', 'performance', 'usability', 'other')),
  subject text not null check (length(btrim(subject)) between 3 and 160),
  description text not null check (length(btrim(description)) between 10 and 8000),
  app_version text not null default 'new-ibs',
  page_context text null check (page_context is null or length(page_context) <= 120),
  status text not null default 'new' check (status in ('new', 'reviewing', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz null,
  reviewed_by uuid null references auth.users(id) on delete set null
);

create index if not exists ibs_tester_feedback_created_idx
  on public.ibs_tester_feedback (created_at desc);
create index if not exists ibs_tester_feedback_user_idx
  on public.ibs_tester_feedback (user_id, created_at desc);

create table if not exists public.ibs_ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (timezone('utc', now())::date),
  request_count integer not null default 0 check (request_count >= 0),
  reserved_neurons integer not null default 0 check (reserved_neurons >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.ibs_tester_settings enable row level security;
alter table public.ibs_tester_accounts enable row level security;
alter table public.ibs_tester_feedback enable row level security;
alter table public.ibs_ai_usage_daily enable row level security;

revoke all on public.ibs_tester_settings from public, anon, authenticated;
revoke all on public.ibs_tester_accounts from public, anon, authenticated;
revoke all on public.ibs_tester_feedback from public, anon, authenticated;
revoke all on public.ibs_ai_usage_daily from public, anon, authenticated;
grant select, insert, update, delete on public.ibs_tester_settings to service_role;
grant select, insert, update, delete on public.ibs_tester_accounts to service_role;
grant select, insert, update, delete on public.ibs_tester_feedback to service_role;
grant select, insert, update, delete on public.ibs_ai_usage_daily to service_role;

create or replace function public.reserve_ibs_tester_invite(p_email text)
returns table (allowed boolean, reason text, seats_used integer, max_testers integer)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_max integer;
  v_default_ai_requests integer;
  v_used integer;
  v_status text;
begin
  if length(v_email) < 3 or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return query select false, 'invalid_email'::text, 0, 0;
    return;
  end if;

  select s.max_testers, s.default_ai_requests_per_day
    into v_max, v_default_ai_requests
  from public.ibs_tester_settings s
  where s.id = 1
  for update;

  if v_max is null then
    raise exception 'IBS tester settings are not configured';
  end if;

  select a.status into v_status
  from public.ibs_tester_accounts a
  where a.email = v_email;

  if v_status in ('invited', 'active', 'suspended') then
    select count(*)::integer into v_used
    from public.ibs_tester_accounts a
    where a.status in ('invited', 'active', 'suspended');
    return query select false, 'already_reserved'::text, v_used, v_max;
    return;
  end if;

  select count(*)::integer into v_used
  from public.ibs_tester_accounts a
  where a.status in ('invited', 'active', 'suspended');

  if v_used >= v_max then
    return query select false, 'cohort_full'::text, v_used, v_max;
    return;
  end if;

  insert into public.ibs_tester_accounts (email, status, ai_requests_per_day)
  values (v_email, 'invited', v_default_ai_requests)
  on conflict (email) do update
    set user_id = null, status = 'invited',
        ai_requests_per_day = v_default_ai_requests,
        invited_at = now(), activated_at = null, updated_at = now();

  return query select true, 'reserved'::text, v_used + 1, v_max;
end;
$$;

create or replace function public.consume_ibs_ai_quota(p_user_id uuid, p_reserved_neurons integer)
returns table (
  allowed boolean,
  reason text,
  requests_used integer,
  requests_limit integer,
  neurons_used integer,
  neurons_limit integer,
  requests_remaining integer,
  neurons_remaining integer
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_daily_limit integer;
  v_requests_limit integer;
  v_used integer;
  v_neurons integer;
  v_requests integer;
  v_status text;
  v_reservation integer := greatest(0, least(coalesce(p_reserved_neurons, 0), 1000000));
begin
  select a.status, a.ai_requests_per_day into v_status, v_requests_limit
  from public.ibs_tester_accounts a
  where a.user_id = p_user_id;

  if v_status is distinct from 'active' then
    return query select false, 'tester_not_active'::text, 0, coalesce(v_requests_limit, 0), 0, 0, 0, 0;
    return;
  end if;

  -- Serialize reservations through the singleton settings row so simultaneous
  -- requests from different users cannot overshoot the shared daily neuron budget.
  select s.daily_neuron_budget into v_daily_limit
  from public.ibs_tester_settings s where s.id = 1
  for update;

  insert into public.ibs_ai_usage_daily (user_id, usage_date)
  values (p_user_id, timezone('utc', now())::date)
  on conflict (user_id, usage_date) do nothing;

  select u.request_count, u.reserved_neurons
    into v_requests, v_neurons
  from public.ibs_ai_usage_daily u
  where u.user_id = p_user_id
    and u.usage_date = timezone('utc', now())::date
  for update;

  select coalesce(sum(u.reserved_neurons), 0)::integer into v_used
  from public.ibs_ai_usage_daily u
  where u.usage_date = timezone('utc', now())::date;

  if v_requests >= v_requests_limit then
    return query select false, 'user_daily_request_limit'::text, v_requests, v_requests_limit,
      v_used, v_daily_limit, 0, greatest(0, v_daily_limit - v_used);
    return;
  end if;

  if v_used + v_reservation > v_daily_limit then
    return query select false, 'daily_neuron_budget'::text, v_requests, v_requests_limit,
      v_used, v_daily_limit, greatest(0, v_requests_limit - v_requests), greatest(0, v_daily_limit - v_used);
    return;
  end if;

  update public.ibs_ai_usage_daily
  set request_count = request_count + 1,
      reserved_neurons = reserved_neurons + v_reservation,
      updated_at = now()
  where user_id = p_user_id
    and usage_date = timezone('utc', now())::date;

  return query select true, 'reserved'::text, v_requests + 1, v_requests_limit,
    v_used + v_reservation, v_daily_limit,
    greatest(0, v_requests_limit - v_requests - 1),
    greatest(0, v_daily_limit - v_used - v_reservation);
end;
$$;

create or replace function public.release_ibs_ai_quota(p_user_id uuid, p_reserved_neurons integer)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_reservation integer := greatest(0, least(coalesce(p_reserved_neurons, 0), 1000000));
begin
  update public.ibs_ai_usage_daily
  set request_count = greatest(0, request_count - 1),
      reserved_neurons = greatest(0, reserved_neurons - v_reservation),
      updated_at = now()
  where user_id = p_user_id
    and usage_date = timezone('utc', now())::date;
end;
$$;

create or replace function public.get_ibs_ai_quota(p_user_id uuid)
returns table (
  requests_used integer,
  requests_limit integer,
  neurons_used integer,
  neurons_limit integer,
  requests_remaining integer,
  neurons_remaining integer
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_requests integer := 0;
  v_neurons integer := 0;
  v_requests_limit integer;
  v_neurons_limit integer;
begin
  select a.ai_requests_per_day into v_requests_limit
  from public.ibs_tester_accounts a
  where a.user_id = p_user_id and a.status = 'active';

  select s.daily_neuron_budget into v_neurons_limit
  from public.ibs_tester_settings s where s.id = 1;

  select coalesce(u.request_count, 0)
    into v_requests
  from public.ibs_ai_usage_daily u
  where u.user_id = p_user_id
    and u.usage_date = timezone('utc', now())::date;

  select coalesce(sum(u.reserved_neurons), 0)::integer
    into v_neurons
  from public.ibs_ai_usage_daily u
  where u.usage_date = timezone('utc', now())::date;

  return query select coalesce(v_requests, 0), coalesce(v_requests_limit, 0),
    coalesce(v_neurons, 0), coalesce(v_neurons_limit, 0),
    greatest(0, coalesce(v_requests_limit, 0) - coalesce(v_requests, 0)),
    greatest(0, coalesce(v_neurons_limit, 0) - coalesce(v_neurons, 0));
end;
$$;

revoke all on function public.reserve_ibs_tester_invite(text) from public, anon, authenticated;
revoke all on function public.consume_ibs_ai_quota(uuid, integer) from public, anon, authenticated;
revoke all on function public.release_ibs_ai_quota(uuid, integer) from public, anon, authenticated;
revoke all on function public.get_ibs_ai_quota(uuid) from public, anon, authenticated;
grant execute on function public.reserve_ibs_tester_invite(text) to service_role;
grant execute on function public.consume_ibs_ai_quota(uuid, integer) to service_role;
grant execute on function public.release_ibs_ai_quota(uuid, integer) to service_role;
grant execute on function public.get_ibs_ai_quota(uuid) to service_role;
