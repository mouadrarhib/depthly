import { admin, allowed, authenticatedUser, checkoutEnabled, enabled, whop } from '../_shared/whop-live.ts'
import { catalog } from '../_shared/whop-sandbox.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers })

Deno.serve(async (req: Request) => {
  if (!enabled) return json({ error: 'Whop live test disabled' }, 404)
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json({ error: 'Not authenticated' }, 401)

  const input = await req.json().catch(() => null)
  try {
    if (input?.action === 'cancel') {
      const { data, error } = await admin().from('profiles').select('stripe_subscription_id,plan').eq('id', user.id).single()
      if (error) throw error
      const id = data?.stripe_subscription_id?.match(/^whop_live:(mem_[a-zA-Z0-9]+)$/)?.[1]
      if (!id || data.plan !== 'pro') return json({ error: 'No recurring Whop live test subscription' }, 404)
      await whop(`/memberships/${id}/cancel`, { cancel_at_period_end: true })
      return json({ success: true, message: 'Renewal is off. Pro stays active through the paid period.' })
    }
    const type = input?.planType
    if (typeof type !== 'string' || !Object.hasOwn(catalog, type)) return json({ error: 'Invalid plan' }, 400)
    const plan = catalog[type as keyof typeof catalog]
    const variant = Deno.env.get(plan.env.replace("WHOP_PLAN_", "WHOP_LIVE_PLAN_"))
    const account = Deno.env.get('WHOP_LIVE_ACCOUNT_ID')
    const preview = input?.action === 'preview'
    const publicCheckout = Deno.env.get('WHOP_LIVE_PUBLIC_CHECKOUT_ENABLED') === 'true'
    if (preview) {
      if (!allowed(user.id) || Deno.env.get('WHOP_LIVE_PREVIEW_ENABLED') !== 'true') return json({ error: 'Preview checkout not available' }, 403)
    } else if (!publicCheckout) {
      if (!allowed(user.id) || !checkoutEnabled()) return json({ error: 'Live test checkout disabled' }, 403)
      if (Deno.env.get('WHOP_LIVE_TEST_PLAN') !== type) return json({ error: 'Live test plan is not enabled' }, 403)
    }
    if (!variant || !/^plan_[A-Za-z0-9]+$/.test(variant) || !account?.startsWith('biz_')) {
      return json({ error: 'Configure the live Whop test' }, 503)
    }
    const { data: profile, error: profileError } = await admin().from('profiles').select('plan').eq('id', user.id).single()
    if (profileError) throw profileError
    if (profile?.plan !== 'free') return json({ error: 'Checkout is available for Free accounts only' }, 409)
    if (preview || !publicCheckout) {
      const { count, error: historyError } = await admin().from('subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', user.id)
      if (historyError) throw historyError
      if (count !== 0) return json({ error: 'Use a fresh Free test account' }, 409)
    }
    const config = await whop(`/variants/${encodeURIComponent(variant)}`)
    const recurring = plan.interval !== 'lifetime'
    if (config.account?.id !== account || config.currency !== 'usd' ||
      config.initial_price !== (recurring ? 0 : plan.cents / 100) ||
      (!recurring && (config.billing_period !== null || config.renewal_price !== 0 || (config.expiration_days ?? 0) !== 0)) ||
      (recurring && (Math.round(config.renewal_price * 100) !== plan.cents ||
        config.billing_period !== (plan.interval === 'monthly' ? 30 : 365) || config.trial_period_days > 0))) {
      return json({ error: 'Whop live test plan does not match the advertised terms' }, 503)
    }
    const checkout = await whop('/checkout_configurations', {
      account_id: account, variant_id: variant, mode: 'payment',
    })
    const url = new URL(checkout.purchase_url)
    if (typeof checkout.id !== 'string' || !/^ch_[A-Za-z0-9]+$/.test(checkout.id) || url.origin !== 'https://whop.com' || url.pathname.replace(/\/$/, '') !== `/checkout/${checkout.id}`) throw new Error('Invalid Whop checkout')
    const { error } = await admin().from('whop_live_checkouts').insert({ id: checkout.id, user_id: user.id, variant_id: variant })
    if (error) throw error
    return json({ url: url.href })
  } catch (error) {
    console.error('Whop live test checkout/cancel failed', error instanceof Error ? error.message : 'Database error')
    return json({ error: 'Whop live test request failed' }, 502)
  }
})
