'use client';

import { useState } from 'react';
import { getSupabase } from '../lib/supabase-browser';
import { updateWebinarEmailList } from '../lib/webinar-email-list';

export default function WebinarEmailList() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function setup() {
    setBusy(true);
    setStatus('');
    try {
      const response = await updateWebinarEmailList(getSupabase(), 'setup');
      if (!response?.ok) throw new Error();
      const { listId } = await response.json();
      setStatus('TEACH Webinar Registrants is ready in Brevo (list ' + listId + ').');
    } catch {
      setStatus('The Brevo list could not be set up. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={setup} disabled={busy}>
        {busy ? 'Checking Brevo…' : 'Set up webinar email list'}
      </button>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
