'use client';
import {useState,useEffect} from 'react';
import {getSupabase} from '../lib/supabase-browser';
import {publicId,playerUrl} from '../lib/public-player.mjs';
import PublicPlayer from '../components/PublicPlayer';

function Slot({slot,label,current}){
 const [value,setValue]=useState(current||'');
 const [saved,setSaved]=useState(current||'');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const id=publicId(value);
 async function publish(video){
  setBusy(true);
  try{
   const {error}=await getSupabase().from('teach_public_players').update({video_id:video||null}).eq('slot',slot).select('slot').single();
   if(error)throw error;
   setSaved(video);setValue(video);setStatus('Saved. Refresh the public page to see the change.');
  }catch{setStatus('Could not save. Check whether this video is already in use.');}
  finally{setBusy(false);}
 }
 return <details style={{marginBlock:16}}>
  <summary>{label} · {saved?'Bunny connected':slot==='5-shifts'?'Registration closed':'Current Wix video'}</summary>
  <label>Public Bunny player link or video ID
   <input style={{display:'block',fontSize:'1.125rem',width:'100%',boxSizing:'border-box',padding:10,marginBlock:12}}
    value={value} onChange={e=>{setValue(e.target.value);setStatus('');}}/>
  </label>
  {value && !id && <p>Use the public TEACH library (839355). Private lesson links are excluded.</p>}
  {id && <PublicPlayer title={label} src={playerUrl(id)}/>}
  <p>Check the preview before publishing.{slot==='5-shifts'?' Make sure the ending is the revised recording.':''}</p>
  <button disabled={busy||!id||id===saved} onClick={()=>publish(id)}>{slot==='5-shifts'?'Publish and open registration':'Publish introduction'}</button>{' '}
  {saved && <button disabled={busy} onClick={()=>publish('')}>{slot==='5-shifts'?'Close registration':'Restore Wix video'}</button>}
  <p role="status">{status}</p>
 </details>;
}
export default function VideoSettings(){
 const [rows,setRows]=useState(null);
 useEffect(()=>{getSupabase().from('teach_public_players').select('slot,video_id').then(({data})=>setRows(data||[]));},[]);
 return <section><h2>Public videos</h2>
 {!rows?<p>Loading videos…</p>:!rows.length?<p>Video settings unavailable.</p>:Object.entries({blueprint:'Blueprint introduction',gap:'GAP introduction','5-shifts':'Five Shifts'}).map(([slot,label])=>
 <Slot key={slot} slot={slot} label={label} current={rows.find(row=>row.slot===slot)?.video_id}/>)}</section>;
}
