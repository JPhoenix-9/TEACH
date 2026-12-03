import Stripe from 'npm:stripe@23.0.0';
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createSubscriptionSandbox} from './handler.mjs';

const url = Deno.env.get('SUPABASE_URL')!;
const origin = new URL(Deno.env.get('TEACH_SANDBOX_RETURN_ORIGIN')!);
const key = Deno.env.get('TEACH_SANDBOX_STRIPE_KEY') ?? '';
const signingSecret = Deno.env.get('TEACH_SANDBOX_WEBHOOK_SECRET') ?? '';
const familyId = Deno.env.get('TEACH_SANDBOX_FAMILY_ID') ?? '';
// Supabase CLI's local Edge Runtime reaches the local gateway as kong.
const localHosts = new Set(['localhost', '127.0.0.1', 'kong']);
if (!localHosts.has(new URL(url).hostname) || !localHosts.has(origin.hostname) ||
    !/^[sr]k_test_/.test(key) || !signingSecret.startsWith('whsec_') ||
    !/^[0-9a-f-]{36}$/i.test(familyId)) {
  throw new Error('TEACH subscription sandbox requires isolated local test settings.');
}
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: {persistSession: false, autoRefreshToken: false},
});
const stripe = new Stripe(key, {httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2});
Deno.serve(createSubscriptionSandbox({
  admin, stripe, signingSecret, familyId, returnOrigin: origin.origin,
  verifyEvent: (body: string, signature: string, secret: string) =>
    stripe.webhooks.constructEventAsync(body, signature, secret, 300, Stripe.createSubtleCryptoProvider()),
}));
