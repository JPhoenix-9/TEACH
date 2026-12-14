export const sandboxAccount = 'acct_1UTZi0CpDRQH1pYO';
export const offers = {
  'activity-monthly': {product: 'activity-generator', id: 'price_1UiObICpDRQH1pYOtnpbQVoJ'},
  'activity-annual': {product: 'activity-generator', id: 'price_1UiObTCpDRQH1pYOlGn3EK4L'},
  'planner-annual': {product: 'planner', id: 'price_1UiObQCpDRQH1pYOCuJw3eYM'},
};

export function createSubscriptionSandbox({admin, stripe, signingSecret, familyId, returnOrigin, verifyEvent}) {
  return async request => {
    const action = new URL(request.url).pathname.split('/').pop();
    const reply = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
    if (request.method !== 'POST' || !['checkout', 'webhook'].includes(action)) {
      return reply({error: 'Not found.'}, 404);
    }
    try {
      if (action === 'checkout') {
        const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) return reply({error: 'Sign in to the test family.'}, 401);
        const {data, error} = await admin.auth.getUser(token);
        const user = data?.user;
        if (error || user?.id !== familyId || !user.email_confirmed_at) {
          return reply({error: 'Sign in to the confirmed test family.'}, 403);
        }
        const body = await request.json().catch(() => null);
        const offer = Object.hasOwn(offers, body?.offer) && offers[body.offer];
        if (!offer || Object.keys(body).length !== 1) return reply({error: 'Choose a test offer.'}, 400);
        const profile = await admin.from('family_profiles').select('user_id').eq('user_id', user.id).maybeSingle();
        if (profile.error) throw new Error('profile_lookup');
        if (!profile.data) return reply({error: 'Complete the test family profile.'}, 409);
        const account = await stripe.accounts.retrieve();
        if (account.id !== sandboxAccount) throw new Error('wrong_stripe_account');
        const metadata = {teach_sandbox_family: user.id, teach_sandbox_offer: body.offer};
        const session = await stripe.checkout.sessions.create({
          mode: 'subscription',
          customer_email: user.email,
          client_reference_id: user.id,
          line_items: [{price: offer.id, quantity: 1}],
          subscription_data: {metadata},
          success_url: new URL('/my-desk', returnOrigin).href,
          cancel_url: new URL(offer.product === 'planner' ? '/planner' : '/generators/activity', returnOrigin).href,
        });
        if (session.livemode !== false || new URL(session.url).origin !== 'https://checkout.stripe.com') {
          throw new Error('invalid_session');
        }
        return reply({url: session.url});
      }

      let event;
      try {
        event = await verifyEvent(await request.text(), request.headers.get('stripe-signature') || '', signingSecret);
      } catch {
        return reply({error: 'Invalid webhook signature.'}, 400);
      }
      if (event.livemode !== false || (event.account && event.account !== sandboxAccount)) {
        return reply({error: 'Wrong Stripe environment.'}, 400);
      }
      if (!['customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid',
        'invoice.payment_failed'].includes(event.type)) return reply({received: true});
      const object = event.data.object;
      const reference = event.type.startsWith('invoice.')
        ? object.parent?.subscription_details?.subscription
        : object.id;
      const subscriptionId = typeof reference === 'string' ? reference : reference?.id;
      if (!subscriptionId) return reply({received: true});
      const subscription = await stripe.subscriptions.retrieve(subscriptionId, {expand: ['latest_invoice']});
      const offerKey = subscription.metadata?.teach_sandbox_offer;
      const offer = Object.hasOwn(offers, offerKey) && offers[offerKey];
      if (!offer || subscription.metadata?.teach_sandbox_family !== familyId) return reply({received: true});
      const [item] = subscription.items.data;
      if (subscription.livemode !== false || subscription.items.has_more || subscription.items.data.length !== 1 ||
          item.price.id !== offer.id || item.quantity !== 1) return reply({error: 'Invalid test subscription.'}, 400);
      const invoice = subscription.latest_invoice;
      const active = subscription.status === 'active' && invoice?.status === 'paid' && invoice.livemode === false;
      const result = await admin.rpc('sync_teach_sandbox_subscription', {
        p_family: familyId, p_product: offer.product, p_subscription: subscription.id,
        p_starts: new Date(item.current_period_start * 1000).toISOString(),
        p_ends: new Date(item.current_period_end * 1000).toISOString(),
        p_active: active,
      });
      if (result.error) throw new Error('subscription_sync');
      return reply({received: true});
    } catch {
      console.error('TEACH subscription sandbox request failed', action);
      return reply({error: 'The test checkout could not be completed.'}, 500);
    }
  };
}
