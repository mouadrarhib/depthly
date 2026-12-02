import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWhopCheckoutHandler } from '../supabase/functions/whop-live-checkout/handler.ts'

const plans = {
  pro_monthly: ['MONTHLY', 0, 3.99, 30],
  pro_yearly: ['YEARLY', 0, 29, 365],
  lifetime: ['LIFETIME', 59, 0, null],
} as const

for (const [planType, [suffix, initial_price, renewal_price, billing_period]] of Object.entries(plans)) {
  test(`public ${planType} checkout links the session owner without the test gate`, async () => {
    const variant = `plan_${suffix}`
    const row: unknown[] = []
    const handler = createWhopCheckoutHandler({
      enabled: true,
      env: key => ({ WHOP_LIVE_PUBLIC_CHECKOUT_ENABLED: 'true', WHOP_LIVE_ACCOUNT_ID: 'biz_fixture', [`WHOP_LIVE_PLAN_${suffix}`]: variant })[key],
      authenticatedUser: async () => ({ id: 'ordinary-user' }),
      getProfile: async () => ({ plan: 'free', stripe_subscription_id: null }),
      countSubscriptions: async () => { throw new Error('Public checkout must not check test-account history') },
      saveCheckout: async data => { row.push(data) },
      whop: async (path, body) => {
        if (path === `/variants/${variant}`) return { account: { id: 'biz_fixture' }, currency: 'usd', initial_price, renewal_price, billing_period }
        assert.equal(path, '/checkout_configurations')
        assert.deepEqual(body, { account_id: 'biz_fixture', variant_id: variant, mode: 'payment' })
        return { id: 'ch_Fixture', purchase_url: 'https://whop.com/checkout/ch_Fixture/' }
      },
    })
    const result = await handler(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ planType, userId: 'someone-else' }) }))
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), { url: 'https://whop.com/checkout/ch_Fixture/' })
    assert.deepEqual(row, [{ id: 'ch_Fixture', user_id: 'ordinary-user', variant_id: variant }])
  })
}
