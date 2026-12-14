import {prepareDrafts} from '../../../lib/webinar-drafts';
import emails from '../../../lib/webinar-emails.json';
import { createClient } from '@supabase/supabase-js';
import { supabaseProjectUrl, supabasePublishableKey } from '../../../lib/supabase-config.mjs';

import { addWebinarContact, removeWebinarContact, prepareWebinarLists, webinarCounts } from '../../../lib/webinar-brevo';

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
  if (!['drafts','preview','counts', 'setup', 'register', 'opt-out'].includes(action)) {
    return Response.json({ error: 'Invalid email list action.' }, { status: 400 });
  }

  try {
    if (['drafts','preview','counts','setup'].includes(action)) {
      const role = await sb.from('teach_administrators').select('user_id').eq('user_id', user.id).maybeSingle();
      if (role.error) throw new Error('Administrator lookup failed');
      if (!role.data) return Response.json({ error: 'Administrator access is required.' }, { status: 403 });
      if(action==='preview')return Response.json(emails,{headers:{'Cache-Control':'private, no-store'}});
      if(action==='drafts')return Response.json(await prepareDrafts());
      if (action === 'counts') return Response.json(await webinarCounts(), {headers:{'Cache-Control':'private, no-store'}});
      return Response.json(await prepareWebinarLists());
    }

    const [registration, profile] = await Promise.all([
      sb.from('webinar_registrations').select('first_name').eq('user_id', user.id)
        .order('registered_at', { ascending: false }).limit(1).maybeSingle(),
      sb.from('family_profiles').select('marketing_opt_in').eq('user_id', user.id).maybeSingle(),
    ]);
    if (registration.error || profile.error) throw new Error('Consent lookup failed');
    if (!profile.data || (action === 'register' && !registration.data)) return new Response(null, { status: 204 });
    if (action === 'opt-out' && profile.data.marketing_opt_in) return new Response(null, { status: 204 });

    const email = user.email.trim().toLowerCase();
    if (profile.data.marketing_opt_in) {
      await addWebinarContact(email, registration.data.first_name);
    } else {
      await removeWebinarContact(email);
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Webinar email list:', error.message);
    return Response.json({ error: 'Brevo could not be updated. Try again shortly.' }, { status: 503 });
  }
}
