import {publicPlayer} from '../../../lib/public-player.mjs';
import { addWebinarContact } from '../../../lib/webinar-brevo';
import { webinars } from '../../../webinars/catalog';

const playerUrls = {
  'common-questions': 'https://player.mediadelivery.net/embed/839355/24387b88-adc7-4296-9aae-ebcd013633a0?autoplay=false&preload=false',
};

export async function POST(request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: 'Open the webinar from TEACH.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const webinar = webinars.find(item => item.id === body?.webinar);
  const src = webinar?.id==='5-shifts'?await publicPlayer('5-shifts'):webinar?.available && playerUrls[webinar.id];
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
