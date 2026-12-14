import Stripe from 'npm:stripe@23.0.0';
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createHandler} from './handler.mjs';
const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
const admin=createClient(Deno.env.get('SUPABASE_URL')!,keys.default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
// Only the TEACH production project should inherit this live catalog.
const catalog: Record<string, string> = {
  PLANNER_YEAR_PRICE: 'price_1UmSCaEH2BoIIOEOCmkepgzv',
  ACTIVITY_PACK_CREDITS: '30',
  ACTIVITY_METERING_READY: 'true',
  ACTIVITY_PACK_PRICE: 'price_1UmbGnEH2BoIIOEOv84cixp1',
  ACTIVITY_MONTH_PRICE: 'price_1UmSCiEH2BoIIOEOQiAPALfY',
  ACTIVITY_YEAR_PRICE: 'price_1UmSCoEH2BoIIOEOLypyHFMA',
  TEACH_PORTAL_CONFIG: 'bpc_1UmSCvEH2BoIIOEOj6RGo4Bu',
  TEACH_RECURRING_ENABLED: 'true',
  TRANSCRIPT_CHECKOUT_ENABLED: 'true',
};
const production = Deno.env.get('SUPABASE_URL') === 'https://jhooodlcvcpnzcpreqmu.supabase.co';
function env(name: string) {
  return Deno.env.get(name) ?? (production ? catalog[name] : undefined);
}
Deno.serve(createHandler({admin, Stripe, env}));
