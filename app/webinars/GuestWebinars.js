'use client';

import { useEffect, useRef, useState } from 'react';
import { webinars as catalog } from './catalog';
import styles from './page.module.css';

export default function GuestWebinars({ initialSelection, shiftsOpen }) {
  const webinars=catalog.map(w=>w.id==='5-shifts'?{...w,available:shiftsOpen}:w);
  const [selectedId, setSelectedId] = useState(webinars.some(webinar => webinar.id === initialSelection && webinar.available) ? initialSelection : null);
  const [email, setEmail] = useState('');
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const playerHeading = useRef(null);

  useEffect(() => {
    if (player) playerHeading.current?.focus();
  }, [player]);

  async function watch(event, webinar) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/webinars/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webinar: webinar.id, email }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPlayer({ title: webinar.title, src: result.src });
    } catch (failure) {
      setError(failure.message || 'We couldn’t open the webinar. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.guestCollection} aria-label="Homeschool webinars">
      {player && (
        <div className={styles.viewing}>
          <h2 ref={playerHeading} tabIndex={-1}>{player.title}</h2>
          <iframe title={player.title} src={player.src} allow="fullscreen; picture-in-picture" allowFullScreen />
          <button className={styles.textLink} type="button" onClick={() => setPlayer(null)}>Back to webinars</button>
        </div>
      )}
      {!player && (
        <div className={styles.cardGrid}>
          {webinars.map(webinar => (
            <article className={styles.webinarCard} key={webinar.id}>
              <img className={styles.featureImage} src={webinar.image} width="1080" height="720" alt={webinar.imageAlt} />
              <div className={styles.cardCopy}>
                <h2>{webinar.title}</h2>
                <p>{webinar.description}</p>
                {!webinar.available && <p className={styles.note}>Coming soon</p>}
                {webinar.available && selectedId !== webinar.id && (
                  <button type="button" className={styles.primary} disabled={busy} onClick={() => { setSelectedId(webinar.id); setError(''); }}>Watch free</button>
                )}
                {selectedId === webinar.id && (
                  <form className={styles.emailForm} onSubmit={event => watch(event, webinar)}>
                    <label htmlFor={'email-' + webinar.id}>Email address</label>
                    <input id={'email-' + webinar.id} type="email" disabled={busy} autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} aria-describedby={'consent-' + webinar.id} />
                    <p id={'consent-' + webinar.id} className={styles.note}>By selecting Watch now, you agree to receive homeschooling tips, news, and offers from TEACH. You can unsubscribe anytime. <a href="/privacy">Privacy policy</a></p>
                    <button className={styles.primary} disabled={busy}>{busy ? 'Opening webinar…' : 'Watch now'}</button>
                    {error && <p role="alert">{error}</p>}
                  </form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <a href="/webinars/registered">Earlier registrations on your TEACH account</a>
    </section>
  );
}
