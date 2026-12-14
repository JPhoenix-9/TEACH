'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase-browser';
import {publicPlayer} from '../../lib/public-player.mjs';
import Material from '../../resources/Material';
import s from '../../components/account.module.css';

const questionsPlayer = 'https://player.mediadelivery.net/embed/839355/24387b88-adc7-4296-9aae-ebcd013633a0?autoplay=false&preload=false';

export default function Watch() {
  const [recording, setRecording] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;

    async function loadRecording() {
      const slug = new URLSearchParams(window.location.search).get('webinar');
      if (!['5-shifts', 'common-questions'].includes(slug)) {
        setMessage('Choose a webinar from the collection.');
        return;
      }

      const sb = getSupabase();
      const { data: auth } = await sb.auth.getUser();
      if (!active) return;
      if (!auth.user) {
        const next = encodeURIComponent('/webinars/watch?webinar=' + slug);
        window.location.replace('/login?next=' + next);
        return;
      }

      const [registration, webinar] = await Promise.all([
        sb.from('webinar_registrations').select('webinar_slug')
          .eq('user_id', auth.user.id).eq('webinar_slug', slug).maybeSingle(),
        sb.from('teach_webinars').select('ready').eq('slug', slug).single(),
      ]);

      if (!active) return;
      if (registration.error || webinar.error) throw new Error();
      if (!registration.data) {
        setMessage('Please register for this webinar before watching.');
        return;
      }
      if (!webinar.data.ready) {
        setMessage('This recording is being prepared. It will be available here when it opens.');
        return;
      }

      const { data, error } = await sb.from('teach_materials')
        .select('id,title,storage_path,kind')
        .eq('webinar_slug', slug).eq('published', true).order('position');

      if (!active) return;
      if (error) throw error;
      setRecording({ slug, materials: data, player:slug==='5-shifts'?await publicPlayer(slug):questionsPlayer });
    }

    loadRecording().catch(() => {
      if (active) setMessage('We couldn’t open your webinar. Please try again.');
    });
    return () => { active = false; };
  }, []);

  const showPlayer = !!recording?.player;

  return (
    <div className={s.recordsPanel}>
      {message && <p role="status">{message}</p>}
      {!message && !recording && <p role="status">Checking your webinar registration…</p>}
      {showPlayer && (
        <iframe
          title={recording.slug==='5-shifts'?'5 Shifts to Stress-Free Homeschooling':'Top 10 Questions About Homeschooling'}
          src={recording.player}
          width="1280"
          height="720"
          allow="fullscreen; picture-in-picture"
          allowFullScreen
          style={{ display: 'block', width: '100%', height: 'auto', aspectRatio: '16 / 9', border: 0 }}
        />
      )}
      {recording?.materials.map(material => <Material key={material.id} material={material} />)}
      {recording && !showPlayer && !recording.materials.length && <p>This recording is being prepared.</p>}
      <div className={s.links}>
        <a href="/webinars">Webinar collection</a>
        <a href="/webinars/registered">Your registered webinars</a>
        <a href="/account">Email preferences</a>
      </div>
    </div>
  );
}
