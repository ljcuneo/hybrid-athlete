'use strict';
/* =========================================================================
   Hybrid Athlete · profiles: switcher, manage, onboarding (templates), activity-only profiles.
   Every profile has its own program, version history, Training Profile, logs, PRs, weigh-ins,
   schedule changes and in-progress session. The exercise library is shared.
   ========================================================================= */
const PCOLORS=['#7ee0c3','#73b9ff','#ff9ecf','#ffb257','#b8a2ff','#c4e86b'];
const GOALS={strength:'Get stronger',muscle:'Build muscle',lean:'Get leaner',glutes:'Glutes & legs',endurance:'Fitness & endurance',mobility:'Move better',sport:'Sport performance',health:'General health'};
const LIMITS={
 lowback:{l:'Lower back',rules:[{t:'lowBack',label:'Go easy on the lower back — no heavy spinal loading'}]},
 knees:{l:'Knees',rules:[{t:'exTag',tag:'jumping',label:'No jumping or impact'},{t:'exTag',tag:'deepknee',label:'Careful with deep knee bends',hard:false}]},
 shoulders:{l:'Shoulders',rules:[{t:'exPat',pat:'vpush',label:'Careful with overhead pressing',hard:false},{t:'exPat',pat:'dip',label:'No dips',hard:false}]},
 simple:{l:'Keep it simple',rules:[{t:'simple',label:'Keep it simple — no technique-heavy lifts'}]},
 nobarbell:{l:'No barbell',rules:[{t:'exEq',eq:'barbell',label:'No barbell lifts'}]}};
const EQ_PRESETS={gym:['Full gym',Object.keys(EQUIP)],db:['Dumbbells & bench',['dumbbell','bench','bodyweight','band','pullupbar','box','abwheel']],kb:['Kettlebells at home',['kettlebell','bodyweight','band','pullupbar','abwheel']],bw:['Bodyweight',['bodyweight','band','pullupbar']]};
const profById=id=>(S.meta.profiles||[]).find(p=>p.id===id);
const initial=n=>(String(n||'?').trim().charAt(0)||'?').toUpperCase();

/* ---------- header chip + menu ---------- */
function profChip(){const p=activeProfile(),b=typeof Sync!=='undefined'?Sync.badge():null;
 return `<button class="pchip" data-a="profMenu" aria-label="Profile: ${esc(p.name)}. Switch profile"><span class="pdot" style="background:${esc(p.color||PCOLORS[0])}">${esc(initial(p.name))}</span><b>${esc(p.name)}</b><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>${b?`<span class="sdot ${b}" title="${b==='err'?'Sync problem':'Changes waiting to sync'}"></span>`:''}</button>`}
async function profMenu(){const ps=S.meta.profiles||[];
 const c=await sheet({title:'Profiles',body:'Each profile has its own program, history, PRs and in-progress session.',actions:[
  ...ps.map(p=>({label:`${p.id===S.pid?'✓ ':''}${p.name}${p.type==='activity'?' · activity':''}`,v:'sw:'+p.id,cls:p.id===S.pid?'primary':''})),
  {label:'+ New profile',v:'new'},{label:'Manage profiles',v:'manage'},{label:typeof Sync!=='undefined'&&Sync.user?`Account & sync · ${Sync.user.email}`:'Account & sync',v:'acct'},{label:'Cancel',v:null}]});
 if(!c)return;if(c.startsWith('sw:'))return switchProfile(c.slice(3));
 if(c==='new')return onbStart(null);if(c==='manage')return edGo('profiles');if(c==='acct')return edGo('acct')}

/* ---------- switching (never mixes data: everything is loaded per profile) ---------- */
async function switchProfile(pid){const target=profById(pid);if(!target||pid===S.pid)return;
 const d=S.draft;
 if(d){const t=d.kind==='emom'?d.emom.timer:d.kind==='run'?d.timer:null,running=!!(t&&t.start&&!t.pausedAt&&!t.done);
  const c=await sheet({title:`${activeProfile().name} has a session in progress`,body:`${esc(draftName(d))} stays saved on this device for ${esc(activeProfile().name)} — nothing goes into ${esc(target.name)}'s data. Switch back any time to finish it.${running?' Its timer is still running.':''}`,
   actions:[...(running?[{label:'Pause the timer and switch',v:'pause',cls:'warm'}]:[]),{label:`Switch to ${target.name}`,v:'go',cls:running?'':'primary'},{label:'Cancel',v:null}]});
  if(!c)return;if(c==='pause'){t.pausedAt=Date.now()}d.updatedAt=Date.now()}
 clearTimeout(saveT);saveT=null;if(d){try{await Store.putMeta('draft',d)}catch(e){return fail(e,'Couldn\'t save the session before switching.')}}
 S.rest=null;renderRest();wake(false);
 const changed=applyFlat(allLogs(),fullFlat(),pid);
 S.draft=validDraft(S.draft)?S.draft:null;S.rest=S.draft&&S.draft.rest&&S.draft.rest.end>Date.now()?S.draft.rest:null;
 if(changed){try{await Store.replaceAll();okSaved()}catch(e){fail(e)}}
 Object.assign(S,{ed:null,swap:null,pickEx:null,exEd:null,imp:null,vstack:[],detail:null,pick:null,progEx:null,openLog:null,weekMon:null,view:null,tab:'dash',hist:'all',histN:40});
 scrollTo(0,0);render();toast(`Switched to ${target.name}`)}

/* ---------- manage ---------- */
function viewProfiles(){const ps=S.meta.profiles||[],all=allLogs();
 return `${sessionHeader('Profiles','On this device'+(typeof Sync!=='undefined'&&Sync.user?' and in your account':''))}
 <p class="muted small" style="margin-top:0">Each profile keeps its own program, history, PRs, bodyweight, schedule and Training Profile. The exercise library is shared.</p>
 ${ps.map(p=>{const n=all.filter(l=>l.profileId===p.id).length;return `<section class="slot"><div class="slot-h"><span class="pdot big" style="background:${esc(p.color||PCOLORS[0])}">${esc(initial(p.name))}</span><div class="slot-t"><input type="text" data-in="prof" data-id="${esc(p.id)}" data-f="name" value="${esc(p.name)}" maxlength="40" aria-label="Profile name"><small>${p.type==='activity'?'Activity only':'Training'} · ${n} session${n===1?'':'s'}${p.id===S.pid?' · active':''}</small></div></div>
  <div class="chips">${PCOLORS.map(c=>`<button class="cdot ${p.color===c?'on':''}" style="background:${c}" data-a="profColor" data-id="${esc(p.id)}" data-v="${c}" aria-label="Colour"></button>`).join('')}</div>
  <div class="slot-tools" style="grid-template-columns:1fr 1fr 1fr">${p.id===S.pid?'<button class="ib" disabled>Active</button>':`<button class="ib" data-a="profSwitch" data-id="${esc(p.id)}">Switch</button>`}<button class="ib" data-a="profExport" data-id="${esc(p.id)}">Export</button><button class="ib bad" data-a="profDel" data-id="${esc(p.id)}" ${ps.length<=1?'disabled':''}>Delete</button></div></section>`}).join('')}
 <button class="btn primary full" data-a="onbNew">+ New profile</button>`}
async function saveProfiles(list,msg){const before=S.meta.profiles;S.meta.profiles=list;if(await saveMeta('profiles',msg||'Couldn\'t save the profile.'))return true;S.meta.profiles=before;return false}
async function updateProfile(id,patch){const list=(S.meta.profiles||[]).map(p=>p.id===id?{...p,...patch,updatedAt:Date.now()}:p);if(await saveProfiles(list)){if(id===S.pid&&patch.name&&S.meta.training){S.meta.training={...S.meta.training,name:patch.name}}return true}return false}
function profileBackup(id){const F=fullFlat(),prof=(F.profiles||[]).find(p=>p.id===id);if(!prof)return null;
 const f={...Object.fromEntries(Object.entries(F).filter(([k])=>k.startsWith(`p:${id}:`))),profiles:[prof],customExercises:F.customExercises||[]};
 return backupFromFlat(allLogs().filter(l=>l.profileId===id),f,APP_VERSION,Date.now())}
async function exportProfile(id){const b=profileBackup(id);if(!b)return false;const name=norm(profById(id).name)||'profile';
 const ok=await deliver(`hybrid-athlete-${name}-${localDate()}.json`,JSON.stringify(b,null,2),'application/json');if(ok)toast('Profile exported');return ok}
async function deleteProfile(id){const p=profById(id),ps=S.meta.profiles||[];if(!p)return;if(ps.length<=1){toast('You can\'t delete the only profile');return}
 const n=allLogs().filter(l=>l.profileId===id).length,acct=typeof Sync!=='undefined'&&Sync.linked();
 const c=await sheet({title:`Delete ${p.name}?`,body:`This removes the profile with its ${n} session${n===1?'':'s'}, program and version history, weigh-ins and Training Profile from this device${acct?' and from your account':''}. It can't be undone — export it first to keep a copy.`,
  actions:[{label:'Export first',v:'exp',cls:'primary'},{label:'Delete without exporting',v:'del',cls:'danger'},{label:'Cancel',v:null}]});
 if(c==='exp'){if(!await exportProfile(id))return;if(!await ask(`Delete ${p.name} now?`,'Your export has been saved.','Delete','danger'))return}else if(c!=='del')return;
 const F=fullFlat(),before={F:clone(F),L:allLogs().slice(),pid:S.pid};
 F.profiles=F.profiles.filter(x=>x.id!==id);Object.keys(F).forEach(k=>{if(k.startsWith(`p:${id}:`))delete F[k]});
 applyFlat(allLogs().filter(l=>l.profileId!==id),F,S.pid===id?F.profiles[0].id:S.pid);S.draft=validDraft(S.draft)?S.draft:null;
 try{await Store.replaceAll();okSaved();toast(`${p.name} deleted`)}catch(e){applyFlat(before.L,before.F,before.pid);fail(e,'Couldn\'t delete the profile — nothing was changed.')}
 render()}

/* ---------- onboarding (~1 minute) ---------- */
function onbStart(target){const t=target?profById(target):null;
 S.onb={step:1,target:target||null,a:{name:t&&t.name!=='Me'?t.name:'',type:'training',color:t&&t.color||PCOLORS[(S.meta.profiles||[]).length%PCOLORS.length],goals:[],goalTxt:'',days:3,len:60,eq:'gym',equipment:Object.keys(EQUIP),exp:'beginner',sports:[],limits:[],limitTxt:''},tpl:null,src:null};
 S.vstack=[];edGo('onb')}
function welcomeCard(){const p=activeProfile();if(!p.needsSetup||S.logs.length)return'';
 return `<section class="card hero st-today"><div class="eyebrow">Welcome</div><h2 class="hero-t">Set up your profile</h2><p class="muted small">About a minute: your goals, schedule, equipment and anything to avoid. Then start from a template, or build your own.</p><button class="btn primary full big" data-a="onbSelf">Set up my profile</button>
 ${typeof Sync!=='undefined'&&Sync.configured()?'<button class="btn ghost full" data-a="acctOpen">I already use the app — sign in</button>':''}</section>`}
function trainingFrom(a){const rules=[];a.limits.forEach(k=>(LIMITS[k]?.rules||[]).forEach(r=>rules.push({id:'r'+uid().slice(-6),...r})));
 return{name:a.name.trim(),goals:[...a.goals.map(g=>GOALS[g]),a.goalTxt.trim()].filter(Boolean).join('. '),sports:a.sports,sportNotes:'',experience:a.exp,daysPerWeek:a.days,sessionMin:a.len,
  equipment:a.equipment.length?a.equipment:['bodyweight'],focus:a.goals.includes('mobility')?['mobility']:[],rules,notes:a.limitTxt.trim(),schedule:'',updatedAt:Date.now()}}
function recommend(a){const r=[];if(a.goals.includes('glutes'))r.push('glutes');r.push(a.days>=4?'upperlower4':'fullbody3');if(!r.includes('glutes')&&a.days>=3)r.push('glutes');return r}
// the template, adapted to this person's equipment and limits by the swap engine — every change is listed
function adaptTemplate(tpl,tp){const prog=normalizeProgram({...clone(tpl.program),emoms:{},emomOrder:[],rotation:{order:[]}});const changes=[],left=[];
 prog.dayOrder.forEach(id=>{const d=prog.days[id];d.ex.forEach((s,i)=>{const x=EX(s.exId);if(!x)return;const ctx=dayCtx(prog,id,d.ex.filter((_,k)=>k!==i),tp);const v=violations(x,ctx).filter(w=>w.hard);if(!v.length)return;
  const r=swapCandidates(x.id,ctx).top[0];if(r){d.ex[i]={...s,exId:r.x.id};changes.push({day:d.name,from:x.name,to:r.x.name,why:v[0].why,reason:r.reason})}else left.push({day:d.name,ex:x.name,why:v[0].why})})});
 return{prog,changes,left}}
function onbProgram(){const o=S.onb,tp=trainingFrom(o.a);
 if(o.src&&o.src.startsWith('copy:')){const pid=o.src.slice(5),p=pid===S.pid?P():S.otherMeta[`p:${pid}:program`];const prog=normalizeProgram(clone(p));const changes=[],left=[];
  prog.dayOrder.forEach(id=>prog.days[id].ex.forEach((s,i)=>{const x=EX(s.exId),ctx=dayCtx(prog,id,prog.days[id].ex.filter((_,k)=>k!==i),tp),v=violations(x,ctx).filter(w=>w.hard);if(x&&v.length){const r=swapCandidates(x.id,ctx).top[0];if(r){prog.days[id].ex[i]={...s,exId:r.x.id,carry:undefined};changes.push({day:prog.days[id].name,from:x.name,to:r.x.name,why:v[0].why,reason:r.reason})}else left.push({day:prog.days[id].name,ex:x.name,why:v[0].why})}}));
  return{prog,changes,left,label:`Copied from ${profById(pid)?.name||'another profile'}`}}
 const tpl=TEMPLATES.find(t=>t.id===o.tpl)||TEMPLATES.find(t=>t.id==='blank');const r=adaptTemplate(tpl,tp);return{...r,label:`Started from “${tpl.name}”`}}
function viewOnb(){const o=S.onb,a=o.a,act=a.type==='activity';
 const chips=(f,opts)=>`<div class="chips">${Object.entries(opts).map(([k,l])=>`<button class="chip ${a[f].includes(k)?'on':''}" data-a="onbChip" data-f="${f}" data-v="${k}" aria-pressed="${a[f].includes(k)}">${esc(typeof l==='string'?l:l.l)}</button>`).join('')}</div>`;
 const segO=(f,opts)=>`<div class="seg" role="group">${opts.map(([v,l])=>`<button class="${String(a[f])===String(v)?'on':''}" data-a="onbSet" data-f="${f}" data-v="${v}">${l}</button>`).join('')}</div>`;
 if(o.step===1)return `${sessionHeader(o.target?'Set up your profile':'New profile','Step 1 of 2 · about a minute')}
  <section class="card"><label class="lbl" for="onbname">Name</label><input id="onbname" type="text" data-in="onb" data-f="name" value="${esc(a.name)}" placeholder="e.g. Sofia, or the dog's name" maxlength="40">
  <label class="lbl">Profile type</label>${segO('type',[['training','Training'],['activity','Activity only']])}
  <div class="chips" style="margin-top:12px">${PCOLORS.map(c=>`<button class="cdot ${a.color===c?'on':''}" style="background:${c}" data-a="onbSet" data-f="color" data-v="${c}" aria-label="Colour"></button>`).join('')}</div></section>
  ${act?'<section class="card"><p class="muted small" style="margin:0">Activity-only profiles log walks, runs, hikes, fetch and more — duration, distance and notes — with a weekly streak. No gym program.</p></section>':`
  <section class="card"><h3>Goals</h3>${chips('goals',GOALS)}<input type="text" style="margin-top:10px" data-in="onb" data-f="goalTxt" value="${esc(a.goalTxt)}" placeholder="Anything else? (optional)">
  <div class="grid2"><div><label class="lbl">Days per week</label><div class="stepper"><button data-a="onbNum" data-f="days" data-v="-1" aria-label="Fewer days">−</button><b>${a.days}</b><button data-a="onbNum" data-f="days" data-v="1" aria-label="More days">+</button></div></div>
  <div><label class="lbl">Session length</label><select data-in="onb" data-f="len" aria-label="Session length">${[30,45,60,75,90].map(m=>`<option value="${m}" ${a.len===m?'selected':''}>${m} min</option>`).join('')}</select></div></div>
  <label class="lbl">Experience</label>${segO('exp',[['beginner','New'],['intermediate','Some'],['advanced','Lots']])}</section>
  <section class="card"><h3>Equipment</h3><div class="opts">${Object.entries(EQ_PRESETS).map(([k,[l]])=>`<button class="opt ${a.eq===k?'on':''}" data-a="onbEq" data-v="${k}"><b>${esc(l)}</b></button>`).join('')}</div>
  <details class="cue"><summary>Fine-tune</summary>${chips('equipment',EQUIP)}</details></section>
  <section class="card"><h3>Sports</h3>${chips('sports',TP_SPORTS)}<h3 style="margin-top:16px">Anything to protect or avoid?</h3>${chips('limits',LIMITS)}
  <input type="text" style="margin-top:10px" data-in="onb" data-f="limitTxt" value="${esc(a.limitTxt)}" placeholder="Injuries or notes (optional)"><p class="muted small" style="margin-bottom:0">These become this profile's rules — they never apply to anyone else.</p></section>`}
  <button class="btn primary full big" data-a="onbNext">${act?'Create profile':'Next: choose a starting point'}</button>`;
 if(o.step===2){const rec=recommend(a),others=(S.meta.profiles||[]).filter(p=>p.type!=='activity'&&p.id!==o.target&&((p.id===S.pid?P():S.otherMeta[`p:${p.id}:program`])||{}).dayOrder?.length);
  const card=(id,title,sub,tag,dis)=>`<button class="opt ${dis?'dis':''}" style="width:100%;margin-bottom:8px;min-height:0;padding:14px" ${dis?'disabled':`data-a="onbPick" data-v="${esc(id)}"`}><b>${esc(title)}${tag?` <span class="pill ${tag==='Suggested'?'ok':''}" style="margin-left:4px">${tag}</span>`:''}</b><small>${esc(sub)}</small></button>`;
  return `${sessionHeader('Choose a starting point','Step 2 of 2')}
  <p class="muted small" style="margin-top:0">Templates are adapted to your equipment and limits — you'll see every change before anything is created. Everything stays editable.</p>
  ${TEMPLATES.filter(t=>t.type!=='activity'&&t.id!=='blank').sort((x,y)=>(rec.includes(y.id)?1:0)-(rec.includes(x.id)?1:0)).map(t=>card(t.id,t.name,t.sub,rec[0]===t.id?'Suggested':'')).join('')}
  ${others.map(p=>card('copy:'+p.id,`Copy ${p.name}'s program`,'Their days and schedule, adapted to your equipment and limits. Their rules and history aren\'t copied.')).join('')}
  ${typeof aiAvailable==='function'&&aiAvailable()?`<button class="opt ai-opt" style="width:100%;margin-bottom:8px;min-height:0;padding:14px" data-a="aiBuild" ${S.aiBusy?'disabled':''}><b>✨ Build with AI</b><small>A starter program written for your answers and limits, shown as a proposal you review before anything is created.</small></button>${aiBusyCard()}`:card('ai','Build with AI','Sign in under Account & sync and be online to have the AI write a starter program for these answers.','Needs sign-in',true)}
  ${card('blank','Blank program','Start empty and build your own days, or import a program file.')}
  <button class="btn ghost full" data-a="onbBack">Back</button>`}
 const r=onbProgram(),p=r.prog;
 return `${sessionHeader('Review','Nothing is created until you confirm')}
  ${r.changes.length?`<div class="mhead">Adapted for ${esc(a.name||'you')}</div><ul class="diff">${r.changes.map(c=>`<li><span class="dt swap">swap</span><span>${esc(c.day)}: ${esc(c.from)} → <b>${esc(c.to)}</b><br><small class="muted">${esc(c.why)}. ${esc(c.reason)}.</small></span></li>`).join('')}</ul>`:''}
  ${r.left.map(c=>`<div class="warn">⚠ ${esc(c.day)}: ${esc(c.ex)} — ${esc(c.why)}. No good swap found; change it in the Program tab.</div>`).join('')}
  ${p.dayOrder.length?p.dayOrder.map(id=>{const d=p.days[id];return `<section class="card"><b>${esc(d.name)}</b><div class="muted small">${esc(daySub(d))}</div><ul class="mini">${d.ex.map(s=>`<li><span>${esc(exName(s.exId))}</span><b>${s.sets} × ${esc(s.reps)}</b></li>`).join('')}</ul></section>`}).join(''):'<section class="card"><p class="muted small" style="margin:0">An empty program — add days in the Program tab or import a file.</p></section>'}
  ${p.dayOrder.length?`<p class="muted small">Weekly plan: ${esc(DAYS.map((d,i)=>(p.week[i]||[]).length?`${d} ${(p.week[i]||[]).map(it=>p.days[it.ref]?.name.split(' ·')[0]||'').join('/')}`:null).filter(Boolean).join(' · '))}</p>`:''}
  <button class="btn primary full big" data-a="onbCreate">${o.target?'Save my profile':'Create profile'}</button><button class="btn ghost full" data-a="onbBack">Back</button>`}
async function onbCreate(){const o=S.onb,a=o.a;const name=a.name.trim();if(!name){toast('Add a name');return}
 const act=a.type==='activity',id=o.target||'p'+uid();
 const prof={...(o.target?profById(o.target):{}),id,name,type:act?'activity':'training',color:a.color,createdAt:(o.target&&profById(o.target).createdAt)||Date.now(),updatedAt:Date.now()};delete prof.needsSetup;
 let prog,label;if(act){prog=normalizeProgram(clone(TEMPLATES.find(t=>t.id==='activity').program));label='Activity only'}else if(o.aiProg){prog=o.aiProg;label='Built with AI'}else{const r=onbProgram();prog=r.prog;label=r.label}
 prog={...prog,version:1,updatedAt:Date.now(),label,emoms:prog.emoms||{},emomOrder:prog.emomOrder||[]};
 const tp=act?{...blankTraining(name),equipment:[]}:trainingFrom(a);
 const F=fullFlat();F.profiles=(F.profiles||[]).filter(p=>p.id!==id).concat(prof);
 if(o.target){['program','training','versions','overrides'].forEach(k=>delete F[`p:${id}:${k}`])}
 F[`p:${id}:program`]=prog;F[`p:${id}:training`]=tp;if(!F[`p:${id}:weight`])F[`p:${id}:weight`]=[];
 const d=S.draft;if(d&&id!==S.pid){clearTimeout(saveT);saveT=null;try{await Store.putMeta('draft',d)}catch(e){}}
 const before={F:fullFlat(),L:allLogs().slice(),pid:S.pid};
 if(id!==S.pid){S.rest=null;renderRest()}
 applyFlat(allLogs(),F,id);S.draft=validDraft(S.draft)?S.draft:null;
 try{await Store.replaceAll();okSaved()}catch(e){applyFlat(before.L,before.F,before.pid);return fail(e,'Couldn\'t create the profile — nothing was changed.')}
 S.onb=null;Object.assign(S,{vstack:[],view:null,tab:'dash',ed:null});scrollTo(0,0);render();toast(o.target?'Profile ready':`${name} created`)}

/* ---------- activity-only profiles: Today + Progress ---------- */
function actWeeks(n){const mon=mondayOf();return Array.from({length:n},(_,i)=>addDays(mon,-7*(n-1-i)))}
function weekStreak(){const has=mon=>S.logs.some(l=>l.status!=='skipped'&&l.date>=mon&&l.date<=addDays(mon,6));let mon=mondayOf(),n=0;if(!has(mon))mon=addDays(mon,-7);while(has(mon)&&n<520){n++;mon=addDays(mon,-7)}return{n,thisWeek:has(mondayOf())}}
function bestStreak(){const ws=[...new Set(S.logs.filter(l=>l.status!=='skipped').map(l=>mondayOf(l.date)))].sort();let best=0,cur=0,prev=null;ws.forEach(w=>{cur=prev&&addDays(prev,7)===w?cur+1:1;best=Math.max(best,cur);prev=w});return best}
const ACT_IC={Walk:'🚶',Run:'🏃',Hike:'⛰',Fetch:'🎾',Swim:'🏊',Other:'+'};
function viewDashActivity(){const p=activeProfile(),st=weekStreak(),mon=mondayOf(),u=prefUnit(),wk=S.logs.filter(l=>l.date>=mon&&l.date<=addDays(mon,6)&&l.status!=='skipped');
 const mins=wk.reduce((s,l)=>s+(num(l.duration)||0),0),dist=wk.reduce((s,l)=>s+distIn(l,u),0),recent=[...S.logs].sort(sortDesc).slice(0,5);
 return `<div class="eyebrow">${esc(fmtDate(localDate(),{weekday:'long',month:'long',day:'numeric'}))}</div><h1>${esc(p.name)}</h1>${welcomeCard()}
 ${S.draft?resumeCard():''}
 <section class="card hero ${st.thisWeek?'st-done':'st-today'}"><div class="eyebrow">Weekly streak</div><div class="streak"><b>${st.n}</b><span>week${st.n===1?'':'s'} in a row</span></div>
 <p class="muted small" style="margin:4px 0 0">${st.thisWeek?'This week is in the bag. Keep it going!':st.n?'Log one activity this week to keep the streak alive.':'Log an activity to start a streak.'}</p>
 <div class="kv" style="margin-top:10px"><span>This week</span><b>${wk.length} session${wk.length===1?'':'s'} · ${Math.round(mins)} min${dist?` · ${r1(dist)} ${u}`:''}</b></div></section>
 <div class="mhead">Log an activity</div><div class="tiles">${ACT_KINDS.map(k=>`<button class="tile" data-a="actLog" data-v="${k}"><b><span style="margin-right:6px">${ACT_IC[k]}</span>${k}</b><small>Duration · distance · notes</small></button>`).join('')}</div>
 ${recent.length?`<div class="mhead">Recent</div>${recent.map(l=>`<div class="kv"><span>${esc(fmtDate(l.date))} · ${esc(l.name||'Activity')}</span><b>${esc([num(l.duration)?num(l.duration)+' min':'',num(l.distance)?num(l.distance)+' '+(l.distUnit||'mi'):''].filter(Boolean).join(' · ')||'—')}</b></div>`).join('')}`:''}`}
function viewProgressActivity(){const weeks=actWeeks(8),u=prefUnit(),lbl=weeks.map(w=>fmtDate(w,{month:'numeric',day:'numeric'}));
 const ok=S.logs.filter(l=>l.status!=='skipped'),mins=weeks.map(w=>ok.filter(l=>l.date>=w&&l.date<=addDays(w,6)).reduce((s,l)=>s+(num(l.duration)||0),0));
 const byKind={};ok.forEach(l=>{const k=l.activity||l.name||'Other';byKind[k]=(byKind[k]||0)+1});
 const tot=ok.reduce((s,l)=>s+(num(l.duration)||0),0),dist=ok.reduce((s,l)=>s+distIn(l,u),0),st=weekStreak();
 const stat=(b,s)=>`<div class="stat"><b>${b}</b><span>${s}</span></div>`;
 return `<h1>Progress</h1><div class="stats">${stat(st.n,'Week streak')}${stat(bestStreak(),'Best streak (weeks)')}${stat(ok.length,'Activities')}${stat(r1(tot/60),'Hours')}${dist?stat(r1(dist),u+' total'):''}</div>
 <section class="card"><h3>Minutes per week</h3>${barChart(mins.map(Math.round),lbl,Math.max(60,...mins))}</section>
 ${Object.keys(byKind).length?`<section class="card"><h3>By activity</h3>${Object.entries(byKind).sort((x,y)=>y[1]-x[1]).map(([k,n])=>`<div class="kv"><span>${esc(ACT_IC[k]||'')} ${esc(k)}</span><b>${n}</b></div>`).join('')}</section>`:''}`}

/* ---------- wiring ---------- */
EDIT_VIEWS.profiles={ok:()=>true,view:()=>viewProfiles()};
EDIT_VIEWS.onb={ok:()=>!!S.onb,view:()=>viewOnb()};
Object.assign(ACT,{
 profMenu:()=>profMenu(),
 profSwitch:D=>switchProfile(D.id),
 profColor:async D=>{if(await updateProfile(D.id,{color:D.v}))render()},
 profExport:D=>exportProfile(D.id),
 profDel:D=>deleteProfile(D.id),
 onbNew:()=>onbStart(null),
 onbSelf:()=>onbStart(S.pid),
 onbChip:D=>{const a=S.onb.a,s=new Set(a[D.f]);s.has(D.v)?s.delete(D.v):s.add(D.v);a[D.f]=[...s];if(D.f==='equipment')a.eq='custom';render()},
 onbSet:D=>{S.onb.a[D.f]=D.v;render()},
 onbNum:D=>{const a=S.onb.a;a[D.f]=Math.min(6,Math.max(1,a[D.f]+(+D.v)));render()},
 onbEq:D=>{const a=S.onb.a;a.eq=D.v;a.equipment=[...EQ_PRESETS[D.v][1]];render()},
 onbNext:()=>{const o=S.onb;if(!o.a.name.trim()){toast('Add a name first');$('#onbname')?.focus();return}if(o.a.type==='activity')return onbCreate();o.step=2;scrollTo(0,0);render()},
 onbPick:D=>{const o=S.onb;if(D.v.startsWith('copy:')){o.src=D.v;o.tpl=null}else{o.src=null;o.tpl=D.v}o.step=3;scrollTo(0,0);render()},
 onbBack:()=>{const o=S.onb;o.step=Math.max(1,o.step-1);scrollTo(0,0);render()},
 onbCreate:()=>onbCreate(),
 actLog:async D=>{await openSession('activity',null,localDate());if(S.draft&&S.draft.kind==='activity'){S.draft.f.activity=D.v;touch();render()}}});
document.addEventListener('change',ev=>{const el=ev.target;if(!el.dataset)return;
 if(el.dataset.in==='prof'){const v=el.value.trim().slice(0,40);if(v&&v!==profById(el.dataset.id)?.name)updateProfile(el.dataset.id,{name:v}).then(ok=>{if(ok){toast('Renamed');render()}})}});
document.addEventListener('input',ev=>{const el=ev.target;if(!el.dataset||el.dataset.in!=='onb'||!S.onb)return;const f=el.dataset.f;S.onb.a[f]=f==='len'?+el.value:el.value});
