import { admin, authenticatedUser, enabled, whop } from '../_shared/whop-live.ts'
import { createWhopCheckoutHandler } from './handler.ts'

Deno.serve(createWhopCheckoutHandler({
  enabled,
  env: key => Deno.env.get(key),
  authenticatedUser,
  whop,
  async getProfile(userId) {
    const { data, error } = await admin().from('profiles').select('stripe_subscription_id,plan').eq('id', userId).single()
    if (error) throw error
    return data
  },
  async countSubscriptions(userId) {
    const { count, error } = await admin().from('subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', userId)
    if (error) throw error
    if (count === null) throw new Error('Subscription count unavailable')
    return count
  },
  async saveCheckout(row) {
    const { error } = await admin().from('whop_live_checkouts').insert(row)
    if (error) throw error
  },
}))
