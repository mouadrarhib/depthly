export const catalog = {
  pro_monthly: { cents: 399, plan: 'pro', interval: 'monthly', env: 'WHOP_PLAN_MONTHLY' },
  pro_yearly: { cents: 2900, plan: 'pro', interval: 'annual', env: 'WHOP_PLAN_YEARLY' },
  lifetime: { cents: 5900, plan: 'founding', interval: 'lifetime', env: 'WHOP_PLAN_LIFETIME' },
} as const

export function whopPlanId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const { plan_id, variant_id } = payload as Record<string, unknown>
  if (plan_id != null && variant_id != null && plan_id !== variant_id) return null
  const id = variant_id ?? plan_id
  return typeof id === 'string' && /^plan_[A-Za-z0-9]+$/.test(id) ? id : null
}

export function isMembershipEvent(type: unknown): boolean {
  return type === 'membership.updated' || type === 'membership.activated' ||
    type === 'membership.cancel_at_period_end_changed' || type === 'membership.deactivated'
}

export function membershipStatus(status: string, lifetime: boolean) {
  if (status === 'completed' && lifetime) return 'active'
  if (status === 'active' || status === 'past_due' || status === 'expired' || status === 'canceled') return status
  return null
}

export async function verifyWebhook(headers: Headers, raw: string, secret: string, now = Date.now() / 1000) {
  const id = headers.get('webhook-id')
  const timestamp = headers.get('webhook-timestamp') ?? ''
  const signature = headers.get('webhook-signature') ?? ''
  if (!id || !/^\d+$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 300) return null
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const message = encoder.encode(`${id}.${timestamp}.${raw}`)
  for (const entry of signature.split(/\s+/)) {
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(entry)) continue
    const bytes = Uint8Array.from(atob(entry.slice(3)), c => c.charCodeAt(0))
    if (await crypto.subtle.verify('HMAC', key, bytes, message)) return id
  }
  return null
}
