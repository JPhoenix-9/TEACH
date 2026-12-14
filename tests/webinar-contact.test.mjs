import test from 'node:test';
import assert from 'node:assert/strict';
import {addWebinarContact,removeWebinarContact} from '../app/lib/webinar-brevo.js';

test('repeat visits and multiple webinar choices share a contact and honor opt-outs', async t => {
  const lists = [{id: 1, name: 'TEACH Webinar Registrants'}];
  const contacts = new Map();
  let writes = 0;
  process.env.TEACH_BREVO_CONTACTS_API_KEY = 'mock';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname.slice('/v3/contacts'.length);
    const body = options.body && JSON.parse(options.body);
    if (path === '/lists' && !body) return Response.json({lists});
    if (path === '/folders') return Response.json({folders: [{id: 4, name: 'TEACH Webinars'}]});
    if (path === '/lists') {
      const id = lists.length + 1;
      lists.push({name:body.name, id});
      return Response.json({id});
    }
    if (!body) {
      const contact = contacts.get(decodeURIComponent(path.slice(1)));
      return contact ? Response.json(contact) : Response.json({}, {status:404});
    }
    if (path.endsWith('/remove')) {
      const contact = contacts.get(body.emails[0]);
      contact.listIds = contact.listIds.filter(id => id !== Number(path.split('/')[2]));
      return Response.json({});
    }
    assert.equal(body.updateEnabled, true);
    const existing = contacts.get(body.email)?.listIds ?? [];
    contacts.set(body.email, {listIds: [...existing, ...body.listIds]});
    writes++;
    return Response.json({});
  });
  const email = 'family@example.invalid';
  await addWebinarContact(' Family@Example.invalid ', undefined, 'common-questions');
  await addWebinarContact(email, undefined, 'common-questions');
  await addWebinarContact(email, undefined, '5-shifts');
  assert.equal(contacts.size, 1);
  assert.equal(writes, 2);
  assert.deepEqual(contacts.get(email).listIds, [1,2,3]);
  contacts.get(email).listIds.push(99);
  await removeWebinarContact(email);
  assert.deepEqual(contacts.get(email).listIds, [99]);
  contacts.get(email).listUnsubscribed = [1];
  await addWebinarContact(email, undefined, '5-shifts');
  assert.equal(writes, 2);
});
