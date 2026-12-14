import { addWebinarContact } from '../../../lib/webinar-brevo';
import { webinars } from '../../../webinars/catalog';

const playerUrls = {
  'common-questions': 'https://player.mediadelivery.net/embed/839355/987966f9-f36d-4ebb-8580-a58cda9b78d8?autoplay=false&preload=false',
};

export async function POST(request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: 'Open the webinar from TEACH.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const webinar = webinars.find(item => item.id === body?.webinar && item.available);
  const src = webinar && playerUrls[webinar.id];
  if (!src) return Response.json({ error: 'This webinar is coming soon.' }, { status: 404 });

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }

  try {
    await addWebinarContact(email, undefined, webinar.id);
    return Response.json({ src });
  } catch (error) {
    console.error('Webinar guest signup:', error.message);
    return Response.json({ error: 'We couldn’t open the webinar right now. Please try again.' }, { status: 503 });
  }
}
