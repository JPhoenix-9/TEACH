import { createClient } from '@supabase/supabase-js';
import { supabaseProjectUrl, supabasePublishableKey } from '../../../lib/supabase-config.mjs';

const listName = 'TEACH Webinar Registrants';
const folderName = 'TEACH Webinars';

async function brevo(path, payload) {
  const key = process.env.TEACH_BREVO_CONTACTS_API_KEY || process.env.TEACH_BREVO_API_KEY;
  if (!key) throw new Error('Brevo contacts API key is missing');
  const response = await fetch('https://api.brevo.com/v3/contacts' + path, {
    method: payload ? 'POST' : 'GET',
    headers: { 'api-key': key, 'content-type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  return { status: response.status, ok: response.ok, data: await response.json().catch(() => null) };
}

async function findNamed(path, collection, name) {
  const limit = 10;
  for (let offset = 0; ; offset += limit) {
    const result = await brevo(path + '?limit=' + limit + '&offset=' + offset);
    if (!result.ok) {
      const code = String(result.data?.code ?? '');
      const detail = String(result.data?.message ?? '');
      const ipRestricted = /(?:ip address|authorized ip|whitelist)/i.test(detail);
      const reason = ipRestricted ? 'source IP restriction' : /^[a-z_]{1,40}$/.test(code) ? code : 'no provider code';
      throw new Error('Brevo ' + collection + ' lookup returned HTTP ' + result.status + ' (' + reason + ')');
    }
    const items = result.data?.[collection] ?? (result.data?.count === 0 ? [] : null);
    if (!Array.isArray(items)) throw new Error('Brevo returned an unexpected ' + collection + ' response');
    const match = items.find(item => item.name === name);
    if (match || items.length < limit) return match?.id;
  }
}

async function setup() {
  let listId = await findNamed('/lists', 'lists', listName);
  if (listId) return listId;

  let folderId = await findNamed('/folders', 'folders', folderName);
  if (!folderId) {
    const folder = await brevo('/folders', { name: folderName });
    folderId = folder.ok ? folder.data?.id : await findNamed('/folders', 'folders', folderName);
    if (!folderId) throw new Error('Brevo folder creation failed');
  }

  const list = await brevo('/lists', { name: listName, folderId });
  listId = list.ok ? list.data?.id : await findNamed('/lists', 'lists', listName);
  if (!listId) throw new Error('Brevo list creation failed');
  return listId;
}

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
    const listId = await findNamed('/lists', 'lists', listName);
    if (!listId) throw new Error('Webinar list is not configured');
    const contact = await brevo('/' + encodeURIComponent(email));
    if (!contact.ok && contact.status !== 404) throw new Error('Brevo contact lookup failed');

    if (!profile.data.marketing_opt_in) {
      if (contact.data?.listIds?.includes(listId)) {
        const removal = await brevo('/lists/' + listId + '/contacts/remove', { emails: [email] });
        if (!removal.ok || removal.data?.contacts?.failure?.length) throw new Error('Brevo list removal failed');
      }
    } else if (!contact.data?.emailBlacklisted &&
               !contact.data?.listUnsubscribed?.includes(listId) &&
               !contact.data?.listIds?.includes(listId)) {
      const saved = contact.ok
        ? await brevo('/lists/' + listId + '/contacts/add', { emails: [email] })
        : await brevo('', {
          email,
          attributes: { FIRSTNAME: registration.data.first_name },
          listIds: [listId],
          updateEnabled: true,
        });
      if (!saved.ok || saved.data?.contacts?.failure?.length) throw new Error('Brevo contact save failed');
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Webinar email list:', error.message);
    return Response.json({ error: 'Brevo could not be updated. Try again shortly.' }, { status: 503 });
  }
}
