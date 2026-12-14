import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import Stripe from 'stripe';
import {createSubscriptionSandbox, offers, sandboxAccount} from '../supabase/functions/teach-subscription-sandbox/handler.mjs';

const family = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const signingSecret = 'whsec_fixture';
const verifier = new Stripe('sk_test_fixture');
const sql = readFileSync(new URL('../supabase/teach-subscription-sandbox.sql', import.meta.url), 'utf8');

test('test checkouts grant both products only after matching signed, paid sandbox events', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table family_profiles(user_id uuid primary key);
      insert into family_profiles values ('${family}'), ('${other}');
      create table product_access (
        user_id uuid references family_profiles, product_key text, granted_at timestamptz, revoked_at timestamptz,
        primary key (user_id, product_key)
      );
      create table planner_subscriptions (
        user_id uuid primary key references family_profiles, starts_at timestamptz, ends_at timestamptz, revoked_at timestamptz,
        check (ends_at > starts_at)
      );
      grant select on family_profiles, product_access to authenticated;
      grant select, insert, update on product_access, planner_subscriptions to service_role;
    `);
    await db.exec(sql);
    await db.exec(`select set_config('request.jwt.claim.sub','${family}',false); set role authenticated`);
    await assert.rejects(db.exec("select sync_teach_sandbox_subscription(null,null,null,null,null,false)"), /permission denied/);
    await db.exec('set role service_role');

    const now = Math.floor(Date.now() / 1000);
    const subscriptions = new Map();
    let sessionInput;
    const stripe = {
      accounts: {retrieve: async () => ({id: sandboxAccount})},
      checkout: {sessions: {create: async input => {
        sessionInput = input;
        return {livemode: false, url: 'https://checkout.stripe.com/c/pay/cs_test_fixture'};
      }}},
      subscriptions: {retrieve: async id => subscriptions.get(id)},
    };
    const handler = createSubscriptionSandbox({
      familyId: family, returnOrigin: 'http://localhost:3000', signingSecret, stripe,
      verifyEvent: (body, header, secret) => verifier.webhooks.constructEvent(body, header, secret),
      admin: {
        auth: {getUser: async token => ({data: {user: {
          id: token === 'family' ? family : other, email_confirmed_at: 'yes', email: 'family@example.test',
        }}})},
        from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: {user_id: family}})})})}),
        rpc: async (name, values) => {
          assert.equal(name, 'sync_teach_sandbox_subscription');
          await db.query(`select ${name}($1,$2,$3,$4,$5,$6)`, Object.values(values));
          return {};
        },
      },
    });
    const checkout = (offer, token = 'family') => handler(new Request('http://localhost/checkout', {
      method: 'POST', headers: {Authorization: `Bearer ${token}`}, body: JSON.stringify({offer}),
    }));
    const invoice = id => ({parent: {subscription_details: {subscription: id}}});
    const webhook = (type, object, {live = false, signed = true} = {}) => {
      const payload = JSON.stringify({type, livemode: live, data: {object}});
      const header = signed ? verifier.webhooks.generateTestHeaderString({payload, secret: signingSecret}) : 'invalid';
      return handler(new Request('http://localhost/webhook', {
        method: 'POST', headers: {'stripe-signature': header}, body: payload,
      }));
    };

    assert.equal((await checkout('planner-annual', 'other')).status, 403);
    for (const [key, id] of [['activity-monthly', 'sub_activity'], ['planner-annual', 'sub_planner']]) {
      assert.equal((await checkout(key)).status, 200);
      assert.equal(sessionInput.mode, 'subscription');
      assert.deepEqual(sessionInput.line_items, [{price: offers[key].id, quantity: 1}]);
      subscriptions.set(id, {
        id, livemode: false, status: 'active', metadata: sessionInput.subscription_data.metadata,
        latest_invoice: {status: 'open', livemode: false},
        items: {data: [{price: {id: offers[key].id}, quantity: 1, current_period_start: now - 1, current_period_end: now + 3600}]},
      });
      assert.equal((await webhook('invoice.paid', invoice(id), {signed: false})).status, 400);
      assert.equal((await webhook('invoice.paid', invoice(id), {live: true})).status, 400);
      assert.equal((await webhook('invoice.payment_failed', invoice(id))).status, 200);
      assert.equal((await db.query('select count(*)::int n from teach_sandbox_subscriptions where subscription_id=$1', [id])).rows[0].n, 0);
      subscriptions.get(id).latest_invoice.status = 'paid';
      assert.equal((await webhook('invoice.paid', invoice(id))).status, 200);
      assert.equal((await webhook('invoice.paid', invoice(id))).status, 200);
    }

    assert.equal((await db.query('select count(*)::int n from teach_sandbox_subscriptions')).rows[0].n, 2);
    assert.equal((await db.query('select revoked_at from planner_subscriptions')).rows[0].revoked_at, null);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select has_activity_access() as granted')).rows[0].granted, true);
    await db.exec('set role service_role');
    subscriptions.get('sub_activity').status = 'canceled';
    assert.equal((await webhook('customer.subscription.deleted', {id: 'sub_activity'})).status, 200);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select has_activity_access() as granted')).rows[0].granted, false);
  } finally {
    await db.close();
  }
});
