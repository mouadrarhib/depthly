import { createClient } from 'npm:@supabase/supabase-js@2.43.5'

const url = Deno.env.get('SUPABASE_URL') ?? ''
export const enabled = Deno.env.get('WHOP_SANDBOX_ENABLED') === 'true' &&
  ['http://kong:8000', 'http://127.0.0.1:54321', 'http://localhost:54321'].includes(url)

export function admin() {
  return createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
}

export async function authenticatedUser(req: Request) {
  const authorization = req.headers.get('authorization')
  if (!authorization) return null
  const client = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  })
  const { data, error } = await client.auth.getUser()
  return error ? null : data.user
}

export async function whop(path: string, body?: object) {
  const key = Deno.env.get('WHOP_SANDBOX_API_KEY')
  if (!enabled || !key || key.startsWith('replace_')) throw new Error('Whop sandbox not configured')
  const response = await fetch(`https://sandbox-api.whop.com/api/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Api-Version-Date': '2026-08-14' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(`Whop sandbox API returned ${response.status}: ${payload?.error?.message ?? payload?.message ?? 'no detail'}`)
  }
  return await response.json()
}
