'use client';
import {useState} from 'react';
import {getSupabase} from '../lib/supabase-browser';
import {updateWebinarEmailList} from '../lib/webinar-email-list';
export default function WebinarDrafts(){
 const [rows,setRows]=useState([]);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 async function request(action){
  setBusy(true);
  setStatus('');
  try{
   const res=await updateWebinarEmailList(getSupabase(),action);
   if(!res?.ok)throw Error();
   const data=await res.json();
   if(action==='preview')setRows(data);
   else setStatus('Brevo created '+data.created+' inactive drafts. '+data.existing+' existing templates were left unchanged. No emails sent.');
  }catch{setStatus('Could not complete this step. Check administrator access and Brevo template permissions. No emails sent.');}
  finally{setBusy(false);}
 }
 return <section style={{fontSize:'1.125rem',lineHeight:1.55}}>
  <h3>Webinar follow-up drafts</h3>
  <p>Sending is off in TEACH. Review the welcome and both follow-up sequences here. Preparing drafts does not start an automation.</p>
  {!rows.length?<button disabled={busy} onClick={()=>request('preview')}>Review five emails</button>:<>
  {rows.map(m=><details key={m.name} style={{marginBlock:16}}>
    <summary>{m.name} · {m.subject}</summary>
    <p>List #{m.listId} · {m.day?'Day '+m.day:'First signup only'}{m.exclude?' · Skip for '+(m.exclude==='gap'?'GAP':'Blueprint')+' owners':''}</p>
    <p><em>{m.preview}</em></p>
    <div style={{maxWidth:'65ch',whiteSpace:'pre-line',overflowWrap:'anywhere'}}>{m.body}</div>
  </details>)}
  <button disabled={busy} onClick={()=>request('drafts')}>Prepare inactive drafts in Brevo</button>
  </>}
  <p role="status">{busy?'Working…':status}</p>
 </section>;
}
