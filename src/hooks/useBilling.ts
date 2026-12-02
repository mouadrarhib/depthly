import { FunctionsHttpError } from '@supabase/supabase-js'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import type { CheckoutPlanType } from '@/lib/checkoutIntent'
import { checkoutFunction, whopPreview } from '@/lib/billingProvider'
import { billingKeys, analyticsKeys } from '@/lib/queryKeys'
import { supabase } from '@/lib/supabase/client'
import { fetchSubscriptions } from '@/lib/supabase/queries/billing'
import { useAuthStore } from '@/store/authStore'

export function useSubscriptions() {
  const userId = useAuthStore(s => s.user?.id ?? '')
  return useQuery({
    queryKey: billingKeys.subscriptions(userId),
    queryFn:  () => fetchSubscriptions(userId),
    enabled:  !!userId,
  })
}

// cancel-subscription returns { error: string } in its response body on failure.
// supabase-js only exposes that body via error.context (the raw Response), not
// error.message — same pattern as UpgradeModal's create-checkout error handling.
async function extractErrorMessage(
  err: unknown,
  fallback = 'Could not cancel your subscription. Please try again.',
): Promise<string> {
  if (err instanceof FunctionsHttpError) {
    try {
      const body = await err.context.json()
      if (typeof body?.error === 'string') return body.error
    } catch {
      // context wasn't JSON — fall through to the generic message below
    }
  }
  return err instanceof Error ? err.message : fallback
}

export function useCancelSubscription() {
  const qc = useQueryClient()
  const userId = useAuthStore(s => s.user?.id ?? '')

  return useMutation({
    mutationFn: async (subscriptionId?: string | null) => {
      const whop = subscriptionId?.startsWith('whop_live:') ? 'whop-live-checkout'
        : subscriptionId?.startsWith('whop_sandbox:') ? 'whop-sandbox-checkout' : null
      const { data, error } = await supabase.functions.invoke<{ success: boolean; message: string }>(
        whop ?? 'cancel-subscription',
        whop ? { body: { action: 'cancel' } } : undefined,
      )
      if (error || !data?.success) {
        throw new Error(await extractErrorMessage(error ?? new Error('Cancellation failed')))
      }
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: billingKeys.subscriptions(userId) })
      qc.invalidateQueries({ queryKey: analyticsKeys.profile(userId) })
    },
  })
}

/** Starts checkout only after the user confirms their selected plan. */
export function useCreateCheckout() {
  return useMutation({
    mutationFn: async (planType: CheckoutPlanType) => {
      const { data, error } = await supabase.functions.invoke<{ url: string }>(
        checkoutFunction,
        { body: { planType, ...(whopPreview ? { action: 'preview' } : {}) } },
      )
      if (error) throw new Error(await extractErrorMessage(error, 'Could not start checkout. Please try again.'))
      if (!data?.url) throw new Error('Could not start checkout. Please try again.')
      return data.url
    },
    onSuccess: (url) => { window.location.assign(url) },
  })
}
