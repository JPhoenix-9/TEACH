import { createClient } from '@supabase/supabase-js';
import { supabaseProjectUrl, supabasePublishableKey } from '../../../lib/supabase-config.mjs';

import { addWebinarContact, brevo, getWebinarList, setup } from '../../../lib/webinar-brevo';

export async function POST(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const sb = createClient(supabaseProjectUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } },
  });
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user?.email || !user.email_confirmed_at) {
    return Response.json({ error: 'Confirm your TEACH email first.' }, { status: 401 });
  }

  const { action } = await request.json().catch(() => ({})) ?? {};
  if (!['setup', 'register', 'opt-out'].includes(action)) {
    return Response.json({ error: 'Invalid email list action.' }, { status: 400 });
  }

  try {
    if (action === 'setup') {
      const role = await sb.from('teach_administrators').select('user_id').eq('user_id', user.id).maybeSingle();
      if (role.error) throw new Error('Administrator lookup failed');
      if (!role.data) return Response.json({ error: 'Administrator access is required.' }, { status: 403 });
      return Response.json({ listId: await setup() });
    }

    const [registration, profile] = await Promise.all([
      sb.from('webinar_registrations').select('first_name').eq('user_id', user.id)
        .order('registered_at', { ascending: false }).limit(1).maybeSingle(),
      sb.from('family_profiles').select('marketing_opt_in').eq('user_id', user.id).maybeSingle(),
    ]);
    if (registration.error || profile.error) throw new Error('Consent lookup failed');
    if (!registration.data || !profile.data) return new Response(null, { status: 204 });
    if (action === 'opt-out' && profile.data.marketing_opt_in) return new Response(null, { status: 204 });

    const email = user.email.trim().toLowerCase();
    if (profile.data.marketing_opt_in) {
      await addWebinarContact(email, registration.data.first_name);
    } else {
      const listId = await getWebinarList();
      const contact = await brevo('/' + encodeURIComponent(email));
      if (!contact.ok && contact.status !== 404) throw new Error('Brevo contact lookup failed');
      if (contact.data?.listIds?.includes(listId)) {
        const removal = await brevo('/lists/' + listId + '/contacts/remove', { emails: [email] });
        if (!removal.ok || removal.data?.contacts?.failure?.length) throw new Error('Brevo list removal failed');
      }
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Webinar email list:', error.message);
    return Response.json({ error: 'Brevo could not be updated. Try again shortly.' }, { status: 503 });
  }
}
