'use strict';
/* =========================================================================
   Hybrid Athlete · Program area (editors). Loaded after app.js; starts the app at the end.
   Editors work on a copy (S.ed.obj). Nothing changes until you tap Save — and every save is a
   new program version (restorable). Logged sessions are never touched by any of this.
   ========================================================================= */
const EDIT_IN=new Set(['ed','libq','exf','progImport']);
const EDITORS=['dayEd','emEd','rotEd','tp','listEd'];
const EDIT_VIEWS={
 dayEd:{ok:()=>S.ed&&S.ed.type==='day',view:()=>viewDayEd()},
 swap:{ok:()=>!!S.swap&&S.ed&&S.ed.type==='day',view:()=>viewSwap()},
 exPick:{ok:()=>!!S.pickEx,view:()=>viewExPick()},
 exLib:{ok:()=>true,view:()=>viewExLib()},
 exEd:{ok:()=>!!S.exEd,view:()=>viewExEd()},
 emEd:{ok:()=>S.ed&&S.ed.type==='emom',view:()=>viewEmEd()},
 rotEd:{ok:()=>S.ed&&S.ed.type==='rot',view:()=>viewRotEd()},
 tp:{ok:()=>S.ed&&S.ed.type==='tp',view:()=>viewTp()},
 listEd:{ok:()=>S.ed&&S.ed.type==='list',view:()=>viewListEd()},
 vers:{ok:()=>true,view:()=>viewVers()},
 progIO:{ok:()=>true,view:()=>viewProgIO()},
 progImp:{ok:()=>!!S.imp,view:()=>viewProgImp()}};
const FOCUS={grip:'Grip',core:'Core',lowerback:'Strong lower back',mobility:'Mobility'};
const TP_SPORTS={surf:'Surfing',soccer:'Soccer',climb:'Climbing',run:'Running'};
const REST_OPTS=[['','Default'],[30,'30 s'],[45,'45 s'],[60,'60 s'],[75,'75 s'],[90,'90 s'],[120,'2 min'],[150,'2:30'],[180,'3 min'],[240,'4 min'],[300,'5 min']];
const FAM_IC={push:'Pu',pull:'Pl',hip:'H',knee:'K',hipaux:'Hp',calf:'Ca',carry:'G',core:'C',shoulder:'Sh',arms:'Ar',power:'P',cardio:'♥'};
const UP='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DOWN='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- navigation inside the Program area ---------- */
function edGo(v){S.vstack=S.vstack||[];if(S.view!==v)S.vstack.push(S.view);go(v)}
const edNoun=()=>({day:'day',emom:'EMOM',rot:'rotation',tp:'Training Profile',list:'list'})[S.ed&&S.ed.type]||'item';
async function edBack(){const v=S.view;
 if(EDITORS.includes(v)&&S.ed&&S.ed.dirty&&!await ask('Discard unsaved changes?',`Your edits to this ${edNoun()} haven't been saved.`,'Discard','danger'))return;
 if(EDITORS.includes(v))S.ed=null;if(v==='swap')S.swap=null;if(v==='exPick')S.pickEx=null;if(v==='exEd')S.exEd=null;if(v==='progImp')S.imp=null;
 let prev=(S.vstack||[]).pop();while(prev&&EDIT_VIEWS[prev]&&!EDIT_VIEWS[prev].ok())prev=S.vstack.pop();
 go(prev&&(EDIT_VIEWS[prev]||['plan','detail','pick','iv'].includes(prev))?prev:null)}
const fmtAgo=ts=>{if(!ts)return'—';const d=new Date(ts),ds=localDate(d);return ds===localDate()?'today '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):fmtDate(ds,{month:'short',day:'numeric',year:ds.slice(0,4)===localDate().slice(0,4)?undefined:'numeric'})};
function setPath(o,path,v){const ps=path.split('.');let c=o;for(let i=0;i<ps.length-1;i++){c=c[/^\d+$/.test(ps[i])?+ps[i]:ps[i]];if(c==null)return}c[ps[ps.length-1]]=v}
function markDirty(){if(!S.ed)return;S.ed.dirty=true;const b=$('#edsave');if(b){b.disabled=false;b.textContent='Save changes'}}
const saveBar=()=>`<div class="savebar"><button class="btn primary" id="edsave" data-a="edSave" ${S.ed.dirty?'':'disabled'}>${S.ed.dirty?'Save changes':'Saved'}</button><button class="btn ghost" data-a="back">${S.ed.dirty?'Cancel':'Done'}</button></div>`;
const inp=(p,v,ph='',o={})=>`<input type="text" ${o.mode?`inputmode="${o.mode}"`:''} data-in="ed" data-p="${p}" value="${esc(v??'')}" placeholder="${esc(ph)}" aria-label="${esc(o.label||ph||p)}" ${o.max?`maxlength="${o.max}"`:''}>`;
const area=(p,v,ph='')=>`<textarea class="sm" data-in="ed" data-p="${p}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">${esc(v??'')}</textarea>`;
const chipSet=(act,field,opts,sel)=>`<div class="chips">${Object.entries(opts).map(([k,l])=>`<button class="chip ${(sel||[]).includes(k)?'on':''}" data-a="${act}" data-f="${field}" data-v="${k}" aria-pressed="${(sel||[]).includes(k)}">${esc(l)}</button>`).join('')}</div>`;
function setRow(act,ic,title,sub,extra=''){return `<button class="day-row lib-row" data-a="${act}" ${extra}><span class="dr-ic" style="border-color:var(--line);color:var(--mu)">${ic}</span><span class="dr-t"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="go">${FWD}</span></button>`}

/* ---------- Program hub ---------- */
function viewProgram(){const p=P(),iss=programIssues(p);const rot=(p.rotation||{}).order||[],tw=rotFor(localDate()),nw=rotFor(addDays(localDate(),7));
 const dayRow=id=>{const d=DAY(id),n=(iss[id]||[]).length;return `<button class="day-row lib-row" data-a="dayEd" data-id="${esc(id)}"><span class="dr-ic" style="${icStyle('strength')}">${esc(info({kind:'strength',ref:id}).ic)}</span><span class="dr-t"><b>${esc(d.name)}</b><small>${d.ex.length} exercise${d.ex.length===1?'':'s'}${d.focus?' · '+esc(d.focus):''}</small>${n?`<span class="tags"><span class="pill warm">${n} rule conflict${n===1?'':'s'}</span></span>`:''}</span><span class="go">${FWD}</span></button>`};
 const emRow=id=>{const e=EMOM(id),f=info({kind:'emom',ref:id});return `<button class="day-row lib-row" data-a="emEd" data-id="${esc(id)}"><span class="dr-ic" style="${icStyle(f.cat)}">${esc(f.ic)}</span><span class="dr-t"><b>${esc(f.short)}</b><small>${esc(`${emN(e)} min · ${e.st.length} stations × ${e.rounds} rounds`)}</small><span class="tags">${f.tag==='Original'?'<span class="pill ok">Original</span>':`<span class="pill">${esc(f.tag)}</span>`}${rot.includes(id)?'<span class="pill">In rotation</span>':''}</span></span><span class="go">${FWD}</span></button>`};
 return `<div class="row-b"><h1 style="margin-bottom:4px">Program</h1><span class="pill">v${p.version}</span></div>
 <p class="muted small" style="margin-top:0">${esc(activeProfile().name)} · saved ${esc(fmtAgo(p.updatedAt))}${p.label?` — ${esc(p.label)}`:''}. Every change is saved as a version you can restore. Logged sessions never change.</p>
 ${typeof aiHubCard==='function'?aiHubCard():''}<div class="mhead">Strength days</div>${p.dayOrder.filter(DAY).map(dayRow).join('')||'<p class="muted small">No strength days yet.</p>'}
 <div class="btn-row" style="margin:0 0 8px"><button class="btn ghost sm" data-a="dayNew">+ New day</button><button class="btn ghost sm" data-a="dupOpen">Duplicate…</button><button class="btn ghost sm" data-a="pasteOpen">Paste</button></div>
 <div class="mhead">EMOMs</div>
 <section class="card"><div class="row-b"><div style="min-width:0"><b>Weekly EMOM rotation</b><div class="muted small">${rot.length?esc(rot.filter(EMOM).map(id=>EMOM(id).short||id).join(' → ')):'Empty — Wednesday falls back to your pick'}</div>${tw?`<div class="small" style="margin-top:4px">This week: <b>${esc(EMOM(tw).short||tw)}</b>${nw&&nw!==tw?` <span class="muted">· next: ${esc(EMOM(nw).short||nw)}</span>`:''}</div>`:''}</div><button class="btn sm ghost" data-a="rotEd">Edit</button></div></section>
 ${p.emomOrder.filter(EMOM).map(emRow).join('')}
 <button class="btn ghost sm full" data-a="emNew" style="margin:0 0 8px">+ New EMOM</button>
 <div class="mhead">Running</div>${libSection('run','libOpen')}
 <div class="mhead">Surf · soccer · recovery</div>${itemsRows([{kind:'surf'},{kind:'soccer'},...catalog('recovery').filter(x=>x.kind!=='emom')],'libOpen')}
 <div class="mhead">Setup</div>
 ${setRow('editDefault','📅','Weekly schedule',DAYS.map((d,i)=>d+' '+((p.week[i]||[]).map(it=>info(it).ic).join('/')||'–')).join(' · '))}
 ${setRow('tpOpen','👤','Training Profile','Goals, sports, equipment and the rules swaps must respect')}
 ${setRow('exLibOpen','🏋','Exercise library',`${libList().length} exercises · add your own`)}
 ${setRow('listOpen','🧘','Mobility routine',`${MOB().length} drills`,'data-k="mobility"')}
 ${setRow('listOpen','⚽','Soccer warm-up',`${WARM().length} drills`,'data-k="warmup"')}
 ${setRow('versOpen','↺','Version history',`${(S.versions[S.pid]||[]).length} earlier version${(S.versions[S.pid]||[]).length===1?'':'s'} · undo any change`)}
 ${setRow('pasteOpen','📋','Paste a workout','From Claude, notes or a file — read on your phone')}
 ${setRow('progIOOpen','⇅','Import / export program','JSON in the app\'s own format')}`}

/* ---------- day editor ---------- */
function edProg(){const p=P();if(!S.ed||S.ed.type!=='day')return p;const o=S.ed.obj;return{...p,days:{...p.days,[o.id]:o},dayOrder:p.dayOrder.includes(o.id)?p.dayOrder:[...p.dayOrder,o.id]}}
const restOpt=v=>REST_OPTS.map(([k,l])=>`<option value="${k}" ${String(v??'')===String(k)?'selected':''}>${l}</option>`).join('');
function slotCard(s,i,n,ctx){const x=EX(s.exId)||{...EXDEF,id:s.exId,name:String(s.exId)},v=violations(x,ctx),role=s.role||x.role;
 return `<section class="slot" id="slot-${i}"><div class="slot-h"><span class="slot-n">${i+1}</span><div class="slot-t"><b>${esc(x.name)}</b><small>${esc(patTxt(x.pat)||'—')} · ${esc(eqText(x))} · ${role==='main'?'main lift':'accessory'}</small></div></div>
 ${v.map(w=>`<div class="warn ${w.hard?'bad':''}">⚠ ${esc(w.label)} — ${esc(w.why)}</div>`).join('')}
 ${s.carry?`<div class="hint-good" style="margin:8px 0 0">Carry-over: starts ≈${Math.round((s.carry.factor||.9)*100)}% of your last ${esc(exName(s.carry.from))} weight until you log it.</div>`:''}
 <div class="slot-f"><div><div class="lblrow">Sets</div><div class="stepper"><button data-a="edSets" data-i="${i}" data-v="-1" aria-label="Fewer sets">−</button><b>${s.sets}</b><button data-a="edSets" data-i="${i}" data-v="1" aria-label="More sets">+</button></div></div>
 <div><div class="lblrow">${x.kind==='hold'||x.kind==='carry'?'Time':'Reps'}</div>${inp(`ex.${i}.reps`,s.reps,'8–12',{label:'Reps',max:40})}</div>
 <div><div class="lblrow">Rest</div><select data-in="ed" data-p="ex.${i}.rest" aria-label="Rest">${restOpt(s.rest)}</select></div></div>
 <details class="cue"><summary>Role, cue &amp; notes</summary>
  ${seg2('edRole',i,[['main','Main lift'],['acc','Accessory']],role)}
  <label class="lbl">Cue</label>${area(`ex.${i}.cue`,s.cue,x.cue||'Coaching cue')}
  <label class="lbl">Notes</label>${inp(`ex.${i}.notes`,s.notes,'e.g. superset with #'+(i+2),{label:'Notes'})}</details>
 <div class="slot-tools"><button class="ib" data-a="edUp" data-i="${i}" ${i===0?'disabled':''} aria-label="Move up">${UP}</button><button class="ib" data-a="edDown" data-i="${i}" ${i===n-1?'disabled':''} aria-label="Move down">${DOWN}</button><button class="ib" data-a="edSwap" data-i="${i}">Swap</button><button class="ib bad" data-a="edRm" data-i="${i}">Remove</button></div></section>`}
const seg2=(act,i,opts,cur)=>`<div class="seg" role="group">${opts.map(([v,l])=>`<button class="${cur===v?'on':''}" data-a="${act}" data-i="${i}" data-v="${v}" aria-pressed="${cur===v}">${l}</button>`).join('')}</div>`;
function viewDayEd(){const e=S.ed,d=e.obj,ctx=dayCtx(edProg(),d.id,d.ex),inSess=S.draft&&S.draft.kind==='strength'&&S.draft.ref===d.id;
 const wds=ctx.wds.map(w=>DAYS_LONG[w]).join(', ');
 return `${sessionHeader(e.isNew?'New strength day':'Edit day',d.name||'')}
 ${e.flash?`<div class="hint-good">${esc(e.flash)}</div>`:''}
 ${inSess?'<p class="caution">A session for this day is in progress. It keeps the version you started with; your edits apply next time.</p>':''}
 <section class="card"><label class="lbl">Name</label>${inp('name',d.name,'e.g. Upper Body Strength A',{max:60,label:'Day name'})}
 <div class="grid2"><div><label class="lbl">Focus</label>${inp('focus',d.focus,'Press · pull · core',{label:'Focus'})}</div><div><label class="lbl">Duration</label>${inp('dur',d.dur,'45–60 min',{label:'Duration'})}</div></div>
 <label class="lbl">Warm-up</label>${inp('warmup',d.warmup,DEFAULT_WARMUP_TXT,{label:'Warm-up'})}
 <label class="lbl">Notes</label>${area('notes',d.notes,'Anything to remember for this day')}
 <p class="muted small" style="margin-bottom:0">${wds?`On your weekly schedule: ${esc(wds)}${ctx.before.size?` · the day before ${esc([...ctx.before].map(x=>SPORTS[x]).join(' / '))}`:''}.`:'Not on your weekly schedule yet.'}</p></section>
 <div class="mhead">Exercises</div>
 ${d.ex.map((s,i)=>slotCard(s,i,d.ex.length,ctx)).join('')||'<p class="muted small">No exercises yet.</p>'}
 <button class="btn ghost full" data-a="edAddEx" style="margin-top:0">+ Add exercise</button>${typeof aiDayBtn==='function'?aiDayBtn():''}
 ${saveBar()}
 ${e.isNew?'':`<div class="btn-row" style="margin-top:4px"><button class="btn ghost sm" data-a="dayStart">Start now</button><button class="btn ghost sm" data-a="daySched">Add to a day…</button><button class="btn ghost sm" data-a="dayDup">Duplicate</button></div><button class="btn danger full" data-a="dayDel">Delete this day</button>`}`}
async function saveDay(){const e=S.ed,d=e.obj;d.name=String(d.name||'').trim();if(!d.name){toast('Give the day a name');return false}
 const next=clone(P());next.days[d.id]=clone(d);if(!next.dayOrder.includes(d.id))next.dayOrder.push(d.id);
 const ch=diffPrograms(P(),next);if(!ch.length&&!e.isNew){e.dirty=false;return true}
 const ok=await saveProgram(next,e.isNew?`Added ${d.name}`:ch.length===1?ch[0].text:`Edited ${d.name} (${ch.length} changes)`);
 if(ok){e.dirty=false;e.isNew=false;e.flash='';e.obj=clone(DAY(d.id));toast(`Saved · program v${P().version}`)}return ok}
const newDayId=p=>{for(const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')if(!p.days[c])return c;return'd'+uid().slice(-5)};
const newEmomId=p=>{for(let n=1;n<100;n++)if(!p.emoms['M'+n])return'M'+n;return'm'+uid().slice(-5)};
const defReps=x=>x.kind==='hold'||x.kind==='carry'?'30–45 sec':x.role==='main'?'6–8':'10–12';

/* ---------- swap ---------- */
function candCard(r,i,flagged){const x=r.x;
 return `<section class="cand"><div class="row-b" style="align-items:flex-start"><div style="min-width:0"><b>${i!=null?`${i+1}. `:''}${esc(x.name)}</b><div class="muted small">${esc(patTxt(x.pat))} · ${esc(eqText(x))}</div></div><span class="pill ${flagged?'bad':'ok'}" title="Match score">${flagged?'✕':Math.round(r.score)}</span></div>
 ${flagged?`<div class="warn bad">${esc(r.excluded)}</div>`:`<p class="small" style="margin:8px 0 2px">${esc(r.reason)}</p>${(r.soft||[]).map(w=>`<div class="warn">⚠ ${esc(w)}</div>`).join('')}`}<p class="small muted" style="margin:2px 0 0">${esc(r.trade)}</p>
 <details class="why"><summary>Why this?</summary><ul class="fac">${r.fac.map(([p,t])=>`<li><span class="pts ${p>0?'pos':p<0?'neg':''}">${p>0?'+'+p:p<0?p:'·'}</span><span>${esc(t)}</span></li>`).join('')}</ul><p class="muted small" style="margin:6px 0 0">Fatigue ${esc(FAT_L[x.fat])} · lower-back load ${esc(LB_L[x.lb])}${x.sport.length?` · ${esc(x.sport.map(s=>SPORTS[s]||s).join(', '))}`:''}</p></details>
 <button class="btn ${flagged?'ghost':'primary'} sm full" data-a="swapPick" data-id="${esc(x.id)}">${flagged?'Use anyway':'Use this'}</button></section>`}
function viewSwap(){const d=S.ed.obj,i=S.swap.i,s=d.ex[i];if(!s)return'';const o=EX(s.exId)||{...EXDEF,id:s.exId,name:String(s.exId)};
 const ctx=dayCtx(edProg(),d.id,d.ex.filter((_,k)=>k!==i)),{top,rest}=swapCandidates(o.id,ctx),anc=anchorNotes(o.id,ctx);
 const others=rest.filter(r=>!top.includes(r));
 return `${sessionHeader('Swap '+o.name,d.name)}
 <section class="card"><div class="kv"><span>Pattern</span><b>${esc(patTxt(o.pat)||'—')}</b></div><div class="kv"><span>Muscles</span><b>${esc(listTxt(o.pm||[]))}</b></div><div class="kv"><span>Equipment</span><b>${esc(eqText(o))}</b></div><div class="kv"><span>Fatigue · lower back</span><b>${esc(FAT_L[o.fat]||'—')} · ${esc(LB_L[o.lb]||'—')}</b></div></section>
 ${anc.map(a=>`<p class="caution">“${esc(a)}” — this is one of your anchors. Swapping it is allowed, but double-check.</p>`).join('')}
 <p class="muted small">Ranked offline from your library using your Training Profile: movement pattern, muscles, equipment, how it's logged, fatigue and lower-back load for where this day sits in your week, your sports and your rules.</p>
 <div class="mhead">Best matches</div>${top.map((r,k)=>candCard(r,k,false)).join('')||'<p class="muted small">No close matches that fit your rules and equipment.</p>'}
 ${typeof aiSwapSection==='function'?aiSwapSection():''}
 ${S.swap.all?`<div class="mhead">Other related exercises</div>${others.map(r=>candCard(r,null,!!r.excluded)).join('')}`:`<button class="btn ghost full" data-a="swapAll">Show ${others.length} more related exercises</button>`}
 <button class="btn ghost full" data-a="swapSearch">Search the whole library</button>`}
async function applySwap(id){const d=S.ed.obj,i=S.swap?S.swap.i:S.pickEx&&S.pickEx.i,s=d.ex[i];if(!s)return;const o=EX(s.exId),n=EX(id);if(!n)return;
 const ctx=dayCtx(edProg(),d.id,d.ex.filter((_,k)=>k!==i)),hard=violations(n,ctx).filter(v=>v.hard);
 if(hard.length&&!await ask('This breaks one of your rules',`${hard.map(v=>v.why).join('. ')}. Use ${esc(n.name)} anyway?`,'Use anyway','danger'))return;
 if(o&&anchorNotes(o.id,ctx).length&&!await ask(`Swap out ${o.name}?`,`It's one of your anchors (“${esc(anchorNotes(o.id,ctx)[0])}”).`,'Swap it'))return;
 const plan=carryPlan(s.exId,id),timed=k=>k==='hold'||k==='carry';
 const slot={...s,exId:n.id,cue:'',carry:plan.mode==='carry'?{from:plan.from,factor:plan.factor}:undefined};if(!slot.carry)delete slot.carry;
 if(o&&timed(o.kind)!==timed(n.kind))slot.reps=defReps(n);
 d.ex[i]=slot;S.ed.flash=`Swapped ${o?o.name:s.exId} → ${n.name}. ${plan.text} Tap Save to keep it.`;markDirty();
 S.swap=null;S.pickEx=null;const st=S.vstack||[];while(st.length&&st[st.length-1]!=='dayEd')st.pop();st.pop();go('dayEd');const el=$('#slot-'+i);if(el)el.scrollIntoView({block:'center'})}

/* ---------- exercise picker / library ---------- */
const famIc=x=>FAM_IC[PAT_FAMILY[(x.pat||[])[0]]]||'•';
function exRow(x,act,ctx){const v=ctx?violations(x,ctx):[],tags=[];if(x.custom)tags.push('<span class="pill ok">Yours</span>');else if(x.edited)tags.push('<span class="pill">Edited</span>');
 v.forEach(w=>tags.push(`<span class="pill ${w.hard?'bad':'warm'}">${esc(w.label)}</span>`));if(ctx&&ctx.inDay.has(x.id))tags.push('<span class="pill">In this day</span>');
 return `<button class="day-row lib-row" data-a="${act}" data-id="${esc(x.id)}"><span class="dr-ic" style="border-color:var(--line);color:var(--mu);font-size:12px">${esc(famIc(x))}</span><span class="dr-t"><b>${esc(x.name)}</b><small>${esc(patTxt(x.pat)||'—')} · ${esc(eqText(x))}</small>${tags.length?`<span class="tags">${tags.join('')}</span>`:''}</span><span class="go">${FWD}</span></button>`}
function exResults(act,ctx){const all=libSearch(S.libQ,{pat:S.libPat}),list=all.slice(0,60);
 return list.map(x=>exRow(x,act,ctx)).join('')+(all.length>list.length?`<p class="muted small center">Showing 60 of ${all.length} — type to narrow it down.</p>`:'')+(all.length?'':'<p class="muted small center">No matches. Try another word, or create it as your own exercise.</p>')}
const patChips=()=>`<div class="filters">${[['','All'],...Object.entries(PATTERNS)].map(([k,l])=>`<button class="chip ${(S.libPat||'')===k?'on':''}" data-a="libPat" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
const searchBox=()=>`<input type="search" data-in="libq" value="${esc(S.libQ)}" placeholder="Search name, muscle, equipment…" aria-label="Search exercises" autocomplete="off" style="margin-bottom:10px">`;
function pickCtx(){const m=S.pickEx&&S.pickEx.mode;if((m==='add'||m==='swap')&&S.ed&&S.ed.type==='day'){const d=S.ed.obj;return dayCtx(edProg(),d.id,m==='swap'?d.ex.filter((_,k)=>k!==S.pickEx.i):d.ex)}return null}
function viewExPick(){const m=S.pickEx.mode,title={add:'Add exercise',swap:'Swap — search',station:'Pick from library',rule:'Pick an exercise'}[m]||'Pick exercise';
 return `${sessionHeader(title,m==='rule'?'For your Training Profile rule':S.ed&&S.ed.obj&&S.ed.obj.name||'')}${searchBox()}${patChips()}<div id="lib-res">${exResults('exPicked',pickCtx())}</div>
 <button class="btn ghost full" data-a="exNew">+ Create your own exercise</button>`}
function viewExLib(){return `${sessionHeader('Exercise library','Shared by every profile on this device')}<p class="muted small" style="margin-top:0">${libList().length} exercises. Tap one to see or edit its details — swaps use these to rank alternatives. Your history follows an exercise by its ID, so renaming never breaks PRs.</p>
 <button class="btn primary full" data-a="exNew" style="margin:0 0 12px">+ New exercise</button>${searchBox()}${patChips()}<div id="lib-res">${exResults('exOpen',null)}</div>`}
async function exPicked(id){const m=S.pickEx&&S.pickEx.mode,x=EX(id);if(!x)return;
 if(m==='swap')return applySwap(id);
 if(m==='add'){const d=S.ed.obj,ctx=pickCtx(),hard=violations(x,ctx).filter(v=>v.hard);
  if(hard.length&&!await ask('This breaks one of your rules',`${hard.map(v=>v.why).join('. ')}. Add it anyway?`,'Add anyway','danger'))return;
  d.ex.push({exId:x.id,sets:3,reps:defReps(x),rest:null,cue:'',notes:''});S.ed.flash=`Added ${x.name}. ${carryPlan(null,x.id).mode==='history'?'You\'ve logged it before — it starts from your last session.':'New movement — start light.'} Tap Save to keep it.`;markDirty()}
 else if(m==='station'){const st=S.ed.obj.st[S.pickEx.i];if(st){st.name=x.name;st.exId=x.id;if((x.kind==='load'||x.kind==='carry')&&!st.load){st.load=true;st.unit=st.unit||'lb'}markDirty()}}
 else if(m==='rule'){const r=S.ed.obj.rules[S.pickEx.i];if(r){r.ids=[...new Set([...(r.ids||[]),x.id])];if(!r.labelEdited)r.label=ruleLabel(r);markDirty()}}
 S.pickEx=null;edBack()}

/* ---------- exercise editor ---------- */
function exForm(x){const g=eqGroups(x);return{...EXDEF,...clone(x),eqAny:g[0]||['bodyweight'],eqAlso:g.slice(1).map(a=>a[0])}}
function viewExEd(){const E=S.exEd,x=E.obj,used=E.isNew?[]:P().dayOrder.filter(id=>(DAY(id)?.ex||[]).some(s=>canon(s.exId)===x.id)).map(id=>DAY(id).name);
 const f=(k,ph)=>`<input type="text" data-in="exf" data-p="${k}" value="${esc(x[k]??'')}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
 const segX=(k,opts)=>`<div class="seg" role="group">${opts.map(([v,l])=>`<button class="${String(x[k])===String(v)?'on':''}" data-a="exSeg" data-f="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
 return `${sessionHeader(E.isNew?'New exercise':'Exercise details',E.isNew?'Added to the shared library':x.custom?'Your exercise':x.edited?'Built-in · edited by you':'Built-in')}
 <section class="card"><label class="lbl">Name</label>${f('name','e.g. Landmine Row')}
 <label class="lbl">Other names <span class="muted">· comma-separated</span></label><input type="text" data-in="exf" data-p="aliasTxt" value="${esc((x.aliases||[]).join(', '))}" placeholder="e.g. T-bar row" aria-label="Other names">
 <label class="lbl">How it's logged</label>${segX('kind',[['load','Weight'],['bw','+Weight BW'],['carry','Carry'],['hold','Hold']])}
 <label class="lbl">Role</label>${segX('role',[['main','Main lift'],['acc','Accessory']])}
 <label class="lbl">Default rest</label><select data-in="exf" data-p="rest" aria-label="Default rest">${restOpt(x.rest)}</select>
 <label class="lbl">Cue</label><textarea class="sm" data-in="exf" data-p="cue" placeholder="One or two short coaching cues" aria-label="Cue">${esc(x.cue||'')}</textarea></section>
 <section class="card"><h3>Movement</h3><label class="lbl">Patterns</label>${chipSet('exChip','pat',PATTERNS,x.pat)}
 <label class="lbl">Primary muscles</label>${chipSet('exChip','pm',MUSCLES,x.pm)}<label class="lbl">Secondary muscles</label>${chipSet('exChip','sm',MUSCLES,x.sm)}</section>
 <section class="card"><h3>Equipment</h3><label class="lbl">Works with (any of these)</label>${chipSet('exChip','eqAny',EQUIP,x.eqAny)}<label class="lbl">Also needs</label>${chipSet('exChip','eqAlso',EQUIP,x.eqAlso)}</section>
 <section class="card"><h3>Load &amp; carry-over</h3><label class="lbl">Fatigue cost</label>${segX('fat',[['low','Low'],['med','Moderate'],['high','High']])}
 <label class="lbl">Lower-back load</label>${segX('lb',[[0,'None'],[1,'Moderate'],[2,'High']])}
 <label class="lbl">Helps with</label>${chipSet('exChip','sport',SPORTS,x.sport)}<label class="lbl">Tags</label>${chipSet('exChip','tags',TAGS,x.tags)}</section>
 ${used.length?`<p class="muted small">Used in: ${esc(used.join(', '))}</p>`:''}
 <button class="btn primary full big" data-a="exSave">Save exercise</button>
 ${x.edited?'<button class="btn ghost full" data-a="exReset">Reset to the built-in version</button>':''}
 ${x.custom&&!E.isNew?'<button class="btn danger full" data-a="exDel">Delete exercise</button>':''}`}
async function saveCustom(list,msg){const before=S.meta.customExercises;S.meta.customExercises=list;LIB_REV++;
 if(await saveMeta('customExercises',msg||'Couldn\'t save the exercise.'))return true;S.meta.customExercises=before;LIB_REV++;return false}
async function exSave(){const E=S.exEd,x=E.obj;const name=String(x.name||'').trim();if(!name){toast('Give it a name');return}
 const dupe=libList().find(y=>y.id!==x.id&&norm(y.name)===norm(name));if(dupe){toast(`“${dupe.name}” already exists`);return}
 const o={id:x.id,name,aliases:String(x.aliasTxt??(x.aliases||[]).join(',')).split(',').map(a=>a.trim()).filter(Boolean),pm:x.pm,sm:x.sm,pat:x.pat,eq:[(x.eqAny.length?x.eqAny:['bodyweight']).join('|'),...x.eqAlso],
  kind:x.kind,role:x.role,rest:num(x.rest)||null,cue:String(x.cue||''),fat:x.fat,lb:+x.lb||0,sport:x.sport,tags:x.tags,updatedAt:Date.now()};
 if(E.isNew){o.id='x_'+(norm(name).slice(0,24)||'ex')+'_'+uid().slice(-4);o.createdAt=Date.now()}
 const list=(S.meta.customExercises||[]).filter(c=>c.id!==o.id);list.push(o);
 if(await saveCustom(list)){toast(E.isNew?'Exercise added':'Exercise saved');const back=S.pickEx;S.exEd=null;if(back&&E.isNew&&back.mode!=='swap'){S.vstack.pop();return exPicked(o.id)}edBack()}}

/* ---------- EMOM editor ---------- */
function viewEmEd(){const e=S.ed,x=e.obj,inSess=S.draft&&S.draft.kind==='emom'&&S.draft.ref===x.id;
 return `${sessionHeader(e.isNew?'New EMOM':'Edit EMOM',x.name||'')}
 ${x.original?'<p class="muted small" style="margin-top:0"><span class="pill ok">Original</span> Restored exactly from your notes. Edits are saved as new versions, so the original is always one tap away in version history.</p>':''}
 ${inSess?'<p class="caution">This EMOM is in progress. That session keeps its stations; edits apply next time.</p>':''}
 <section class="card"><label class="lbl">Name</label>${inp('name',x.name,'EMOM name',{max:60})}<label class="lbl">Short label</label>${inp('short',x.short,'e.g. Upper Strength',{max:30})}
 <div class="grid2"><div><label class="lbl">Rounds</label><div class="stepper"><button data-a="emRounds" data-v="-1" aria-label="Fewer rounds">−</button><b>${x.rounds}</b><button data-a="emRounds" data-v="1" aria-label="More rounds">+</button></div></div><div><label class="lbl">Length</label><div class="muted" style="padding:12px 2px">${emN(x)} min</div></div></div>
 <label class="lbl">Focus / loads</label>${inp('focus',x.focus,'e.g. Pull-ups +30–35 lb')}
 <label class="lbl">Finisher <span class="muted">· leave empty for none</span></label>${inp('finisher',x.finisher,'e.g. Farmer carry, 3 × 40 m')}
 <label class="lbl">Rules &amp; how-to</label>${area('rules',x.rules,'Rest per minute, what to do if you miss one…')}
 <button class="check-row ${x.legs?'on':''}" data-a="emFlag" data-f="legs" style="margin-top:12px"><span class="tick">${x.legs?CHECK:''}</span><span><b>Leg-heavy</b><small>Flagged and hidden the day before soccer</small></span></button></section>
 <div class="mhead">Stations · one per minute</div>
 ${x.st.map((s,i)=>`<section class="slot"><div class="slot-h"><span class="slot-n">${i+1}</span><div class="slot-t">${inp(`st.${i}.name`,s.name,'Station',{label:'Station name'})}</div></div>
  <div class="grid2" style="margin-top:8px"><div><div class="lblrow">Target</div>${inp(`st.${i}.target`,s.target,'e.g. 8 reps',{label:'Target'})}</div><div><div class="lblrow">Load</div><select data-in="ed" data-p="st.${i}.unit" aria-label="Load unit">${[['','No load'],['lb','lb'],['+lb','+lb (added)'],['kg','kg']].map(([v,l])=>`<option value="${v}" ${(s.load?(s.unit||'lb'):'')===v?'selected':''}>${l}</option>`).join('')}</select></div></div>
  ${s.odd?`<p class="muted small">Odd/even rounds: ${esc(s.odd)} / ${esc(s.even||'')}</p>`:''}
  <div class="slot-tools"><button class="ib" data-a="stUp" data-i="${i}" ${i===0?'disabled':''} aria-label="Move up">${UP}</button><button class="ib" data-a="stDown" data-i="${i}" ${i===x.st.length-1?'disabled':''} aria-label="Move down">${DOWN}</button><button class="ib" data-a="stLib" data-i="${i}">Library</button><button class="ib bad" data-a="stRm" data-i="${i}" ${x.st.length<=1?'disabled':''}>Remove</button></div></section>`).join('')}
 <button class="btn ghost full" data-a="stAdd" style="margin-top:0">+ Add station</button>
 ${saveBar()}
 ${e.isNew?'':`<div class="btn-row" style="margin-top:4px"><button class="btn ghost sm" data-a="emEdStart">Start now</button><button class="btn ghost sm" data-a="emEdSched">Add to a day…</button><button class="btn ghost sm" data-a="emDup">Duplicate</button>${x.original&&SEED_EMOMS[x.id]?'<button class="btn ghost sm" data-a="emOrig">Restore original</button>':''}</div><button class="btn danger full" data-a="emDel">Delete this EMOM</button>`}`}
async function saveEmom(){const e=S.ed,x=e.obj;x.name=String(x.name||'').trim();if(!x.name){toast('Give the EMOM a name');return false}
 x.short=String(x.short||'').trim()||x.name;x.finisher=String(x.finisher||'').trim()||null;x.st=x.st.map(s=>{const o={...s,name:String(s.name||'').trim()||'Station',target:String(s.target||'')};if(!o.load){delete o.load;delete o.unit}return o});
 const next=clone(P());next.emoms[x.id]=clone(x);if(!next.emomOrder.includes(x.id))next.emomOrder.push(x.id);
 const ch=diffPrograms(P(),next);if(!ch.length&&!e.isNew){e.dirty=false;return true}
 const ok=await saveProgram(next,e.isNew?`Added ${x.name}`:ch.length===1?ch[0].text:`Edited ${x.name} (${ch.length} changes)`);
 if(ok){e.dirty=false;e.isNew=false;e.obj=clone(EMOM(x.id));toast(`Saved · program v${P().version}`)}return ok}

/* ---------- rotation ---------- */
function viewRotEd(){const r=S.ed.obj,today=localDate(),inWeek=(P().week||[]).some(d=>d.some(it=>it.kind==='rot'));
 const prog={...P(),rotation:r},cur=rotFor(today,prog),avail=P().emomOrder.filter(id=>EMOM(id)&&!r.order.includes(id));
 return `${sessionHeader('EMOM rotation','One EMOM per week, in this order')}
 <p class="muted small" style="margin-top:0">${inWeek?`Your schedule uses the rotation on ${esc((P().week||[]).map((d,i)=>d.some(it=>it.kind==='rot')?DAYS_LONG[i]:null).filter(Boolean).join(', '))}.`:'The rotation isn\'t on your weekly schedule yet.'} Any EMOM can still be picked on any day. Changing the rotation never changes past weeks.</p>
 ${inWeek?'':'<button class="btn ghost full" data-a="rotWed" style="margin:0 0 10px">Put it on Wednesdays</button>'}
 ${r.order.map((id,i)=>{const e=EMOM(id);return `<section class="slot"><div class="slot-h"><span class="slot-n">${i+1}</span><div class="slot-t"><b>${esc(e?e.name:id)}</b><small>${id===cur?'This week':`In ${((i-r.order.indexOf(cur))%r.order.length+r.order.length)%r.order.length} week(s)`}</small></div></div>
  <div class="slot-tools"><button class="ib" data-a="rotUp" data-i="${i}" ${i===0?'disabled':''} aria-label="Move up">${UP}</button><button class="ib" data-a="rotDown" data-i="${i}" ${i===r.order.length-1?'disabled':''} aria-label="Move down">${DOWN}</button><button class="ib" data-a="rotNow" data-i="${i}" ${id===cur?'disabled':''}>This week</button><button class="ib bad" data-a="rotRm" data-i="${i}">Remove</button></div></section>`}).join('')||'<p class="muted small">Empty — Wednesday falls back to “conditioning, your pick”.</p>'}
 ${avail.length?`<div class="mhead">Add to the rotation</div><div class="chips">${avail.map(id=>`<button class="chip" data-a="rotAdd" data-v="${esc(id)}">+ ${esc(EMOM(id).original?`EMOM ${EMOM(id).n}`:EMOM(id).short||id)}</button>`).join('')}</div>`:''}
 ${saveBar()}`}

/* ---------- Training Profile ---------- */
const RULE_PARAMS={exTag:['tag'],exPat:['pat'],exEq:['eq'],reqTag:['pat','tag'],preSport:['sport']};
function ruleLabel(r){const n=(r.ids||[]).map(exName);
 switch(r.t){case'exEx':return n.length?`Never: ${n.join(', ')}`:'Never use these exercises';case'exTag':return `Avoid ${(TAGS[r.tag]||r.tag||'').toLowerCase()} exercises`;case'exPat':return `No ${(PATTERNS[r.pat]||r.pat||'').toLowerCase()}`;case'exEq':return `No ${(EQUIP[r.eq]||r.eq||'').toLowerCase()}`;
  case'reqTag':return `${PATTERNS[r.pat]||r.pat}: ${(TAGS[r.tag]||r.tag||'').toLowerCase()} only`;case'preSport':return `Go easy on legs the day before ${(SPORTS[r.sport]||r.sport||'').toLowerCase()}`;
  case'anchor':return n.length?`Keep: ${n.join(', ')}`:'Keep these exercises';case'mainLift':return n.length?`Main lift: ${n.join(', ')}`:'Main lift';default:return RULE_TYPES[r.t]?.l||'Rule'}}
function ruleCard(r,i){const t=RULE_TYPES[r.t]||{l:r.t},hasEx=['exEx','anchor','mainLift'].includes(r.t),hard=ruleHard(r),enf=['exEx','exTag','exPat','exEq','reqTag','lowBack','simple','preSport'].includes(r.t);
 return `<section class="slot"><div class="lblrow">${esc(t.l)}</div>${inp(`rules.${i}.label`,r.label,ruleLabel(r),{label:'Rule label'})}
 ${hasEx?`<div class="chips">${(r.ids||[]).map(id=>`<button class="chip on" data-a="ruleExRm" data-i="${i}" data-v="${esc(id)}" aria-label="Remove ${esc(exName(id))}">${esc(exName(id))} ✕</button>`).join('')}<button class="chip" data-a="ruleExAdd" data-i="${i}">+ Exercise</button></div>`:''}
 ${enf?`<div class="seg" role="group" style="margin-top:8px"><button class="${hard?'on':''}" data-a="ruleHard" data-i="${i}" data-v="1">Never suggest</button><button class="${hard?'':'on'}" data-a="ruleHard" data-i="${i}" data-v="0">Warn only</button></div>`:`<p class="muted small" style="margin:6px 0 0">${r.t==='anchor'?'You\'re asked before swapping or removing these.':r.t==='mainLift'?'Swapping it shows a reminder; alternatives keep its role.':''}</p>`}
 <div class="slot-tools" style="grid-template-columns:1fr"><button class="ib bad" data-a="ruleRm" data-i="${i}">Remove rule</button></div></section>`}
function viewTp(){const t=S.ed.obj;
 return `${sessionHeader('Training Profile',activeProfile().name)}
 <p class="muted small" style="margin-top:0">Used by swaps (and later by AI suggestions) for this profile only — nobody else's rules apply to you, and yours don't apply to them.</p>
 <section class="card"><label class="lbl">Goals</label>${area('goals',t.goals,'What are you training for?')}
 <label class="lbl">Priorities</label>${chipSet('tpChip','focus',FOCUS,t.focus)}
 <label class="lbl">Sports</label>${chipSet('tpChip','sports',TP_SPORTS,t.sports)}${inp('sportNotes',t.sportNotes,'e.g. surfing (beginner), soccer on Sundays',{label:'Sport notes'})}
 <label class="lbl">Experience</label><div class="seg" role="group">${[['beginner','Beginner'],['intermediate','Intermediate'],['advanced','Advanced']].map(([v,l])=>`<button class="${t.experience===v?'on':''}" data-a="tpSeg" data-f="experience" data-v="${v}">${l}</button>`).join('')}</div>
 <div class="grid2"><div><label class="lbl">Days / week</label><div class="stepper"><button data-a="tpNum" data-f="daysPerWeek" data-v="-1" aria-label="Fewer days">−</button><b>${t.daysPerWeek||3}</b><button data-a="tpNum" data-f="daysPerWeek" data-v="1" aria-label="More days">+</button></div></div>
 <div><label class="lbl">Session length</label><select data-in="ed" data-p="sessionMin" aria-label="Session length">${[30,45,60,75,90].map(m=>`<option value="${m}" ${+t.sessionMin===m?'selected':''}>${m} min</option>`).join('')}</select></div></div></section>
 <section class="card"><h3>Equipment you have</h3>${chipSet('tpChip','equipment',EQUIP,t.equipment)}<p class="muted small" style="margin-bottom:0">Swaps never suggest exercises that need equipment you haven't ticked.</p></section>
 <div class="mhead">Rules &amp; constraints</div>${(t.rules||[]).map(ruleCard).join('')}
 <button class="btn ghost full" data-a="ruleAdd" style="margin-top:0">+ Add a rule</button>
 <section class="card" style="margin-top:12px"><label class="lbl">Other notes &amp; preferences</label>${area('notes',t.notes,'Injuries, preferences, anything a coach should know')}
 <label class="lbl">Schedule notes</label>${area('schedule',t.schedule,'e.g. soccer Sundays, surf when there are waves')}</section>
 ${saveBar()}`}
async function ruleAdd(){const t=await sheet({title:'Add a rule',actions:[...Object.entries(RULE_TYPES).map(([k,v])=>({label:v.l,v:k})),{label:'Cancel',v:null}]});if(!t)return;
 const r={id:'r'+uid().slice(-6),t};const pick=async(title,opts)=>sheet({title,actions:[...Object.entries(opts).map(([k,l])=>({label:l,v:k})),{label:'Cancel',v:null}]});
 for(const p of RULE_PARAMS[t]||[]){const v=await pick({tag:t==='reqTag'?'…must be':'Which type?',pat:'Which movement pattern?',eq:'Which equipment?',sport:'Which sport?'}[p],{tag:TAGS,pat:PATTERNS,eq:EQUIP,sport:SPORTS}[p]);if(!v)return;r[p]=v}
 if(['exEx','anchor','mainLift'].includes(t))r.ids=[];r.label=ruleLabel(r);S.ed.obj.rules=[...(S.ed.obj.rules||[]),r];markDirty();render();
 if(r.ids){S.pickEx={mode:'rule',i:S.ed.obj.rules.length-1};S.libQ='';edGo('exPick')}}

/* ---------- mobility / warm-up lists ---------- */
function viewListEd(){const e=S.ed,l=e.obj,title=e.key==='mobility'?'Mobility routine':'Soccer warm-up';
 return `${sessionHeader(title,'Checklist shown during '+(e.key==='mobility'?'surf and recovery sessions':'soccer'))}
 ${l.map((m,i)=>`<section class="slot"><div class="grid2"><div><div class="lblrow">Drill</div>${inp(`${i}.n`,m.n,'Drill',{label:'Drill'})}</div><div><div class="lblrow">Dose</div>${inp(`${i}.d`,m.d,'e.g. 8/side',{label:'Dose'})}</div></div>
  <div class="slot-tools" style="grid-template-columns:1fr 1fr 1fr"><button class="ib" data-a="liUp" data-i="${i}" ${i===0?'disabled':''} aria-label="Move up">${UP}</button><button class="ib" data-a="liDown" data-i="${i}" ${i===l.length-1?'disabled':''} aria-label="Move down">${DOWN}</button><button class="ib bad" data-a="liRm" data-i="${i}">Remove</button></div></section>`).join('')}
 <button class="btn ghost full" data-a="liAdd" style="margin-top:0">+ Add drill</button>
 <button class="btn ghost full" data-a="liReset">Reset to the original list</button>${saveBar()}`}

/* ---------- version history ---------- */
function viewVers(){const vs=[...(S.versions[S.pid]||[])].reverse(),cur=P();
 return `${sessionHeader('Version history','Every saved change to your program')}
 <p class="muted small" style="margin-top:0">Restoring a version saves it as a new version, so nothing is ever lost — including the one you're on now. Logged sessions are never affected.</p>
 <section class="card"><div class="row-b"><b>v${cur.version} · current</b><span class="muted small">${esc(fmtAgo(cur.updatedAt))}</span></div><p class="small muted" style="margin:4px 0 0">${esc(cur.label||'')}</p>
 ${vs.length?'<button class="btn ghost sm full" data-a="verUndo" style="margin-top:10px">Undo last change</button>':''}</section>
 ${vs.map((v,k)=>{const open=S.verOpen===k,ch=open?diffPrograms(cur,v.program):[];
  return `<section class="card"><button class="row-b" style="width:100%;background:none;border:0;color:var(--tx);font-family:inherit;text-align:left;padding:0;cursor:pointer;min-height:44px" data-a="verToggle" data-k="${k}" aria-expanded="${open}"><span><b>v${esc(v.v)}</b> <span class="muted small">· ${esc(fmtAgo(v.at))}</span><br><small class="muted">${esc(v.label||'')}</small></span><span class="chev" style="${open?'transform:rotate(-135deg)':''}"></span></button>
  ${open?`<div class="mhead" style="margin-top:10px">Restoring this would change</div>${ch.length?`<ul class="diff">${ch.slice(0,40).map(c=>`<li><span class="dt ${c.type}">${c.type}</span>${esc(c.text)}</li>`).join('')}</ul>`:'<p class="muted small">Nothing — it matches your current program.</p>'}
   <button class="btn warm full" data-a="verRestore" data-k="${k}" ${ch.length?'':'disabled'}>Restore v${esc(v.v)}</button>`:''}</section>`}).join('')||'<p class="muted small">No earlier versions yet. They appear here as soon as you save a change.</p>'}`}

/* ---------- program import / export (JSON, app schema) ---------- */
function exportProgram(){const p=P(),used=new Set();p.dayOrder.forEach(id=>(DAY(id)?.ex||[]).forEach(s=>used.add(canon(s.exId))));
 const custom=(S.meta.customExercises||[]).filter(c=>used.has(c.id));
 deliver(`hybrid-athlete-program-${localDate()}.json`,JSON.stringify({app:'hybrid-athlete',type:'program',schema:PROGRAM_SCHEMA,exportedAt:new Date().toISOString(),program:p,exercises:custom},null,2),'application/json')}
const PROG_EXAMPLE=`{
  "app": "hybrid-athlete", "type": "program",
  "program": {
    "days": [{ "name": "Lower A", "focus": "Glutes",
      "ex": [{ "name": "Hip thrust", "sets": 3, "reps": "8–10" },
             { "exId": "romaniandeadlift", "sets": 3, "reps": "6–8", "rest": 150 }] }],
    "emoms": [{ "name": "Core EMOM", "rounds": 4,
      "st": [{ "name": "Plank", "target": "30 sec" }] }]
  }
}`;
function viewProgIO(){return `${sessionHeader('Import / export program','JSON in the app\'s own format')}
 ${setRow('pasteOpen','📋','Paste a workout','From Claude, notes or any text or file — no AI needed')}
 <section class="card"><h3>Export</h3><p class="muted small">Your days, EMOMs, rotation, weekly schedule and lists, plus any custom exercises they use. Workout history isn't included — that's in the full backup under History.</p><button class="btn primary full" data-a="progExport">Export program JSON</button></section>
 ${typeof aiImportCard==='function'?aiImportCard():''}
 <section class="card"><h3>Import</h3><p class="muted small">You'll see a preview with every change, any exercise that couldn't be matched to the library, and anything that breaks your rules — nothing changes until you confirm. Your current program stays in version history.</p>
 <label class="btn ghost full" for="progf">Choose a JSON file</label><input id="progf" class="vh" type="file" accept=".json,application/json" data-in="progImport">
 <details class="cue"><summary>Format</summary><pre class="code">${esc(PROG_EXAMPLE)}</pre><p class="small muted">Exercises can be given by <b>exId</b> (library ID) or <b>name</b> (matched against names and aliases). Days and EMOMs can be an array or an object keyed by ID. Optional: week (7 arrays), rotation, mobility, warmup.</p></details></section>`}
// loose input (arrays or objects, names or IDs) → a program, plus what got matched/created/flagged
function parseProgramInput(d){const src=d&&d.program&&typeof d.program==='object'?d.program:d;if(!src||typeof src!=='object')return null;
 const fileEx=new Map((Array.isArray(d.exercises)?d.exercises:[]).filter(x=>x&&x.id&&x.name).map(x=>[String(x.id),x]));
 const notes=[],created=new Map();
 const resolve=s=>{const key=String(s.exId||s.id||'');let x=key&&EX(key);if(x)return x.id;
  const nm=String(s.name||s.exercise||(fileEx.get(key)||{}).name||key).trim();if(!nm)return null;x=findEx(nm);if(x){if(norm(nm)!==norm(x.name))notes.push({type:'mapped',text:`“${nm}” → ${x.name}`});return x.id}
  const fx=fileEx.get(key);if(fx){created.set(fx.id,{...EXDEF,...fx});notes.push({type:'new',text:`${fx.name} — added from the file's exercise list`});return fx.id}
  const ck=norm(nm);for(const[id,c]of created)if(norm(c.name)===ck)return id;
  const m=matchEx(nm);if(m&&m.x){notes.push({type:'mapped',text:`“${nm}” → ${m.x.name}`});return m.x.id}
  if(m&&m.base){const b=m.base,id='x_'+(ck.slice(0,24)||'ex')+'_'+uid().slice(-4);
   created.set(id,{...EXDEF,id,name:nm.slice(0,60),pm:[...(b.pm||[])],sm:[...(b.sm||[])],pat:[...(b.pat||[])],kind:b.kind,role:b.role,fat:b.fat,lb:b.lb,sport:[...(b.sport||[])],tags:(b.tags||[]).filter(t=>t!=='machine'),eq:m.eq&&m.eq.length?m.eq:[...(b.eq||[])],cue:''});
   notes.push({type:'new',text:`${nm} — added as your own exercise, based on ${b.name} (so swaps and muscle groups work)`});return id}
  const id='x_'+(ck.slice(0,24)||'ex')+'_'+uid().slice(-4);created.set(id,{...EXDEF,id,name:nm,pat:[],pm:[],unmapped:true});notes.push({type:'unsure',text:`“${nm}” isn't in the library — it'll be added as your own exercise. Edit its details later so swaps can use it.`});return id};
 const arr=v=>Array.isArray(v)?v:v&&typeof v==='object'?Object.entries(v).map(([id,o])=>({id,...o})):[];
 const days={},dayOrder=[],emoms={},emomOrder=[];
 arr(src.days).forEach((dd,i)=>{if(!dd)return;const id=String(dd.id||String.fromCharCode(65+i));const ex=arr(dd.ex||dd.exercises).map(s=>{const exId=resolve(s);return exId?{exId,sets:s.sets,reps:s.reps,rest:s.rest,cue:s.cue,notes:s.notes,role:s.role,carry:s.carry}:null}).filter(Boolean);
  days[id]={id,name:dd.name||`Day ${id}`,short:dd.short,dur:dd.dur||dd.duration,focus:dd.focus,notes:dd.notes,warmup:dd.warmup||DEFAULT_WARMUP_TXT,ex};dayOrder.push(id)});
 arr(src.emoms).forEach((e,i)=>{if(!e)return;const id=String(e.id||'M'+(i+1));emoms[id]={...e,id,st:arr(e.st||e.stations).map(s=>({...s,name:String(s.name||s.exercise||'Station'),target:String(s.target??s.reps??'')}))};emomOrder.push(id)});
 const prog=normalizeProgram({days,dayOrder,emoms,emomOrder,week:src.week,rotation:src.rotation,mobility:src.mobility,warmup:src.warmup});
 if(!prog||(!dayOrder.length&&!emomOrder.length))return null;
 return{prog,hasWeek:validWeek(src.week),hasRot:!!(src.rotation&&Array.isArray(src.rotation.order)),hasLists:Array.isArray(src.mobility)||Array.isArray(src.warmup),notes,created:[...created.values()]}}
function buildImport(){const I=S.imp,cur=clone(P()),src=I.parsed.prog;let next;
 if(I.mode==='replace'){next={...cur,days:src.days,dayOrder:src.dayOrder,emoms:src.emoms,emomOrder:src.emomOrder};
  if(I.parsed.hasWeek)next.week=src.week;else next.week=cur.week.map(d=>d.filter(it=>it.kind!=='strength'||src.days[it.ref]));
  if(I.parsed.hasRot)next.rotation=src.rotation;else next.rotation={...cur.rotation,order:cur.rotation.order.filter(id=>src.emoms[id])};
  if(I.parsed.hasLists){next.mobility=src.mobility;next.warmup=src.warmup}}
 else{next=cur;const map={};
  src.dayOrder.forEach(id=>{let nid=id;if(next.days[nid])nid=newDayId(next);map[id]=nid;next.days[nid]={...src.days[id],id:nid};next.dayOrder.push(nid)});
  src.emomOrder.forEach(id=>{let nid=id;if(next.emoms[nid])nid=newEmomId(next);next.emoms[nid]={...src.emoms[id],id:nid,original:false};next.emomOrder.push(nid)})}
 return normalizeProgram(next)}
function importProgramData(d){const parsed=parseProgramInput(d);if(!parsed){toast('No days or EMOMs found in that file');return}
 S.imp={parsed,mode:'add'};S.vstack=S.vstack||[];if(S.view!=='progIO'){S.tab='lib'}edGo('progImp')}
function impContents(pa){const src=pa.prog,nm=id=>(EX(id)||pa.created.find(c=>c.id===id)||{name:id}).name;
 return src.dayOrder.map(id=>{const d=src.days[id];return `<section class="card"><b>${esc(d.name)}</b>${d.dur?` <span class="muted small">· ${esc(d.dur)}</span>`:''}<ol class="small" style="margin:8px 0 0;padding-left:20px">${d.ex.map(s=>`<li>${esc(nm(s.exId))} — ${s.sets} × ${esc(s.reps)}${s.rest?` · rest ${s.rest<120?s.rest+' s':s.rest/60+' min'}`:''}${s.notes?` <span class="muted">· ${esc(s.notes)}</span>`:''}</li>`).join('')}</ol>${d.warmup&&d.warmup!==DEFAULT_WARMUP_TXT?`<p class="muted small" style="margin:6px 0 0">Warm-up: ${esc(d.warmup)}</p>`:''}</section>`}).join('')
 +src.emomOrder.map(id=>{const e=src.emoms[id];return `<section class="card"><b>${esc(e.name)}</b> <span class="muted small">· ${e.rounds} rounds</span><ol class="small" style="margin:8px 0 0;padding-left:20px">${e.st.map(s=>`<li>${esc(s.name)}${s.target?` — ${esc(s.target)}`:''}</li>`).join('')}</ol></section>`}).join('')}
function viewProgImp(){const I=S.imp,next=buildImport(),ch=next?diffPrograms(P(),next):[],src=I.parsed.prog;
 const iss=next?programIssues(next):{},conf=Object.entries(iss).filter(([id])=>src.days[id]||I.mode==='add').flatMap(([id,l])=>l.map(o=>`${next.days[id].name} · ${exName(next.days[id].ex[o.i].exId)}: ${o.v.map(v=>v.label).join(', ')}`));
 return `${sessionHeader('Import preview','Nothing changes until you confirm')}
 <section class="card"><p class="small" style="margin-top:0">Found <b>${src.dayOrder.length}</b> strength day${src.dayOrder.length===1?'':'s'} and <b>${src.emomOrder.length}</b> EMOM${src.emomOrder.length===1?'':'s'}.</p>
 ${seg('impMode',[['add','Add to my program'],['replace','Replace days & EMOMs']],I.mode)}
 <p class="muted small" style="margin-bottom:0">${I.mode==='add'?'Your days, EMOMs and schedule stay; the imported ones are added alongside.':'Your current days and EMOMs are replaced (the current program stays in version history).'+(I.parsed.hasWeek?' The file\'s weekly schedule is used too.':' Your weekly schedule is kept.')}</p></section>
 ${I.from==='paste'?impContents(I.parsed):''}
 ${I.parsed.notes.length?`<div class="mhead">Exercise matching</div><ul class="diff">${I.parsed.notes.map(n=>`<li><span class="dt ${n.type==='unsure'?'remove':n.type==='new'?'add':'edit'}">${n.type==='unsure'?'unsure':n.type}</span>${esc(n.text)}</li>`).join('')}</ul>`:''}
 ${conf.length?`<div class="mhead">Against your rules</div>${conf.map(c=>`<div class="warn">⚠ ${esc(c)}</div>`).join('')}`:''}

 <div class="mhead">Changes (${ch.length})</div>${ch.length?`<ul class="diff">${ch.slice(0,60).map(c=>`<li><span class="dt ${c.type}">${c.type}</span>${esc(c.text)}</li>`).join('')}</ul>`:'<p class="muted small">No changes.</p>'}
 <button class="btn primary full big" data-a="impApply" ${ch.length?'':'disabled'}>Apply import</button><button class="btn ghost full" data-a="back">Cancel</button>`}

/* ---------- actions ---------- */
const _back=ACT.back,_tab=ACT.tab;
const moveIn=(a,i,d)=>{const j=i+d;if(j<0||j>=a.length)return false;[a[i],a[j]]=[a[j],a[i]];return true};
Object.assign(ACT,{
 back:D=>EDIT_VIEWS[S.view]?edBack():_back(D),
 tab:async D=>{if(S.ed&&S.ed.dirty&&EDIT_VIEWS[S.view]&&!await ask('Discard unsaved changes?',`Your edits to this ${edNoun()} haven't been saved.`,'Discard','danger'))return;S.ed=null;S.swap=null;S.pickEx=null;S.exEd=null;S.imp=null;S.vstack=[];_tab(D)},
 edSave:async()=>{const t=S.ed&&S.ed.type;let ok=false;
  if(t==='day')ok=await saveDay();else if(t==='emom')ok=await saveEmom();
  else if(t==='rot'){const r=S.ed.obj;ok=await saveProgram({...P(),rotation:clone(r)},`EMOM rotation: ${r.order.map(id=>EMOM(id)?.short||id).join(' → ')||'empty'}`,{freeze:true});if(ok){S.ed.dirty=false;toast('Rotation saved')}}
  else if(t==='tp'){const before=S.meta.training;S.meta.training={...clone(S.ed.obj),updatedAt:Date.now()};ok=await saveMeta('training','Couldn\'t save your Training Profile.');if(ok){S.ed.dirty=false;toast('Training Profile saved')}else S.meta.training=before}
  else if(t==='list'){const k=S.ed.key,l=S.ed.obj.map(m=>({n:String(m.n||'').trim(),d:String(m.d||'').trim()})).filter(m=>m.n);ok=await saveProgram({...P(),[k]:l},k==='mobility'?'Edited the mobility routine':'Edited the soccer warm-up');if(ok){S.ed.obj=clone(l);S.ed.dirty=false;toast('Saved')}}
  if(ok)render()},
 // hub
 dayEd:D=>{const d=DAY(D.id);if(!d)return;S.ed={type:'day',id:d.id,obj:clone(d),dirty:false};edGo('dayEd')},
 dayNew:()=>{const id=newDayId(P());S.ed={type:'day',id,isNew:true,dirty:true,obj:{id,name:'',short:'',dur:'45–60 min',focus:'',notes:'',warmup:DEFAULT_WARMUP_TXT,ex:[]}};edGo('dayEd')},
 emEd:D=>{const e=EMOM(D.id);if(!e)return;S.ed={type:'emom',id:e.id,obj:clone(e),dirty:false};edGo('emEd')},
 emNew:()=>{const id=newEmomId(P());S.ed={type:'emom',id,isNew:true,dirty:true,obj:{id,name:'',short:'',rounds:4,focus:'',finisher:null,rules:EMOM_RULES_V2,st:[{name:'Station 1',target:'8 reps'},{name:'Station 2',target:'8 reps'}]}};edGo('emEd')},
 rotEd:()=>{S.ed={type:'rot',obj:clone(P().rotation||{order:[],anchor:mondayOf()}),dirty:false};edGo('rotEd')},
 tpOpen:()=>{S.ed={type:'tp',obj:clone(S.meta.training||seedTraining(activeProfile().name)),dirty:false};edGo('tp')},
 exLibOpen:()=>{S.libQ='';S.libPat='';edGo('exLib')},
 listOpen:D=>{S.ed={type:'list',key:D.k,obj:clone(D.k==='mobility'?MOB():WARM()),dirty:false};edGo('listEd')},
 versOpen:()=>{S.verOpen=null;edGo('vers')},
 progIOOpen:()=>edGo('progIO'),
 // day editor
 edSets:D=>{const s=S.ed.obj.ex[+D.i];s.sets=Math.min(10,Math.max(1,(s.sets|0)+(+D.v)));markDirty();render()},
 edRole:D=>{const s=S.ed.obj.ex[+D.i];s.role=D.v;markDirty();render();const el=$('#slot-'+D.i+' details');if(el)el.open=true},
 edUp:D=>{if(moveIn(S.ed.obj.ex,+D.i,-1)){markDirty();render()}},
 edDown:D=>{if(moveIn(S.ed.obj.ex,+D.i,1)){markDirty();render()}},
 edRm:async D=>{const d=S.ed.obj,s=d.ex[+D.i];if(!s)return;const x=EX(s.exId),anc=anchorNotes(canon(s.exId),dayCtx(edProg(),d.id,d.ex));
  if(!await ask(`Remove ${x?x.name:s.exId}?`,`${anc.length?`It's one of your anchors (“${esc(anc[0])}”). `:''}Its history and PRs stay in Progress.`,'Remove','danger'))return;d.ex.splice(+D.i,1);markDirty();render()},
 edSwap:D=>{S.swap={i:+D.i,all:false};edGo('swap')},
 edAddEx:()=>{S.pickEx={mode:'add'};S.libQ='';S.libPat='';edGo('exPick')},
 swapAll:()=>{S.swap.all=true;render()},
 swapSearch:()=>{S.pickEx={mode:'swap',i:S.swap.i};S.libQ='';S.libPat='';edGo('exPick')},
 swapPick:D=>applySwap(D.id),
 dayStart:async()=>{if(S.ed.dirty&&!await ask('Start without saving?','The session uses the last saved version of this day.','Start'))return;const id=S.ed.obj.id;S.ed=null;S.vstack=[];openSession('strength',id,localDate())},
 daySched:()=>scheduleItem({kind:'strength',ref:S.ed.obj.id}),
 dayDup:()=>{const p=P(),id=newDayId(p),src=S.ed.obj;S.ed={type:'day',id,isNew:true,dirty:true,obj:{...clone(src),id,name:src.name+' (copy)'}};render()},
 dayDel:async()=>{const d=S.ed.obj;if(!await ask(`Delete ${d.name}?`,'Past sessions stay in History with their PRs. It\'s also taken off your weekly schedule (past weeks keep showing it). You can bring it back from version history.','Delete','danger'))return;
  const next=clone(P());delete next.days[d.id];next.dayOrder=next.dayOrder.filter(x=>x!==d.id);next.week=next.week.map(items=>items.filter(it=>!(it.kind==='strength'&&it.ref===d.id)));
  if(await saveProgram(next,`Deleted ${d.name}`,{freeze:true})){S.ed=null;toast('Day deleted');S.vstack=[];S.tab='lib';go(null)}},
 // picker / library
 libPat:D=>{S.libPat=D.v;render()},
 exPicked:D=>exPicked(D.id),
 exOpen:D=>{const x=EX(D.id);if(!x)return;S.exEd={obj:exForm(x),isNew:false};edGo('exEd')},
 exNew:()=>{S.exEd={obj:exForm({...EXDEF,id:'',name:S.libQ&&!findEx(S.libQ)?S.libQ:'',pat:[],pm:[],eq:['bodyweight']}),isNew:true};edGo('exEd')},
 exChip:D=>{const x=S.exEd.obj,a=new Set(x[D.f]||[]);a.has(D.v)?a.delete(D.v):a.add(D.v);x[D.f]=[...a];render()},
 exSeg:D=>{S.exEd.obj[D.f]=D.f==='lb'?+D.v:D.v;render()},
 exSave:()=>exSave(),
 exReset:async()=>{const x=S.exEd.obj;if(!await ask('Reset to the built-in version?','Your edits to this exercise are removed. History is unaffected.','Reset'))return;if(await saveCustom((S.meta.customExercises||[]).filter(c=>c.id!==x.id))){toast('Reset');S.exEd=null;edBack()}},
 exDel:async()=>{const x=S.exEd.obj,used=P().dayOrder.some(id=>(DAY(id)?.ex||[]).some(s=>canon(s.exId)===x.id));
  if(used){toast('It\'s used in your program — remove it from those days first');return}
  if(!await ask(`Delete ${x.name}?`,'Logged sessions keep its name and sets.','Delete','danger'))return;if(await saveCustom((S.meta.customExercises||[]).filter(c=>c.id!==x.id))){toast('Deleted');S.exEd=null;edBack()}},
 // EMOM editor
 emRounds:D=>{const x=S.ed.obj;x.rounds=Math.min(30,Math.max(1,x.rounds+(+D.v)));markDirty();render()},
 emFlag:D=>{const x=S.ed.obj;x[D.f]=!x[D.f];markDirty();render()},
 stUp:D=>{if(moveIn(S.ed.obj.st,+D.i,-1)){markDirty();render()}},
 stDown:D=>{if(moveIn(S.ed.obj.st,+D.i,1)){markDirty();render()}},
 stRm:D=>{const st=S.ed.obj.st;if(st.length>1){st.splice(+D.i,1);markDirty();render()}},
 stAdd:()=>{S.ed.obj.st.push({name:'Station '+(S.ed.obj.st.length+1),target:''});markDirty();render()},
 stLib:D=>{S.pickEx={mode:'station',i:+D.i};S.libQ='';S.libPat='';edGo('exPick')},
 emEdStart:async()=>{if(S.ed.dirty&&!await ask('Start without saving?','The session uses the last saved version of this EMOM.','Start'))return;const id=S.ed.obj.id;S.ed=null;S.vstack=[];openSession('emom',id,localDate())},
 emEdSched:()=>scheduleItem({kind:'emom',ref:S.ed.obj.id}),
 emOrig:()=>{const id=S.ed.obj.id,e=SEED_EMOMS[id];if(!e)return;S.ed.obj={...clone(e),rules:EMOM_RULES_ORIG+' '+EMOM_HOWTO_ORIG};markDirty();render();toast('Original loaded — tap Save to keep it')},
 emDel:async()=>{const x=S.ed.obj;if(!await ask(`Delete ${x.name}?`,'Logged EMOM sessions stay in History. It\'s taken off the rotation and your weekly schedule (past weeks are unchanged). You can bring it back from version history.','Delete','danger'))return;
  const next=clone(P());delete next.emoms[x.id];next.emomOrder=next.emomOrder.filter(i=>i!==x.id);next.rotation.order=next.rotation.order.filter(i=>i!==x.id);next.week=next.week.map(items=>items.filter(it=>!(it.kind==='emom'&&it.ref===x.id)));
  if(await saveProgram(next,`Deleted ${x.name}`,{freeze:true})){S.ed=null;toast('EMOM deleted');S.vstack=[];S.tab='lib';go(null)}},
 // rotation
 rotUp:D=>{if(moveIn(S.ed.obj.order,+D.i,-1)){markDirty();render()}},
 rotDown:D=>{if(moveIn(S.ed.obj.order,+D.i,1)){markDirty();render()}},
 rotRm:D=>{S.ed.obj.order.splice(+D.i,1);markDirty();render()},
 rotAdd:D=>{S.ed.obj.order.push(D.v);markDirty();render()},
 rotNow:D=>{const r=S.ed.obj;r.anchor=addDays(mondayOf(),-7*(+D.i));markDirty();render()},
 rotWed:async()=>{const w=defaultWeek().map(d=>d.map(x=>({...x})));w[2]=[{kind:'rot'}];if(await setDefaultWeek(w,'Wednesday → EMOM rotation')){toast('Wednesday now follows the rotation');render()}},
 // training profile
 tpChip:D=>{const t=S.ed.obj,a=new Set(t[D.f]||[]);a.has(D.v)?a.delete(D.v):a.add(D.v);t[D.f]=[...a];markDirty();render()},
 tpSeg:D=>{S.ed.obj[D.f]=D.v;markDirty();render()},
 tpNum:D=>{const t=S.ed.obj;t[D.f]=Math.min(7,Math.max(1,(t[D.f]||3)+(+D.v)));markDirty();render()},
 ruleAdd:()=>ruleAdd(),
 ruleRm:D=>{S.ed.obj.rules.splice(+D.i,1);markDirty();render()},
 ruleHard:D=>{S.ed.obj.rules[+D.i].hard=D.v==='1';markDirty();render()},
 ruleExAdd:D=>{S.pickEx={mode:'rule',i:+D.i};S.libQ='';S.libPat='';edGo('exPick')},
 ruleExRm:D=>{const r=S.ed.obj.rules[+D.i];r.ids=(r.ids||[]).filter(x=>x!==D.v);if(!r.labelEdited)r.label=ruleLabel(r);markDirty();render()},
 // lists
 liUp:D=>{if(moveIn(S.ed.obj,+D.i,-1)){markDirty();render()}},
 liDown:D=>{if(moveIn(S.ed.obj,+D.i,1)){markDirty();render()}},
 liRm:D=>{S.ed.obj.splice(+D.i,1);markDirty();render()},
 liAdd:()=>{S.ed.obj.push({n:'',d:''});markDirty();render()},
 liReset:()=>{S.ed.obj=clone(S.ed.key==='mobility'?SEED_MOBILITY:SEED_WARMUP);markDirty();render()},
 // versions
 verToggle:D=>{S.verOpen=S.verOpen===+D.k?null:+D.k;render()},
 verRestore:async D=>{const v=[...(S.versions[S.pid]||[])].reverse()[+D.k];if(!v)return;
  if(!await ask(`Restore v${v.v}?`,'It\'s saved as a new version, so your current program stays in history too. Past weeks and logged sessions don\'t change.','Restore'))return;
  if(await saveProgram(clone(v.program),`Restored v${v.v}`,{freeze:true})){S.verOpen=null;toast(`Restored v${v.v} · now v${P().version}`);render()}},
 verUndo:async()=>{const vs=S.versions[S.pid]||[],v=vs[vs.length-1];if(!v)return;const ch=diffPrograms(P(),v.program);
  if(!await ask('Undo the last change?',`${esc(P().label||'')}${ch.length?`<br><br>${ch.slice(0,5).map(c=>esc(c.text)).join('<br>')}`:''}`,'Undo'))return;
  if(await saveProgram(clone(v.program),`Undid: ${P().label||'last change'}`,{freeze:true})){toast('Undone');render()}},
 // import / export
 progExport:()=>exportProgram(),
 impMode:D=>{S.imp.mode=D.v;render()},
 impApply:async()=>{const I=S.imp,next=buildImport();if(!next)return;
  if(I.parsed.created.length){const have=new Set((S.meta.customExercises||[]).map(c=>c.id));if(!await saveCustom([...(S.meta.customExercises||[]),...I.parsed.created.filter(c=>!have.has(c.id)).map(c=>({...c,createdAt:Date.now()}))],'Couldn\'t add the new exercises — nothing was imported.'))return}
  if(await saveProgram(next,`Imported a program (${I.mode==='add'?'added':'replaced'} ${I.parsed.prog.dayOrder.length} day${I.parsed.prog.dayOrder.length===1?'':'s'}, ${I.parsed.prog.emomOrder.length} EMOM${I.parsed.prog.emomOrder.length===1?'':'s'})`,{freeze:I.mode==='replace'})){S.imp=null;S.vstack=[];toast(`Imported · program v${P().version}`);S.tab='lib';go(null)}}});
// the generic "seg" action in app.js handles session fields; route the import-mode segment here
const _seg=ACT.seg;ACT.seg=D=>D.k==='impMode'?ACT.impMode(D):_seg(D);

/* ---------- field input for editors ---------- */
function onEdField(ev){const el=ev.target,k=el.dataset&&el.dataset.in;if(!EDIT_IN.has(k))return;
 if(k==='progImport'){if(ev.type==='change'&&el.files&&el.files[0]){const f=el.files[0];el.value='';f.text().then(t=>{let d;try{d=JSON.parse(t)}catch(e){toast('That file isn\'t valid JSON');return}importProgramData(d)})}return}
 if(k==='libq'){S.libQ=el.value;const r=$('#lib-res');if(r)r.innerHTML=exResults(S.view==='exLib'?'exOpen':'exPicked',S.view==='exPick'?pickCtx():null);return}
 if(k==='exf'){if(!S.exEd)return;const p=el.dataset.p;S.exEd.obj[p]=p==='rest'?(num(el.value)||null):el.value;return}
 if(k==='ed'&&S.ed){const p=el.dataset.p;let v=el.value;if(/\.rest$/.test(p))v=num(v)||null;else if(p==='sessionMin')v=num(v)||60;
  const target=S.ed.type==='list'?S.ed.obj:S.ed.obj;setPath(target,p,v);
  if(/\.unit$/.test(p)){const i=+p.split('.')[1],st=S.ed.obj.st[i];if(v){st.load=true;st.unit=v}else{delete st.load;delete st.unit}}
  if(/^rules\.\d+\.label$/.test(p))S.ed.obj.rules[+p.split('.')[1]].labelEdited=true;
  markDirty()}}
document.addEventListener('input',onEdField);document.addEventListener('change',onEdField);

// boot() runs from the end of sync.js, the last script
