# Whop live test (public checkout stays on Lemon Squeezy)

Production project: `wzwabskeqxqrtgvyjede`. No frontend deployment or Lemon Squeezy function changes are needed. Whop live is a controlled smoke test only; refund/dispute handling and missed-event reconciliation are cutover prerequisites.

## Deploy disabled

Commands below use Supabase CLI 3.4.0. From the repo root, with a production backup and CLI access:

```sh
npx --yes supabase@3.4.0 db push --remote=wzwabskeqxqrtgvyjede --dry-run
# Review pending history. 032 and 033 are additive prerequisites in this repo if not already applied; 034 adds the isolated live tables and RPC. Stop for unexpected migrations.
npx --yes supabase@3.4.0 db push --remote=wzwabskeqxqrtgvyjede
npx --yes supabase@3.4.0 functions deploy whop-live-checkout --remote=wzwabskeqxqrtgvyjede
npx --yes supabase@3.4.0 functions deploy whop-live-webhook --remote=wzwabskeqxqrtgvyjede --no-verify-jwt
```

In the production Supabase Edge Function Secrets dashboard set:

- `WHOP_LIVE_ENABLED=false` until deployment and configuration are reviewed.
- `WHOP_LIVE_TEST_CHECKOUT_ENABLED=false` until approval for a real charge.
- `WHOP_LIVE_ACCOUNT_ID` = live company ID (`biz_…`), not sandbox.
- `WHOP_LIVE_API_KEY` = live company API key. Permissions: plan read, checkout configuration create, membership read, and membership cancellation for the recurring test.
- `WHOP_LIVE_WEBHOOK_SECRET` = signing secret for the new live endpoint, entered unchanged.
- `WHOP_LIVE_PLAN_MONTHLY=plan_awmK6Op3eWUMq`
- `WHOP_LIVE_PLAN_YEARLY=plan_YDX2fRwmbnes5`
- `WHOP_LIVE_PLAN_LIFETIME=plan_EGeZ2ovVj45x1`
- `WHOP_LIVE_TEST_USER_ID` = production Supabase Auth UUID of a dedicated Free test account with no subscription history.
- `WHOP_LIVE_TEST_PLAN` = one approved offer: `pro_monthly`, `pro_yearly`, or `lifetime`.

In live Whop register `https://wzwabskeqxqrtgvyjede.supabase.co/functions/v1/whop-live-webhook`, API v1 with date pin `2026-08-14`. Select `payment.succeeded`, `membership.activated`, `membership.updated`, `membership.cancel_at_period_end_changed`, and `membership.deactivated`. After setting the signing secret, enable `WHOP_LIVE_ENABLED=true` with the checkout gate still false. Verify an unsigned POST is rejected (401), a signed Whop sample is acknowledged (204), and public checkout is still Lemon Squeezy. A sample does not prove entitlement fulfillment.

## Approval-gated charge

After explicit approval for one plan and amount, set `WHOP_LIVE_TEST_CHECKOUT_ENABLED=true` briefly. From the signed-in test account, use its current Supabase user JWT to POST `{ "planType": "pro_monthly" }` (or the approved offer) to `/functions/v1/whop-live-checkout`; never use service-role credentials in the browser. Confirm the hosted checkout is on `https://whop.com`, compare the charged terms, and complete only the approved payment. Turn the checkout gate off after the test. Read back the event, subscription and profile entitlement. For recurring cancellation, call the same function as that test user with `{ "action": "cancel" }`, then compare Whop and Depthly paid-through dates and renewal flags. Keep webhook processing enabled for that subscription. Public cutover requires separate explicit approval.

## Public cutover and rollback

Keep `WHOP_LIVE_TEST_CHECKOUT_ENABLED=false`. When all three account-linked preview checks pass, deploy `whop-live-checkout` with JWT verification and set `WHOP_LIVE_PUBLIC_CHECKOUT_ENABLED=true`. Build the production frontend with `VITE_WHOP_CHECKOUT_MODE=public`. Verify the live pricing and signed-in Upgrade links without submitting payment. Disable `WHOP_LIVE_PREVIEW_ENABLED` when no further preview checks are needed.

To roll back new purchases, set `WHOP_LIVE_PUBLIC_CHECKOUT_ENABLED=false` and redeploy the provider-aware frontend without `VITE_WHOP_CHECKOUT_MODE=public`. Do not roll back to a frontend that only supports Lemon Squeezy cancellation. Leave `WHOP_LIVE_ENABLED=true`, Whop secrets, and both providers' webhooks in place so existing purchases and subscription management continue to work.
