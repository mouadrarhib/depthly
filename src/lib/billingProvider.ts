const localHosts = ['localhost', '127.0.0.1']
const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL ?? ''
export const whopSandbox = import.meta.env?.DEV === true &&
  import.meta.env.VITE_WHOP_SANDBOX === 'true' &&
  localHosts.some(host => supabaseUrl === `http://${host}:54321`)

const live = supabaseUrl === 'https://wzwabskeqxqrtgvyjede.supabase.co'
  ? import.meta.env?.VITE_WHOP_CHECKOUT_MODE : undefined
export const whopPreview = live === 'preview'
export const whopPublic = live === 'public'
export const whopPricing = whopSandbox || whopPreview || whopPublic
export const billingProvider = whopSandbox ? 'Whop sandbox' : whopPricing ? 'Whop' : 'Lemon Squeezy'
export const checkoutFunction = whopSandbox ? 'whop-sandbox-checkout' : whopPricing ? 'whop-live-checkout' : 'create-checkout'
export const prices = whopPricing
  ? { monthly: '$3.99', yearly: '$29', lifetime: '$59', equivalent: '$2.42', savings: '39%' }
  : { monthly: '$5', yearly: '$39', lifetime: '$79', equivalent: '$3.25', savings: '35%' }
