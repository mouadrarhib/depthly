begin;
select '1..1';
insert into auth.users(id,email,raw_user_meta_data) values
 ('90000000-0000-0000-0000-000000000001','whop-m@example.test','{}'),
 ('90000000-0000-0000-0000-000000000002','whop-y@example.test','{}'),
 ('90000000-0000-0000-0000-000000000003','whop-l@example.test','{}');
insert into public.whop_sandbox_checkouts values
 ('checkout_m','90000000-0000-0000-0000-000000000001','plan_m'),
 ('checkout_y','90000000-0000-0000-0000-000000000002','plan_y'),
 ('checkout_l','90000000-0000-0000-0000-000000000003','plan_l');
do $$
begin
  assert public.apply_whop_sandbox_event('m','mem_m','checkout_m','plan_m','customer_m','monthly','active',now(),now()+interval '30 days',false,now());
  -- One Whop customer can buy for multiple linked Depthly accounts.
  assert public.apply_whop_sandbox_event('y','mem_y','checkout_y','plan_y','customer_m','annual','active',now(),now()+interval '365 days',false,now());
  assert public.apply_whop_sandbox_event('l','mem_l','checkout_l','plan_l','customer_m','lifetime','active',now(),'infinity',false,now());
  assert (select count(*) = 3 from public.subscriptions where stripe_customer_id = 'customer_m');
  assert (select count(*) = 2 from public.profiles where stripe_subscription_id in ('whop_sandbox:mem_m','whop_sandbox:mem_y') and plan='pro');
  assert (select plan='founding' from public.profiles where stripe_subscription_id='whop_sandbox:mem_l');
  assert not public.apply_whop_sandbox_event('m','mem_m','checkout_m','plan_m','customer_m','monthly','active',now(),now()+interval '30 days',false,now());
  assert (select count(*) = 3 from public.subscriptions where stripe_subscription_id in ('whop_sandbox:mem_m','whop_sandbox:mem_y','whop_sandbox:mem_l'));
  assert public.apply_whop_sandbox_event('cancel_m','mem_m',null,'plan_m','customer_m','monthly','active',now(),now()+interval '30 days',true,now()+interval '1 second');
  assert public.apply_whop_sandbox_event('cancel_y','mem_y',null,'plan_y','customer_y','annual','active',now(),now()+interval '365 days',true,now()+interval '1 second');
  assert (select count(*) = 2 from public.subscriptions where stripe_subscription_id in ('whop_sandbox:mem_m','whop_sandbox:mem_y') and cancel_at_period_end and current_period_end > now());
  assert (select count(*) = 2 from public.profiles where stripe_subscription_id in ('whop_sandbox:mem_m','whop_sandbox:mem_y') and plan='pro');
  assert not public.apply_whop_sandbox_event('stale','mem_m',null,'plan_m','customer_m','monthly','expired',now(),now(),false,now());
  assert public.apply_whop_sandbox_event('expire_m','mem_m',null,'plan_m','customer_m','monthly','expired',now()-interval '30 days',now(),false,now()+interval '2 seconds');
  assert (select plan='free' from public.profiles where id='90000000-0000-0000-0000-000000000001');
  assert (select status='expired' from public.subscriptions where stripe_subscription_id='whop_sandbox:mem_m');
  assert (select plan='pro' from public.profiles where id='90000000-0000-0000-0000-000000000002');
  assert not has_function_privilege('authenticated','public.apply_whop_sandbox_event(text,text,text,text,text,public.plan_interval_type,public.subscription_status_type,timestamptz,timestamptz,boolean,timestamptz)','EXECUTE');
end $$;
select 'ok 1 - Whop sandbox purchases, cancellation, replay and RPC permissions';
rollback;
