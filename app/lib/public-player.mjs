import {supabaseProjectUrl,supabasePublishableKey} from './supabase-config.mjs';
export function publicId(input) {
 const match=input.trim().match(/^(?:https:\/\/(?:iframe|player)\.mediadelivery\.net\/(?:play|embed)\/839355\/)?([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?:\?[^#]*)?$/i);
 return match?.[1].toLowerCase() || '';
}
export function playerUrl(id) {
 const safe=publicId(id||'');
 return safe?'https://player.mediadelivery.net/embed/839355/'+safe+'?autoplay=false&preload=false':'';
}
export async function publicPlayer(slot) {
 if(!['gap','blueprint','5-shifts'].includes(slot))return '';
 try{
  const res=await fetch(supabaseProjectUrl+'/rest/v1/teach_public_players?select=video_id&slot=eq.'+slot,
    {headers:{apikey:supabasePublishableKey},cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(res.ok)return playerUrl((await res.json())[0]?.video_id);
 }catch{}
 return '';
}
