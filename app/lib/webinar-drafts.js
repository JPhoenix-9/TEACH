import emails from './webinar-emails.json';

function escape(value){
 return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}

function template(message){
 const body=escape(message.body).replace(/\[([^\]]+)\]\((https:\/\/teachforlove\.com\/[^)]+)\)/g,
   '<a style="color:#245642;font-weight:bold" href="$2">$1</a>')
   .split('\n\n').map(p=>'<p>'+p.replaceAll('\n','<br>')+'</p>').join('');
 return {
  templateName:message.name,subject:message.subject,isActive:false,
  sender:{name:'Jana Sheridan at TEACH',email:'support@teachforlove.com'},
  htmlContent:'<!doctype html><html><body><div style="display:none;max-height:0;overflow:hidden">'+escape(message.preview)+'</div>'+
   '<div style="max-width:580px;margin:auto;padding:22px;font:18px/1.6 Georgia,serif;color:#302b24"><strong style="color:#245642;letter-spacing:3px">TEACH</strong>'+
   body+'<hr><p style="font:15px/1.5 Arial,sans-serif">You signed up for a TEACH webinar. <a href="{{ unsubscribe }}">Unsubscribe</a></p></div></body></html>'
 };
}

// Only inactive drafts. No campaign, recipient, schedule, or send endpoint.
export async function prepareDrafts(){
 const key=process.env.TEACH_BREVO_API_KEY || process.env.TEACH_BREVO_CONTACTS_API_KEY;
 if(!key) throw Error('Missing templates permission');
 const headers={'api-key':key,'content-type':'application/json'};
 const endpoint='https://api.brevo.com/v3/smtp/templates';
 const existing=new Set();
 for(let offset=0;;offset+=50){
   const res=await fetch(endpoint+'?limit=50&offset='+offset,{headers,cache:'no-store',signal:AbortSignal.timeout(6000)});
   if(!res.ok) throw Error('Template lookup unavailable');
   // Brevo omits both optional fields on an empty account.
   if(res.status===204)break;
   const payload=await res.json();
   const templates=Array.isArray(payload)?payload:payload?.templates;
   const count=payload?.count;
   if(templates==null && payload && !payload.error && !payload.code &&
      (Number(count)===0 || Object.keys(payload).length===0))break;
   if(!Array.isArray(templates))throw Error('Missing template records: '+Object.keys(payload||{}).slice(0,5).join(','));
   for(const item of templates)existing.add(item.name);
   if(templates.length<50 || (count!=null && offset+50>=count))break;
 }
 let created=0;
 for(const message of emails){
   if(existing.has(message.name))continue;
   const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(template(message)),signal:AbortSignal.timeout(6000)});
   if(!res.ok){
    const reason=(await res.json().catch(()=>null))?.code;
    throw Error('Template creation returned '+res.status+' '+(/^[a-z_]{1,40}$/.test(reason)?reason:''));
   }
   created++;
 }
 return {created,existing:emails.length-created};
}
