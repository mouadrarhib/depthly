import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { catalog, membershipStatus, verifyWebhook, whopPlanId, isMembershipEvent } from '../supabase/functions/_shared/whop-sandbox.ts'

test('period-end cancellation and deactivation route to membership reconciliation', () => {
  assert.equal(isMembershipEvent('membership.cancel_at_period_end_changed'), true)
  assert.equal(isMembershipEvent('membership.deactivated'), true)
  assert.equal(isMembershipEvent('payment.failed'), false)
})

test('a sandbox payment and pinned membership resolve to the same plan', () => {
  const payment = { variant_id: 'plan_monthly', membership_id: 'mem_monthly' }
  const membership = { id: 'mem_monthly', plan_id: 'plan_monthly', status: 'active' }
  assert.equal(whopPlanId(payment), 'plan_monthly')
  assert.equal(whopPlanId(membership), whopPlanId(payment))
  assert.notEqual(whopPlanId({ ...membership, plan_id: 'plan_yearly' }), whopPlanId(payment))
  assert.equal(whopPlanId({ ...membership, variant_id: 'plan_yearly' }), null)
  assert.equal(whopPlanId({ id: 'mem_monthly' }), null)
})

test('sandbox catalog maps the three paid plans to their access levels', () => {
  assert.deepEqual(Object.values(catalog).map(p => [p.cents, p.plan, p.interval]), [
    [399, 'pro', 'monthly'], [2900, 'pro', 'annual'], [5900, 'founding', 'lifetime'],
  ])
})

test('scheduled cancellation retains active access, terminal states do not', () => {
  assert.equal(membershipStatus('active', false), 'active')
  assert.equal(membershipStatus('expired', false), 'expired')
  assert.equal(membershipStatus('canceled', false), 'canceled')
  assert.equal(membershipStatus('completed', true), 'active')
  assert.equal(membershipStatus('completed', false), null)
})

test('verifies raw Whop signatures and rejects tampering and stale delivery timestamps', async () => {
  const key = 'ws_test-key'
  const body = '{"type":"payment.succeeded"}'
  const timestamp = 1786381404
  const signature = createHmac('sha256', key).update(`msg_test.${timestamp}.${body}`).digest('base64')
  const headers = new Headers({ 'webhook-id': 'msg_test', 'webhook-timestamp': String(timestamp), 'webhook-signature': `v1,${signature}` })
  assert.equal(await verifyWebhook(headers, body, key, timestamp), 'msg_test')
  assert.equal(await verifyWebhook(headers, body + ' ', key, timestamp), null)
  assert.equal(await verifyWebhook(headers, body, key, timestamp + 301), null)
})
