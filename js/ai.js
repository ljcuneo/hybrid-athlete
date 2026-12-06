'use strict';
/* =========================================================================
   Hybrid Athlete · AI features (optional layer; everything else works without it)
   The app sends one request to the "ai" Edge Function (your Supabase project), which asks Claude.
   What's sent: the active profile's Training Profile, the program (or the one day), the relevant
   library exercises and a compact performance summary — nothing else.
   Every answer is validated again here and shown as proposals: nothing changes until you accept,
   and applying creates a new program version (undoable).
   Only shown when you're signed in and online.
   ========================================================================= */
EDIT_IN.add('ai');EDIT_IN.add('aifile');
const AI_MSG={unavailable:'AI needs you to be signed in (Account & sync) and online.',signed_out:'Your sign-in expired — sign in again under Account & sync.',
 timeout:'The AI took too long. Nothing was changed — try again, maybe with a narrower request.',network:'Couldn\'t reach the AI (offline?). Nothing was changed.',
 rate_limited:'You\'ve reached the AI limit (15 an hour, 40 a day). Nothing was changed — try again later.',bad_output:'The AI\'s answer didn\'t fit, so it was discarded. Nothing was changed — try again.',
 refused:'The AI declined that request. Nothing was changed.',too_long:'The answer was too long. Nothing was changed — try a narrower request.',busy:'The AI is busy right now — try again in a minute.',
 not_configured:'AI isn\'t switched on for this project yet.',too_large:'That\'s too much text to send in one go — split it up.',upstream:'The AI service had a problem. Nothing was changed — try again.'};
const aiAvailable=()=>typeof Sync!=='undefined'&&Sync.configured()&&!!Sync.sb&&!!Sync.user&&navigator.onLine;
const AI_ICON='✨';
class AIError extends Error{constructor(code){super(AI_MSG[code]||'Something went wrong. Nothing was changed.');this.code=code}}
async function callAI(task,context){
 if(!aiAvailable())throw new AIError('unavailable');
 const{data}=await Sync.sb.auth.getSession(),token=data&&data.session&&data.session.access_token;if(!token)throw new AIError('signed_out');
 const c=sbConf(),ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),150000);let r;
 try{r=await fetch(c.url+'/functions/v1/ai',{method:'POST',headers:{'content-type':'application/json',apikey:c.key,authorization:'Bearer '+token},body:JSON.stringify({task,context}),signal:ctrl.signal})}
 catch(e){throw new AIError(e&&e.name==='AbortError'?'timeout':'network')}finally{clearTimeout(tm)}
 let j=null;try{j=await r.json()}catch(e){}
 if(!r.ok||!j||!j.ok)throw new AIError((j&&j.error)||(r.status===401?'signed_out':'upstream'));
 return j.result}

/* ---------- context (only what the task needs) ---------- */
const exCompact=x=>({id:x.id,name:x.name,patterns:x.pat,primary:x.pm,secondary:x.sm,equipment:eqText(x),kind:x.kind,role:x.role,fatigue:x.fat,lower_back:x.lb,sports:x.sport,tags:x.tags});
function libSlice(prog,tp){const have=(tp&&tp.equipment&&tp.equipment.length)?tp.equipment:Object.keys(EQUIP),inProg=new Set();
 (prog.dayOrder||[]).forEach(id=>((prog.days[id]||{}).ex||[]).forEach(s=>inProg.add(canon(s.exId))));
 return libList().filter(x=>inProg.has(x.id)||eqOK(x,have)).map(exCompact)}
function progCompact(p){return{days:(p.dayOrder||[]).filter(id=>p.days[id]).map(id=>{const d=p.days[id];return{id,name:d.name,focus:d.focus||'',duration:d.dur||'',exercises:d.ex.map(s=>({id:canon(s.exId),name:exName(s.exId),sets:s.sets,reps:s.reps,rest:s.rest,role:s.role||EX(s.exId)?.role||'acc'}))}}),
 week:DAYS.map((d,i)=>({day:DAYS_LONG[i],plan:(p.week[i]||[]).map(it=>it.kind==='strength'?`strength:${it.ref}`:it.kind==='rot'?'EMOM rotation':it.kind+(it.ref?':'+it.ref:'')+(it.optional?' (optional)':''))})),
 emoms:(p.emomOrder||[]).filter(id=>p.emoms[id]).map(id=>({id,name:p.emoms[id].name,rounds:p.emoms[id].rounds,stations:p.emoms[id].st.map(s=>`${s.name}: ${s.target}`)})),
 rotation:((p.rotation||{}).order||[])}}
function tpCompact(tp){tp=tp||{};return{goals:tp.goals||'',sports:tp.sports||[],sport_notes:tp.sportNotes||'',experience:tp.experience||'',days_per_week:tp.daysPerWeek,session_minutes:tp.sessionMin,equipment:tp.equipment||[],priorities:tp.focus||[],
 rules:(tp.rules||[]).map(r=>({rule:r.label||RULE_TYPES[r.t]?.l||r.t,type:r.t,hard:ruleHard(r),exercises:(r.ids||[]).map(exName),tag:r.tag||undefined,pattern:r.pat||undefined,equipment:r.eq||undefined,sport:r.sport||undefined})),notes:tp.notes||'',schedule:tp.schedule||''}}
function perfSummary(prog,dayIds){const ids=new Set();(dayIds||prog.dayOrder||[]).forEach(id=>((prog.days[id]||{}).ex||[]).forEach(s=>ids.add(canon(s.exId))));
 const recent={};ids.forEach(id=>{const h=historyFor(id).slice(-3);if(h.length)recent[exName(id)]=h.map(x=>`${x.date}: ${x.sets.map(s=>fmtSet(EX(id)?.kind||'load',s)).join(', ')}`)});
 const weeks=[0,1,2,3].map(k=>weekScore(weekView(addDays(mondayOf(),-7*k)))),done=weeks.reduce((a,w)=>a+w.done,0),planned=weeks.reduce((a,w)=>a+w.planned,0);
 const mon=mondayOf(),wk=S.logs.filter(l=>l.date>=mon&&l.status!=='skipped'),mins=k=>wk.filter(l=>l.category===k).reduce((a,l)=>a+(num(l.duration)||0),0);
 return{recent_sessions:recent,completion_last_4_weeks:planned?`${done}/${planned} planned sessions`:'no plan data',this_week:{strength:wk.filter(l=>l.category==='strength').length,emom:wk.filter(l=>l.category==='emom').length,surf_minutes:mins('surf'),soccer_minutes:mins('soccer'),runs:wk.filter(l=>l.category==='run').length},today:DAYS_LONG[wdOf(localDate())]}}

/* ---------- validating AI changes against your program ---------- */
const clampSets=v=>{v=parseInt(v);return v>0?Math.min(10,v):null};
const cleanReps=v=>v==null?null:String(v).trim().slice(0,40)||null;
const cleanRest=v=>{v=parseInt(v);return v>0?Math.min(600,Math.max(15,v)):null};
// a new exercise suggested by the AI → library format (not saved until you accept)
function newExFrom(ne){if(!ne||!ne.name)return null;const ex=findEx(ne.name);if(ex)return{existing:ex.id};
 const ok=(a,v)=>(Array.isArray(a)?a:[]).filter(x=>v[x]);
 return{id:'x_'+(norm(ne.name).slice(0,24)||'ex')+'_'+uid().slice(-4),name:String(ne.name).slice(0,60),aliases:[],pm:ok(ne.primary_muscles,MUSCLES),sm:ok(ne.secondary_muscles,MUSCLES),pat:ok(ne.patterns,PATTERNS),
  eq:[(ok(ne.equipment_any_of,EQUIP).join('|'))||'bodyweight',...ok(ne.also_needs,EQUIP)],kind:['load','bw','carry','hold'].includes(ne.kind)?ne.kind:'load',role:ne.role==='main'?'main':'acc',rest:null,
  cue:String(ne.cue||'').slice(0,240),fat:['low','med','high'].includes(ne.fatigue)?ne.fatigue:'med',lb:[0,1,2].includes(+ne.lower_back)?+ne.lower_back:0,sport:ok(ne.sports,SPORTS),tags:ok(ne.tags,TAGS),source:'ai'}}
function resolveDay(prog,d){if(prog.days[d])return d;const k=norm(d);return(prog.dayOrder||[]).find(id=>norm(prog.days[id].name)===k||norm(id)===k)||null}
function resolveEx(id,newEx,pending){if(id){const x=EX(id)||findEx(id);if(x)return{id:x.id}}if(newEx){const n=newExFrom(newEx);if(n&&n.existing)return{id:n.existing};if(n){pending.set(n.id,n);return{id:n.id,isNew:true}}}return null}
const exObj=(id,pending)=>EX(id)||pending.get(id)||null;
// AI change → checked proposal item, or a reason it was skipped
function checkChange(c,prog,pending){if(!c||typeof c!=='object')return{skip:'An empty suggestion'};
 const day=resolveDay(prog,String(c.day||''));if(!day)return{skip:`A change for a day that isn't in your program (“${c.day}”)`};
 const d=prog.days[day],dn=d.name,inDay=id=>d.ex.some(s=>canon(s.exId)===id),why={rationale:String(c.rationale||'').slice(0,600),tradeoff:String(c.tradeoff||'').slice(0,400)};
 const tgt=c.target?(EX(c.target)||findEx(c.target)):null,sets=clampSets(c.sets),reps=cleanReps(c.reps),rest=cleanRest(c.rest);
 const ctx=dayCtx(prog,day,d.ex),warn=x=>x?violations(x,ctx).map(v=>`${v.hard?'Breaks':'Against'} your rule “${v.label}”`):[];
 const anchor=id=>anchorNotes(id,ctx).map(a=>`Touches an anchor: ${a}`);
 switch(c.type){
  case'add':{const e=resolveEx(c.exercise,c.new_exercise,pending);if(!e)return{skip:`An exercise that isn't in the library (“${c.exercise||c.new_exercise?.name||'?'}”)`};if(inDay(e.id))return{skip:`${exObj(e.id,pending).name} is already in ${dn}`};
   const x=exObj(e.id,pending);return{c:{type:'add',day,exercise:e.id,isNew:!!e.isNew,sets:sets||3,reps:reps||defReps(x),rest},where:dn,before:'—',after:`${x.name} · ${sets||3} × ${reps||defReps(x)}${e.isNew?' (new to your library)':''}`,warn:warn(x),...why}}
  case'remove':{if(!tgt||!inDay(tgt.id))return{skip:`Removing something that isn't in ${dn}`};return{c:{type:'remove',day,target:tgt.id},where:dn,before:tgt.name,after:'removed',warn:anchor(tgt.id),...why}}
  case'swap':{if(!tgt||!inDay(tgt.id))return{skip:`Swapping something that isn't in ${dn} (“${c.target}”)`};const e=resolveEx(c.exercise,c.new_exercise,pending);if(!e)return{skip:`Swapping in an exercise that isn't in the library (“${c.exercise||'?'}”)`};
   if(e.id===tgt.id)return{skip:'A swap to the same exercise'};const x=exObj(e.id,pending),s=d.ex.find(z=>canon(z.exId)===tgt.id);
   return{c:{type:'swap',day,target:tgt.id,exercise:e.id,isNew:!!e.isNew,sets,reps,rest},where:dn,before:`${tgt.name} · ${s.sets} × ${s.reps}`,after:`${x.name} · ${sets||s.sets} × ${reps||s.reps}${e.isNew?' (new to your library)':''}`,warn:[...warn(x),...anchor(tgt.id)],...why}}
  case'edit':{if(!tgt||!inDay(tgt.id))return{skip:`Editing something that isn't in ${dn}`};if(!sets&&!reps&&!rest)return{skip:'An edit with nothing to change'};const s=d.ex.find(z=>canon(z.exId)===tgt.id);
   return{c:{type:'edit',day,target:tgt.id,sets,reps,rest},where:dn,before:`${tgt.name} · ${s.sets} × ${s.reps}${s.rest?` · rest ${s.rest}s`:''}`,after:`${tgt.name} · ${sets||s.sets} × ${reps||s.reps}${(rest||s.rest)?` · rest ${rest||s.rest}s`:''}`,warn:[],...why}}
  case'edit_day':{const name=c.day_name?String(c.day_name).slice(0,60):null,focus=c.day_focus?String(c.day_focus).slice(0,80):null;if(!name&&!focus)return{skip:'A day edit with nothing to change'};
   return{c:{type:'edit_day',day,name,focus},where:dn,before:[d.name,d.focus].filter(Boolean).join(' · '),after:[name||d.name,focus||d.focus].filter(Boolean).join(' · '),warn:[],...why}}}
 return{skip:`An unknown kind of change (“${c.type}”)`}}
function applyChange(p,c){const d=p.days[c.day];if(!d)return false;const i=d.ex.findIndex(s=>canon(s.exId)===c.target);
 switch(c.type){
  case'add':if(d.ex.some(s=>canon(s.exId)===c.exercise))return false;d.ex.push({exId:c.exercise,sets:c.sets,reps:c.reps,rest:c.rest||null,cue:'',notes:''});return true;
  case'remove':if(i<0)return false;d.ex.splice(i,1);return true;
  case'swap':{if(i<0)return false;const s=d.ex[i],o=EX(s.exId),n=EX(c.exercise),plan=carryPlan(s.exId,c.exercise),timed=k=>k==='hold'||k==='carry';
   const slot={...s,exId:c.exercise,cue:'',sets:c.sets||s.sets,reps:c.reps||(o&&n&&timed(o.kind)!==timed(n.kind)?defReps(n):s.reps),rest:c.rest||s.rest};delete slot.carry;if(plan.mode==='carry')slot.carry={from:plan.from,factor:plan.factor};d.ex[i]=slot;return true}
  case'edit':if(i<0)return false;Object.assign(d.ex[i],{...(c.sets?{sets:c.sets}:{}),...(c.reps?{reps:c.reps}:{}),...(c.rest?{rest:c.rest}:{})});return true;
  case'edit_day':if(c.name)d.name=c.name;if(c.focus)d.focus=c.focus;return true}
 return false}

/* ---------- proposal review (shared by every AI feature) ---------- */
function openProposal({title,summary,changes,mode='program',onboard=null}){const pending=new Map(),items=[],skipped=[],prog=mode==='onboard'?onboard.prog:P();
 if(mode==='onboard')onboard.days.forEach(d=>items.push(d));
 else(changes||[]).forEach(c=>{const r=checkChange(c,prog,pending);if(r.skip)skipped.push(r.skip);else items.push({...r,on:!r.warn.some(w=>w.startsWith('Breaks'))})});
 S.prop={title,summary:String(summary||'').slice(0,1200),items,skipped,pending,base:P().version,mode,onboard};S.vstack=S.vstack||[];edGo('prop')}
function viewProp(){const pr=S.prop,n=pr.items.filter(i=>i.on).length;
 return `${sessionHeader(pr.mode==='onboard'?'Your AI-built program':'AI proposal',pr.title)}
 ${pr.summary?`<section class="card"><p class="small" style="margin:0">${esc(pr.summary)}</p></section>`:''}
 <p class="muted small" style="margin-top:0">Nothing changes until you tap Apply. Untick anything you don't want.${pr.mode==='onboard'?'':' Applying saves a new program version, so you can undo it.'}</p>
 ${pr.items.length>1?`<div class="btn-row" style="margin-bottom:10px"><button class="btn sm ghost" data-a="propAll" data-v="1">Select all</button><button class="btn sm ghost" data-a="propAll" data-v="0">Select none</button></div>`:''}
 ${pr.items.map((it,k)=>`<section class="cand prop ${it.on?'':'off'}"><button class="check-row ${it.on?'on':''}" style="margin:0;background:none;border:0;padding:0;min-height:44px" data-a="propToggle" data-k="${k}" aria-pressed="${it.on}"><span class="tick">${it.on?CHECK:''}</span><span><span class="dt ${it.c?it.c.type==='edit_day'?'edit':it.c.type:'add'}">${esc(it.c?it.c.type.replace('_',' '):'new day')}</span> <b>${esc(it.where)}</b></span></button>
  ${it.c?`<div class="ba"><span class="muted">${esc(it.before)}</span><span class="arrow">→</span><b>${esc(it.after)}</b></div>`:`<ul class="mini" style="margin-top:6px">${it.exercises.map(e=>`<li><span>${esc(e.name)}${e.isNew?' <small class="muted">(new)</small>':''}</span><b>${e.sets} × ${esc(e.reps)}</b></li>`).join('')}</ul>`}
  ${it.warn&&it.warn.length?it.warn.map(w=>`<div class="warn ${w.startsWith('Breaks')?'bad':''}">⚠ ${esc(w)}</div>`).join(''):''}
  ${it.rationale?`<p class="small" style="margin:8px 0 2px">${esc(it.rationale)}</p>`:''}${it.tradeoff?`<p class="small muted" style="margin:2px 0 0">Trade-off: ${esc(it.tradeoff)}</p>`:''}</section>`).join('')||'<p class="muted small">No usable changes in this answer.</p>'}
 ${pr.skipped.length?`<details class="cue"><summary>${pr.skipped.length} suggestion${pr.skipped.length===1?' was':'s were'} left out</summary><ul class="diff">${pr.skipped.map(s=>`<li><span class="dt remove">skipped</span>${esc(s)}</li>`).join('')}</ul><p class="muted small">They referred to something that isn't in your program or library, so they were dropped rather than guessed at.</p></details>`:''}
 <button class="btn primary full big" data-a="propApply" ${n?'':'disabled'}>${pr.mode==='onboard'?`Create profile with ${n} day${n===1?'':'s'}`:`Apply ${n} change${n===1?'':'s'}`}</button><button class="btn ghost full" data-a="back">Cancel</button>`}
async function applyProposal(){const pr=S.prop,on=pr.items.filter(i=>i.on);if(!on.length)return;
 if(pr.mode==='onboard')return onbFromAI(pr,on);
 if(P().version!==pr.base&&!await ask('Your program changed','It was edited after the AI looked at it. Apply anyway? Changes that no longer fit are skipped.','Apply'))return;
 const used=new Set(on.map(i=>i.c.exercise).filter(Boolean)),fresh=[...pr.pending.values()].filter(x=>used.has(x.id));
 if(fresh.length&&!await saveCustom([...(S.meta.customExercises||[]),...fresh.map(x=>({...x,createdAt:Date.now()}))],'Couldn\'t add the new exercises — nothing was changed.'))return;
 const next=clone(P());let ok=0;on.forEach(i=>{if(applyChange(next,i.c))ok++});
 if(!ok){toast('Nothing could be applied — your program changed too much');return}
 if(await saveProgram(next,`AI: ${pr.title.slice(0,60)} (${ok} change${ok===1?'':'s'})`)){S.prop=null;S.aiAsk=null;S.aiRev=null;S.ed=null;S.vstack=[];toast(`Applied ${ok} change${ok===1?'':'s'} · program v${P().version} (undo in Version history)`);S.tab='lib';go(null)}}

/* ---------- (a) Ask AI ---------- */
const ASK_EX={day:['More back-focused','Dumbbells only today','Make it 30 minutes','Easier on my lower back'],program:['Lighter week — tournament on Sunday','More grip and core','I can only train 3 days this week','Add more single-leg work']};
function viewAiAsk(){const a=S.aiAsk;
 return `${sessionHeader(`${AI_ICON} Ask AI`,a.scope==='day'?DAY(a.day)?.name||'':'Your whole program')}
 <p class="muted small" style="margin-top:0">Describe what you want. The AI sees your Training Profile, ${a.scope==='day'?'this day':'your program'}, your library and recent sessions, and proposes changes with reasons. Nothing changes until you accept.</p>
 <textarea data-in="ai" data-f="q" placeholder="e.g. ${esc(ASK_EX[a.scope][0])}" aria-label="Your request" ${S.aiBusy?'disabled':''}>${esc(a.q||'')}</textarea>
 <div class="chips">${ASK_EX[a.scope].map(t=>`<button class="chip" data-a="aiChip" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
 ${aiBusyCard()}<button class="btn primary full big" data-a="aiAskGo" ${S.aiBusy?'disabled':''}>Ask</button>`}
const aiBusyCard=()=>S.aiBusy?`<section class="card ai-busy"><span class="spin"></span><div><b>Thinking…</b><div class="muted small">${esc(S.aiBusy)} Usually 20–60 seconds.</div></div></section>`:'';
async function aiRun(label,fn){if(S.aiBusy)return;S.aiBusy=label;render();try{return await fn()}catch(e){toast(e instanceof AIError?e.message:AI_MSG.upstream);console.warn('ai',e);return null}finally{S.aiBusy=null;if(S.view&&EDIT_VIEWS[S.view])render()}}
async function aiAskGo(){const a=S.aiAsk,q=String(a.q||'').trim();if(!q){toast('Type what you\'d like to change');return}
 const p=P(),ctx={request:q,scope:a.scope,focus_day:a.scope==='day'?a.day:null,profile:tpCompact(S.meta.training),program:progCompact(p),library:libSlice(p,S.meta.training),performance:perfSummary(p,a.scope==='day'?[a.day]:null)};
 const r=await aiRun('Working on your request.',()=>callAI('ask',ctx));if(!r)return;
 openProposal({title:q,summary:r.summary,changes:r.changes})}

/* ---------- (b) smarter swap ---------- */
function aiSwapSection(){if(!aiAvailable())return'';const ai=S.swap&&S.swap.ai;
 if(!ai)return `${aiBusyCard()}<button class="btn ai full" data-a="aiSwap" ${S.aiBusy?'disabled':''}>${AI_ICON} Ask AI to compare these</button>`;
 const sug=ai.suggestion;
 return `<div class="mhead" id="ai-take">${AI_ICON} AI's take</div>${ai.ranking.map((r,k)=>`<section class="cand"><b>${k+1}. ${esc(r.name)}</b><p class="small" style="margin:6px 0 2px">${esc(r.why)}</p><p class="small muted" style="margin:2px 0 0">Trade-off: ${esc(r.tradeoff)}</p><button class="btn primary sm full" data-a="swapPick" data-id="${esc(r.id)}">Use this</button></section>`).join('')||'<p class="muted small">The AI didn\'t rank any of these.</p>'}
 ${sug?`<section class="cand ai-new"><div class="row-b"><b>${esc(sug.ex.name)}</b><span class="pill">${sug.existing?'In your library':'New exercise'}</span></div><div class="muted small">${esc(patTxt(sug.ex.pat))} · ${esc(eqText(sug.ex))} · fatigue ${esc(FAT_L[sug.ex.fat])} · lower back ${esc(LB_L[sug.ex.lb])}</div>
  ${(sug.warn||[]).map(w=>`<div class="warn ${w.hard?'bad':''}">⚠ ${esc(w.label)} — ${esc(w.why)}</div>`).join('')}<p class="small" style="margin:8px 0 2px">${esc(sug.why)}</p><p class="small muted" style="margin:2px 0 0">Trade-off: ${esc(sug.tradeoff)}</p>
  <button class="btn ghost sm full" data-a="aiSwapNew">${sug.existing?'Use this':'Add to my library and use it'}</button></section>`:''}`}
async function aiSwap(){const d=S.ed.obj,i=S.swap.i,s=d.ex[i],o=EX(s.exId);if(!o)return;
 const ctx0=dayCtx(edProg(),d.id,d.ex.filter((_,k)=>k!==i)),{top,rest}=swapCandidates(o.id,ctx0);
 const cands=[...top,...rest.filter(r=>!r.excluded&&!top.includes(r)).slice(0,7)].map(r=>({id:r.x.id,name:r.x.name,engine_reason:r.reason,engine_tradeoff:r.trade,score:Math.round(r.score)}));
 const p=edProg(),ctx={day:d.id,original:exCompact(o),candidates:cands,profile:tpCompact(S.meta.training),program:progCompact(p),library:libSlice(p,S.meta.training).filter(x=>(x.patterns||[]).some(q=>o.pat.some(z=>PAT_FAMILY[q]===PAT_FAMILY[z]))),performance:perfSummary(p,[d.id])};
 const r=await aiRun('Comparing alternatives.',()=>callAI('swap',ctx));if(!r||!S.swap)return;
 const ok=new Set(cands.map(c=>c.id)),ranking=(r.ranking||[]).map(x=>({...x,id:(EX(x.exercise)||findEx(x.exercise)||{}).id})).filter(x=>x.id&&ok.has(x.id)).slice(0,5).map(x=>({id:x.id,name:exName(x.id),why:String(x.why||'').slice(0,400),tradeoff:String(x.tradeoff||'').slice(0,300)}));
 let sug=null;if(r.suggestion&&r.suggestion.new_exercise){const n=newExFrom(r.suggestion.new_exercise);if(n){const ex=n.existing?EX(n.existing):n;if(ex&&ex.id!==o.id)sug={ex,existing:!!n.existing,why:String(r.suggestion.why||'').slice(0,400),tradeoff:String(r.suggestion.tradeoff||'').slice(0,300),warn:violations(ex,ctx0)}}}
 S.swap.ai={ranking,suggestion:sug};render();const t=$('#ai-take');if(t)t.scrollIntoView({block:'start',behavior:'smooth'})}

/* ---------- (c) import with AI ---------- */
function aiImportCard(){if(!aiAvailable())return`<section class="card"><h3>${AI_ICON} Import from text or a file</h3><p class="muted small" style="margin:0">Sign in (Account &amp; sync) and be online to let the AI read a plan you paste or upload.</p></section>`;
 return `<section class="card"><h3>${AI_ICON} Import from text or a file</h3><p class="muted small">Paste a plan in any format — notes, a spreadsheet, a coach's PDF text — or pick a .txt / .csv / .md file. The AI turns it into days and EMOMs mapped to your library, flags anything it isn't sure about, and you review it before anything is saved.</p>
 <textarea data-in="ai" data-f="src" placeholder="Day 1 – Legs&#10;Hip thrusts 4x10&#10;RDL 3x8…" aria-label="Plan text" ${S.aiBusy?'disabled':''}>${esc(S.aiSrc||'')}</textarea>
 <label class="btn ghost full" for="aifile">Choose a file</label><input id="aifile" class="vh" type="file" accept=".txt,.csv,.md,.text,text/plain,text/csv,text/markdown" data-in="aifile">
 ${aiBusyCard()}<button class="btn ai full" data-a="aiImport" ${S.aiBusy?'disabled':''}>Read it with AI</button></section>`}
async function aiImport(){const src=String(S.aiSrc||'').trim();if(src.length<10){toast('Paste a plan or choose a file first');return}if(src.length>60000){toast(AI_MSG.too_large);return}
 const p=P(),ctx={source_text:src,profile:tpCompact(S.meta.training),library:libSlice(p,{equipment:Object.keys(EQUIP)})};
 const r=await aiRun('Reading your plan.',()=>callAI('import',ctx));if(!r)return;
 const exercises=[],notes=[];
 const days=(r.days||[]).slice(0,14).map(d=>({name:String(d.name||'Day').slice(0,60),focus:d.focus||'',ex:(d.exercises||[]).slice(0,20).map(e=>{let exId=e.exercise&&(EX(e.exercise)||findEx(e.exercise))?.id;
  if(!exId&&e.new_exercise){const n=newExFrom(e.new_exercise);if(n&&n.existing)exId=n.existing;else if(n){exercises.push(n);exId=n.id;notes.push({type:'new',text:`${n.name} — new exercise from “${String(e.source||'').slice(0,60)}”`})}}
  if(!exId){notes.push({type:'unsure',text:`Couldn't place “${String(e.source||e.exercise||'?').slice(0,80)}” — left out`});return null}
  if(e.unsure)notes.push({type:'unsure',text:`“${String(e.source||'').slice(0,60)}” → ${exName(exId)}${e.note?` — ${String(e.note).slice(0,160)}`:''}`});
  return{exId,sets:clampSets(e.sets)||3,reps:cleanReps(e.reps)||'8–12',rest:cleanRest(e.rest)}}).filter(Boolean)}));
 const emoms=(r.emoms||[]).slice(0,8).map(e=>({name:String(e.name||'EMOM').slice(0,60),rounds:Math.min(30,Math.max(1,parseInt(e.rounds)||4)),st:(e.stations||[]).slice(0,10).map(s=>({name:String(s.name||'Station').slice(0,60),target:String(s.target||'').slice(0,40)}))}));
 (r.warnings||[]).slice(0,10).forEach(w=>notes.push({type:'unsure',text:String(w).slice(0,200)}));
 const parsed=parseProgramInput({program:{days,emoms},exercises});if(!parsed){toast('The AI didn\'t find any days or EMOMs in that text');return}
 parsed.notes=[...notes,...parsed.notes.filter(n=>n.type==='mapped')];S.aiSrc='';S.imp={parsed,mode:'add'};edGo('progImp')}

/* ---------- (d) review my program ---------- */
async function aiReview(){const p=P(),ctx={profile:tpCompact(S.meta.training),program:progCompact(p),library:libSlice(p,S.meta.training),performance:perfSummary(p)};
 const r=await aiRun('Reviewing your program.',()=>callAI('review',ctx));if(!r)return;
 S.aiRev={summary:String(r.summary||'').slice(0,1200),findings:(r.findings||[]).slice(0,10).map(f=>({area:f.area,severity:['info','warn','issue'].includes(f.severity)?f.severity:'info',text:String(f.text||'').slice(0,600),fixes:Array.isArray(f.fixes)?f.fixes.slice(0,6):[],on:f.severity!=='info'&&(f.fixes||[]).length>0}))};edGo('aiReview')}
const SEV={info:['ok','Good'],warn:['warm','Worth a look'],issue:['bad','Fix this']};
function viewAiReview(){const v=S.aiRev,n=v.findings.filter(f=>f.on).reduce((a,f)=>a+f.fixes.length,0);
 return `${sessionHeader(`${AI_ICON} Program review`,activeProfile().name)}<section class="card"><p class="small" style="margin:0">${esc(v.summary)}</p></section>
 ${v.findings.map((f,k)=>`<section class="cand"><div class="row-b"><span class="pill ${SEV[f.severity][0]}">${SEV[f.severity][1]}</span><span class="muted small">${esc(String(f.area||'').replace('_',' '))}</span></div><p class="small" style="margin:8px 0">${esc(f.text)}</p>
  ${f.fixes.length?`<button class="check-row ${f.on?'on':''}" style="margin:0" data-a="aiRevToggle" data-k="${k}" aria-pressed="${f.on}"><span class="tick">${f.on?CHECK:''}</span><span><b>Include ${f.fixes.length} suggested fix${f.fixes.length===1?'':'es'}</b><small>You'll review each one before anything changes</small></span></button>`:''}</section>`).join('')}
 <button class="btn primary full big" data-a="aiRevGo" ${n?'':'disabled'}>Review ${n} fix${n===1?'':'es'} as a proposal</button>`}

/* ---------- (e) build with AI (onboarding) ---------- */
async function aiBuild(){const o=S.onb,a=o.a,tp=trainingFrom(a);
 const ctx={answers:{name:a.name,goals:a.goals.map(g=>GOALS[g]),goal_notes:a.goalTxt,days_per_week:a.days,session_minutes:a.len,experience:a.exp,sports:a.sports,limits:a.limits.map(k=>LIMITS[k].l),limit_notes:a.limitTxt},profile:tpCompact(tp),library:libSlice({dayOrder:[],days:{}},tp)};
 const r=await aiRun('Writing a starter program.',()=>callAI('build',ctx));if(!r)return;
 const pending=new Map(),ids='ABCDEFGHIJ',days={},dayOrder=[],week=[[],[],[],[],[],[],[]],items=[];
 (r.days||[]).slice(0,7).forEach((d,k)=>{const id=ids[k],ex=[],shown=[];
  (d.exercises||[]).slice(0,9).forEach(e=>{const x=resolveEx(e.exercise,e.new_exercise,pending);if(!x)return;const xo=exObj(x.id,pending);if(ex.some(s=>s.exId===x.id))return;
   ex.push({exId:x.id,sets:clampSets(e.sets)||3,reps:cleanReps(e.reps)||defReps(xo),rest:cleanRest(e.rest),cue:'',notes:''});shown.push({name:xo.name,isNew:!!x.isNew,sets:clampSets(e.sets)||3,reps:cleanReps(e.reps)||defReps(xo),why:String(e.rationale||'').slice(0,200)})});
  if(!ex.length)return;days[id]={id,name:String(d.name||`Day ${id}`).slice(0,60),focus:String(d.focus||'').slice(0,80),dur:String(d.duration||'').slice(0,30),notes:'',warmup:'5–10 min easy cardio + 2 lighter sets of the first exercise',ex};dayOrder.push(id);
  (d.weekdays||[]).filter(w=>w>=0&&w<=6).slice(0,2).forEach(w=>{if(!week[w].length)week[w].push({kind:'strength',ref:id})});
  const v=ex.flatMap(s=>violations(exObj(s.exId,pending),{rules:tp.rules,equip:tp.equipment,before:new Set(),inDay:new Set()}).filter(w=>w.hard).map(w=>`Breaks “${w.label}”: ${w.why}`));
  items.push({id,where:days[id].name,exercises:shown,rationale:shown.map(s=>s.why).filter(Boolean).slice(0,2).join(' '),tradeoff:'',warn:v,on:true})});
 if(!dayOrder.length){toast('The AI\'s program didn\'t fit your library — try a template instead');return}
 const prog=normalizeProgram({days,dayOrder,emoms:{},emomOrder:[],week,rotation:{order:[]}});
 openProposal({title:`Starter program for ${a.name||'you'}`,summary:[r.summary,r.notes].filter(Boolean).join(' '),mode:'onboard',onboard:{prog,days:items,pending}})}
async function onbFromAI(pr,on){const keep=new Set(on.map(i=>i.id)),prog=clone(pr.onboard.prog);
 prog.dayOrder=prog.dayOrder.filter(id=>keep.has(id));Object.keys(prog.days).forEach(id=>{if(!keep.has(id))delete prog.days[id]});prog.week=prog.week.map(d=>d.filter(it=>keep.has(it.ref)));
 const used=new Set(prog.dayOrder.flatMap(id=>prog.days[id].ex.map(s=>s.exId))),fresh=[...pr.onboard.pending.values()].filter(x=>used.has(x.id));
 if(fresh.length&&!await saveCustom([...(S.meta.customExercises||[]),...fresh.map(x=>({...x,createdAt:Date.now()}))],'Couldn\'t add the new exercises — nothing was created.'))return;
 S.onb.aiProg=prog;S.prop=null;return onbCreate()}

/* ---------- entry points in other screens ---------- */
function aiDayBtn(){return aiAvailable()&&S.ed&&!S.ed.isNew?`<button class="btn ai full" data-a="aiAskDay">${AI_ICON} Ask AI about this day</button>`:''}
function aiHubCard(){if(!aiAvailable())return typeof Sync!=='undefined'&&Sync.configured()?`<p class="muted small">${AI_ICON} Sign in under Account &amp; sync (and be online) to ask the AI for changes or a program review.</p>`:'';
 return `<section class="card ai-card"><div class="row-b"><b>${AI_ICON} AI coach</b><span class="muted small">proposals only</span></div><div class="btn-row" style="margin-top:10px"><button class="btn ai sm" data-a="aiAskProg">Ask AI</button><button class="btn ai sm" data-a="aiReview" ${S.aiBusy?'disabled':''}>Review my program</button></div>${S.aiBusy&&S.view==null?aiBusyCard():''}</section>`}
EDIT_VIEWS.prop={ok:()=>!!S.prop,view:()=>viewProp()};
EDIT_VIEWS.aiAsk={ok:()=>!!S.aiAsk,view:()=>viewAiAsk()};
EDIT_VIEWS.aiReview={ok:()=>!!S.aiRev,view:()=>viewAiReview()};
Object.assign(ACT,{
 aiAskDay:async()=>{if(S.ed.dirty){if(!await ask('Save your edits first?','The AI works from your saved program.','Save'))return;if(!await saveDay())return}S.aiAsk={scope:'day',day:S.ed.obj.id,q:''};edGo('aiAsk')},
 aiAskProg:()=>{S.aiAsk={scope:'program',q:''};S.vstack=[];edGo('aiAsk')},
 aiChip:D=>{S.aiAsk.q=D.v;render()},
 aiAskGo:()=>aiAskGo(),
 aiSwap:()=>aiSwap(),
 aiSwapNew:async()=>{const sug=S.swap&&S.swap.ai&&S.swap.ai.suggestion;if(!sug)return;
  if(!sug.existing){if(!await saveCustom([...(S.meta.customExercises||[]),{...sug.ex,createdAt:Date.now()}],'Couldn\'t add the exercise.'))return;toast(`${sug.ex.name} added to your library`)}
  applySwap(sug.ex.id)},
 aiImport:()=>aiImport(),
 aiReview:()=>{S.vstack=[];return aiReview()},
 aiRevToggle:D=>{const f=S.aiRev.findings[+D.k];f.on=!f.on;render()},
 aiRevGo:()=>{const fixes=S.aiRev.findings.filter(f=>f.on).flatMap(f=>f.fixes);openProposal({title:'Fixes from your program review',summary:'',changes:fixes})},
 aiBuild:()=>aiBuild(),
 propToggle:D=>{const it=S.prop.items[+D.k];it.on=!it.on;render()},
 propAll:D=>{S.prop.items.forEach(i=>i.on=D.v==='1');render()},
 propApply:()=>applyProposal()});
document.addEventListener('input',ev=>{const el=ev.target;if(!el.dataset)return;
 if(el.dataset.in==='ai'){if(el.dataset.f==='q'&&S.aiAsk)S.aiAsk.q=el.value;if(el.dataset.f==='src')S.aiSrc=el.value}});
document.addEventListener('change',ev=>{const el=ev.target;if(!el.dataset||el.dataset.in!=='aifile'||!el.files||!el.files[0])return;const f=el.files[0];el.value='';
 if(f.size>200000){toast('That file is too big — paste the relevant part instead');return}f.text().then(t=>{S.aiSrc=t.slice(0,60000);render();toast(`Loaded ${f.name}`)})});
