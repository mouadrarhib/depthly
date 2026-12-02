import { admin, authenticatedUser, enabled, whop } from '../_shared/whop-local.ts'
import { catalog } from '../_shared/whop-sandbox.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers })

Deno.serve(async (req: Request) => {
  if (!enabled) return json({ error: 'Whop sandbox disabled' }, 404)
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json({ error: 'Not authenticated' }, 401)
  const input = await req.json().catch(() => null)
  try {
    if (input?.action === 'cancel') {
      const { data, error } = await admin().from('profiles').select('stripe_subscription_id,plan').eq('id', user.id).single()
      if (error) throw error
      const id = data?.stripe_subscription_id?.match(/^whop_sandbox:(mem_[a-zA-Z0-9]+)$/)?.[1]
      if (!id || data.plan !== 'pro') return json({ error: 'No recurring Whop sandbox subscription' }, 404)
      await whop(`/memberships/${id}/cancel`, { cancel_at_period_end: true })
      return json({ success: true })
    }
    const type = input?.planType
    if (typeof type !== 'string' || !Object.hasOwn(catalog, type)) return json({ error: 'Invalid plan' }, 400)
    const plan = catalog[type as keyof typeof catalog]
    const variant = Deno.env.get(plan.env)
    const account = Deno.env.get('WHOP_SANDBOX_ACCOUNT_ID')
    const app = new URL(Deno.env.get('WHOP_SANDBOX_APP_URL') ?? 'http://localhost:5173')
    if (!variant?.startsWith('plan_') || !account?.startsWith('biz_') || !['localhost', '127.0.0.1'].includes(app.hostname)) {
      return json({ error: 'Configure the local Whop sandbox' }, 503)
    }
    const config = await whop(`/variants/${encodeURIComponent(variant)}`)
    const recurring = plan.interval !== 'lifetime'
    if (config.account?.id !== account || config.currency !== 'usd' ||
      config.initial_price !== (recurring ? 0 : plan.cents / 100) ||
      (!recurring && (config.billing_period !== null || config.renewal_price !== 0 || (config.expiration_days ?? 0) !== 0)) ||
      (recurring && (Math.round(config.renewal_price * 100) !== plan.cents ||
        config.billing_period !== (plan.interval === 'monthly' ? 30 : 365) || config.trial_period_days > 0))) {
      return json({ error: 'Whop sandbox plan does not match the advertised terms' }, 503)
    }
    const checkout = await whop('/checkout_configurations', {
      account_id: account, variant_id: variant, mode: 'payment',

    })
    const url = new URL(checkout.purchase_url)
    if (url.origin !== 'https://sandbox.whop.com' || typeof checkout.id !== 'string') throw new Error('Invalid sandbox checkout')
    const { error } = await admin().from('whop_sandbox_checkouts').insert({ id: checkout.id, user_id: user.id, variant_id: variant })
    if (error) throw error
    return json({ url: url.href })
  } catch (error) {
    console.error('Whop sandbox checkout/cancel failed', error instanceof Error ? error.message : 'Database error')
    return json({ error: 'Whop sandbox request failed' }, 502)
  }
})
