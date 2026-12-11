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

export async function setup() {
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

export async function getWebinarList() {
  const listId = await findNamed('/lists', 'lists', listName);
  if (!listId) throw new Error('Webinar list is not configured');
  return listId;
}

export async function addWebinarContact(email, firstName) {
  const listId = await getWebinarList();
  const contact = await brevo('/' + encodeURIComponent(email));
  if (!contact.ok && contact.status !== 404) throw new Error('Brevo contact lookup failed');
  if (contact.data?.emailBlacklisted || contact.data?.listUnsubscribed?.includes(listId) ||
      contact.data?.listIds?.includes(listId)) return;

  const saved = contact.ok
    ? await brevo('/lists/' + listId + '/contacts/add', { emails: [email] })
    : await brevo('', {
      email,
      ...(firstName && { attributes: { FIRSTNAME: firstName } }),
      listIds: [listId],
      updateEnabled: true,
    });
  if (!saved.ok || saved.data?.contacts?.failure?.length) throw new Error('Brevo contact save failed');
}
