'use client';

import {allowancePercent} from '../lib/activity-allowance.mjs';
import {useEffect, useState} from 'react';
import {getSupabase} from '../lib/supabase-browser';
import {supabaseProjectUrl} from '../lib/supabase-config.mjs';
import {authPath, accountSetupPath} from '../lib/auth-return.mjs';
import styles from './page-frame.module.css';

const endpoint = supabaseProjectUrl + '/functions/v1/teach-commerce';
const offers = {
  planner: [['planner-year', '$5.99 per year']],
  'activity-generator': [['activity-month', '$4.99 per month'], ['activity-year', '$47.88 per year']],
};

export default function SubscriptionOptions({product}) {
  const [pack,setPack]=useState(null);
  const [available, setAvailable] = useState(null);
  const [management, setManagement] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = product === 'planner' ? '/planner' : '/generators';

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint + '/status', {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])})
      .then(response => response.json())
      .then(result => {
        if (result.ready && Array.isArray(result.plans)) {
          setAvailable(result.plans);
          if(product==='activity-generator' && Number.isSafeInteger(result.packCredits) && result.packCredits>0)setPack(result.packCredits);
          setManagement(result.manageSubscriptions === true);
        } else {
          setAvailable([]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailable([]);
      });
    return () => controller.abort();
  }, [product]);

  async function openBilling(choice) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const {data} = await getSupabase().auth.getSession();
      if (!data.session) {
        window.location.assign(authPath('login', path));
        return;
      }
      const response = await fetch(endpoint + '/checkout', {
        method:'POST',
        headers:{Authorization:'Bearer ' + data.session.access_token, 'Content-Type':'application/json'},
        body: JSON.stringify({product:choice}),
        signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      if (result.code === 'profile_required') {
        window.location.assign(accountSetupPath(path));
        return;
      }
      if (!response.ok) {
        setError(result.error || 'Please try again shortly.');
        return;
      }
      const url = new URL(result.url);
      const expected = choice.startsWith('manage-') ? 'https://billing.stripe.com' : 'https://checkout.stripe.com';
      if (url.origin !== expected) throw new Error('Unexpected billing destination');
      window.location.assign(url.href);
    } catch {
      setError('Billing could not open. Please try again or contact TEACH.');
    } finally {
      setBusy(false);
    }
  }

  if (available === null) return <p role="status">Checking subscription options…</p>;
  const options = offers[product].filter(([key]) => available.includes(key));
  return <>
    {options.length ? <>
      <p>Subscriptions renew automatically. Cancel in Manage billing to keep access through the end of your paid term.</p>
      <div className={styles.actions}>
        {options.map(([key, label]) => <button key={key} type="button" className={styles.primary}
          disabled={busy} onClick={() => openBilling(key)}>Subscribe for {label}</button>)}
      </div>
    </> : <p>Subscription checkout is currently unavailable. Please try again shortly.</p>}
    {pack && <div id="activity-expansion"><h3>Need a little more this month?</h3>
      <p>Each expansion pack adds <strong>{allowancePercent(pack)} of your full monthly allowance</strong>. We use your monthly allowance first. Unused extras roll over and are available while your subscription is active.</p>
      <button type="button" className={styles.primary} disabled={busy} onClick={()=>openBilling('activity-pack')}>Add an extra {allowancePercent(pack)} for $1.49</button>
      <p>One-time purchase. No automatic refills.</p></div>}
    {management && <button type="button" className={styles.textLink} disabled={busy}
      onClick={() => openBilling('manage-' + product)}>Manage billing</button>}
    {error && <p role="alert">{error} <a href="/contact">Contact TEACH</a></p>}
  </>;
}
