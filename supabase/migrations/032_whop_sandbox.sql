-- Whop sandbox data is isolated from Lemon Squeezy's provider IDs.
create table public.whop_sandbox_checkouts (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  variant_id text not null
);
create table public.whop_sandbox_events (id text primary key);
create table public.whop_sandbox_versions (
  id text primary key,
  updated_at timestamptz not null
);
alter table public.whop_sandbox_checkouts enable row level security;
alter table public.whop_sandbox_events enable row level security;
alter table public.whop_sandbox_versions enable row level security;
revoke all on public.whop_sandbox_checkouts, public.whop_sandbox_events, public.whop_sandbox_versions from public, anon, authenticated;
grant select, insert on public.whop_sandbox_checkouts to service_role;

create function public.apply_whop_sandbox_event(
  p_event text, p_id text, p_checkout text, p_variant text, p_customer text,
  p_interval public.plan_interval_type, p_status public.subscription_status_type,
  p_start timestamptz, p_end timestamptz, p_cancel boolean, p_updated timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_id text := 'whop_sandbox:' || p_id;
  v_user uuid;
  v_best public.subscriptions;
  v_plan public.plan_type := case when p_interval = 'lifetime' then 'founding'::public.plan_type else 'pro'::public.plan_type end;
begin
  if p_checkout is not null then
    select user_id into v_user from public.whop_sandbox_checkouts where id = p_checkout and variant_id = p_variant;
  else
    select user_id into v_user from public.subscriptions where stripe_subscription_id = v_id and plan_interval = p_interval;
  end if;
  if v_user is null then return false; end if;
  perform 1 from public.profiles where id = v_user for update;
  if not found then return false; end if;
  if exists (select 1 from public.subscriptions where stripe_subscription_id = v_id and user_id <> v_user) then
    return false;
  end if;
  insert into public.whop_sandbox_events values (p_event) on conflict do nothing;
  if not found then return false; end if;
  insert into public.whop_sandbox_versions as version values (v_id, p_updated)
  on conflict (id) do update set updated_at = excluded.updated_at where version.updated_at < excluded.updated_at;
  if not found then return false; end if;
  insert into public.subscriptions as sub (
    user_id, stripe_subscription_id, stripe_customer_id, plan, plan_interval, status,
    current_period_start, current_period_end, cancel_at_period_end, amount_cents, currency
  ) values (
    v_user, v_id, p_customer, v_plan, p_interval, p_status,
    p_start, p_end, p_cancel,
    case p_interval when 'monthly' then 399 when 'annual' then 2900 else 5900 end, 'usd'
  ) on conflict (stripe_subscription_id) do update set
    status = excluded.status, current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
    updated_at = now();

  select * into v_best from public.subscriptions
  where user_id = v_user and (status in ('active', 'trialing', 'past_due') or (status = 'canceled' and stripe_subscription_id not like 'whop_sandbox:%'))
    and (plan = 'founding' or current_period_end > now())
  order by (plan = 'founding') desc, current_period_end desc, created_at desc limit 1;
  update public.profiles set
    plan = coalesce(v_best.plan, 'free'), plan_interval = v_best.plan_interval,
    stripe_customer_id = v_best.stripe_customer_id, stripe_subscription_id = v_best.stripe_subscription_id,
    subscription_status = coalesce(v_best.status, p_status),
    subscription_current_period_end = case when v_best.plan = 'founding' then null else v_best.current_period_end end
  where id = v_user;
  return true;
end;
$$;
revoke all on function public.apply_whop_sandbox_event(text,text,text,text,text,public.plan_interval_type,public.subscription_status_type,timestamptz,timestamptz,boolean,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_whop_sandbox_event(text,text,text,text,text,public.plan_interval_type,public.subscription_status_type,timestamptz,timestamptz,boolean,timestamptz) to service_role;
