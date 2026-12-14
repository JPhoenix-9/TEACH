import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {plans,availablePlans,processSubscriptionEvent,subscriptionCheckout} from '../supabase/functions/teach-commerce/recurring.mjs';

const user = {id:'11111111-1111-4111-8111-111111111111', email:'family@example.invalid'};
const env = key => key === 'TEACH_RECURRING_ENABLED' ? 'true' : 'configured';
test('only configured offers can start checkout and mismatched prices fail closed', async () => {
  assert.deepEqual(availablePlans(() => undefined), []);
  assert.deepEqual(availablePlans(env), ['planner-year','activity-month','activity-year']);
  assert.deepEqual([...plans.values()].map(plan => plan.cents), [599,499,4788]);
  const stripe = {prices:{retrieve:async () => ({
    active:true, product:{active:true}, currency:'usd', unit_amount:499,
    recurring:{interval:'month',interval_count:1,usage_type:'licensed'},
  })}};
  await assert.rejects(subscriptionCheckout({stripe,user,env,name:'activity-year'}),/price_mismatch/);
});

test('only a paid invoice for the matching checkout, customer, price and term is applied',async () => {
  const invoice = {customer:'cus',parent:{subscription_details:{metadata:{teach_recurring_order:'order'},subscription:'sub'}},
    status:'paid',currency:'usd',amount_paid:599,livemode:false,lines:{data:[{
      quantity:1,amount:599,pricing:{price_details:{price:'year'}},period:{start:1000,end:2000},
    }]}};
  const session = {status:'complete',mode:'subscription',customer:'cus',subscription:'sub',client_reference_id:'order'};
  const stripe = {invoices:{retrieve:async()=>invoice},checkout:{sessions:{retrieve:async()=>session}}};
  const event = {type:'invoice.paid',livemode:false,data:{object:{id:'in'}}};
  let writes = 0;
  const admin = {
    from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:'order',plan:'planner-year',price_id:'year',session_id:'cs'}})})})}),
    rpc:async (name,args)=>{assert.equal(name,'apply_recurring_term');assert.equal(args.p_order,'order');writes++;return {};},
  };
  const send = () => processSubscriptionEvent({stripe,admin,event});
  await send();
  session.customer='other';
  await assert.rejects(send(),/identity_mismatch/);
  session.customer='cus';
  invoice.status='open';
  await assert.rejects(send(),/invoice_mismatch/);
  assert.equal(writes,1);
});

test('one checkout per product, renewal, expiration, cancellation and existing grants',async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema private;
      create table family_profiles(user_id uuid primary key,parent_name text);
      insert into family_profiles values('${user.id}','Parent');
      create table planner_subscriptions(user_id uuid primary key,starts_at timestamptz,ends_at timestamptz,revoked_at timestamptz);
      create table product_access(user_id uuid,product_key text,revoked_at timestamptz,granted_at timestamptz default now(),primary key(user_id,product_key));
      alter table product_access enable row level security;
      create policy own_access on product_access for select to authenticated using(true);
      grant select on product_access to authenticated;
      grant select,insert,update on family_profiles,planner_subscriptions,product_access to service_role;
      create function private.porch_member() returns boolean language sql security definer as $$
       select exists(select from public.product_access where revoked_at is null) $$;
      create function public.reserve_activity_request() returns boolean language sql security definer as $$
       select exists(select from public.product_access where product_key='activity-generator' and revoked_at is null) $$;
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261214010000_recurring_access.sql',import.meta.url),'utf8'));
    await db.exec('set role service_role');
    const reserve = async product => (await db.query('select * from reserve_recurring_order($1,$2,$3,$4)',[user.id,product,product==='planner'?'planner-year':'activity-month','price'])).rows[0];
    const apply = (id,days) => db.query("select apply_recurring_term($1::uuid,'sub_'||$1::text,'cus','price',now()-interval '1 day',current_date + $2::integer)",[id,days]);
    const planner = await reserve('planner');
    assert.equal((await reserve('planner')).id,planner.id);
    await apply(planner.id,30);
    await apply(planner.id,60);
    await apply(planner.id,30);
    await db.query('update teach_recurring_orders set closed_at=now() where id=$1',[planner.id]);
    assert.equal((await db.query('select ends_at::date-current_date days from planner_subscriptions')).rows[0].days,60);
    await assert.rejects(reserve('planner'),/already_owned/);
    const activity = await reserve('activity-generator');
    await apply(activity.id,30);
    await db.exec('reset role');
    assert.equal((await db.query('select private.porch_member() ok')).rows[0].ok,true);
    await db.exec("update product_access set paid_until=now()-interval '1 second'");
    assert.equal((await db.query('select private.porch_member() or reserve_activity_request() as ok')).rows[0].ok,false);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select * from product_access')).rows.length,0);
    await db.exec('reset role;update product_access set paid_until=null;set role authenticated');
    assert.equal((await db.query('select * from product_access')).rows.length,1);
  } finally { await db.close(); }
});
