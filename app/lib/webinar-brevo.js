const listName = 'TEACH Webinar Registrants';
const folderName = 'TEACH Webinars';

export async function brevo(path, payload) {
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

export async function setup(name = listName) {
  let listId = await findNamed('/lists', 'lists', name);
  if (listId) return listId;

  let folderId = await findNamed('/folders', 'folders', folderName);
  if (!folderId) {
    const folder = await brevo('/folders', { name: folderName });
    folderId = folder.ok ? folder.data?.id : await findNamed('/folders', 'folders', folderName);
    if (!folderId) throw new Error('Brevo folder creation failed');
  }

  const list = await brevo('/lists', { name, folderId });
  listId = list.ok ? list.data?.id : await findNamed('/lists', 'lists', name);
  if (!listId) throw new Error('Brevo list creation failed');
  return listId;
}

export async function getWebinarList() {
  const listId = await findNamed('/lists', 'lists', listName);
  if (!listId) throw new Error('Webinar list is not configured');
  return listId;
}

// Resource lists share contacts. Use the main list for the one-time welcome.
const resourceLists = new Map([
  ['common-questions', 'TEACH • Top 10 Questions'],
  ['5-shifts', 'TEACH • Five Shifts'],
]);

export async function prepareWebinarLists() {
  const listId = await setup();
  const segments = {};
  for (const [slug, name] of resourceLists) {
    segments[slug] = await setup(name);
  }
  return { listId, segments };
}

async function findContact(email) {
  const result = await brevo('/' + encodeURIComponent(email));
  if (result.status === 404) return null;
  if (!result.ok || !result.data) throw new Error('Brevo contact lookup failed');
  return result.data;
}

export async function addWebinarContact(address, firstName, resource) {
  const email = address.trim().toLowerCase();
  const [main, contact] = await Promise.all([getWebinarList(), findContact(email)]);
  const suppressed = contact?.listUnsubscribed ?? [];
  if (contact?.emailBlacklisted || suppressed.includes(main)) return;

  const wanted = [main];
  if (resource) {
    const name = resourceLists.get(resource);
    if (!name) throw new Error('Unknown webinar');
    try {
      const segment = await setup(name);
      if (!suppressed.includes(segment)) wanted.push(segment);
    } catch {
      // Keep playback available when the provider only permits the main list.
      // A later visit retries the segment even for existing subscribers.
      console.warn('Webinar segment unavailable', resource);
    }
  }
  const missing = wanted.filter(id => !contact?.listIds?.includes(id));
  if (!missing.length) return;

  const saved = await brevo('', {
    email,
    ...(!contact && firstName && { attributes: { FIRSTNAME: firstName } }),
    listIds: missing,
    updateEnabled: true,
  });
  if (!saved.ok) throw new Error('Brevo contact save failed');
}

export async function removeWebinarContact(email) {
  const contact = await findContact(email);
  if (!contact) return;
  const names = [listName, ...resourceLists.values()];
  const ids = await Promise.all(names.map(name => findNamed('/lists', 'lists', name)));
  for (const id of ids) {
    if (!id || !contact.listIds?.includes(id)) continue;
    const result = await brevo('/lists/' + id + '/contacts/remove', { emails: [email] });
    if (!result.ok || result.data?.contacts?.failure?.length) {
      throw new Error('Brevo list removal failed');
    }
  }
}

export async function webinarCounts() {
  const names = [listName, ...resourceLists.values()];
  const counts = names.map(() => null);
  for (let offset=0; offset<10000; offset+=50) {
    const response = await brevo('/lists?limit=50&offset='+offset);
    if (!response.ok || !Array.isArray(response.data?.lists)) throw new Error('List counts unavailable');
    for (const list of response.data.lists) {
      const index = names.indexOf(list.name);
      if (index >= 0 && Number.isSafeInteger(list.uniqueSubscribers)) counts[index] = list.uniqueSubscribers;
    }
    if (counts.every(value=>value!==null) || response.data.lists.length<50) break;
  }
  return counts;
}
