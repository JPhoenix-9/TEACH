'use client';
import {allowancePercent,monthlyAllowance} from '../../lib/activity-allowance.mjs';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../../lib/supabase-browser';
import LearningProfiles from '../../account/LearningProfiles';
import {profileComplete,safeUrl,buildActivityRequest} from './model.mjs';
import {activityArchivePath,activityPlannerNote,briefActivityOverview,hasActivePlanner} from '../../lib/activity-planner.mjs';
import s from './activity.module.css';
const initial={children:[],adults:1,guests:[],topic:'',duration:'Quick',budget:0,unavailableMaterials:[],materials:[],otherMaterials:'',buy:false,direction:''};
export default function ActivityGenerator(){
 const [auth,setAuth]=useState('loading'),[owner,setOwner]=useState(null),[kids,setKids]=useState([]),[profiles,setProfiles]=useState({}),[screen,setScreen]=useState('home'),[planning,setPlanning]=useState('activity'),[input,setInput]=useState(initial),[budgetMode,setBudgetMode]=useState('existing'),[materials,setMaterials]=useState(null),[ideas,setIdeas]=useState([]),[seen,setSeen]=useState([]),[selected,setSelected]=useState(null),[plan,setPlan]=useState(null),[saved,setSaved]=useState([]),[busy,setBusy]=useState(''),[message,setMessage]=useState(''),[tripOpen,setTripOpen]=useState(false),[trips,setTrips]=useState(null),[tripMessage,setTripMessage]=useState(''),[trip,setTrip]=useState({location:'',radius:50,start:'',end:'',budget:0}),[note,setNote]=useState(null),[saveId,setSaveId]=useState(null),[substitution,setSubstitution]=useState(null),[plannerAccess,setPlannerAccess]=useState('checking'),[archiveRequest,setArchiveRequest]=useState(null);
 const [balance,setBalance]=useState(null);
 useEffect(()=>{
  let current=true;
  setBalance(null);
  if(auth==='ready')getSupabase().rpc('activity_balance').then(({data})=>{if(current)setBalance(data);});
  return ()=>{current=false;};
 },[auth,owner]);
 const requestId=useRef(null),mounted=useRef(true),lock=useRef(false),heading=useRef(null),openedArchive=useRef(null);
 async function load(){try{const sb=getSupabase(),{data:a,error}=await sb.auth.getUser();if(error||!a.user){setAuth('signedOut');return;}setOwner(a.user.id);const {data:access,error:ae}=await sb.rpc('has_activity_access');if(ae)throw ae;if(!access){setAuth('locked');return;}const [c,p]=await Promise.all([sb.from('family_children').select('id,name,age_years,grade_level').eq('user_id',a.user.id).is('archived_at',null).order('created_at'),sb.from('child_learning_profiles').select('child_id,details').eq('user_id',a.user.id)]);if(c.error||p.error)throw c.error||p.error;setKids(c.data);setProfiles(Object.fromEntries(p.data.map(p=>[p.child_id,p.details])));setAuth('ready');refreshPlannerAccess(a.user.id);}catch{setAuth('error');}}
 async function refreshPlannerAccess(userId=owner){
  setPlannerAccess('checking');
  try{
   const sb=getSupabase(),{data,error}=await sb.from('planner_subscriptions').select('starts_at,ends_at,revoked_at').eq('user_id',userId).maybeSingle();
   if(error)throw error;
   const auth=await sb.auth.getUser();if(!mounted.current||auth.data.user?.id!==userId)return false;
   const active=hasActivePlanner(data);setPlannerAccess(active?'active':'inactive');return active;
  }catch{if(mounted.current)setPlannerAccess('error');return false;}
 }
 function openSavedPlan(row){
  setNote(null);setPlan(row.plan.content);setSelected(row.plan.idea);setIdeas(row.plan.ideas?.length?row.plan.ideas:[row.plan.idea].filter(Boolean));setInput(row.plan.request);setBudgetMode(row.plan.request.budget>0?'custom':'existing');setTrip(row.plan.trip);setSaveId(row.id);setSubstitution(null);setScreen('plan');
 }
 useEffect(()=>{
  const id=new URLSearchParams(window.location.search).get('plan');
  if(id){try{activityArchivePath(id);setArchiveRequest(id);}catch{setMessage('This saved activity link is invalid. Open Saved Plans to find your activity.');}}
 },[]);
 useEffect(()=>{
  if(auth!=='ready'||!archiveRequest||openedArchive.current===`${owner}:${archiveRequest}`)return;
  openedArchive.current=`${owner}:${archiveRequest}`;let active=true;setBusy('saved');
  getSupabase().from('activity_plans').select('id,title,kind,plan,created_at').eq('user_id',owner).eq('id',archiveRequest).maybeSingle().then(({data,error})=>{
   if(!active)return;
   if(error||!data)setMessage('We couldn’t open this saved activity. It may belong to another account. Open Saved Plans to find your activities.');
   else openSavedPlan(data);
  }).catch(()=>{if(active)setMessage('We couldn’t open this saved activity. Please try again from Saved Plans.');}).finally(()=>{if(active)setBusy('');});
  return()=>{active=false;};
 },[auth,owner,archiveRequest]);
 useEffect(()=>{mounted.current=true;load();const {data:l}=getSupabase().auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT'){setPlannerAccess('checking');openedArchive.current=null;setOwner(null);setKids([]);setProfiles({});setIdeas([]);setPlan(null);setSaved([]);setInput(initial);setPlanning('activity');setBudgetMode('existing');setTrip({location:'',radius:50,start:'',end:'',budget:0});setTrips(null);setNote(null);setAuth('signedOut');}});return()=>{mounted.current=false;l.subscription.unsubscribe();};},[]);
 useEffect(()=>{if(screen!=='home'){heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:'start'});}},[screen,plan?.title]);
 const change=(key,value)=>{setInput(old=>({...old,[key]:value}));setMessage('');};
 async function generate(action,overrides={}){if(lock.current)return null;lock.current=true;setBusy(action);setMessage('');try{const {data}=await getSupabase().auth.getSession();if(!data.session)throw new Error('Please log in again.');const response=await fetch('/api/activity',{method:'POST',headers:{...(balance?{'x-activity-quote':String(balance.costs[action])}:{}),'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify(buildActivityRequest(input,action,{previous:seen,trip,...overrides}))});const result=await response.json();if(!response.ok)throw new Error(result.error||'Please try again.');const current=await getSupabase().auth.getUser();if(!mounted.current||current.data.user?.id!==owner)return null;if(result.creditBalance)setBalance(result.creditBalance);return result;}catch(e){if(mounted.current){if(action==='trips'){setTripMessage(e.message);setMessage('');}else setMessage(e.message);}return null;}finally{lock.current=false;if(mounted.current)setBusy('');}}
 async function prepare(e){e.preventDefault();if(input.children.some(id=>!profileComplete(profiles[id]))){setMessage('Complete the learning profile for each selected child.');setScreen('profiles');return;}if(planning==='trip'){setTripOpen(true);setTrips(null);setTripMessage('');setScreen('trips');return;}await getIdeas();}
 async function getIdeas(){const r=await generate('ideas');if(r){setSubstitution(null);setIdeas(r.ideas.map(i=>({...i,kind:'activity'})));setSeen(old=>[...old,...r.ideas.map(i=>i.title)].slice(-60));setScreen('results');}}
 async function openPlan(idea){const r=await generate('plan',{idea});if(r){setSubstitution(null);setNote(null);setSelected(idea);setPlan(r.plan);setSaveId(null);setScreen('plan');}}
 async function savePlan(){
  if(saveId)return saveId;
  if(lock.current)return null;
  lock.current=true;
  setBusy('save');
  setMessage('');
  try{
   const {data,error,status}=await getSupabase().from('activity_plans').insert({
    user_id:owner,title:plan.title,kind:selected?.kind||'activity',
    plan:{content:plan,idea:selected,ideas,request:input,trip},
   }).select('id').single();
   if(error){
    // Database messages and details can contain values from the rejected row.
    const code=/^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(error.code)?error.code:'unknown';
    console.error('activity_plan_save_failed',{code,status});
    setMessage('We couldn’t save your plan. Please try again.');
    return null;
   }
   setSaveId(data.id);
   setMessage('Plan saved.');
   return data.id;
  }catch{
   console.error('activity_plan_save_failed',{code:'unexpected'});
   setMessage('We couldn’t save your plan. Please try again.');
   return null;
  }finally{
   lock.current=false;
   setBusy('');
  }
 }
 async function showSaved(){setBusy('saved');setMessage('');const {data,error}=await getSupabase().from('activity_plans').select('id,title,kind,plan,created_at').eq('user_id',owner).order('created_at',{ascending:false}).limit(200);setBusy('');if(error){setMessage('We couldn’t open your saved plans.');return;}setSaved(data);setScreen('saved');}
 async function searchTrips(e){e.preventDefault();if(lock.current)return;setTrips(null);setTripMessage('');const r=await generate('trips');if(r){setTrips(r.trips);setTripMessage(r.message);}}
 async function findSubstitutions(e){
  e.preventDefault();
  const missing=[...new Set([...(input.unavailableMaterials||[]),...substitution.items,...(substitution.other.trim()?[substitution.other.trim()]:[])])];
  if(missing.length>40){setMessage('Please keep the missing-supplies list to 40 items or fewer.');return;}
  const isPlan=substitution.target==='plan',isTrip=substitution.target.startsWith('trip-');
  const index=Number(substitution.target.split('-')[1]);
  const idea=isPlan?selected:isTrip?trips[index]:ideas[index];
  const result=await generate(isPlan?'revise':'substitute',{idea,...(isPlan?{plan,direction:'Find practical substitutions for the unavailable supplies and update every affected step.'}:{}),unavailableMaterials:missing});
  if(!result)return;
  change('unavailableMaterials',missing);
  if(isPlan){setPlan(result.plan);setSaveId(null);setNote(null);}
  else if(isTrip)setTrips(old=>old.map((item,i)=>i===index?{...item,...result.idea}:item));
  else setIdeas(old=>old.map((item,i)=>i===index?{...item,...result.idea}:item));
  setSubstitution(null);setMessage('Supplies updated with alternatives. Review the revised list before you begin.');
 }
 function substitutionOptions(target,supplies){
  return <div className={s.substitutions}><button type="button" disabled={!!busy} onClick={()=>setSubstitution({target,items:[],other:''})}>Missing supplies? Find alternatives</button>
   {substitution?.target===target&&<form onSubmit={findSubstitutions}><fieldset disabled={!!busy}><legend>What don’t you have?</legend>{supplies.map((supply,i)=><label className={s.check} key={i}><input type="checkbox" checked={substitution.items.includes(supply)} onChange={()=>setSubstitution(old=>({...old,items:toggle(old.items,supply)}))}/>{supply}</label>)}<label>Anything else to replace? (optional)<input maxLength={200} value={substitution.other} onChange={e=>setSubstitution({...substitution,other:e.target.value})}/></label><button type="submit" disabled={!!busy||(!substitution.items.length&&!substitution.other.trim())}>{busy?'Finding alternatives…':'Find substitutes'}</button><button type="button" onClick={()=>setSubstitution(null)}>Cancel</button></fieldset></form>}
  </div>;
 }
 async function openNote(){
  if(lock.current||!await refreshPlannerAccess())return;
  const archiveId=await savePlan();if(!archiveId)return;
  requestId.current=crypto.randomUUID();setNote({date:'',family:true,children:[],title:plan.title,overview:briefActivityOverview(plan.summary),archiveId,added:false});setMessage('');
 }
 async function addNote(e){
  e.preventDefault();if(lock.current||note.added)return;lock.current=true;setBusy('note');setMessage('');
  try{
   const text=activityPlannerNote({title:note.title,overview:note.overview,archiveId:note.archiveId});
   const {error}=await getSupabase().rpc('append_activity_note',{p_day:note.date,p_note:text,p_child_ids:note.children,p_family:note.family,p_request_id:requestId.current});
   if(error)throw error;
   setNote(old=>({...old,added:true}));setMessage('Added to your Planner with a link to the saved activity. Existing notes were kept.');
  }catch(error){setMessage(error.message||'We couldn’t add this activity to your Planner. Your saved plan is still available.');}
  finally{setBusy('');lock.current=false;}
 }
 const toggle=(list,id)=>list.includes(id)?list.filter(i=>i!==id):[...list,id];
 const buttons=<div className={s.homeActions}><button disabled={!!busy} onClick={()=>{setPlanning('activity');setScreen('request');setMessage('');}}>Plan an Activity</button><button disabled={!!busy} onClick={()=>{setPlanning('trip');setScreen('request');setMessage('');}}>Plan a Field Trip</button><button disabled={!!busy} onClick={showSaved}>Saved Plans</button><button disabled={!!busy} onClick={()=>{setScreen('profiles');setMessage('');}}>Update Family Profile</button></div>;
 return <main className={s.page}>
 <nav className={s.top} aria-label="Activity navigation"><a className={s.siteReturn} href="/">← Back to TEACH</a><a className={s.workspaceLink} href="/my-desk">My Desk</a><a className={s.workspaceLink} href="/account">My Account</a>{auth==='ready'&&screen!=='home'&&<button className={s.homeReturn} disabled={!!busy} onClick={()=>{setScreen('home');setMessage('');}}>Generator Home</button>}</nav>
 <div className={s.brand}><span>TEACH</span><small>ACTIVITY GENERATOR</small></div>
 {auth==='ready'&&balance&&<aside style={{background:'#fffaf0',color:'#372e25',padding:16,maxWidth:760,margin:'10px auto'}} aria-label="Activity usage">
  <strong>{allowancePercent(balance.included)} of your monthly allowance left</strong>
  <progress aria-label="Monthly allowance remaining" style={{display:'block',width:'100%',accentColor:'#245642',marginBlock:8}} max={monthlyAllowance} value={balance.included}/>
  {balance.extra>0&&<p>Expansion packs give you another {allowancePercent(balance.extra)} of a full month to use. Unused extras roll over.</p>}
  {balance.included+balance.extra<=monthlyAllowance/10&&<p role="status">{balance.included+balance.extra===0?'You’ve used all your available allowance.':'You’re running low.'} Your monthly allowance resets on the first of the month.</p>}
  <a href="/generators#activity-expansion">Add an extra 25% of your monthly allowance for $1.49</a>
 </aside>}
 <section className={`${s.panel} ${screen!=='home'&&auth==='ready'?(['request','materials','profiles'].includes(screen)?s.requestPanel:s.wide):''}`} aria-busy={!!busy}>
 <h1 className={screen==='home'||auth!=='ready'?s.welcomeHeading:undefined} ref={heading} tabIndex={-1}>{screen==='home'||auth!=='ready'?'What will you discover together today?':({request:planning==='trip'?'Plan a field trip':'Plan an activity',trips:'Plan a field trip',materials:'What do you have available?',results:'Your next possibilities',plan:'Activity Instructions',saved:'Saved plans',profiles:'Your family profile'})[screen]}</h1>
 {auth==='loading'&&<p role="status">Opening your family’s workspace…</p>}
 {auth==='signedOut'&&<><p>Log in to open your purchased Activity Generator.</p><a className={s.linkButton} href={`/login?next=${encodeURIComponent(archiveRequest?activityArchivePath(archiveRequest):'/generators/activity')}`}>Log in</a></>}
 {auth==='locked'&&<><p>This workspace opens with an Activity Generator purchase. Your basic family profile stays as it is until you purchase a tool that needs additional information.</p><a href="/generators">Back to Generators</a></>}
 {auth==='error'&&<><p>We couldn’t open your workspace.</p><button onClick={load}>Try again</button></>}
 {auth==='ready'&&<>
 {screen==='home'&&<><p>Find possibilities for learning, creating, and exploring—together.</p>{buttons}</>}
 {screen==='profiles'&&<><p><a href="/account#learning-profiles">Open your family account to add children or update names, ages and grades.</a></p><LearningProfiles onSaved={load}/><button onClick={()=>setScreen('request')}>Continue to activities</button></>}
 {screen==='request'&&<form onSubmit={prepare}><fieldset disabled={!!busy}><fieldset disabled={!!busy}><legend>Who’s joining in?</legend>{kids.length?kids.map(k=><label className={s.check} key={k.id}><input type="checkbox" checked={input.children.includes(k.id)} onChange={()=>change('children',toggle(input.children,k.id))}/>{k.name} · {k.age_years} {k.grade_level&&`· ${k.grade_level}`}{!profileComplete(profiles[k.id])&&' · Learning profile needed'}</label>):<p>Add your children in <a href="/account">your family profile</a> first.</p>}<label>Adults joining<input type="number" min="0" max="50" required value={input.adults} onChange={e=>change('adults',Number(e.target.value))}/></label><p>Guest children</p>{input.guests.map((g,i)=><div key={i} className={s.guest}><label>Age<input type="number" required min="0" max="120" value={g.age} onChange={e=>change('guests',input.guests.map((x,n)=>n===i?{...x,age:e.target.value===''?'':Number(e.target.value)}:x))}/></label><label>Special considerations (optional)<input maxLength={1000} value={g.considerations} onChange={e=>change('guests',input.guests.map((x,n)=>n===i?{...x,considerations:e.target.value}:x))}/></label><button type="button" onClick={()=>change('guests',input.guests.filter((_,n)=>n!==i))}>Remove guest</button></div>)}<button type="button" onClick={()=>change('guests',[...input.guests,{age:'',considerations:''}])}>Add a guest child</button></fieldset>
 <label>What are you studying?<textarea required maxLength={1000} placeholder="An era, a person, a concept—anything…" value={input.topic} onChange={e=>change('topic',e.target.value)}/></label>
 <fieldset disabled={!!busy}><legend>How long should the adventure be?</legend><div className={s.choices}>{['Quick','Half Day','All Day','A Week'].map(t=><label key={t}><input type="radio" name="duration" checked={input.duration===t} onChange={()=>change('duration',t)}/>{t}</label>)}</div><small>Quick is under an hour. Focused sessions never exceed two hours.</small></fieldset>
 {planning==='activity'&&<> <fieldset disabled={!!busy}><legend>Project budget for everyone</legend><label className={s.check}><input type="radio" name="activity-budget" checked={budgetMode==='existing'} onChange={()=>{setBudgetMode('existing');change('budget',0);change('buy',false);}}/>$0—use what we have</label><label className={s.check}><input type="radio" name="activity-budget" checked={budgetMode==='custom'} onChange={()=>setBudgetMode('custom')}/>Set a budget</label>{budgetMode==='custom'&&<label>Total project budget for everyone ($)<input type="number" required min="0" max="100000" step="0.01" value={input.budget} onChange={e=>change('budget',e.target.value===''?'':Number(e.target.value))}/></label>}<p role="status">{budgetMode==='existing'?'$0 budget selected. We’ll use supplies you already have.':'This amount covers everyone taking part.'}</p>{budgetMode==='custom'&&input.budget>0&&<label className={s.check}><input type="checkbox" checked={input.buy} onChange={e=>change('buy',e.target.checked)}/>I’m willing to buy additional supplies within this budget.</label>}</fieldset><p>We’ll suggest three ideas using ordinary household supplies. Each idea lists what you need, and you can find alternatives for missing supplies.</p></>}{planning==='trip'&&<p>Next, choose your starting location, travel radius, dates, and trip budget. No activity ideas need to be generated first.</p>}<button type="submit" disabled={!!busy||!input.children.length}>{planning==='trip'?'Next: Field trip details →':busy==='ideas'?'Finding activity ideas…':'Discover activities →'}</button></fieldset></form>}
 {screen==='materials'&&<><p>Check the supplies you have. Unchecked items will be treated as unavailable.</p><div className={s.materials}>{materials?.map(m=><label className={s.check} key={m}><input type="checkbox" checked={input.materials.includes(m)} onChange={()=>change('materials',toggle(input.materials,m))}/>{m}</label>)}</div><label>Other supplies available<textarea maxLength={1000} value={input.otherMaterials} onChange={e=>change('otherMaterials',e.target.value)}/></label>{input.budget>0&&<label className={s.check}><input type="checkbox" checked={input.buy} onChange={e=>change('buy',e.target.checked)}/>I’m willing to buy additional supplies within my budget.</label>}<div className={s.actions}><button disabled={!!busy} onClick={()=>setScreen('request')}>Back to request</button><button disabled={!!busy} onClick={getIdeas}>{busy==='ideas'?'Finding possibilities…':'Discover Activities →'}</button></div></>}
 {screen==='results'&&<><p>{input.topic} · {input.duration} · ${input.budget} total budget</p><div className={s.cards}>{ideas.map((idea,i)=><article key={`${idea.title}-${i}`}><span className={s.eyebrow}>Possibility {i+1}</span><h2>{idea.title}</h2><p>{idea.summary}</p><h3>Supplies</h3><ul>{idea.supplies.map((item,j)=><li key={j}>{item}</li>)}</ul>{substitutionOptions(`idea-${i}`,idea.supplies)}<button disabled={!!busy} onClick={()=>openPlan(idea)}>Show Me the Plan</button></article>)}</div></>}
 {screen==='results'&&<section className={s.more}><label>Any direction for the next three? (optional)<input maxLength={1000} placeholder="Less messy, more active…" value={input.direction} onChange={e=>change('direction',e.target.value)}/></label><button disabled={!!busy} onClick={getIdeas}>{busy==='ideas'?'Finding three more…':'Give Me Three More'}</button><button aria-expanded={tripOpen} disabled={!!busy} onClick={()=>setTripOpen(v=>!v)}>{tripOpen?'Hide field trip opportunities':'Check for field trip opportunities'}</button></section>}
 {(screen==='trips'||tripOpen&&screen==='results')&&<section className={s.trips}><h2>Field trip opportunities</h2><p>{input.topic} · {input.duration}</p><p>Only worthwhile matches. You can change the radius and search again here.</p>{screen==='trips'&&<button type="button" disabled={!!busy} onClick={()=>setScreen('request')}>Edit participants and topic</button>}<form onSubmit={searchTrips}><label>Starting town, state or ZIP code<input required maxLength={200} value={trip.location} onChange={e=>setTrip({...trip,location:e.target.value})}/></label><label>Radius in miles<input type="number" required min="1" max="24901" value={trip.radius} onChange={e=>setTrip({...trip,radius:Number(e.target.value)})}/></label><div className={s.row}><label>From<input type="date" required value={trip.start} onChange={e=>setTrip({...trip,start:e.target.value,end:trip.end||e.target.value})}/></label><label>Through<input type="date" required min={trip.start} value={trip.end} onChange={e=>setTrip({...trip,end:e.target.value})}/></label><label>Total trip budget ($)<input type="number" min="0" max="100000" step="0.01" required value={trip.budget} onChange={e=>setTrip({...trip,budget:Number(e.target.value)})}/></label></div><button disabled={!!busy} type="submit">{busy==='trips'?'Checking destinations…':'Search this area'}</button></form><p role="status">{tripMessage}</p>{trips?.map((t,i)=><article key={`${t.title}-${i}`}><h3>{t.title}</h3><p>{t.summary}</p><h4>Supplies</h4><ul>{t.supplies.map((item,j)=><li key={j}>{item}</li>)}</ul>{substitutionOptions(`trip-${i}`,t.supplies)}<p>{t.evidence}</p><p>Approximately {t.distanceMiles} miles · Estimated group cost: ${t.estimatedCost}</p>{safeUrl(t.url)&&<a href={safeUrl(t.url)} target="_blank" rel="noopener noreferrer">Destination website ↗</a>}<button disabled={!!busy} onClick={()=>openPlan(t)}>Show Me the Plan</button></article>)}</section>}
 {screen==='trips'&&<section className={s.more}><p>You can also explore activity ideas for this topic.</p><button disabled={!!busy} onClick={getIdeas}>Find activity ideas too</button></section>}
 {screen==='plan'&&plan&&<article className={s.fullPlan}><h2 className={s.planTitle}>{plan.title}</h2><p>{plan.summary}</p><p><strong>{plan.duration}</strong> · Estimated total: ${plan.estimatedCost}</p><section><h2>Supplies</h2><ul>{plan.supplies.map((v,i)=><li key={i}>{v}</li>)}</ul></section><section><h2>Preparation</h2><ul>{plan.preparation.map((v,i)=><li key={i}>{v}</li>)}</ul></section>{plan.sessions.map((session,i)=><section key={i}><h2>{session.title} · {session.minutes} minutes</h2><ol>{session.steps.map((step,j)=><li key={j}>{step}</li>)}</ol></section>)}<h2>Roles for your children</h2>{plan.adaptations.map((a,i)=><p key={i}><strong>{a.child.replace(/Child (\d+)/g,(_,n)=>kids.find(k=>k.id===input.children[Number(n)-1])?.name||`Child ${n}`)}:</strong> {a.role}</p>)}<h2>Talk about it together</h2><ul>{plan.discussion.map((q,i)=><li key={i}>{q}</li>)}</ul><h2>Practical considerations</h2><ul>{plan.safety.map((v,i)=><li key={i}>{v}</li>)}</ul><div className={s.actions}><button disabled={!!busy||!!saveId} onClick={savePlan}>{saveId?'Plan saved':'Save Plan'}</button><button onClick={()=>window.print()}>Print</button>{plannerAccess==='active'?<button disabled={!!busy} onClick={openNote}>Add to Planner</button>:plannerAccess==='inactive'?<a className={s.linkButton} href="/planner#planner-purchase" target="_blank" rel="noopener noreferrer">Get the TEACH Planner — $5.99/year</a>:plannerAccess==='error'?<span role="status">We couldn’t check Planner access. <button disabled={!!busy} onClick={()=>refreshPlannerAccess()}>Check again</button></span>:<span role="status">Checking Planner access…</span>}<button disabled={!!busy} onClick={()=>setScreen(selected?.kind==='trip'&&planning==='trip'?'trips':'results')}>{selected?.kind==='trip'&&planning==='trip'?'Back to field trips':'Back to ideas'}</button></div></article>}
 {screen==='saved'&&<><p>Your most recent saved plans.</p>{!saved.length&&<p>No saved plans yet.</p>}{saved.map(row=><article key={row.id}><h2>{row.title}</h2><p>{row.kind==='trip'?'Field trip':'Activity'} · {new Date(row.created_at).toLocaleDateString()}</p><button onClick={()=>openSavedPlan(row)}>Open plan</button></article>)}</>}
 {note&&screen==='plan'&&<section className={s.note} aria-label="Add to Planner"><h2>Add to Planner</h2><form onSubmit={addNote}><label>Planner date<input type="date" required disabled={note.added} value={note.date} onChange={e=>setNote({...note,date:e.target.value})}/></label><details><summary>Choose family or children ({(note.family?1:0)+note.children.length} selected)</summary><label className={s.check}><input type="checkbox" disabled={note.added} checked={note.family} onChange={e=>setNote({...note,family:e.target.checked})}/>Whole Family</label>{kids.map(k=><label className={s.check} key={k.id}><input type="checkbox" disabled={note.added} checked={note.children.includes(k.id)} onChange={()=>setNote({...note,children:toggle(note.children,k.id)})}/>{k.name}</label>)}</details><p><strong>{note.title}</strong></p><label>Very brief overview<input required maxLength={140} disabled={note.added} value={note.overview} onChange={e=>setNote({...note,overview:e.target.value})}/></label><p>The full instructions and materials stay in <a href={activityArchivePath(note.archiveId)} target="_blank" rel="noopener noreferrer">your saved activity</a>. A link is included automatically.</p><button disabled={!!busy||note.added||(!note.family&&!note.children.length)} type="submit">{note.added?'Added to Planner':'Add to Planner'}</button><button type="button" onClick={()=>setNote(null)}>Close notes</button></form></section>}
 </>}
 {busy&&<p className={s.status} role="status">{busy==='trips'?'Searching and checking destination information…':'Working on your request…'}</p>}
 {message&&<p className={s.status} role="status">{message}</p>}
 </section></main>;
}
