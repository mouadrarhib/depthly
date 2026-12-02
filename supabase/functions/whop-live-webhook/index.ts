import { admin, enabled, whop } from '../_shared/whop-live.ts'
import { catalog, isMembershipEvent, membershipStatus, verifyWebhook, whopPlanId } from '../_shared/whop-sandbox.ts'

const isId = (value: unknown, prefix: string): value is string =>
  typeof value === 'string' && value.startsWith(prefix) && /^[a-zA-Z0-9_]+$/.test(value)

Deno.serve(async (req: Request) => {
  if (!enabled) return new Response(null, { status: 404 })
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const secret = Deno.env.get('WHOP_LIVE_WEBHOOK_SECRET')
  const account = Deno.env.get('WHOP_LIVE_ACCOUNT_ID')
  if (!secret?.startsWith('ws_') || !account) return new Response(null, { status: 503 })
  const raw = await req.text()
  const eventId = await verifyWebhook(req.headers, raw, secret)
  if (!eventId) return new Response(null, { status: 401 })
  const skip = (reason: string) => {
    console.info('Whop live event acknowledged without applying', eventId, reason)
    return new Response(null, { status: 204 })
  }

  try {
    const event = JSON.parse(raw)
    if ((event.account_id ?? event.company_id) !== account) return skip('account mismatch')
    const data = event.data
    const payment = event.type === 'payment.succeeded'
    if (!payment && !isMembershipEvent(event.type)) {
      return skip(`unsupported event type: ${typeof event.type === 'string' ? event.type.slice(0, 100) : 'missing'}`)
    }
    const variant = whopPlanId(data)
    const plan = Object.values(catalog).find(p => variant && Deno.env.get(p.env.replace("WHOP_PLAN_", "WHOP_LIVE_PLAN_")) === variant)
    if (!plan) return skip('unknown variant')
    if (payment && data.status !== 'paid') return skip('unexpected payment status')
    if (payment && data.currency !== 'usd') return skip('unexpected payment currency')
    const lifetime = plan.interval === 'lifetime'
    const id = payment ? data.membership_id : data.id
    // Some one-time payments may not have a membership. In that case the paid receipt is the entitlement.
    const receiptOnly = lifetime && payment && !id && isId(data.id, 'pay_')
    if (!receiptOnly && !isId(id, 'mem_')) return skip('missing membership identifier')
    const membership = receiptOnly ? null : await whop(`/memberships/${id}`)
    if (membership && whopPlanId(membership) !== variant) return skip('membership variant mismatch')
    const status = receiptOnly ? 'active' : membershipStatus(membership.status, lifetime)
    if (!status) return skip('unsupported membership status')
    const checkout = payment && isId(data.checkout_configuration_id, 'ch_') ? data.checkout_configuration_id : null
    const start = membership?.current_period_start ?? data.paid_at ?? membership?.created_at
    const end = lifetime ? 'infinity' : membership.current_period_end ?? membership.expires_at
    const updated = membership?.updated_at ?? data.updated_at ?? event.timestamp
    if (!start || !end || !updated) throw new Error('Missing billing lifecycle timestamps')
    const { data: applied, error } = await admin().rpc('apply_whop_live_event', {
      p_event: eventId, p_id: receiptOnly ? data.id : id, p_checkout: checkout ?? null,
      p_variant: variant, p_customer: membership?.member_id ?? data.member_id ?? data.id,
      p_interval: plan.interval, p_status: status, p_start: start, p_end: end,
      p_cancel: membership?.cancel_at_period_end === true, p_updated: updated,
    })
    if (error) throw error
    if (!applied) return skip('database did not apply event (unlinked, duplicate, or stale)')
    return new Response(null, { status: 204 })
  } catch (error) {
    console.error('Whop live event not applied', eventId, error instanceof Error ? error.message : 'Database error')
    return new Response(null, { status: 500 })
  }
})
