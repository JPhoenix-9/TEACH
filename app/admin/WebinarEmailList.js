'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase-browser';
import { updateWebinarEmailList } from '../lib/webinar-email-list';

export default function WebinarEmailList() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const [counts,setCounts]=useState(null);
  async function refresh(){
    try {
      const response=await updateWebinarEmailList(getSupabase(),'counts');
      if(!response?.ok) throw new Error();
      setCounts(await response.json());
    } catch { setCounts([]); }
  }
  useEffect(()=>{void refresh()},[]);
  async function setup() {
    setBusy(true);
    setStatus('');
    try {
      const response = await updateWebinarEmailList(getSupabase(), 'setup');
      if (!response?.ok) throw new Error();
      const { listId, segments } = await response.json();
      await refresh();
      setStatus(`Brevo lists ready. All registrants (#${listId}), Top 10 Questions (#${segments['common-questions']}) and Five Shifts (#${segments['5-shifts']}).`);
    } catch {
      setStatus('The Brevo list could not be set up. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p>Unique contacts in Brevo, including email-only signups. One parent can appear on both webinar lists and count once in the combined list.</p>
      <ul>{['All webinar contacts','Top 10 Questions','Five Shifts'].map((label,i)=><li key={label}>{label} · <strong>{counts ? counts[i] ?? 'Unavailable' : 'Loading…'}</strong></li>)}</ul>
      <button type="button" onClick={refresh}>Refresh counts</button>{' '}
      <button type="button" onClick={setup} disabled={busy}>
        {busy ? 'Checking Brevo…' : 'Check webinar email lists'}
      </button>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
