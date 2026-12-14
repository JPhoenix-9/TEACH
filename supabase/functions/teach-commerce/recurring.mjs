export const plans = new Map([
  ['planner-year', {product:'planner', cents:599, interval:'year', key:'PLANNER_YEAR_PRICE'}],
  ['activity-month', {product:'activity-generator', cents:499, interval:'month', key:'ACTIVITY_MONTH_PRICE'}],
  ['activity-year', {product:'activity-generator', cents:4788, interval:'year', key:'ACTIVITY_YEAR_PRICE'}],
]);

export function availablePlans(env) {
  if (!env('TEACH_PORTAL_CONFIG') || env('TEACH_RECURRING_ENABLED') !== 'true') return [];
  return [...plans.keys()].filter(name => env(plans.get(name).key));
}

const table = 'teach_recurring_orders';
const origin = 'https://teachforlove.com';

async function save(query) {
  const result = await query;
  if (result.error) throw new Error('subscription_update_failed');
  return result.data;
}

export async function subscriptionCheckout({stripe, admin, user, env, name, json}) {
  const plan = plans.get(name);
  if (!availablePlans(env).includes(name)) return json({error:'Subscriptions are not open yet.'},503);
  const price = await stripe.prices.retrieve(env(plan.key), {expand:['product']});
  if (!price.active || !price.product.active || price.currency !== 'usd' ||
      price.unit_amount !== plan.cents || price.recurring?.interval !== plan.interval ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed') {
    throw new Error('subscription_price_mismatch');
  }
  const portal = await stripe.billingPortal.configurations.retrieve(env('TEACH_PORTAL_CONFIG'));
  const cancellation = portal.features.subscription_cancel;
  if (!portal.active || !cancellation.enabled || cancellation.mode !== 'at_period_end' ||
      portal.features.subscription_update.enabled) {
    throw new Error('subscription_portal_mismatch');
  }
  const result = await admin.rpc('reserve_recurring_order', {
    p_user:user.id, p_product:plan.product, p_plan:name, p_price:price.id,
  });
  if (result.error) {
    if (result.error.message.includes('profile_required')) return json({error:'Complete your family profile first.',code:'profile_required'},409);
    if (result.error.message.includes('already_owned')) return json({error:'Your account already has access.'},409);
    throw new Error('subscription_reservation_failed');
  }
  const order = Array.isArray(result.data) ? result.data[0] : result.data;
  const returnUrl = origin + (plan.product === 'planner' ? '/planner' : '/generators');
  if (order.subscription_id) return json({error:'You already have a subscription. Choose Manage billing.'},409);
  if (order.session_id) {
    const session = await stripe.checkout.sessions.retrieve(order.session_id);
    if (session.status === 'complete') return json({error:'Payment is processing. Please check My Desk shortly.'},409);
    if (session.status === 'expired') {
      await save(admin.from(table).update({closed_at:new Date().toISOString()}).eq('id',order.id).is('subscription_id',null));
      return json({error:'The earlier checkout expired. Select your plan again.'},409);
    }
    if (order.plan !== name) return json({error:'You already started another plan. Finish that checkout or wait for it to expire.'},409);
    return json({url:session.url});
  }
  if (order.plan !== name || order.price_id !== price.id) return json({error:'Another plan is being prepared.'},409);
  const expiry = Math.floor(Date.parse(order.created_at)/1000) + 3600;
  if (expiry < Date.now()/1000 + 1850) {
    if (expiry < Date.now()/1000) {
      await save(admin.from(table).update({closed_at:new Date().toISOString()}).eq('id',order.id).is('session_id',null).is('subscription_id',null));
    }
    return json({error:'Your checkout is expiring. Please try again in an hour.'},409);
  }
  const session = await stripe.checkout.sessions.create({
    mode:'subscription', customer_email:user.email, client_reference_id:order.id,
    line_items:[{price:price.id,quantity:1}], expires_at:expiry, payment_method_types:['card'],
    subscription_data:{metadata:{teach_recurring_order:order.id}},
    success_url:origin+'/my-desk', cancel_url:returnUrl,
  }, {idempotencyKey:'teach_recurring_'+order.id});
  await save(admin.from(table).update({session_id:session.id}).eq('id',order.id));
  return json({url:session.url});
}

export async function billingPortal({admin,stripe,user,env,product,json}) {
  const configuration = env('TEACH_PORTAL_CONFIG');
  if (!configuration) return json({error:'Billing management is being prepared.'},503);
  const order = await save(admin.from(table).select('customer_id').eq('user_id',user.id)
    .eq('product',product).is('closed_at',null).maybeSingle());
  if (!order?.customer_id) return json({error:'No current Stripe subscription was found for this account.'},404);
  const session = await stripe.billingPortal.sessions.create({
    configuration, customer:order.customer_id, return_url:origin+'/my-desk',
  });
  return json({url:session.url});
}

export async function processSubscriptionEvent({event,admin,stripe}) {
  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object;
    if (!sub.metadata?.teach_recurring_order) return;
    const existing = await save(admin.from(table).select('session_id').eq('id',sub.metadata.teach_recurring_order).single());
    const session = await stripe.checkout.sessions.retrieve(existing.session_id);
    if (session.subscription !== sub.id || session.customer !== sub.customer) throw new Error('cancellation_mismatch');
    await save(admin.from(table).update({closed_at:new Date(event.created*1000).toISOString()})
      .eq('id',sub.metadata.teach_recurring_order));
    return;
  }
  const invoice = await stripe.invoices.retrieve(event.data.object.id);
  const details = invoice.parent?.subscription_details;
  const orderId = details?.metadata?.teach_recurring_order;
  if (!orderId) return;
  const order = await save(admin.from(table).select('*').eq('id',orderId).single());
  const plan = plans.get(order.plan);
  const line = invoice.lines.data[0];
  if (!plan || invoice.status !== 'paid' || invoice.currency !== 'usd' ||
      invoice.livemode !== event.livemode || invoice.amount_paid < plan.cents ||
      invoice.lines.has_more || invoice.lines.data.length !== 1 ||
      line.quantity !== 1 || line.amount !== plan.cents ||
      line.pricing?.price_details?.price !== order.price_id ||
      !details.subscription || !invoice.customer || !order.session_id) {
    throw new Error('subscription_invoice_mismatch');
  }
  const session = await stripe.checkout.sessions.retrieve(order.session_id);
  if (session.status !== 'complete' || session.mode !== 'subscription' ||
      session.client_reference_id !== order.id || session.customer !== invoice.customer ||
      session.subscription !== details.subscription) throw new Error('subscription_identity_mismatch');
  await save(admin.rpc('apply_recurring_term',{
    p_order:order.id,p_subscription:details.subscription,p_customer:invoice.customer,
    p_price:order.price_id,p_start:new Date(line.period.start*1000).toISOString(),
    p_end:new Date(line.period.end*1000).toISOString(),
  }));
}
