'use strict';
/* =========================================================================
   Hybrid Athlete Tracker · v3 — editable program, exercise library, offline swaps
   No build step, GitHub Pages compatible. Scripts: library.js → engine.js → app.js → editor.js.
   Storage: IndexedDB (primary) + localStorage mirror (fallback / crash safety).
   Everything belongs to a profile (S.pid). Per-profile values are stored under "p:<profileId>:<key>".
   Legacy v1 data (localStorage "hybridAthleteLogV1") is copied, never deleted.
   ========================================================================= */
const APP_VERSION='3.2.0', SCHEMA=3, LOG_SCHEMA=2, PROGRAM_SCHEMA=1;
const DB_NAME='hybrid-athlete', MIRROR='hybridAthleteV3Mirror', MIRROR_V2='hybridAthleteV2Mirror', ACTIVE_KEY='hybridAthleteActiveProfile', LEGACY='hybridAthleteLogV1', LEGACY_DRAFT='hybridAthleteDraftV1';

/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=parseFloat(String(v).replace(',','.'));return Number.isFinite(n)?n:null};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const cap=s=>String(s||'').charAt(0).toUpperCase()+String(s||'').slice(1);
function localDate(d=new Date()){const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)}
function dOf(ds){const [y,m,d]=String(ds).split('-').map(Number);return new Date(y,(m||1)-1,d||1,12)}
function addDays(ds,n){const d=dOf(ds);d.setDate(d.getDate()+n);return localDate(d)}
function mondayOf(ds=localDate()){const d=dOf(ds);d.setDate(d.getDate()-(d.getDay()+6)%7);return localDate(d)}
function weekIdx(ds){return Math.round((dOf(mondayOf(ds))-dOf('2026-01-05'))/(7*864e5))}
const fmtDate=(ds,o={weekday:'short',month:'short',day:'numeric'})=>{try{return dOf(ds).toLocaleDateString(undefined,o)}catch(e){return ds}};
const mmss=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function range(str){const m=String(str||'').match(/(\d+)(?:\s*[–-]\s*(\d+))?/);if(!m)return[null,null];return[+m[1],+(m[2]||m[1])]}
const CHECK='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BACK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

/* ---------- seed program ----------
   These constants are only the starting point (and what "Restore original" goes back to).
   The live program is S.meta.program — editable, versioned, stored per profile.
   Exercise keys below are the library IDs your logs already use. */
function X(name,sets,reps,kind,role,cue,extra){return Object.assign({key:norm(name),name,sets,reps,kind,role,cue},extra||{})}
// kind: load = weight + reps · bw = added weight + reps (bodyweight tracked separately) · carry = weight per hand + seconds · hold = seconds
const SEED_STRENGTH={
 A:{id:'A',name:'Upper Body Strength A',short:'Upper A',dur:'45–60 min',focus:'Press · pull · shoulders · core',ex:[
  X('Bench Press',3,'6–8','load','main','Shoulder blades pinned, feet planted. Touch mid-chest and press back over the shoulders.'),
  X('Weighted Pull-ups',3,'6–8','bw','main','Dead hang to chin over bar. Log added weight only — bodyweight is tracked separately.'),
  X('Weighted Dips',3,'6–10','bw','main','Slight forward lean, shoulders down, elbows to about 90°. Log added weight only.'),
  X('Chest-Supported Row',3,'8–12','load','acc','Chest stays on the pad. Drive elbows toward the hips and pause at the top.'),
  X('Dumbbell Lateral Raises',2,'12–15','load','acc','Weight per dumbbell. Lead with the elbows and stop at shoulder height.'),
  X('Face Pulls',2,'15–20','load','acc','Rope to forehead, rotate thumbs back, squeeze the rear delts.'),
  X('Ab Wheel',3,'8–12','bw','acc','Ribs down, glutes tight. Only roll as far as you can without the low back sagging.')]},
 B:{id:'B',name:'Lower Body Strength B',short:'Lower B',dur:'50–60 min',focus:'Leg press · hinge · single-leg · anti-rotation',ex:[
  X('Leg Press',3,'8–10','load','main','Feet shoulder-width. Lower until just before the hips curl off the pad.'),
  X('Romanian Deadlift',3,'6–8','load','main','Soft knees, hips back, bar close. Stop when the hamstrings are loaded, before the back rounds.'),
  X('Bulgarian Split Squat',2,'8/leg','load','acc','Weight per dumbbell. Slight forward torso; front knee tracks over the toes.'),
  X('Seated or Lying Leg Curl',2,'10–12','load','acc','Squeeze at full flexion and control the way down.'),
  X('Standing Calf Raises',3,'12–15','load','acc','Pause in the stretch at the bottom, squeeze at the top.'),
  X('Pallof Press',3,'12/side','load','acc','Stand tall, press straight out and resist rotation for a 1-second hold.')]},
 C:{id:'C',name:'Full Body Strength C',short:'Full Body C',dur:'45–60 min',focus:'Power · press · pull · carries',ex:[
  X('Kettlebell Swings',3,'12','load','main','Hinge and snap the hips; the bell floats to chest height. Power, not a squat.',{rest:90}),
  X('Incline Dumbbell Press',3,'8–10','load','main','Weight per dumbbell. Bench at ~30°, elbows about 45° from the torso.'),
  X('Weighted Chin-ups',3,'6–8','bw','main','Palms facing you, full hang to chin over bar. Log added weight only.'),
  X('Step-ups',2,'8/leg','load','acc','Weight per dumbbell. Drive through the top foot — don\'t push off the bottom leg.'),
  X("Farmer's Carries",3,'30–45 sec','carry','acc','Weight per hand. Tall posture, short quick steps, crush the handles.'),
  X('Copenhagen Plank',2,'20–30 sec/side','hold','acc','Top leg on the bench, body in a straight line. Bend the top knee to make it easier.')]}};
// legacy names → library IDs now live in the library's aliases (see canon() in engine.js)
const aliasKey=n=>canon(norm(n));
const kindFor=k=>EX(k)?.kind||(/pullup|chinup|dip|legraise|hollow|lsit|plank|abwheel|pushup/.test(k)?'bw':'load');

/* EMOMs --------------------------------------------------------------------
   E1–E4 are the four ORIGINAL EMOMs, restored exactly as written in the v1 app
   (stations, reps, loads, round counts, finishers and instructions — see git history).
   A, B, C and Light (L) were introduced in v2.0; they are kept so nothing already logged is orphaned. */
const EMOM_RULES_ORIG='Before: dead hang 2 × 30–45 sec; 3 slow toes-to-bar before each block. Moderate KB = 20–24 kg, heavy KB = 28–32 kg. Seated overhead KB work only. Skip a missed station and rejoin the next minute; stop a set if form breaks.';
const EMOM_HOWTO_ORIG='Each exercise is one station; each row is one round. Work at the start of each minute and aim for 15–25 sec rest.';
const EMOM_RULES_V2='Warm up 5 min first. Aim for 15–25 s rest each minute — under 10 s, drop a rep. Miss a minute? Skip that station and rejoin the next one. Form breaks = the set ends.';
const ST=(name,target,unit,extra)=>Object.assign({name,target},unit?{load:true,unit}:{},extra||{});
const SEED_EMOMS={
 E1:{id:'E1',n:1,original:true,name:'EMOM 1 — Upper Strength',short:'Upper Strength',rounds:8,focus:'Pull-ups +30–35 lb, dips +45–55 lb',finisher:'Farmer carry, 2 heavy KBs, 3 × 40 m',st:[
  ST('Weighted pull-up','3 (+30–35 lb)','+lb'),ST('Weighted dip','4 (+45–55 lb)','+lb'),ST('Heavy KB swing','12 (28–32 kg)','kg'),ST('Hollow body hold','30 sec')]},
 E2:{id:'E2',n:2,original:true,name:'EMOM 2 — Legs + Hinge + Core',short:'Legs + Hinge + Core',rounds:6,legs:true,finisher:'Suitcase carry, heavy KB, 2 × 30 m per side',st:[
  ST('Double moderate KB front squat','6 (20–24 kg each)','kg'),ST('Heavy KB swing','15 (28–32 kg)','kg'),ST('Moderate KB single-leg RDL','5 / side','kg'),ST('Dip bar L-sit','20 sec'),ST('Moderate KB lateral lunge','5 / side','kg')]},
 E3:{id:'E3',n:3,original:true,name:'EMOM 3 — Upper Volume + Grip',short:'Upper Volume + Grip',rounds:8,focus:'Odd rounds: towel grip pull-ups × 4–5',finisher:'Chin-up max set, 1 × AMRAP',st:[
  ST('BW pull-up (odd rounds towel grip)','6–8; odd 4–5',null,{odd:'Odd round · towel grip · 4–5',even:'6–8'}),ST('BW dip','10–12'),ST('Seated moderate KB press','5 / side','kg'),ST('KB bottoms-up hold','20 sec / side','kg')]},
 E4:{id:'E4',n:4,original:true,name:'EMOM 4 — Power + Surf',short:'Power + Surf',rounds:4,finisher:null,st:[
  ST('KB clean → front squat','3 clean + 3 squat; alternate sides','kg'),ST('Explosive chest-to-bar pull-up','4'),ST('Burpee-to-pop-up','5'),ST('Moderate KB halo','5 / direction','kg'),ST('Half-kneeling KB chop','8 / side','kg'),ST('Hanging knee-to-elbow twist','6 / side')]},
 A:{id:'A',name:'EMOM A — Strength Endurance',short:'Strength Endurance',rounds:5,st:[
  {name:'Push-ups',target:'10 reps'},{name:'Kettlebell Swings',target:'12 reps',load:true},{name:'Ring Rows',target:'10 reps'},{name:'Plank',target:'30 sec'}]},
 B:{id:'B',name:'EMOM B — Athletic Conditioning',short:'Athletic Conditioning',rounds:5,st:[
  {name:'Kettlebell Deadlifts',target:'10 reps',load:true},{name:'Dumbbell Push Press',target:'8 reps',load:true},{name:'Alt. Reverse Lunges',target:'10 reps',load:true},{name:'Bike',target:'30 sec'}]},
 C:{id:'C',name:'EMOM C — Upper Body + Core',short:'Upper Body + Core',rounds:5,st:[
  {name:'Push-ups',target:'8–12 reps'},{name:'Dumbbell Rows',target:'10 (5/side)',load:true},{name:'Hollow Hold',target:'30 sec'},{name:'Band Pull-aparts',target:'12 reps'}]},
 L:{id:'L',name:'Light EMOM — Upper Body + Core',short:'Light (optional)',rounds:3,optional:true,st:[
  {name:'Push-ups',target:'8 easy reps'},{name:'Band Pull-aparts',target:'12 reps'},{name:'Dead Bug',target:'6/side'},{name:'Bird Dog',target:'5/side'}]}};
const ORIG_EMOMS=['E1','E2','E3','E4'],OTHER_EMOMS=['A','B','C','L'];
const emN=e=>(e.rounds||0)*((e.st||[]).length);
const unitTxt=u=>String(u||'lb').replace('+','');

/* Running. No running prescriptions existed in the original notes, so these are configurable templates. */
const RUNS={
 easy:{id:'easy',name:'Easy Zone 2 Run',short:'Easy Zone 2 Run',sub:'Conversational pace · your duration or distance',desc:'Zone 2: keep it conversational — you should be able to talk in full sentences. Set your own duration or distance.'},
 tempo:{id:'tempo',name:'Tempo / Interval Run',short:'Tempo / Intervals',sub:'Warm-up · work · recovery · cool-down',legs:true,desc:'Structured quality run. Pick a saved interval structure or build your own.'},
 long:{id:'long',name:'Long Run',short:'Long Run',sub:'Easy aerobic pace · optional',legs:true,desc:'Longer run at an easy aerobic pace. Optional — not needed every week.'}};
// Starter structures (editable copies can be saved). Your own structures live in meta.runTemplates.
const IV_STARTERS=[
 {id:'s-tempo20',starter:true,name:'Tempo 20 min',warm:10,reps:1,work:20,workUnit:'min',workNote:'comfortably hard',rec:0,recUnit:'min',recNote:'',cool:10},
 {id:'s-6x3',starter:true,name:'6 × 3 min intervals',warm:10,reps:6,work:3,workUnit:'min',workNote:'hard',rec:2,recUnit:'min',recNote:'easy jog',cool:10}];

/* Weekly schedule — a suggestion, never a restriction. Saved changes live in meta.plan / meta.overrides. */
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],DAYS_LONG=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
// v2 default (Wednesday = "conditioning, your pick"). Kept to freeze how past weeks looked.
const DEFAULT_WEEK_V2=[[{kind:'strength',ref:'A'}],[{kind:'strength',ref:'B'}],[{kind:'cond'}],[{kind:'strength',ref:'C'}],[{kind:'surf'}],[{kind:'recovery',optional:true}],[{kind:'soccer'}]];
// v3 default: Wednesday = the weekly EMOM rotation (A → B → C unless you change it)
const DEFAULT_WEEK=[[{kind:'strength',ref:'A'}],[{kind:'strength',ref:'B'}],[{kind:'rot'}],[{kind:'strength',ref:'C'}],[{kind:'surf'}],[{kind:'recovery',optional:true}],[{kind:'soccer'}]];
const DAY_ALTS=[
 [{kind:'recovery'}],
 [{kind:'recovery'}],
 [{kind:'rot'},...ORIG_EMOMS.map(r=>({kind:'emom',ref:r})),{kind:'run',ref:'easy'},{kind:'run',ref:'tempo'},{kind:'run',ref:'long'},{kind:'cond'},{kind:'recovery'}],
 [{kind:'recovery'}],
 [{kind:'run',ref:'easy'},{kind:'recovery',ref:'mobility'},{kind:'recovery',ref:'rest'}],
 [{kind:'run',ref:'easy'},{kind:'emom',ref:'L'}],
 [{kind:'recovery'}]];

const SEED_MOBILITY=[{n:'Cat-cow',d:'10 slow reps'},{n:"World's greatest stretch",d:'5/side'},{n:'Thoracic open books',d:'8/side'},{n:'90/90 hip switches',d:'8/side'},{n:'Couch stretch',d:'45 sec/side'},{n:'Cobra / prone press-up',d:'10 reps'},{n:'Shoulder CARs',d:'5/side'},{n:'Deep squat hold',d:'60 sec'}];
const SEED_WARMUP=[{n:'Easy jog',d:'2–3 min'},{n:'Leg swings',d:'10 front + 10 side / leg'},{n:'Walking lunge + twist',d:'8/side'},{n:'High knees & butt kicks',d:'2 × 20 m'},{n:'Lateral shuffle & carioca',d:'2 × 20 m'},{n:'Hip open / close gates',d:'8/side'},{n:'A-skips',d:'2 × 20 m'},{n:'Build-up strides',d:'3 × 30 m at 60/75/90%'},{n:'Quick touches with the ball',d:'2 min'}];
const GUIDE=[['Main lifts','rest 2–3 minutes.'],['Accessories','rest 60–90 seconds.'],['Effort','most sets 1–3 reps in reserve.'],['Progression','add weight when every set reaches the top of the rep range with good form.'],['Warm-up','5–10 minutes before every session.'],['Fatigue','cut volume (drop a set per exercise) when fatigue builds up.'],['Conditioning','Wednesday follows your weekly EMOM rotation (change it under Program). Any EMOM or run can replace it on any day.'],['Sunday soccer','prioritize recovery the day before — no heavy legs or hard running.'],['Surf','move it to whichever day has waves — it still counts.'],['Skipping','skipped and optional sessions never count against you.']];
const CATS={strength:{l:'Strength',c:'var(--ac)',i:'S'},emom:{l:'EMOM',c:'var(--warm)',i:'E'},run:{l:'Run',c:'var(--pink)',i:'🏃'},surf:{l:'Surf',c:'var(--blue)',i:'≈'},soccer:{l:'Soccer',c:'var(--lime)',i:'⚽'},recovery:{l:'Recovery',c:'var(--violet)',i:'R'},cond:{l:'Conditioning',c:'var(--warm)',i:'C'},activity:{l:'Other',c:'var(--mu)',i:'+'}};
const LIB_CATS=[['strength','Strength'],['emom','EMOM'],['run','Running'],['surf','Surfing'],['soccer','Soccer'],['recovery','Mobility / Recovery']];
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));

/* ---------- live program (per profile) ---------- */
const P=()=>S.meta.program;
const DAY=id=>id&&P()&&P().days[id]||null;
const EMOM=id=>id&&P()&&P().emoms[id]||null;
const MOB=()=>(P()&&P().mobility)||SEED_MOBILITY;
const WARM=()=>(P()&&P().warmup)||SEED_WARMUP;
const daySub=d=>[d.dur,d.focus].filter(Boolean).join(' · ');
const daySig=d=>JSON.stringify([d.name,d.ex]);
const DEFAULT_WARMUP_TXT='5–10 min bike or row + 2 ramp-up sets on the first lift · 3 slow toes-to-bar';
function seedProgram(plan){
 const days={},emoms={};
 Object.values(SEED_STRENGTH).forEach(p=>{days[p.id]={id:p.id,name:p.name,short:p.short,dur:p.dur,focus:p.focus,notes:'',warmup:DEFAULT_WARMUP_TXT,
  ex:p.ex.map(x=>({exId:x.key,sets:x.sets,reps:x.reps,rest:x.rest||null,cue:'',notes:''}))}});
 Object.values(SEED_EMOMS).forEach(e=>{emoms[e.id]={...clone(e),rules:e.original?EMOM_RULES_ORIG+' '+EMOM_HOWTO_ORIG:EMOM_RULES_V2}});
 const validW=Array.isArray(plan)&&plan.length===7&&plan.every(Array.isArray);
 const week=(validW?plan:DEFAULT_WEEK_V2).map(d=>d.filter(validItem).map(x=>{const o=cleanItem(x);delete o.added;delete o.skipped;return o}));
 if(JSON.stringify(week[2])===JSON.stringify([{kind:'cond'}]))week[2]=[{kind:'rot'}]; // Wednesday → weekly EMOM rotation
 const t=localDate(),anchor=mondayOf(wdOf(t)<=2?t:addDays(t,7)); // rotation starts with A on the next Wednesday
 return{schema:PROGRAM_SCHEMA,version:1,updatedAt:Date.now(),label:'Created from your v2 program',days,dayOrder:Object.keys(days),emoms,emomOrder:[...ORIG_EMOMS,...OTHER_EMOMS],
  rotation:{order:['A','B','C'],anchor},week,mobility:clone(SEED_MOBILITY),warmup:clone(SEED_WARMUP)}}
function seedTraining(name){return{
 name:name||'',goals:'Strength and leanness (size is a byproduct). A very strong lower back. Movement quality over hypertrophy.',
 sports:['surf','soccer','climb'],sportNotes:'Surfing (beginner) · soccer on Sundays · rock climbing',experience:'intermediate',daysPerWeek:4,sessionMin:60,
 equipment:Object.keys(EQUIP),focus:['grip','core','lowerback'],
 rules:[
  {id:'r1',t:'exEx',ids:['barbellbacksquat'],label:'No barbell back squats'},
  {id:'r2',t:'exTag',tag:'bentover',label:'No bent-over rows'},
  {id:'r3',t:'reqTag',pat:'vpush',tag:'seated',label:'All overhead pressing seated'},
  {id:'r4',t:'preSport',sport:'soccer',label:'Recover before Sunday soccer — no heavy legs or hard running the day before'},
  {id:'r5',t:'mainLift',ids:['legpress'],label:'Leg press is the main heavy lower-body lift'},
  {id:'r6',t:'anchor',ids:['kettlebellswings','weightedpullups','weighteddips'],label:'Keep KB swings; weighted pull-ups and dips are anchors'},
  {id:'r7',t:'simple',label:'Keep it simple — not too technique-heavy'}],
 notes:'Supersets must be practical in a busy gym. Grip and core matter: dead hangs, carries, L-sits, hollow holds, ab wheel, Pallof press. Toes-to-bar warm-up (3 slow reps) before sessions.',
 schedule:'Mon A · Tue B · Wed EMOM (rotating A/B/C) · Thu C · Fri surf (flexible) · Sat recovery · Sun soccer. Recover before Sunday.',
 updatedAt:Date.now()}}
function blankProgram(){return{schema:PROGRAM_SCHEMA,version:1,updatedAt:Date.now(),label:'New program',days:{},dayOrder:[],emoms:{},emomOrder:[],rotation:{order:[],anchor:mondayOf()},week:[[],[],[],[],[],[],[]],mobility:clone(SEED_MOBILITY),warmup:clone(SEED_WARMUP)}}
function blankTraining(name){return{name:name||'',goals:'',sports:[],sportNotes:'',experience:'beginner',daysPerWeek:3,sessionMin:60,equipment:Object.keys(EQUIP),focus:[],rules:[],notes:'',schedule:'',updatedAt:Date.now()}}
// which EMOM the rotation lands on for a given date
function rotFor(ds,prog=P()){const r=prog&&prog.rotation||{},order=(r.order||[]).filter(id=>prog.emoms[id]);if(!order.length)return null;
 const w=Math.round((dOf(mondayOf(ds))-dOf(r.anchor||mondayOf(ds)))/(7*864e5));return order[((w%order.length)+order.length)%order.length]}
function resolveItems(items,ds,prog=P()){return(items||[]).filter(validItem).map(x=>{if(x.kind!=='rot')return{...x};const ref=rotFor(ds,prog);const o=ref?{...x,kind:'emom',ref,rot:true}:{...x,kind:'cond'};return o})}
const LEGACY_NAMES={A:'Strength A',B:'Strength B',C:'Strength C',E1:'EMOM 1 — Upper Strength',E2:'EMOM 2 — Legs + Hinge + Core',E3:'EMOM 3 — Upper Volume + Grip',E4:'EMOM 4 — Power + Surf'};

/* ---------- state ---------- */
// S.logs / S.meta / S.draft are the ACTIVE profile's. Other profiles' data waits in S.otherLogs / S.otherMeta.
const S={logs:[],otherLogs:[],meta:{weight:[]},otherMeta:{},versions:{},pid:null,draft:null,tab:'dash',view:null,hist:'all',histN:40,openLog:null,progEx:null,rest:null,storageError:null,persisted:null,lastSaved:null,mirrorOk:null,weekMon:null,pick:null,detail:null,iv:null,ivBack:null,libCat:'all',preBackup:null,ed:null,swap:null,libQ:'',imp:null,verOpen:null};

/* ---------- storage ---------- */
function lsAvailable(){try{const k='__ha_t';localStorage.setItem(k,'1');localStorage.removeItem(k);return true}catch(e){return false}}
function idbOpen(){return new Promise((res,rej)=>{
 if(!('indexedDB' in window)||!window.indexedDB)return rej(new Error('IndexedDB not supported'));
 let done=false;const t=setTimeout(()=>{if(!done){done=true;rej(new Error('IndexedDB open timed out'))}},5000);
 let rq;try{rq=indexedDB.open(DB_NAME,1)}catch(e){clearTimeout(t);return rej(e)}
 rq.onupgradeneeded=()=>{const d=rq.result;if(!d.objectStoreNames.contains('logs'))d.createObjectStore('logs',{keyPath:'id'});if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta')};
 rq.onsuccess=()=>{const d=rq.result;if(done){try{d.close()}catch(e){}return}done=true;clearTimeout(t);d.onversionchange=()=>d.close();res(d)};
 rq.onerror=()=>{if(done)return;done=true;clearTimeout(t);rej(rq.error||new Error('IndexedDB open failed'))};
})}
// Every write stamps the same timestamp on the localStorage mirror and in IndexedDB ("savedAt").
// On boot, if the mirror is newer, IndexedDB missed a write (page killed mid-save, or IDB was
// unavailable for a session) and the mirror is used — previously that newer data was ignored.
// Per-profile keys live under "p:<profileId>:<key>"; everything else (profiles list, custom exercises…) is shared.
const PKEYS=new Set(['weight','plan','overrides','runTemplates','runDefaults','prefs','draft','program','training']);
const mk=k=>PKEYS.has(k)?`p:${S.pid}:${k}`:k;
const allLogs=()=>[...S.logs,...S.otherLogs];
// flat key → value map of everything that's mirrored (version history + the pre-update copy stay in IndexedDB only)
function flatMeta(){const o={};
 Object.entries(S.meta).forEach(([k,v])=>{if(v===undefined||v===null||k==='draft')return;o[mk(k)]=v});
 if(S.draft)o[`p:${S.pid}:draft`]=S.draft;
 Object.entries(S.otherMeta).forEach(([k,v])=>{if(v!==undefined&&v!==null)o[k]=v});
 return o}
function mirror(){
 const ts=Date.now();if(Store.mode==='memory')return ts;
 try{localStorage.setItem(MIRROR,JSON.stringify({app:'hybrid-athlete',schemaVersion:SCHEMA,savedAt:ts,logs:allLogs(),meta:flatMeta()}));S.mirrorOk=true}
 catch(e){S.mirrorOk=false;if(Store.mode==='local')throw e}
 return ts}
// returns {savedAt, logs, meta(flat)} from the v3 mirror, or the older v2 mirror converted to that shape
function readMirror(){
 try{const m=JSON.parse(localStorage.getItem(MIRROR)||'null');if(m&&Array.isArray(m.logs)&&m.meta)return{savedAt:m.savedAt||0,logs:m.logs,meta:{...m.meta}}}catch(e){}
 try{const m=JSON.parse(localStorage.getItem(MIRROR_V2)||'null');if(m&&Array.isArray(m.logs))return{savedAt:m.savedAt||0,logs:m.logs,meta:{...(m.meta||{}),...(m.draft?{draft:m.draft}:{})},v2:true}}catch(e){}
 return null}
const Store={mode:'memory',db:null,
 async init(){try{this.db=await idbOpen();this.mode='idb'}catch(e){console.warn('Falling back from IndexedDB:',e);this.mode=lsAvailable()?'local':'memory'}},
 _tx(stores,mode,fn){return new Promise((res,rej)=>{let t;try{t=this.db.transaction(stores,mode)}catch(e){return rej(e)}try{fn(t)}catch(e){try{t.abort()}catch(_){}return rej(e)}t.oncomplete=()=>res();t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||new Error('Transaction aborted'))})},
 async loadAll(){const out={logs:[],meta:{}};await this._tx(['logs','meta'],'readonly',t=>{const r=t.objectStore('logs').getAll();r.onsuccess=()=>{out.logs=r.result||[]};const c=t.objectStore('meta').openCursor();c.onsuccess=()=>{const cur=c.result;if(cur){out.meta[cur.key]=cur.value;cur.continue()}}});return out},
 async putLog(l){const ts=mirror();if(this.mode==='idb')await this._tx(['logs','meta'],'readwrite',t=>{t.objectStore('logs').put(l);t.objectStore('meta').put(ts,'savedAt')})},
 async delLog(id){const ts=mirror();if(this.mode==='idb')await this._tx(['logs','meta'],'readwrite',t=>{t.objectStore('logs').delete(id);t.objectStore('meta').put(ts,'savedAt')})},
 async putMeta(k,v){return this.putMany([[k,v]])},
 // several keys (and optional unmirrored raw keys) in ONE transaction — all or nothing
 async putMany(pairs,raw=[]){const ts=mirror();if(this.mode==='idb')await this._tx(['meta'],'readwrite',t=>{const s=t.objectStore('meta');pairs.forEach(([k,v])=>{if(v==null)s.delete(mk(k));else s.put(v,mk(k))});raw.forEach(([k,v])=>{if(v==null)s.delete(k);else s.put(v,k)});s.put(ts,'savedAt')})},
 async putRaw(k,v){if(this.mode==='idb')await this._tx(['meta'],'readwrite',t=>t.objectStore('meta').put(v,k))}, // not mirrored (large snapshot)
 async replaceAll(){const ts=mirror();if(this.mode!=='idb')return;await this._tx(['logs','meta'],'readwrite',t=>{const L=t.objectStore('logs'),M=t.objectStore('meta');L.clear();M.clear();allLogs().forEach(l=>L.put(l));Object.entries(flatMeta()).forEach(([k,v])=>M.put(v,k));Object.entries(S.versions).forEach(([pid,list])=>{if(Array.isArray(list)&&list.length)M.put(list,`p:${pid}:versions`)});if(S.preBackup)M.put(S.preBackup,'preUpdateBackup');if(S.sync)M.put(S.sync,'syncState');M.put(ts,'savedAt')})}};
function okSaved(){S.lastSaved=Date.now();if(S.storageError){S.storageError=null;const b=$('#banner-err');if(b)b.remove()}}
const errBanner=()=>`<section class="card banner err" id="banner-err"><b>Storage problem</b><p class="small muted">${esc(S.storageError)}</p><button class="btn sm warm" data-a="export">Export backup now</button></section>`;
function fail(e,msg){console.error(e);S.storageError=(msg||'Couldn\'t save to this device.')+(e&&e.name==='QuotaExceededError'?' Storage is full.':'');toast(S.storageError);
 // don't rebuild the page while you're typing — that used to throw away the field you were in
 const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){const b=$('#banner-err');if(b)b.outerHTML=errBanner();else $('#app').insertAdjacentHTML('afterbegin',errBanner())}else render()}
let saveT=null;
function touch(){if(S.draft)S.draft.updatedAt=Date.now();clearTimeout(saveT);saveT=setTimeout(saveDraftNow,250)}
async function saveDraftNow(){clearTimeout(saveT);saveT=null;try{await Store.putMeta('draft',S.draft);okSaved()}catch(e){fail(e,'Couldn\'t autosave this session.')}}
// putMeta() writes the mirror synchronously before the async IndexedDB write, so a pending
// autosave is safe even if iOS suspends the page before IndexedDB finishes.
function flushSync(){if(saveT){clearTimeout(saveT);saveT=null;saveDraftNow()}}

/* ---------- migration ---------- */
// Logs are never rewritten — v2+ logs only get a profileId if they don't have one. v1 logs are converted once.
function upgradeLog(l,pid){
 if(!l||typeof l!=='object'||!l.date)return null;
 if(l.schema>=LOG_SCHEMA)return l.profileId?l:{...l,profileId:pid};
 const o={...l,id:String(l.id??uid()),schema:LOG_SCHEMA,profileId:pid,program:'v1',createdAt:l.createdAt||(typeof l.id==='number'?l.id:Date.now())};
 if(l.type==='sport'){
  const n=String(l.name||'').toLowerCase(),eff=String(l.effort||'').toLowerCase();
  o.category=n.includes('surf')?'surf':n.includes('soccer')?'soccer':/recovery|mobility|walk/.test(n)?'recovery':'activity';
  o.intensity=eff.startsWith('easy')?'easy':eff.startsWith('hard')?'hard':'moderate';
  o.duration=num(l.duration)??'';o.status='completed';
 }else{
  const legacyEmom=/^E\d?$/.test(String(l.type||''));
  o.category=legacyEmom?'emom':'strength';
  if(!o.name)o.name=LEGACY_NAMES[l.type]||'Workout';
  o.exercises=(Array.isArray(l.exercises)?l.exercises:[]).map(e=>{const k=aliasKey(e.name);return{key:legacyEmom?'emom:'+k:k,name:e.name,kind:legacyEmom?'load':kindFor(k),sets:(Array.isArray(e.sets)?e.sets:[]).map(s=>({weight:s?.weight??'',reps:s?.reps??'',secs:s?.secs??'',done:!!s?.done}))}});
  o.status=l.recovered?'partial':'completed';
 }
 return o;
}
function migrateLegacy(){
 const out={logs:[],meta:{schemaVersion:2,weight:[]}};let raw=null;
 try{raw=JSON.parse(localStorage.getItem(LEGACY)||'null')}catch(e){}
 if(raw&&typeof raw==='object'){if(Array.isArray(raw.logs))out.logs=raw.logs.slice();if(Array.isArray(raw.weight))out.meta.weight=raw.weight.filter(w=>w&&w.date&&num(w.value)!=null);out.meta.migratedFromV1At=Date.now();out.meta.legacyCount=out.logs.length}
 try{ // unfinished workout from the old app → keep it as a partial session instead of dropping it
  const d=JSON.parse(localStorage.getItem(LEGACY_DRAFT)||'null');
  if(d&&d.touched&&d.draft&&typeof d.draft==='object'){
   const ex=Object.entries(d.draft).map(([name,sets])=>({name,sets:Array.isArray(sets)?sets:[]}));
   const has=ex.some(e=>e.sets.some(s=>s&&(s.done||String(s.weight??'')!==''||String(s.reps??'')!=='')));
   if(has||d.notes)out.logs.push({id:'v1draft-'+(d.savedAt||Date.now()),date:d.editDate||localDate(),type:d.selected||'A',name:(LEGACY_NAMES[d.selected]||'Workout')+' (recovered)',notes:[d.notes,'Unfinished workout recovered from the previous app version.'].filter(Boolean).join(' — '),exercises:ex,recovered:true});
  }}catch(e){}
 return out;
}
// A session in progress keeps its own copy of the workout (exercise list / EMOM stations), so editing
// the program mid-session never changes or breaks it. Drafts from v2 get that copy added here.
function validDraft(d){if(!d||typeof d!=='object'||!d.kind||!d.date||!d.id)return false;
 if(d.kind==='strength'){if(!Array.isArray(d.ex))return false;if(!d.title){const day=DAY(d.ref);d.title=day?day.name:'Strength workout';d.sub=day?daySub(day):''}return true}
 if(d.kind==='emom'){if(!d.emom||!Array.isArray(d.emom.grid))return false;if(!d.emom.def){const e=EMOM(d.ref);if(!e)return false;d.emom.def=clone(e)}return d.emom.grid.length===d.emom.def.st.length}
 if(d.kind==='run')return !!RUNS[d.ref]&&!!d.f&&!!d.timer;return ['surf','soccer','recovery','activity'].includes(d.kind)&&!!d.f}

/* ---------- queries ---------- */
const strengthLogs=()=>S.logs.filter(l=>l.category==='strength');
const doneSets=l=>(l.exercises||[]).reduce((a,e)=>a+(e.sets||[]).filter(s=>s.done).length,0);
const sortDesc=(a,b)=>b.date.localeCompare(a.date)||(b.createdAt||0)-(a.createdAt||0);
// exercises match by library ID through canon(): renames never break history, and old names/aliases still count
function prevFor(key,excludeId){key=canon(key);
 const ls=strengthLogs().filter(l=>l.id!==excludeId).sort(sortDesc);
 for(const l of ls){const e=(l.exercises||[]).find(x=>canon(x.key)===key);if(!e)continue;const done=e.sets.filter(s=>s.done);if(done.length)return{date:l.date,sets:done,all:e.sets}}
 return null;
}
function setScore(kind,s){const w=num(s.weight)||0,r=num(s.reps)||0,t=num(s.secs)||0;
 if(kind==='load')return r?w*(1+r/30):0;if(kind==='bw')return w*1000+r;if(kind==='carry')return w*1000+t;return t*1000+w}
function bestFor(key,kind,excludeId){const b={score:0,set:null,date:null,maxW:0,maxWDate:null};key=canon(key);
 for(const l of strengthLogs()){if(l.id===excludeId)continue;for(const e of l.exercises||[]){if(canon(e.key)!==key)continue;for(const s of e.sets){if(!s.done)continue;const sc=setScore(kind,s);if(sc>b.score){b.score=sc;b.set=s;b.date=l.date}const w=num(s.weight)||0;if(w>b.maxW){b.maxW=w;b.maxWDate=l.date}}}}
 return b}
function historyFor(key){key=canon(key);return strengthLogs().map(l=>{const e=(l.exercises||[]).find(x=>canon(x.key)===key);return e?{date:l.date,created:l.createdAt||0,sets:e.sets.filter(s=>s.done),bw:l.bw}:null}).filter(x=>x&&x.sets.length).sort((a,b)=>a.date.localeCompare(b.date)||a.created-b.created)}
function fmtSet(kind,s){const w=num(s.weight),r=num(s.reps),t=num(s.secs);
 if(kind==='bw')return `${w?'+'+w:'BW'} × ${r??'—'}`;
 if(kind==='carry')return `${w??'—'} lb · ${t??'—'}s`;
 if(kind==='hold')return `${t??'—'}s${w?' +'+w+' lb':''}`;
 return `${w??'BW'} × ${r??'—'}`}
const restSec=e=>e.rest||(e.role==='main'?150:75);
const restLabel=e=>e.rest?e.rest+' s':e.role==='main'?'2–3 min':'60–90 s';
const latestBW=()=>{const w=[...(S.meta.weight||[])].sort((a,b)=>a.date.localeCompare(b.date));return w.length?num(w[w.length-1].value):null};
function weekCounts(mon){const end=addDays(mon,6),u=prefUnit();const w=S.logs.filter(l=>l.date>=mon&&l.date<=end&&l.status!=='skipped');const c=k=>w.filter(l=>l.category===k).length;
 return{strength:c('strength'),emom:c('emom'),run:c('run'),surf:c('surf'),soccer:c('soccer'),recovery:c('recovery'),activity:c('activity'),total:w.length,dist:w.filter(l=>l.category==='run').reduce((a,l)=>a+distIn(l,u),0)}}

/* ---------- units · running helpers ---------- */
const prefUnit=()=>S.meta.prefs&&S.meta.prefs.unit==='km'?'km':'mi';
const conv=(v,from,to)=>from===to?v:from==='km'?v/1.609344:v*1.609344;
const distIn=(l,u)=>{const d=num(l.distance);return d>0?conv(d,l.distUnit==='km'?'km':'mi',u):0};
const fmtHMS=sec=>{sec=Math.max(0,Math.round(sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`};
const fmtPace=(sec,u)=>sec?`${fmtHMS(sec)} /${u}`:'—';
const r1=v=>Math.round(v*10)/10;
const UNIT_L={min:'min',sec:'sec',m:'m',km:'km',mi:'mi'};
const isTimeU=u=>u==='min'||u==='sec';
const ivPart=(v,u)=>`${num(v)??0} ${UNIT_L[u]||u}`;
const ivAll=()=>[...(Array.isArray(S.meta.runTemplates)?S.meta.runTemplates.filter(t=>t&&t.id):[]),...IV_STARTERS];
const ivGet=id=>id?ivAll().find(t=>t.id===id)||null:null;
function ivSummary(t){if(!t)return'';const w=num(t.warm)||0,c=num(t.cool)||0,r=Math.max(1,Math.round(num(t.reps)||1));
 return[w?`${w} min warm-up`:'',`${r>1?r+' × ':''}${ivPart(t.work,t.workUnit)}${t.workNote?' '+t.workNote:''}`,r>1&&num(t.rec)?`${ivPart(t.rec,t.recUnit)} ${t.recNote||'recovery'}`:'',c?`${c} min cool-down`:''].filter(Boolean).join(' · ')}
function ivSegs(t){if(!t)return[];const s=[],r=Math.max(1,Math.min(50,Math.round(num(t.reps)||1)));
 const seg=(type,label,v,u,note)=>({type,label,sec:isTimeU(u)?(u==='min'?(num(v)||0)*60:(num(v)||0)):null,dist:isTimeU(u)?null:ivPart(v,u),len:num(v)||0,note:note||''});
 if(num(t.warm))s.push(seg('warm','Warm-up',t.warm,'min','easy'));
 for(let i=0;i<r;i++){s.push(seg('work',r>1?`Work ${i+1}/${r}`:'Work',t.work,t.workUnit,t.workNote));if(i<r-1&&num(t.rec))s.push(seg('rec','Recovery',t.rec,t.recUnit,t.recNote||'easy'))}
 if(num(t.cool))s.push(seg('cool','Cool-down',t.cool,'min','easy'));
 return s.filter(x=>x.len>0)}
const segLen=s=>s.sec!=null?(s.sec%60?mmss(s.sec):s.sec/60+' min'):s.dist;

/* ---------- flexible schedule ----------
   Effective plan for a date = meta.overrides[date] (if you changed that day) or meta.plan (your default
   week) or DEFAULT_WEEK. Templates and logged sessions are never modified by schedule changes. */
const KINDS=['strength','emom','run','cond','rot','surf','soccer','recovery','activity'];
const wdOf=ds=>(dOf(ds).getDay()+6)%7;
const ikey=it=>[it.kind,it.ref||'',it.tpl||''].join(':');
function iparse(s){const[kind,ref,tpl]=String(s||'').split(':');const o={kind};if(ref)o.ref=ref;if(tpl)o.tpl=tpl;return o}
const cleanBase=it=>{const o={kind:it.kind};if(it.ref)o.ref=it.ref;if(it.tpl)o.tpl=it.tpl;return o};
function cleanItem(it){const o=cleanBase(it);if(it.optional)o.optional=true;if(it.skipped)o.skipped=true;if(it.added)o.added=true;return o}
const validItem=it=>!!it&&typeof it==='object'&&KINDS.includes(it.kind);
function defaultWeek(){const p=P()&&P().week;return Array.isArray(p)&&p.length===7&&p.every(Array.isArray)?p:DEFAULT_WEEK}
// "rot" items (the weekly EMOM rotation) resolve to this week's EMOM here
function planFor(ds){const o=S.meta.overrides&&S.meta.overrides[ds];return resolveItems(Array.isArray(o)?o:defaultWeek()[wdOf(ds)],ds)}
// Every saved program change is a new version; the previous one goes into version history (restorable).
async function saveProgram(next,label,o={}){
 const prev=P(),pid=S.pid;next={...clone(next),schema:PROGRAM_SCHEMA,version:(prev?prev.version||0:0)+1,updatedAt:Date.now(),label:label||'Edited'};
 const vers=[...(S.versions[pid]||[])];if(prev)vers.push({v:prev.version,at:prev.updatedAt||Date.now(),label:prev.label||'',program:prev});while(vers.length>150)vers.shift();
 const bo=S.meta.overrides,bp=S.meta.program,bv=S.versions[pid],pairs=[['program',next]];
 if(o.freeze){S.meta.overrides=freezePast(prev);pairs.push(['overrides',S.meta.overrides])}
 S.meta.program=next;S.versions[pid]=vers;
 try{await Store.putMany(pairs,[[`p:${pid}:versions`,vers]]);okSaved();return true}
 catch(e){S.meta.program=bp;S.meta.overrides=bo;S.versions[pid]=bv;try{mirror()}catch(_){}fail(e,'Couldn\'t save the program change — nothing was changed.');return false}}
// keep the last 8 weeks looking exactly as they did before a schedule/rotation change
function freezePast(prog){const ov={...(S.meta.overrides||{})},today=localDate();if(!prog)return ov;
 for(let ds=addDays(mondayOf(),-56);ds<today;ds=addDays(ds,1))if(!Array.isArray(ov[ds]))ov[ds]=resolveItems((prog.week||DEFAULT_WEEK)[wdOf(ds)],ds,prog).map(cleanItem);
 return ov}
const hasOverride=ds=>!!(S.meta.overrides&&Array.isArray(S.meta.overrides[ds]));
async function saveMeta(k,msg){try{await Store.putMeta(k,S.meta[k]??null);okSaved();return true}catch(e){fail(e,msg||'Couldn\'t save that change.');return false}}
async function setDays(map){const before=S.meta.overrides;S.meta.overrides={...(S.meta.overrides||{})};Object.entries(map).forEach(([ds,items])=>{S.meta.overrides[ds]=items.map(cleanItem)});
 if(await saveMeta('overrides','Couldn\'t save your schedule change.'))return true;S.meta.overrides=before;return false}
const setDay=(ds,items)=>setDays({[ds]:items});
async function resetDay(ds){const o={...(S.meta.overrides||{})};delete o[ds];S.meta.overrides=o;return saveMeta('overrides')}
// the default week is part of the program (versioned); past weeks are frozen first so they never change
async function setDefaultWeek(w,label){
 const week=w.map(d=>d.filter(validItem).map(x=>{const o=cleanItem(x);delete o.added;delete o.skipped;return o}));
 return saveProgram({...P(),week},label||'Edited the weekly schedule',{freeze:true})}
const nextHasSoccer=ds=>planFor(addDays(ds,1)).some(x=>x.kind==='soccer'&&!x.skipped);
const defNextHasSoccer=wd=>(defaultWeek()[(wd+1)%7]||[]).some(x=>x.kind==='soccer');
function matches(it,l){if(!l)return false;const c=l.category;
 switch(it.kind){
  case'strength':return c==='strength'&&l.program!=='v1'&&l.type===it.ref;
  case'emom':return(c==='emom'||c==='recovery')&&(l.variant||l.type)===it.ref;
  case'run':return c==='run'&&l.runType===it.ref&&(!it.tpl||!l.tplId||l.tplId===it.tpl);
  case'cond':return c==='emom'||c==='run';
  default:return c===it.kind}}
const draftLike=d=>({category:d.kind==='emom'&&d.ref==='L'?'recovery':d.kind,type:d.ref,variant:d.ref,runType:d.ref,tplId:d.tpl||null,program:'v2'});
const draftFor=(it,ds)=>!!S.draft&&S.draft.date===ds&&matches(it,draftLike(S.draft));
function weekView(mon=mondayOf()){const today=localDate(),end=addDays(mon,6);
 const wl=S.logs.filter(l=>l.date>=mon&&l.date<=end&&l.status!=='skipped').sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
 const used=new Set();
 const days=DAYS.map((day,i)=>{const date=addDays(mon,i);return{day,i,date,today:date===today,items:planFor(date).map((it,idx)=>({...it,idx}))}});
 // 1) a session logged on the planned day   2) the same workout done on another day that week still counts
 days.forEach(d=>d.items.forEach(it=>{if(it.skipped)return;const l=wl.find(l=>!used.has(l.id)&&l.date===d.date&&matches(it,l));if(l){used.add(l.id);it.log=l}}));
 days.forEach(d=>d.items.forEach(it=>{if(it.skipped||it.log||it.kind==='recovery'||it.kind==='soccer')return;const l=wl.find(l=>!used.has(l.id)&&matches(it,l));if(l){used.add(l.id);it.log=l}}));
 days.forEach(d=>{d.extras=wl.filter(l=>l.date===d.date&&!used.has(l.id));d.items.forEach(it=>{it.st=it.log?'done':it.skipped?'skipped':draftFor(it,d.date)?'active':d.today?'today':d.date>today?'upcoming':'past'})});
 return days}
function weekScore(days){let planned=0,done=0,extra=0;const cat={strength:[0,0],cond:[0,0],surf:[0,0],soccer:[0,0]};
 days.forEach(d=>{extra+=d.extras.length;d.items.forEach(it=>{if(it.skipped)return;
  const light=it.kind==='emom'&&it.ref==='L',g=it.kind==='strength'?'strength':['cond','emom','run'].includes(it.kind)&&!light?'cond':it.kind;
  if(it.optional||it.kind==='recovery'||it.kind==='activity'||light){if(it.log)extra++;return}
  planned++;if(it.log)done++;if(cat[g]){cat[g][1]++;if(it.log)cat[g][0]++}})});
 return{planned,done,extra,cat}}
function draftName(d){if(!d)return'';if(d.kind==='strength')return d.title||DAY(d.ref)?.name||'Strength workout';if(d.kind==='emom')return(d.emom&&d.emom.def||EMOM(d.ref)||{}).name||'EMOM';if(d.kind==='run')return RUNS[d.ref].name+(d.structure?' · '+d.structure.name:'');return{surf:'Surf session',soccer:'Soccer game',recovery:'Recovery',activity:'Activity'}[d.kind]}
function info(it){const k=it.kind;
 if(k==='strength'){const p=DAY(it.ref);if(!p)return{name:'Strength (removed day)',short:'Strength (removed day)',sub:'This day is no longer in your program',cat:'strength',ic:'S'};
  return{name:p.name,short:p.name,sub:daySub(p),cat:'strength',ic:String(p.id).length<=2?p.id:(p.short||p.name).charAt(0),legs:(p.ex||[]).some(s=>legHeavy(EX(s.exId)))}}
 if(k==='rot'){const ord=((P()&&P().rotation||{}).order||[]).filter(id=>EMOM(id));return{name:'EMOM rotation',short:'EMOM rotation',sub:ord.length?ord.map(id=>EMOM(id).short||id).join(' → ')+' · one per week':'No EMOMs in the rotation',cat:'emom',ic:'↻'}}
 if(k==='emom'){const e=EMOM(it.ref);if(!e)return{name:'EMOM (removed)',short:'EMOM (removed)',sub:'',cat:'emom',ic:'E'};
  const tag=e.original?'Original':it.ref==='L'?'Light':['A','B','C'].includes(it.ref)?'Added in v2':'Yours';
  return{name:e.name,short:e.original?`EMOM ${e.n} · ${e.short}`:e.name,sub:`${it.rot?'This week\'s rotation · ':''}${emN(e)} min · ${e.st.length} stations × ${e.rounds} rounds`,cat:it.ref==='L'?'recovery':'emom',ic:e.original?'E'+e.n:it.ref==='L'?'L':String(it.ref).length<=2?it.ref:'E',legs:!!e.legs,tag}}
 if(k==='run'){const r=RUNS[it.ref]||RUNS.easy;let name=r.name,sub=r.sub,short=r.short;if(r.id==='tempo'&&it.tpl){const t=ivGet(it.tpl);if(t){short=t.name;name='Tempo / Intervals · '+t.name;sub=ivSummary(t)}}return{name,short,sub,cat:'run',ic:'🏃',legs:!!r.legs}}
 if(k==='cond')return{name:'Conditioning',short:'Conditioning · your pick',sub:'Any EMOM, any run, or recovery',cat:'cond',ic:'C'};
 if(k==='surf')return{name:'Surf',short:'Surf',sub:'Any day with waves · optional mobility',cat:'surf',ic:'≈'};
 if(k==='soccer')return{name:'Soccer',short:'Soccer',sub:'Game · 60–90 min',cat:'soccer',ic:'⚽'};
 if(k==='recovery'){const r=REC.find(x=>x[0]===it.ref&&x[0]!=='emom');return{name:r?r[1]:'Recovery',short:r?r[1]:'Recovery',sub:r?r[2]:'Rest, mobility or an easy walk',cat:'recovery',ic:'R'}}
 return{name:'Other activity',short:'Other activity',sub:'Climb, hike, bike…',cat:'activity',ic:'+'}}
function catalog(c){
 if(c==='strength')return P().dayOrder.filter(DAY).map(r=>({kind:'strength',ref:r}));
 if(c==='emom')return[{kind:'rot'},...P().emomOrder.filter(EMOM).map(r=>({kind:'emom',ref:r}))];
 if(c==='run')return[{kind:'run',ref:'easy'},...ivAll().map(t=>({kind:'run',ref:'tempo',tpl:t.id})),{kind:'run',ref:'long'}];
 if(c==='surf')return[{kind:'surf'}];
 if(c==='soccer')return[{kind:'soccer'}];
 if(c==='recovery')return[{kind:'recovery',ref:'rest'},{kind:'recovery',ref:'mobility'},{kind:'recovery',ref:'walk'},{kind:'emom',ref:'L'},{kind:'activity'}];
 return[]}
const origEmoms=()=>P().emomOrder.filter(id=>EMOM(id)&&EMOM(id).original);
function condOptions(ds){const soc=nextHasSoccer(ds);return[...origEmoms().map(r=>({kind:'emom',ref:r})),{kind:'run',ref:'easy'},{kind:'run',ref:'tempo'}].filter(it=>!(soc&&info(it).legs))}
const startLabel=it=>({strength:'Start workout',emom:'Start EMOM',run:'Start run',surf:'Log surf session',recovery:'Log recovery',soccer:'Log game',activity:'Log activity',cond:'Choose workout'})[it.kind]||'Start';
const pickCatFor=it=>!it||it.kind==='cond'?'emom':it.kind==='activity'||(it.kind==='emom'&&it.ref==='L')?'recovery':LIB_CATS.some(c=>c[0]===it.kind)?it.kind:'emom';
const startDate=ds=>{const t=localDate();return ds>t?t:ds};

/* ---------- audio · vibration · wake lock ---------- */
let AC=null;
function unlockAudio(){try{if(!AC){const C=window.AudioContext||window.webkitAudioContext;if(C)AC=new C()}if(AC&&AC.state==='suspended')AC.resume()}catch(e){}}
function beep(f=880,d=.12,v=.28){try{if(!AC||document.hidden)return;const o=AC.createOscillator(),g=AC.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(v,AC.currentTime);g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+d+.03)}catch(e){}}
const buzz=ms=>{try{navigator.vibrate&&navigator.vibrate(ms)}catch(e){}};
let WL=null;
async function wake(on){try{if(on){if('wakeLock' in navigator&&!WL){WL=await navigator.wakeLock.request('screen');WL.addEventListener('release',()=>{WL=null})}}else if(WL){const w=WL;WL=null;await w.release()}}catch(e){WL=null}}

/* ---------- toast / sheet ---------- */
let toastT;
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2400)}
function sheet({title,body='',actions}){return new Promise(res=>{const el=$('#sheet');
 el.innerHTML=`<div class="sheet-bg" data-sv=""></div><div class="sheet-card" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${body?`<p>${body}</p>`:''}${actions.map((a,i)=>`<button class="btn full ${a.cls||'ghost'}" data-sv="${i}">${esc(a.label)}</button>`).join('')}</div>`;
 el.classList.add('show');
 el.onclick=ev=>{const b=ev.target.closest('[data-sv]');if(!b)return;el.classList.remove('show');el.innerHTML='';el.onclick=null;const i=b.dataset.sv;res(i===''?null:actions[+i].v)}})}
const ask=(title,body,yes='OK',cls='primary')=>sheet({title,body,actions:[{label:yes,v:true,cls},{label:'Cancel',v:false}]});

/* ---------- drafts ---------- */
// A strength draft copies the day as it is right now (names, sets, reps, rest, cues) — later program edits don't touch it.
function newStrengthDraft(ref,date){const day=DAY(ref)||DAY(P().dayOrder[0]);
 return{id:uid(),kind:'strength',ref:day.id,title:day.name,sub:daySub(day),warmupTxt:day.warmup||DEFAULT_WARMUP_TXT,pv:P().version,sig:daySig(day),date,startedAt:Date.now(),updatedAt:Date.now(),notes:'',warmup:false,
  ex:(day.ex||[]).map((s,i)=>{const id=canon(s.exId),x=EX(id)||{...EXDEF,id,name:String(s.exId)},prev=prevFor(id);
   // swapped-in exercise with no history yet: carry the weight over from what it replaced, if that made sense
   let carry=null;if(!prev&&s.carry&&s.carry.from){const op=prevFor(s.carry.from),top=op?Math.max(0,...op.sets.map(z=>num(z.weight)||0)):0;if(top>0)carry={w:Math.max(5,Math.round(top*(s.carry.factor||.9)/5)*5),from:exName(s.carry.from)}}
   return{key:id,name:x.name,kind:x.kind,role:s.role||x.role,rest:s.rest||x.rest||null,reps:s.reps,cue:s.cue||x.cue,slotNotes:s.notes||'',carry,open:i===0,notes:'',
   sets:Array.from({length:Math.max(1,s.sets|0)},(_,j)=>{const ps=prev?(prev.sets[j]||prev.sets[prev.sets.length-1]):null;return{weight:ps&&num(ps.weight)!=null?String(num(ps.weight)):carry?String(carry.w):'',reps:'',secs:'',done:false}})}})}}
function lastEmomLoads(v){const l=S.logs.filter(x=>x.variant===v&&Array.isArray(x.stations)).sort(sortDesc)[0];const o={};if(l)l.stations.forEach((s,i)=>{if(s.load!==''&&s.load!=null)o[i]=String(s.load)});return o}
function newEmomDraft(v,date){const e=clone(EMOM(v));return{id:uid(),kind:'emom',ref:v,date,startedAt:Date.now(),updatedAt:Date.now(),notes:'',emom:{def:e,grid:e.st.map(()=>Array(e.rounds).fill(false)),loads:lastEmomLoads(v),finisher:false,timer:{start:null,pausedAt:null,paused:0,lastIdx:0,done:false}}}}
function newActDraft(kind,date){return{id:uid(),kind,ref:kind,date,startedAt:Date.now(),updatedAt:Date.now(),notes:'',
 f:{duration:'',intensity:kind==='recovery'?'easy':'moderate',conditions:'',tags:[],status:'completed',recoveryType:'rest',activity:activeProfile().type==='activity'?'Walk':'Climbing',distance:'',unit:prefUnit()},
 mob:Array(MOB().length).fill(false),warm:Array(WARM().length).fill(false)}}
function newRunDraft(rt,date,tplId){const r=RUNS[rt]?rt:'easy',def=(S.meta.runDefaults||{})[r]||{},t=r==='tempo'?(ivGet(tplId)||ivAll()[0]):null;
 return{id:uid(),kind:'run',ref:r,tpl:t?t.id:null,structure:t?{...t}:null,date,startedAt:Date.now(),updatedAt:Date.now(),notes:'',
  f:{distance:'',unit:prefUnit(),tmin:'',tsec:'',hr:'',status:'completed',tDur:def.dur??'',tDist:def.dist??'',reps:''},
  timer:{start:null,pausedAt:null,paused:0,idx:0,segStart:null,done:false}}}
function newDraft(kind,ref,date,opt={}){if(kind==='strength')return newStrengthDraft(DAY(ref)?ref:P().dayOrder[0],date);if(kind==='emom')return newEmomDraft(EMOM(ref)?ref:P().emomOrder.find(EMOM),date);if(kind==='run')return newRunDraft(ref,date,opt.tpl);
 const d=newActDraft(KINDS.includes(kind)&&!['cond','strength','emom','run'].includes(kind)?kind:'activity',date);if(kind==='recovery'&&opt.rt&&REC.some(x=>x[0]===opt.rt))d.f.recoveryType=opt.rt;return d}
async function openSession(kind,ref,date=localDate(),opt={}){
 if(kind==='cond'||kind==='rot')return;
 if(kind==='strength'&&!P().dayOrder.some(DAY)){toast('Add a strength day under Program first');return}
 if(kind==='emom'&&!P().emomOrder.some(EMOM)){toast('Add an EMOM under Program first');return}
 if(S.draft){
  const d=S.draft,same=d.kind===kind&&(['surf','soccer','recovery','activity'].includes(kind)||(d.ref===ref&&(kind!=='run'||!opt.tpl||d.tpl===opt.tpl)));
  if(same){go('session');return}
  const c=await sheet({title:'You have an unfinished session',body:`${esc(draftName(d))} · ${esc(fmtDate(d.date))}. Starting something new discards it.`,actions:[{label:'Resume it',v:'resume',cls:'warm'},{label:'Discard and start new',v:'new',cls:'danger'},{label:'Cancel',v:null}]});
  if(c==='resume'){go('session');return}
  if(c!=='new')return;
  clearRest();wake(false);
 }
 S.draft=newDraft(kind,ref,date,opt);await saveDraftNow();go('session')}
async function discardDraft(){if(!await ask('Discard this session?','Nothing from it will be saved to history.','Discard','danger'))return;S.draft=null;clearRest();wake(false);await saveDraftNow();S.view=null;render();toast('Session discarded')}

/* ---------- rest timer ---------- */
function startRest(sec,label){unlockAudio();S.rest={end:Date.now()+sec*1000,total:sec,label,fired:false};if(S.draft){S.draft.rest=S.rest;touch()}renderRest()}
function clearRest(){S.rest=null;if(S.draft&&S.draft.rest){S.draft.rest=null;touch()}renderRest()}
function renderRest(){const el=$('#restbar');if(!S.rest){el.hidden=true;el.innerHTML='';return}el.hidden=false;
 el.innerHTML=`<div class="rb"><div class="rb-fill" id="rb-fill"></div><div class="rb-l"><span id="rb-lab">Rest · ${esc(S.rest.label)}</span><b id="rb-t">${mmss((S.rest.end-Date.now())/1000)}</b></div><button data-a="restAdj" data-v="-15" aria-label="Subtract 15 seconds">−15</button><button data-a="restAdj" data-v="15" aria-label="Add 15 seconds">+15</button><button data-a="restSkip">${S.rest.fired?'Close':'Skip'}</button></div>`;restTick()}
function restTick(){if(!S.rest)return;const rem=(S.rest.end-Date.now())/1000,el=$('#restbar');
 if(rem<=0&&!S.rest.fired){S.rest.fired=true;beep(988,.18);setTimeout(()=>beep(1318,.25),220);buzz([200,100,200]);el.classList.add('over');const l=$('#rb-lab');if(l)l.textContent='Rest done — next set';const b=el.querySelector('[data-a=restSkip]');if(b)b.textContent='Close';S.rest.closeAt=Date.now()+8000}
 if(S.rest.fired&&Date.now()>S.rest.closeAt){clearRest();el.classList.remove('over');return}
 if(!S.rest.fired)el.classList.remove('over');
 const t=$('#rb-t');if(t)t.textContent=rem>0?mmss(rem):'0:00';const f=$('#rb-fill');if(f)f.style.width=Math.min(100,Math.max(0,(1-rem/S.rest.total)*100))+'%'}

/* ---------- strength session ---------- */
function isPR(e,s,j){const b=bestFor(e.key,e.kind,S.draft.id);if(!b.set)return false;let ref=b.score,refW=b.maxW;
 e.sets.forEach((x,k)=>{if(k!==j&&x.done){ref=Math.max(ref,setScore(e.kind,x));refW=Math.max(refW,num(x.weight)||0)}});
 return setScore(e.kind,s)>ref+1e-9||(e.kind==='load'&&(num(s.weight)||0)>refW)}
function checkSet(i,j){const d=S.draft,e=d.ex[i],s=e.sets[j];unlockAudio();s.done=!s.done;let advanced=-1;
 if(s.done){const prev=prevFor(e.key,d.id),ps=prev?(prev.sets[j]||prev.sets[prev.sets.length-1]):null,[lo]=range(e.reps);
  if(e.kind==='hold'||e.kind==='carry'){if(!String(s.secs).trim())s.secs=String(num(ps?.secs)??lo??'')}else if(!String(s.reps).trim())s.reps=String(num(ps?.reps)??lo??'');
  const nx=e.sets[j+1];if(nx&&!nx.done&&!String(nx.weight).trim()&&String(s.weight).trim())nx.weight=s.weight;
  s.pr=isPR(e,s,j);if(s.pr){toast(`New PR · ${e.name} ${fmtSet(e.kind,s)}`);beep(1320,.12)}
  const exDone=e.sets.every(x=>x.done),allDone=d.ex.every(x=>x.sets.every(y=>y.done));
  if(!allDone)startRest(restSec(e),e.name);else clearRest();
  if(exDone){e.open=false;advanced=d.ex.findIndex((x,k)=>k>i&&x.sets.some(y=>!y.done));if(advanced<0)advanced=d.ex.findIndex(x=>x.sets.some(y=>!y.done));if(advanced>=0)d.ex[advanced].open=true}
 }else s.pr=false;
 touch();
 if(advanced>=0){render();const n=$('#ex-'+advanced);if(n)setTimeout(()=>n.scrollIntoView({behavior:'smooth',block:'start'}),60)}
 else{refreshEx(i);updateCounter()}}
function refreshEx(i){const el=$('#ex-'+i);if(el)el.outerHTML=exCard(S.draft.ex[i],i)}
function updateCounter(){const c=$('#sess-count');if(!c||!S.draft||!S.draft.ex)return;const d=S.draft;c.textContent=`${d.ex.reduce((a,e)=>a+e.sets.filter(s=>s.done).length,0)}/${d.ex.reduce((a,e)=>a+e.sets.length,0)}`}
function exCard(e,i){
 const prev=prevFor(e.key,S.draft.id),best=bestFor(e.key,e.kind,S.draft.id),n=e.sets.filter(s=>s.done).length,complete=n===e.sets.length,[lo,hi]=range(e.reps);
 const timed=e.kind==='hold'||e.kind==='carry';
 const ready=prev&&prev.all&&prev.all.length>=e.sets.length&&prev.all.every(s=>s.done&&(timed?num(s.secs):num(s.reps))>=hi);
 const cols={load:['lb','reps'],bw:['+lb','reps'],carry:['lb/hand','sec'],hold:['sec','+lb']}[e.kind];
 const inp=(s,j,f,ph,lab)=>`<input type="text" inputmode="decimal" autocomplete="off" data-in="set" data-f="${f}" data-i="${i}" data-j="${j}" value="${esc(s[f])}" placeholder="${esc(ph)}" aria-label="${lab} set ${j+1}">`;
 const rows=e.sets.map((s,j)=>{const ps=prev?(prev.sets[j]||prev.sets[prev.sets.length-1]):null;
  const wPh=e.kind==='bw'?'+0':'lb',rPh=String(num(ps?.reps)??lo??''),tPh=String(num(ps?.secs)??lo??'');
  const a=e.kind==='hold'?inp(s,j,'secs',tPh,'Seconds'):inp(s,j,'weight',wPh,e.kind==='bw'?'Added weight':'Weight');
  const b=e.kind==='hold'?inp(s,j,'weight','+0','Added weight'):e.kind==='carry'?inp(s,j,'secs',tPh,'Seconds'):inp(s,j,'reps',rPh,'Reps');
  return `<div class="set ${s.done?'done':''}"><span class="set-n">${j+1}</span>${a}${b}<button class="set-check" data-a="checkSet" data-i="${i}" data-j="${j}" aria-label="Mark set ${j+1} ${s.done?'not done':'done'}" aria-pressed="${s.done}">${CHECK}</button>${s.pr?'<span class="pr">PR</span>':''}</div>`}).join('');
 const bw=latestBW();
 return `<section class="ex ${e.open?'open':''} ${complete?'complete':n?'partial':''}" id="ex-${i}">
 <button class="ex-head" data-a="toggleEx" data-i="${i}" aria-expanded="${!!e.open}"><span class="ex-dot">${complete?CHECK:n+'/'+e.sets.length}</span><span class="ex-title"><b>${esc(e.name)}</b><small>${e.sets.length} × ${esc(e.reps)} · rest ${restLabel(e)}</small></span><span class="chev"></span></button>
 <div class="ex-body">
  <div class="ex-meta">${prev?`<div><span>Last</span>${prev.sets.map(s=>esc(fmtSet(e.kind,s))).join(' · ')} <small class="muted">(${esc(fmtDate(prev.date,{month:'short',day:'numeric'}))})</small></div>`:e.carry?`<div><span>Start</span>≈${esc(e.carry.w)} lb — carried over from ${esc(e.carry.from)} (90%). Adjust after set 1.</div>`:'<div><span>Last</span>First time logging this one — start light</div>'}${e.slotNotes?`<div><span>Note</span>${esc(e.slotNotes)}</div>`:''}${best.set?`<div><span>Best</span>${esc(fmtSet(e.kind,best.set))}${e.kind==='load'&&num(best.set.reps)?` · e1RM ${Math.round(best.score)}`:''}</div>`:''}${e.kind==='bw'?`<div><span>Bodyweight</span>${bw?bw+' lb':'Add a weigh-in under Progress'} — log added load only</div>`:''}</div>
  ${ready?'<div class="hint-good">↑ You hit the top of the range on every set last time. Add weight if your form was solid.</div>':''}
  <div class="sets-h"><span>#</span><span>${cols[0]}</span><span>${cols[1]}</span><span>Done</span></div>
  ${rows}
  <div class="ex-tools"><button class="btn sm ghost" data-a="addSet" data-i="${i}">+ Set</button><button class="btn sm ghost" data-a="rmSet" data-i="${i}" ${e.sets.length<=1?'disabled':''}>− Set</button><button class="btn sm ghost" data-a="rest" data-i="${i}">Rest ${restSec(e)>=120?mmss(restSec(e)):restSec(e)+'s'}</button></div>
  <details class="cue"><summary>Form cue</summary><p>${esc(e.cue)}</p></details>
  <textarea class="sm" data-in="exNotes" data-i="${i}" placeholder="Notes for ${esc(e.name)}">${esc(e.notes)}</textarea>
 </div></section>`}
function sessionHeader(title,sub){return `<div class="sess-h"><button class="back" data-a="back" aria-label="Back to workouts">${BACK}</button><div><h1>${esc(title)}</h1><div class="muted">${esc(sub)}</div></div></div>`}
function dateField(d){return `<label class="lbl" for="sdate">Date</label><input id="sdate" type="date" data-in="date" value="${esc(d.date)}" max="${addDays(localDate(),1)}">`}
function viewStrength(){const d=S.draft;
 const total=d.ex.reduce((a,e)=>a+e.sets.length,0),done=d.ex.reduce((a,e)=>a+e.sets.filter(s=>s.done).length,0);
 const stale=d.pv&&P().version!==d.pv&&d.sig&&DAY(d.ref)&&daySig(DAY(d.ref))!==d.sig;
 return `${sessionHeader(d.title||'Strength workout',d.sub||'')}
 ${stale?'<p class="caution">You edited this day after starting. This session keeps the version you started with — your changes apply next time.</p>':''}
 <div class="card"><div class="meta-row"><div>${dateField(d)}</div><div class="counter">Sets<b id="sess-count">${done}/${total}</b></div></div></div>
 <button class="check-row ${d.warmup?'on':''}" data-a="warmup" aria-pressed="${!!d.warmup}"><span class="tick">${d.warmup?CHECK:''}</span><span><b>Warm-up</b><small>${esc(d.warmupTxt||DEFAULT_WARMUP_TXT)}</small></span></button>
 ${d.ex.map(exCard).join('')}
 <label class="lbl" for="snotes">Session notes</label><textarea id="snotes" data-in="notes" placeholder="Energy, RPE, anything that felt off…">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Finish &amp; save workout</button>
 <button class="btn danger full" data-a="discard">Discard session</button>`}
async function buildStrengthLog(d){
 const total=d.ex.reduce((a,e)=>a+e.sets.length,0),done=d.ex.reduce((a,e)=>a+e.sets.filter(s=>s.done).length,0);
 if(!done&&!await ask('No sets checked off','Save this session anyway? It will be marked partial.','Save anyway'))return null;
 // final PR flags: best completed set per exercise that beats all prior history
 const ex=d.ex.map(e=>{const b=bestFor(e.key,e.kind,d.id);let top=-1,topSc=b.set?b.score:Infinity,topW=b.set?b.maxW:Infinity;
  e.sets.forEach((s,j)=>{if(!s.done)return;const sc=setScore(e.kind,s);if(sc>topSc+1e-9||(e.kind==='load'&&(num(s.weight)||0)>topW)){top=j;topSc=Math.max(topSc,sc);topW=Math.max(topW,num(s.weight)||0)}});
  return{key:e.key,name:e.name,kind:e.kind,target:`${e.sets.length} × ${e.reps}`,notes:e.notes||'',sets:e.sets.map((s,j)=>({weight:s.weight,reps:s.reps,secs:s.secs,done:!!s.done,pr:j===top}))}});
 const mins=Math.round((Date.now()-d.startedAt)/60000);
 return{id:d.id,schema:LOG_SCHEMA,profileId:S.pid,program:'v2',programVersion:d.pv||null,category:'strength',type:d.ref,name:d.title||DAY(d.ref)?.name||'Strength workout',date:d.date,status:done===total?'completed':'partial',notes:d.notes||'',warmup:!!d.warmup,bw:latestBW(),durationMin:mins>0&&mins<240?mins:null,exercises:ex,createdAt:d.startedAt,updatedAt:Date.now()}}

/* ---------- EMOM ---------- */
function emElapsed(t){if(!t.start)return 0;return((t.pausedAt||Date.now())-t.start-t.paused)/1000}
function roundsDone(d=S.draft){const e=d.emom.def,g=d.emom.grid;let n=0;for(let r=0;r<e.rounds;r++)if(g.every(row=>row[r]))n++;return n}
function curIdx(){const d=S.draft,e=d.emom.def,t=d.emom.timer;if(!t.start||t.done)return null;const idx=Math.min(Math.floor(emElapsed(t)/60),emN(e)-1);return{idx,st:idx%e.st.length,rd:Math.floor(idx/e.st.length)}}
function markIdx(k){const d=S.draft,e=d.emom.def;d.emom.grid[k%e.st.length][Math.floor(k/e.st.length)]=true}
const stTarget=(s,rd)=>s.odd?(rd%2===0?s.odd:'Even round · '+s.even):s.target;
function timerInner(){const d=S.draft,e=d.emom.def,t=d.emom.timer,N=emN(e),total=N*60;
 if(!t.start)return `<div class="em-top"><span class="pill">${e.rounds} rounds × ${e.st.length} stations</span></div><div class="em-clock">${N}:00</div><div class="em-now"><small>First up</small><b>${esc(e.st[0].name)}</b><span>${esc(stTarget(e.st[0],0))}</span></div><button class="btn warm full big" data-a="emStart">Start EMOM</button><p class="muted small">Beeps at every new minute with a 3-2-1 countdown (turn off silent mode to hear them). The screen stays awake while it runs.</p>`;
 const el=Math.min(emElapsed(t),total);
 if(t.done||el>=total)return `<div class="em-clock done">Done</div><p>${roundsDone()}/${e.rounds} rounds complete. Untick anything you missed, then save below.</p><button class="btn ghost sm full" data-a="emReset">Reset timer</button>`;
 const c=curIdx(),rem=Math.ceil(60-(el-c.idx*60)),paused=!!t.pausedAt,cur=d.emom.grid[c.st][c.rd];
 const nxSt=(c.st+1)%e.st.length,nxRd=c.st+1<e.st.length?c.rd:c.rd+1,nx=c.idx+1<N?e.st[nxSt]:null;
 return `<div class="em-top"><span class="pill warm">Minute ${c.idx+1}/${N}</span><span class="pill">Round ${c.rd+1}/${e.rounds}</span><span class="pill" id="em-left">${mmss(total-el)} left</span></div>
 <div class="em-clock ${paused?'paused':''}" id="em-clock" aria-live="off">${Math.min(rem,60)}</div>
 <div class="em-bar"><i id="em-bar" style="width:${Math.max(0,(1-rem/60)*100)}%"></i></div>
 <div class="em-now"><small>${paused?'Paused':'Now'}</small><b>${esc(e.st[c.st].name)}</b><span>${esc(stTarget(e.st[c.st],c.rd))}</span></div>
 <div class="em-next">${nx?`Next: ${esc(nx.name)} · ${esc(stTarget(nx,nxRd))}`:'Last minute — finish strong'}</div>
 <div class="em-btns"><button class="btn ${cur?'primary':'ghost'}" data-a="emMark">${cur?CHECK+' Done':'Mark done'}</button><button class="btn ${paused?'warm':'ghost'}" data-a="${paused?'emStart':'emPause'}">${paused?'Resume':'Pause'}</button></div>
 <button class="btn ghost sm full" data-a="emReset">Reset timer</button>`}
function emGridCard(){const d=S.draft,e=d.emom.def,g=d.emom.grid,c=curIdx(),rd=roundsDone();
 return `<section class="card" id="em-grid"><div class="row-b"><h3>Rounds</h3><span class="pill ${rd===e.rounds?'ok':''}">${rd}/${e.rounds} complete</span></div>
 <p class="muted small">Each minute ticks off automatically when it ends. Tap a box to untick a minute you missed, or tick one you did without the timer.</p>
 <div class="emg">${e.st.map((s,si)=>`<div class="emg-st"><div class="emg-n">${si+1}. ${esc(s.name)}<small>${esc(s.target)}</small></div><div class="emg-cells" style="--cols:${e.rounds}">${g[si].map((v,r)=>`<button class="emg-c ${v?'on':''} ${c&&c.st===si&&c.rd===r?'cur':''}" data-a="emCell" data-s="${si}" data-r="${r}" aria-label="${esc(s.name)}, round ${r+1}${v?', done':''}">${v?CHECK:r+1}</button>`).join('')}</div></div>`).join('')}</div></section>`}
function finisherCard(){const d=S.draft,e=d.emom.def;
 if(e.finisher)return `<button class="check-row ${d.emom.finisher?'on':''}" data-a="emFin" aria-pressed="${!!d.emom.finisher}"><span class="tick">${d.emom.finisher?CHECK:''}</span><span><b>Finisher</b><small>${esc(e.finisher)}</small></span></button>`;
 return e.original?'<p class="muted small" style="margin:0 2px 12px"><b style="color:var(--tx)">Finisher</b> · None prescribed</p>':''}
function viewEmom(){const d=S.draft,e=d.emom.def,t=d.emom.timer,locked=!!t.start;
 const hist=S.logs.filter(l=>(l.variant||l.type)===d.ref&&(l.category==='emom'||l.category==='recovery')).sort(sortDesc).slice(0,3);
 const loads=e.st.map((s,i)=>s.load?`<div class="loadrow"><label for="eml${i}">${esc(s.name)} <small class="muted">(${esc(s.unit||'lb')})</small></label><input id="eml${i}" type="text" inputmode="decimal" data-in="emLoad" data-s="${i}" value="${esc(d.emom.loads[i]??'')}" placeholder="${esc(unitTxt(s.unit))}"></div>`:'').join('');
 return `${sessionHeader(e.name,`${emN(e)} min · ${e.st.length} stations × ${e.rounds} rounds${e.optional?' · optional':''}`)}
 ${e.original?`<div class="var-chips">${origEmoms().map(v=>`<button class="${v===d.ref?'on':''}" data-a="emVar" data-v="${v}" ${locked&&v!==d.ref?'disabled style="opacity:.4"':''}><b>${EMOM(v).n}</b><small>${esc(EMOM(v).short)}</small></button>`).join('')}</div>`:''}
 ${e.focus?`<p class="muted small" style="margin-top:0">${esc(e.focus)}</p>`:''}
 <section class="card timer" id="em-timer">${timerInner()}</section>
 ${emGridCard()}
 ${finisherCard()}
 <section class="card"><div class="row-b"><h3>Session</h3></div>${dateField(d)}${loads?`<label class="lbl">Loads</label>${loads}`:''}
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="How did it feel? Rest per minute, reps dropped…">${esc(d.notes)}</textarea></section>
 <section class="card"><p class="small muted"><b style="color:var(--tx)">EMOM rules</b> · ${esc(e.rules||(e.original?EMOM_RULES_ORIG+' '+EMOM_HOWTO_ORIG:EMOM_RULES_V2))}</p>
 ${hist.length?`<div class="mhead">Recent ${esc(e.short)}</div>${hist.map(l=>`<div class="kv"><span>${esc(fmtDate(l.date))}</span><b>${l.rounds?`${l.roundsCompleted}/${l.rounds} rounds`:esc(logSub(l))}${(l.stations||[]).filter(s=>s.load!==''&&s.load!=null).map(s=>` · ${esc(s.name.split(' ').slice(-1)[0])} ${esc(s.load)} ${esc(unitTxt(s.unit))}`).join('')}</b></div>`).join('')}`:''}</section>
 <button class="btn primary full big" data-a="finish">Save EMOM</button>
 <button class="btn danger full" data-a="discard">Discard session</button>`}
function refreshTimer(){const t=$('#em-timer');if(t)t.innerHTML=timerInner();const g=$('#em-grid');if(g)g.outerHTML=emGridCard()}
const onEmomScreen=()=>S.view==='session'&&S.draft&&S.draft.kind==='emom';
function emTick(){const d=S.draft;if(!d||d.kind!=='emom')return;const t=d.emom.timer;if(!t.start||t.pausedAt||t.done)return;
 const e=d.emom.def,N=emN(e),total=N*60,el=emElapsed(t);
 if(el>=total){for(let k=t.lastIdx;k<N;k++)markIdx(k);t.lastIdx=N;t.done=true;t.pausedAt=t.start+t.paused+total*1000;touch();wake(false);beep(660,.4);setTimeout(()=>beep(990,.6),300);buzz([300,120,300]);if(onEmomScreen())refreshTimer();return}
 const idx=Math.floor(el/60);
 if(idx>t.lastIdx){const live=idx-t.lastIdx===1;for(let k=t.lastIdx;k<idx;k++)markIdx(k);t.lastIdx=idx;touch();if(live){beep(1046,.35);buzz(250)}if(onEmomScreen())refreshTimer()}
 const rem=Math.ceil(60-(el-idx*60));
 if(rem<=3&&rem>=1&&S.emBeep!==idx*10+rem){S.emBeep=idx*10+rem;beep(740,.09)}
 if(onEmomScreen()){const c=$('#em-clock');if(c)c.textContent=Math.min(rem,60);const b=$('#em-bar');if(b)b.style.width=Math.max(0,(1-rem/60)*100)+'%';const l=$('#em-left');if(l)l.textContent=mmss(total-el)+' left'}}
async function buildEmomLog(d){const e=d.emom.def,g=d.emom.grid,rd=roundsDone(d),cells=g.flat().filter(Boolean).length;
 if(!cells&&!await ask('Nothing ticked off','Save this EMOM anyway? It will be marked partial.','Save anyway'))return null;
 const light=d.ref==='L';
 return{id:d.id,schema:LOG_SCHEMA,profileId:S.pid,program:'v2',category:light?'recovery':'emom',type:'EMOM-'+d.ref,variant:d.ref,name:e.name,date:d.date,status:rd===e.rounds?'completed':'partial',rounds:e.rounds,roundsCompleted:rd,stationsDone:cells,
  stations:e.st.map((s,i)=>({name:s.name,target:s.target,load:d.emom.loads[i]??'',unit:s.load?(s.unit||'lb'):undefined,done:g[i].slice()})),finisher:e.finisher||null,finisherDone:e.finisher?!!d.emom.finisher:undefined,
  timerSec:Math.round(Math.min(emElapsed(d.emom.timer),emN(e)*60)),recoveryType:light?'light-emom':undefined,notes:d.notes||'',createdAt:d.startedAt,updatedAt:Date.now()}}

/* ---------- surf / soccer / recovery / other ---------- */
const seg=(k,opts,cur)=>`<div class="seg" role="group">${opts.map(([v,l])=>`<button class="${cur===v?'on':''}" data-a="seg" data-k="${k}" data-v="${v}" aria-pressed="${cur===v}">${l}</button>`).join('')}</div>`;
const INTENS=[['easy','Easy'],['moderate','Moderate'],['hard','Hard']],STATUS=[['completed','Completed'],['partial','Cut short'],['skipped','Skipped']];
function durField(d,chips){return `<label class="lbl" for="sdur">Duration (minutes)</label><input id="sdur" type="text" inputmode="numeric" data-in="f" data-k="duration" value="${esc(d.f.duration)}" placeholder="e.g. 60"><div class="chips">${chips.map(c=>`<button class="chip ${String(d.f.duration)===String(c)?'on':''}" data-a="dur" data-v="${c}">${c} min</button>`).join('')}</div>`}
function checklist(list,arr,act){return `<ul class="list-check">${list.map((m,i)=>`<li><button class="check-row ${arr[i]?'on':''}" data-a="${act}" data-i="${i}" aria-pressed="${!!arr[i]}"><span class="tick">${arr[i]?CHECK:''}</span><span><b>${esc(m.n)}</b><small>${esc(m.d)}</small></span></button></li>`).join('')}</ul>`}
function viewSurf(){const d=S.draft,tags=['Small','Head-high','Overhead','Clean','Bumpy','Onshore','Offshore','Crowded'];const md=d.mob.filter(Boolean).length;
 return `${sessionHeader('Surf + Mobility','Log it on whatever day the waves are good')}
 <section class="card">${dateField(d)}${durField(d,[45,60,75,90,120])}
 <label class="lbl">Intensity</label>${seg('intensity',INTENS,d.f.intensity)}
 <label class="lbl">Status</label>${seg('status',STATUS,d.f.status)}</section>
 <section class="card"><h3>Conditions <span class="muted small">· optional</span></h3><div class="chips">${tags.map(t=>`<button class="chip ${d.f.tags.includes(t)?'on':''}" data-a="tag" data-v="${t}">${t}</button>`).join('')}</div>
 <input style="margin-top:10px" type="text" data-in="f" data-k="conditions" value="${esc(d.f.conditions)}" placeholder="Spot, swell, tide, board…"></section>
 <section class="card"><div class="row-b"><h3>10-min mobility <span class="muted small">· optional</span></h3><span class="pill ${md===MOB().length?'ok':''}">${md}/${MOB().length}</span></div><p class="muted small">Before or after the session — great for shoulders and hips after paddling.</p>${checklist(MOB(),d.mob,'mob')}</section>
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="Waves caught, what to work on…">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Save surf session</button><button class="btn danger full" data-a="discard">Discard</button>`}
function viewSoccer(){const d=S.draft,wd=d.warm.filter(Boolean).length;
 return `${sessionHeader('Soccer','Sunday game · 60–90 min')}
 <section class="card"><div class="row-b"><h3>Dynamic warm-up</h3><span class="pill ${wd===WARM().length?'ok':''}">${wd}/${WARM().length}</span></div><p class="muted small">About 10 minutes, getting faster as you go. No long static stretching before kick-off.</p>${checklist(WARM(),d.warm,'warm')}</section>
 <section class="card">${dateField(d)}${durField(d,[60,75,90,120])}
 <label class="lbl">Intensity</label>${seg('intensity',INTENS,d.f.intensity)}
 <label class="lbl">Status</label>${seg('status',STATUS,d.f.status)}</section>
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="Position, how the legs felt, any knocks…">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Save game</button><button class="btn danger full" data-a="discard">Discard</button>`}
const REC=[['rest','Complete rest','Nothing planned'],['mobility','Mobility','10-min routine'],['walk','Walk or easy ride','Light movement'],['emom','Light EMOM','12 min · upper + core']];
function viewRecovery(){const d=S.draft,rt=d.f.recoveryType,md=d.mob.filter(Boolean).length,soc=nextHasSoccer(d.date);
 return `${sessionHeader('Recovery','Optional · never counted as a missed session')}
 <section class="card">${soc?'<p class="muted small" style="margin-top:0">Soccer is tomorrow — keep everything easy today.</p>':''}<div class="opts">${REC.map(([v,l,s])=>`<button class="opt ${rt===v?'on':''}" data-a="seg" data-k="recoveryType" data-v="${v}" aria-pressed="${rt===v}"><b>${l}</b><small>${s}</small></button>`).join('')}</div>
 ${rt==='emom'?`<button class="btn warm full" data-a="lightEmom">Open light EMOM (12 min)</button>`:''}</section>
 ${rt==='mobility'?`<section class="card"><div class="row-b"><h3>Mobility routine</h3><span class="pill ${md===MOB().length?'ok':''}">${md}/${MOB().length}</span></div>${checklist(MOB(),d.mob,'mob')}</section>`:''}
 <section class="card">${dateField(d)}${rt==='walk'||rt==='mobility'?durField(d,[10,20,30,45]):''}</section>
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="Sleep, soreness, energy…">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Save recovery</button><button class="btn danger full" data-a="discard">Discard</button>`}
const isActProfile=()=>activeProfile().type==='activity';
const ACT_KINDS=['Walk','Run','Hike','Fetch','Swim','Other'];
function viewActivity(){const d=S.draft,act=isActProfile(),acts=act?ACT_KINDS:['Climbing','Hiking','Run','Bike','Swim','Other'];
 return `${sessionHeader(act?'Log activity':'Other activity',act?activeProfile().name:'Climbing, hikes, extra sessions')}
 <section class="card"><label class="lbl">Activity</label><div class="chips">${acts.map(a=>`<button class="chip ${d.f.activity===a?'on':''}" data-a="seg" data-k="activity" data-v="${a}">${a}</button>`).join('')}</div>
 ${dateField(d)}${durField(d,act?[15,30,45,60]:[30,60,90,120])}
 <label class="lbl" for="adist">Distance <span class="muted">· optional</span></label><div class="grid2"><input id="adist" type="text" inputmode="decimal" data-in="f" data-k="distance" value="${esc(d.f.distance||'')}" placeholder="e.g. 2.5">${seg('unit',[['mi','mi'],['km','km']],d.f.unit||prefUnit())}</div>
 <label class="lbl">Intensity</label>${seg('intensity',INTENS,d.f.intensity)}</section>
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="${act?'Where you went, how it felt, good boy moments…':'Grades, route, how it felt…'}">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Save activity</button><button class="btn danger full" data-a="discard">Discard</button>`}
function buildActLog(d){const f=d.f,dur=num(f.duration);
 if(d.kind!=='recovery'&&f.status!=='skipped'&&!(dur>0)){toast('Add a duration in minutes');$('#sdur')?.focus();return null}
 const base={id:d.id,schema:LOG_SCHEMA,profileId:S.pid,program:'v2',category:d.kind,type:d.kind,date:d.date,duration:dur??'',notes:d.notes||'',createdAt:d.startedAt,updatedAt:Date.now()};
 if(d.kind==='surf')return{...base,name:'Surf',intensity:f.intensity,status:f.status,conditions:f.conditions||'',tags:f.tags.slice(),mobilityDone:d.mob.filter(Boolean).length};
 if(d.kind==='soccer')return{...base,name:'Soccer',intensity:f.intensity,status:f.status,warmupDone:d.warm.filter(Boolean).length};
 if(d.kind==='recovery'){const r=REC.find(x=>x[0]===f.recoveryType)||REC[0];return{...base,name:'Recovery · '+r[1],status:'completed',recoveryType:f.recoveryType,intensity:'easy',mobilityDone:f.recoveryType==='mobility'?d.mob.filter(Boolean).length:undefined}}
 const dist=num(f.distance);return{...base,name:f.activity||'Activity',activity:f.activity||'Other',intensity:f.intensity,status:'completed',...(dist>0?{distance:dist,distUnit:f.unit==='km'?'km':'mi'}:{})}}

/* ---------- running ---------- */
const rtSegEl=t=>t.segStart?((t.pausedAt||Date.now())-t.segStart)/1000:0;
const rtTotal=t=>t.start?((t.pausedAt||Date.now())-t.start-t.paused)/1000:0;
const rtWorkDone=d=>ivSegs(d.structure).slice(0,d.timer.idx).filter(s=>s.type==='work').length;
const onRunScreen=()=>S.view==='session'&&S.draft&&S.draft.kind==='run';
const runSec=f=>(num(f.tmin)||0)*60+(num(f.tsec)||0);
function paceTxt(d){const dist=num(d.f.distance),sec=runSec(d.f);return dist>0&&sec>0?fmtPace(Math.round(sec/dist),d.f.unit):'—'}
function rtFinish(d,live){const t=d.timer;wake(false);
 if(!String(d.f.tmin).trim()&&!String(d.f.tsec).trim()){const tot=Math.round(rtTotal(t));d.f.tmin=String(Math.floor(tot/60));d.f.tsec=String(tot%60)}
 if(!String(d.f.reps).trim())d.f.reps=String(rtWorkDone(d));
 if(live){beep(660,.4);setTimeout(()=>beep(990,.6),300);buzz([300,120,300])}}
function runTick(){const d=S.draft;if(!d||d.kind!=='run'||!d.structure)return;const t=d.timer;if(!t.start||t.pausedAt||t.done)return;
 const segs=ivSegs(d.structure);let steps=0;
 while(!t.done&&segs[t.idx]&&segs[t.idx].sec!=null&&Date.now()-t.segStart>=segs[t.idx].sec*1000){t.segStart+=segs[t.idx].sec*1000;t.idx++;steps++;if(t.idx>=segs.length){t.done=true;t.pausedAt=t.segStart}}
 if(steps){const live=steps===1;if(t.done)rtFinish(d,live);else if(live){const s=segs[t.idx];beep(s.type==='work'?1175:784,.35);buzz(s.type==='work'?[200,80,200]:250)}touch();if(onRunScreen())t.done?render():refreshRun();return}
 const s=segs[t.idx];if(s&&s.sec!=null){const rem=Math.ceil(s.sec-(Date.now()-t.segStart)/1000);if(rem<=3&&rem>=1&&S.rtBeep!==t.idx*10+rem){S.rtBeep=t.idx*10+rem;beep(740,.09)}}
 if(onRunScreen())rtLive()}
function rtLive(){const d=S.draft,t=d.timer;if(!t.start||t.done)return;const s=ivSegs(d.structure)[t.idx];if(!s)return;const el=rtSegEl(t);
 const c=$('#rt-clock');if(c)c.textContent=s.sec!=null?mmss(s.sec-el):fmtHMS(el);const b=$('#rt-bar');if(b&&s.sec)b.style.width=Math.min(100,el/s.sec*100)+'%';const tt=$('#rt-total');if(tt)tt.textContent=fmtHMS(rtTotal(t))+' total'}
function refreshRun(){const x=$('#rt-timer');if(x)x.innerHTML=runTimerInner()}
function runTimerInner(){const d=S.draft,t=d.timer,segs=ivSegs(d.structure);
 if(!segs.length)return'<p class="muted small" style="margin:0">This structure has no segments yet — edit it to add a work interval.</p>';
 const tl=s=>`${esc(segLen(s))}${s.note?' · '+esc(s.note):''}`;
 if(!t.start){const tot=segs.reduce((a,s)=>a+(s.sec||0),0);return `<div class="em-top"><span class="pill">${segs.length} segments · ${fmtHMS(tot)}${segs.some(s=>s.sec==null)?' + distance reps':''}</span></div><div class="em-now" style="margin:14px 0"><small>First up</small><b>${esc(segs[0].label)}</b><span>${tl(segs[0])}</span></div><button class="btn warm full big" data-a="rtStart">Start run timer</button><p class="muted small">Beeps at each change (turn off silent mode). The screen stays awake while it runs; if the phone locks, the timer catches up when you come back.</p>`}
 if(t.done)return `<div class="em-clock done">Done</div><p>Total ${fmtHMS(rtTotal(t))} · ${rtWorkDone(d)} work interval${rtWorkDone(d)===1?'':'s'} completed. Add your distance below, then save.</p><button class="btn ghost sm full" data-a="rtReset">Reset timer</button>`;
 const s=segs[t.idx],el=rtSegEl(t),paused=!!t.pausedAt,nx=segs[t.idx+1];
 return `<div class="em-top"><span class="pill ${s.type==='work'?'warm':''}">Segment ${t.idx+1}/${segs.length}</span><span class="pill" id="rt-total">${fmtHMS(rtTotal(t))} total</span></div>
 <div class="em-now" style="margin-top:12px"><small>${paused?'Paused':s.type==='work'?'Work':s.type==='rec'?'Recovery':'Easy'}</small><b>${esc(s.label)}</b><span>${tl(s)}</span></div>
 <div class="em-clock ${paused?'paused':''}" id="rt-clock">${s.sec!=null?mmss(s.sec-el):fmtHMS(el)}</div>
 ${s.sec!=null?`<div class="em-bar"><i id="rt-bar" style="width:${Math.min(100,el/s.sec*100)}%"></i></div>`:'<p class="muted small">Distance segment — tap Next when you finish it.</p>'}
 <div class="em-next">${nx?`Next: ${esc(nx.label)} · ${tl(nx)}`:'Last segment'}</div>
 <div class="em-btns"><button class="btn ${s.sec==null?'primary':'ghost'}" data-a="rtNext">${nx?'Next segment':'Finish'}</button><button class="btn ${paused?'warm':'ghost'}" data-a="${paused?'rtResume':'rtPause'}">${paused?'Resume':'Pause'}</button></div>
 <button class="btn ghost sm full" data-a="rtReset">Reset timer</button>`}
function viewRun(){const d=S.draft,r=RUNS[d.ref],f=d.f,locked=!!d.timer.start,segs=d.structure?ivSegs(d.structure):[],workN=segs.filter(s=>s.type==='work').length;
 const top=d.ref==='tempo'
  ?`<section class="card"><div class="row-b"><h3>Interval structure</h3><button class="btn sm ghost" data-a="ivNew" data-from="${esc(d.tpl||'')}">${ivGet(d.tpl)&&!ivGet(d.tpl).starter?'Edit':'Customize'}</button></div>
   <div class="chips">${ivAll().map(t=>`<button class="chip ${t.id===d.tpl?'on':''}" data-a="runTpl" data-v="${esc(t.id)}" ${locked&&t.id!==d.tpl?'disabled':''}>${esc(t.name)}</button>`).join('')}<button class="chip" data-a="ivNew">+ New</button></div>
   ${d.structure?`<p class="muted small">${esc(ivSummary(d.structure))}</p>`:''}</section>
   ${segs.length?`<section class="card timer" id="rt-timer">${runTimerInner()}</section>`:''}`
  :`<section class="card"><p class="muted small" style="margin-top:0">${esc(r.desc)}</p><label class="lbl">Target <span class="muted">· optional</span></label>
   <div class="grid2"><input type="text" inputmode="decimal" data-in="rf" data-k="tDur" value="${esc(f.tDur)}" placeholder="Minutes" aria-label="Target minutes"><input type="text" inputmode="decimal" data-in="rf" data-k="tDist" value="${esc(f.tDist)}" placeholder="Distance (${esc(f.unit)})" aria-label="Target distance"></div>
   <button class="btn sm ghost full" data-a="runDefault">Save as my default target</button></section>`;
 return `${sessionHeader(r.name,r.sub)}${top}
 <section class="card"><h3>Result</h3>${dateField(d)}
 <label class="lbl" for="rdist">Distance</label><div class="grid2"><input id="rdist" type="text" inputmode="decimal" data-in="rf" data-k="distance" value="${esc(f.distance)}" placeholder="e.g. 3.1">${seg('unit',[['mi','mi'],['km','km']],f.unit)}</div>
 <label class="lbl">Time</label><div class="grid2"><input type="text" inputmode="numeric" data-in="rf" data-k="tmin" value="${esc(f.tmin)}" placeholder="min" aria-label="Minutes"><input type="text" inputmode="numeric" data-in="rf" data-k="tsec" value="${esc(f.tsec)}" placeholder="sec" aria-label="Seconds"></div>
 <div class="kv" style="margin-top:8px"><span>Average pace</span><b id="rpace">${esc(paceTxt(d))}</b></div>
 <label class="lbl" for="rhr">Average heart rate <span class="muted">· optional</span></label><input id="rhr" type="text" inputmode="numeric" data-in="rf" data-k="hr" value="${esc(f.hr)}" placeholder="bpm">
 ${workN?`<label class="lbl" for="rreps">Work intervals completed (of ${workN})</label><input id="rreps" type="text" inputmode="numeric" data-in="rf" data-k="reps" value="${esc(f.reps)}" placeholder="${d.timer.start?rtWorkDone(d):workN}">`:''}
 <label class="lbl">Status</label>${seg('status',STATUS,f.status)}</section>
 <label class="lbl" for="snotes">Notes</label><textarea id="snotes" data-in="notes" placeholder="Route, how it felt, weather…">${esc(d.notes)}</textarea>
 <button class="btn primary full big" data-a="finish">Save run</button><button class="btn danger full" data-a="discard">Discard</button>`}
function buildRunLog(d){const f=d.f,dist=num(f.distance),sec=runSec(f)||(d.timer.start?Math.round(rtTotal(d.timer)):0),r=RUNS[d.ref];
 if(f.status!=='skipped'&&!(dist>0)&&!(sec>0)){toast('Add a distance or a time');$('#rdist')?.focus();return null}
 const workN=d.structure?ivSegs(d.structure).filter(s=>s.type==='work').length:0,reps=num(f.reps)??(d.timer.start?rtWorkDone(d):null);
 return{id:d.id,schema:LOG_SCHEMA,profileId:S.pid,program:'v2',category:'run',type:'run-'+d.ref,runType:d.ref,name:d.structure?`${r.short} · ${d.structure.name}`:r.name,date:d.date,status:f.status,
  distance:dist??'',distUnit:f.unit==='km'?'km':'mi',durationSec:sec||null,duration:sec?Math.round(sec/60):'',paceSec:dist>0&&sec>0?Math.round(sec/dist):null,hr:num(f.hr)??'',
  target:num(f.tDur)||num(f.tDist)?{dur:num(f.tDur),dist:num(f.tDist),unit:f.unit}:null,tplId:d.tpl||null,structure:d.structure?{...d.structure}:null,intervals:workN||null,intervalsDone:workN?reps:null,
  timerSec:d.timer.start?Math.round(rtTotal(d.timer)):null,intensity:d.ref==='tempo'?'hard':'easy',notes:d.notes||'',createdAt:d.startedAt,updatedAt:Date.now()}}

async function finishSession(){const d=S.draft;if(!d)return;let log;
 if(d.kind==='strength')log=await buildStrengthLog(d);else if(d.kind==='emom')log=await buildEmomLog(d);else if(d.kind==='run')log=buildRunLog(d);else log=buildActLog(d);
 if(!log)return;
 if(!await saveLog(log))return;
 if(d.kind==='run'&&log.distUnit!==prefUnit()){S.meta.prefs={...(S.meta.prefs||{}),unit:log.distUnit};saveMeta('prefs')}
 S.draft=null;clearRest();wake(false);await saveDraftNow();S.view=null;S.tab='dash';scrollTo(0,0);render();toast(log.status==='skipped'?'Logged as skipped':'Saved ✓')}
async function saveLog(log){const i=S.logs.findIndex(l=>l.id===log.id),before=i>=0?S.logs[i]:null;if(i>=0)S.logs[i]=log;else S.logs.push(log);
 try{await Store.putLog(log);okSaved();return true}catch(e){if(before)S.logs[i]=before;else S.logs=S.logs.filter(l=>l!==log);try{mirror()}catch(_){}fail(e,'Couldn\'t save this session — it\'s still open. Export a backup, then try again.');return false}}

/* ---------- views ---------- */
function banner(){let h='';
 if(S.storageError)h+=errBanner();
 if(Store.mode==='local')h+=`<section class="card banner"><b>Using backup storage</b><p class="small muted">IndexedDB isn't available in this browser, so your data is saved to localStorage instead. It still persists, but export backups regularly.</p></section>`;
 if(Store.mode==='memory')h+=`<section class="card banner err"><b>Storage is blocked</b><p class="small muted">This browser isn't letting the app save anything (Private Browsing or blocked site data). Nothing will survive closing this tab — export before you leave.</p><button class="btn sm warm" data-a="export">Export backup</button></section>`;
 return h}
const FWD='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const icStyle=cat=>{const c=(CATS[cat]||CATS.activity).c;return `border-color:color-mix(in srgb, ${c} 55%, transparent);color:${c}`};
const ST_LABEL={done:'Done',skipped:'Skipped',active:'In progress',today:'Today',upcoming:'',past:'Not logged'};
function itemRow(it,d){const f=info(it),st=it.st;let lab=ST_LABEL[st]||'';
 if(st==='done'&&it.log.date!==d.date)lab='Done '+fmtDate(it.log.date,{weekday:'short'});
 if(it.optional&&!['done','active','skipped'].includes(st))lab='Optional';
 const sub=st==='done'?(logSub(it.log)||f.sub):f.sub;
 return `<button class="day-row st-${st} ${it.optional?'opt':''}" data-a="itemMenu" data-date="${d.date}" data-idx="${it.idx}"><span class="dr-ic" ${st==='done'||st==='active'?'':`style="${icStyle(f.cat)}"`}>${st==='done'?CHECK:esc(f.ic)}</span><span class="dr-t"><b>${esc(f.short)}</b><small>${esc(sub)}</small></span><span class="dr-s">${esc(lab)}</span></button>`}
function extraRow(l){const c=CATS[l.category]||CATS.activity;return `<button class="day-row st-done extra" data-a="openLog" data-id="${esc(l.id)}"><span class="dr-ic">${CHECK}</span><span class="dr-t"><b>${esc(l.name||c.l)}</b><small>${esc(logSub(l)||c.l)}</small></span><span class="dr-s">Extra</span></button>`}
const resumeCard=()=>S.draft?`<section class="card hero st-active"><div class="eyebrow" style="color:var(--warm)">In progress</div><h2 class="hero-t">${esc(draftName(S.draft))}</h2><div class="muted small">${esc(fmtDate(S.draft.date))} · autosaved</div><button class="btn warm full" data-a="resume">Resume</button></section>`:'';
function dayState(d){const its=d.items.filter(x=>!x.skipped),req=its.filter(x=>!x.optional&&x.kind!=='recovery'),any=its.some(x=>x.log)||d.extras.length>0;
 if(its.some(x=>x.st==='active'))return'active';if(any&&req.every(x=>x.log))return'done';if(d.today)return'today';if(!req.length)return'rest';return d.date<localDate()?'past':'upcoming'}
function strip(days){return `<div class="strip">${days.map(d=>{const st=dayState(d),f=d.items.find(x=>!x.skipped),fi=f?info(f):null;return `<button class="st-${st}" data-a="openDay" data-date="${d.date}" aria-label="${d.day}: ${esc(fi?fi.short:'Rest')}"><span class="c">${st==='done'?CHECK:esc(fi?fi.ic:'–')}</span>${d.day}</button>`}).join('')}</div>`}
function viewDash(){const today=localDate(),days=weekView(),td=days.find(d=>d.today),sc=weekScore(days),dTxt=fmtDate(today,{weekday:'long',month:'long',day:'numeric'});
 const stale=S.logs.length&&(!S.meta.lastExportAt||Date.now()-S.meta.lastExportAt>14*864e5);
 const resume=S.draft&&!td.items.some(it=>it.st==='active')?resumeCard():'';
 const R=34,C=2*Math.PI*R,pct=sc.planned?Math.min(1,sc.done/sc.planned):0;
 const bd=[['Strength',...sc.cat.strength],['Conditioning',...sc.cat.cond],['Surf',...sc.cat.surf],['Soccer',...sc.cat.soccer]].filter(x=>x[2]>0);
 return `<div class="eyebrow">${esc(dTxt)}</div><h1>Today</h1>${typeof welcomeCard==='function'?welcomeCard():''}${resume}${todaySection(td)}
 <section class="card"><div class="row-b" style="margin-bottom:12px"><h3>This week</h3><button class="btn sm ghost" data-a="tab" data-t="week">Plan week</button></div>
 ${strip(days)}
 <div class="legend"><span><i style="background:var(--ac)"></i>Done</span><span><i style="background:var(--warm)"></i>In progress</span><span><i style="border:2px solid var(--tx)"></i>Today</span><span><i style="border:2px dashed var(--dim)"></i>Optional / rest</span></div></section>
 <section class="card"><div class="ringwrap"><svg class="ring" viewBox="0 0 84 84" role="img" aria-label="${sc.done} of ${sc.planned} planned sessions done"><circle cx="42" cy="42" r="${R}" fill="none" stroke="var(--s3)" stroke-width="9"/><circle cx="42" cy="42" r="${R}" fill="none" stroke="var(--ac)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C*pct} ${C}" transform="rotate(-90 42 42)"/><text x="42" y="49" text-anchor="middle">${sc.done}/${sc.planned}</text></svg>
 <div class="breakdown">${bd.map(([l,v,m])=>`<div class="${v>=m?'full':''}"><span>${l}</span><b>${v}/${m}</b></div>`).join('')}${sc.extra?`<div class="full"><span>Extra</span><b>+${sc.extra}</b></div>`:''}</div></div><p class="muted small" style="margin-bottom:0">Planned sessions this week. Skipped, optional and recovery sessions never count against you.</p></section>
 <div class="tiles"><button class="tile" data-a="start" data-k="run" data-r="easy"><b><span class="tg" style="background:var(--pink)"></span>Log run</b><small>Easy, tempo, long</small></button><button class="tile" data-a="start" data-k="surf"><b><span class="tg" style="background:var(--blue)"></span>Log surf</b><small>Any day</small></button><button class="tile" data-a="start" data-k="soccer"><b><span class="tg" style="background:var(--lime)"></span>Log soccer</b><small>Game or practice</small></button><button class="tile" data-a="start" data-k="recovery"><b><span class="tg" style="background:var(--violet)"></span>Recovery</b><small>Rest, mobility</small></button><button class="tile" data-a="tab" data-t="lib"><b><span class="tg" style="background:var(--warm)"></span>Program</b><small>Edit · swap · all workouts</small></button><button class="tile" data-a="start" data-k="activity"><b><span class="tg" style="background:var(--mu)"></span>Other</b><small>Climb, hike…</small></button></div>
 ${stale?`<section class="card banner" style="margin-top:12px"><b>Back up your log</b><p class="small muted">Last export: ${S.meta.lastExportAt?esc(new Date(S.meta.lastExportAt).toLocaleDateString()):'never'}. ${typeof Sync!=='undefined'&&Sync.linked()?'Your account has a synced copy; a file backup is an extra safety net.':'Your data lives only on this device — save a copy to Files or iCloud Drive.'}</p><button class="btn sm warm" data-a="export">Export JSON backup</button></section>`:''}
 <details class="card guide" style="margin-top:12px"><summary><b>Training guidelines</b></summary><ul>${GUIDE.map(([a,b])=>`<li><b>${a}:</b> ${b}</li>`).join('')}</ul></details>`}
function todaySection(d){const live=d.items.filter(it=>it.st==='today'||it.st==='active'),main=live.find(it=>it.st==='active')||live[0],rest=d.items.filter(it=>it!==main);let h='';
 if(main)h+=heroCard(main,d);
 else{const done=d.items.some(it=>it.st==='done')||d.extras.length;h+=`<section class="card hero st-done"><div class="eyebrow" style="color:${done?'var(--ac)':'var(--mu)'}">${d.day} · ${done?'All done':d.items.length?'Plan cleared':'Nothing planned'}</div><h2 class="hero-t">${done?'Nice work today':'Rest day'}</h2><p class="muted small">${done?'Everything planned for today is logged.':'Nothing scheduled. Add something if you feel like it.'}</p><button class="btn ghost full" data-a="addTo" data-date="${d.date}">+ Add workout</button></section>`}
 if(rest.length||d.extras.length)h+=`<div class="mhead" style="margin-top:4px">Also today</div>${rest.map(it=>itemRow(it,d)).join('')}${d.extras.map(extraRow).join('')}`;
 return h}
function heroCard(it,d){const f=info(it),active=it.st==='active',soc=nextHasSoccer(d.date),A=`data-date="${d.date}" data-idx="${it.idx}"`;
 const ey=`${d.day} · ${it.optional?'Optional':'Suggested'}${active?' · In progress':''}`;
 if(it.kind==='cond')return `<section class="card hero st-today"><div class="eyebrow">${ey}</div><h2 class="hero-t">Conditioning — your pick</h2><div class="muted small">Any EMOM or run. No fixed rotation — choose what fits today.</div>
  <div class="opts" style="margin-top:12px">${condOptions(d.date).map(o=>{const fo=info(o);return `<button class="opt" data-a="choose" ${A} data-key="${esc(ikey(o))}"><b>${esc(fo.short)}</b><small>${esc(o.kind==='emom'?emN(EMOM(o.ref))+' min':o.ref==='tempo'?'Pick a structure':'Zone 2')}</small></button>`}).join('')}</div>
  ${soc?'<p class="caution">Soccer tomorrow — leg-heavy options are hidden here.</p>':''}
  <div class="btn-row" style="margin-top:10px"><button class="btn ghost sm" data-a="change" ${A}>More options</button><button class="btn ghost sm" data-a="skip" ${A}>Skip</button><button class="btn ghost sm" data-a="markRec" data-date="${d.date}">Recovery day</button></div></section>`;
 let body='';
 if(it.kind==='strength'){const p=DAY(it.ref);if(p)body=`<ul class="mini">${p.ex.map(x=>`<li><span>${esc(exName(x.exId))}</span><b>${x.sets} × ${esc(x.reps)}</b></li>`).join('')}</ul>`}
 else if(it.kind==='emom'){const e=EMOM(it.ref);if(e)body=`<ul class="mini">${e.st.map((s,i)=>`<li><span>Min ${i+1} · ${esc(s.name)}</span><b>${esc(s.target)}</b></li>`).join('')}${e.finisher?`<li><span>Finisher</span><b>${esc(e.finisher)}</b></li>`:''}</ul>`}
 else if(it.kind==='run'){const t=it.ref==='tempo'?ivGet(it.tpl):null;body=`<p class="muted small">${esc(t?ivSummary(t):(RUNS[it.ref]||RUNS.easy).desc)}</p>`}
 else if(it.kind==='surf')body='<p class="muted small">No waves today? Surf any day this week — it still counts. Optional 10-min mobility included.</p>';
 else if(it.kind==='recovery')body=`<p class="muted small">Optional. Rest, mobility, an easy walk or ride, or a light 12-min EMOM.${soc?' Keep it easy — soccer is tomorrow.':''}</p>`;
 else if(it.kind==='soccer')body=`<p class="muted small">Warm up first: ${WARM().slice(0,4).map(w=>esc(w.n)).join(' → ')} → strides.</p>`;
 const warn=f.legs&&soc?'<p class="caution">Soccer is tomorrow and this one is heavy on the legs — consider swapping it.</p>':'';
 const btn=active?`<button class="btn warm full big" data-a="resume">Resume</button>`:`<button class="btn primary full big" data-a="startItem" ${A}>${startLabel(it)}</button>`;
 return `<section class="card hero st-${active?'active':'today'}"><div class="eyebrow" style="color:${active?'var(--warm)':'var(--mu)'}">${ey}</div><h2 class="hero-t">${esc(f.name)}</h2><div class="muted small">${esc(f.sub)}</div>${body}${warn}${btn}
 <div class="btn-row" style="margin-top:8px"><button class="btn ghost sm" data-a="change" ${A}>Change workout</button><button class="btn ghost sm" data-a="skip" ${A}>Skip</button><button class="btn ghost sm" data-a="addTo" data-date="${d.date}">+ Add</button></div></section>`}
function viewWeek(){const mon=S.weekMon||mondayOf(),days=weekView(mon),sc=weekScore(days),thisWeek=mon===mondayOf();
 return `<div class="wk-nav"><button class="back" data-a="wkNav" data-v="-1" aria-label="Previous week">${BACK}</button><div class="mid"><div class="eyebrow">${thisWeek?'This week':mon<mondayOf()?'Past week':'Upcoming week'}</div><b>${esc(fmtDate(mon,{month:'short',day:'numeric'}))} – ${esc(fmtDate(addDays(mon,6),{month:'short',day:'numeric'}))}</b><small class="muted">${sc.done}/${sc.planned} planned done${sc.extra?` · +${sc.extra} extra`:''}</small></div><button class="back" data-a="wkNav" data-v="1" aria-label="Next week">${FWD}</button></div>
 ${S.draft?resumeCard():''}
 <p class="muted small" style="margin-top:0">The plan is a suggestion. Tap a workout to start, change, move or skip it. Tap Edit on a day to add a workout or make it a recovery day.</p>
 ${days.map(dayCard).join('')}
 <div class="btn-row" style="margin-top:6px"><button class="btn ghost" data-a="editDefault">Edit default week</button><button class="btn ghost" data-a="saveDefault" data-mon="${mon}">Save as default</button></div>
 ${thisWeek?'':'<button class="btn ghost full" data-a="wkNav" data-v="0">Back to this week</button>'}`}
function dayCard(d){return `<section class="daycard ${d.today?'today':''}" id="day-${d.date}"><div class="dc-h"><b>${d.day} <span class="muted">${esc(fmtDate(d.date,{month:'short',day:'numeric'}))}</span>${d.today?' <span class="pill ok">Today</span>':''}${hasOverride(d.date)?' <span class="pill">Changed</span>':''}</b><button class="btn sm ghost" data-a="dayMenu" data-date="${d.date}">Edit</button></div>${d.items.map(it=>itemRow(it,d)).join('')}${d.extras.map(extraRow).join('')}${!d.items.length&&!d.extras.length?'<p class="muted small" style="margin:0 2px">Nothing planned — rest day.</p>':''}</section>`}
function viewPlan(){const w=defaultWeek();
 return `${sessionHeader('Weekly schedule','The default plan every new week starts from')}
 <p class="muted small" style="margin-top:0">Changing this never touches logged sessions, past weeks, or days you've customized in the Week view. Each change is saved as a program version you can undo.</p>
 ${DAYS.map((day,wd)=>`<section class="daycard"><div class="dc-h"><b>${DAYS_LONG[wd]}</b><button class="btn sm ghost" data-a="defAdd" data-wd="${wd}">+ Add</button></div>${(w[wd]||[]).map((it,idx)=>{const f=info(it);return `<button class="day-row ${it.optional?'opt':''}" data-a="defMenu" data-wd="${wd}" data-idx="${idx}"><span class="dr-ic" style="${icStyle(f.cat)}">${esc(f.ic)}</span><span class="dr-t"><b>${esc(f.short)}</b><small>${esc(f.sub)}</small></span><span class="dr-s">${it.optional?'Optional':''}</span></button>`}).join('')||'<p class="muted small" style="margin:0 2px">Rest — nothing planned</p>'}</section>`).join('')}
 <button class="btn ghost full" data-a="defRestore">Restore default schedule</button>`}
function itemsRows(list,act,o={}){return list.map(it=>{const f=info(it),k=ikey(it),tags=[];
 if(f.tag==='Original')tags.push('<span class="pill ok">Original</span>');else if(f.tag)tags.push(`<span class="pill">${esc(f.tag)}</span>`);
 if(it.kind==='run'&&it.tpl&&ivGet(it.tpl)?.starter)tags.push('<span class="pill">Starter</span>');
 if(it.kind==='run'&&it.ref==='long')tags.push('<span class="pill">Optional</span>');
 if(o.soc&&f.legs)tags.push('<span class="pill warm">Leg-heavy · soccer next day</span>');
 if(o.cur===k)tags.push('<span class="pill ok">Current</span>');
 return `<button class="day-row lib-row" data-a="${act}" data-key="${esc(k)}"><span class="dr-ic" style="${icStyle(f.cat)}">${esc(f.ic)}</span><span class="dr-t"><b>${esc(f.short)}</b><small>${esc(f.sub)}</small>${tags.length?`<span class="tags">${tags.join('')}</span>`:''}</span><span class="go">${FWD}</span></button>`}).join('')}
function libSection(c,act,o={}){
 if(c==='emom'){const all=P().emomOrder.filter(EMOM),orig=all.filter(id=>EMOM(id).original),oth=all.filter(id=>!EMOM(id).original),E=ids=>ids.map(r=>({kind:'emom',ref:r}));
  return `${itemsRows([{kind:'rot'}],act,o)}${orig.length?`<div class="sub-h">Your original EMOMs</div>${itemsRows(E(orig),act,o)}`:''}${oth.length?`<div class="sub-h">More EMOMs</div>${itemsRows(E(oth),act,o)}`:''}`}
 return itemsRows(catalog(c),act,o)+(c==='run'?'<button class="btn ghost sm full" data-a="ivNew" style="margin:0 0 8px">+ New interval structure</button>':'')}
// (the Library tab is now the Program area — see viewProgram() in editor.js)
function viewPick(){const P=S.pick,date=P.date||null,wd=date?wdOf(date):P.wd,soc=date?nextHasSoccer(date):defNextHasSoccer(wd);
 const curList=date?planFor(date):(defaultWeek()[wd]||[]),cur=P.idx!=null?curList[P.idx]:null,curK=cur?ikey(cur):null;
 const seen=new Set(),sug=[...(defaultWeek()[wd]||[]),...(DAY_ALTS[wd]||[])].map(cleanBase).filter(it=>{const k=ikey(it);if(seen.has(k))return false;seen.add(k);return !(soc&&info(it).legs)});
 if(!seen.has('cond::'))sug.push({kind:'cond'});
 const title={replace:'Change workout',add:'Add a workout',defReplace:'Change default',defAdd:'Add to default week'}[P.mode]||'Choose workout';
 const when=date?fmtDate(date,{weekday:'long',month:'short',day:'numeric'}):'Every '+DAYS_LONG[wd];
 return `${sessionHeader(title,when)}
 ${soc?'<p class="caution">Soccer the next day — leg-heavy options are flagged and left out of the suggestions.</p>':''}
 <div class="mhead" style="margin-top:4px">Suggested for ${DAYS_LONG[wd]}</div>${itemsRows(sug,'pickSel',{soc,cur:curK})}
 <div class="mhead">All workouts</div><div class="filters">${LIB_CATS.map(([v,l])=>`<button class="chip ${P.cat===v?'on':''}" data-a="pickCat" data-v="${v}">${l}</button>`).join('')}</div>
 ${libSection(P.cat||'emom','pickSel',{soc,cur:curK})}`}
const segList=segs=>`<ul class="mini" style="margin-top:0">${segs.map(s=>`<li><span>${esc(s.label)}${s.note?` <small class="muted">· ${esc(s.note)}</small>`:''}</span><b>${esc(segLen(s))}</b></li>`).join('')}</ul>`;
const kvList=list=>list.map(m=>`<div class="kv"><span>${esc(m.n)}</span><b>${esc(m.d)}</b></div>`).join('');
function viewDetail(){const it=S.detail,f=info(it);let body='';
 if(it.kind==='strength'){const p=DAY(it.ref);body=p?`<section class="card"><ul class="mini" style="margin:0">${p.ex.map(x=>`<li><span>${esc(exName(x.exId))}<small class="muted" style="display:block;font-size:13px">${esc(x.cue||EX(x.exId)?.cue||'')}</small></span><b>${x.sets} × ${esc(x.reps)}</b></li>`).join('')}</ul></section><button class="btn ghost full" style="margin:-4px 0 8px" data-a="dayEd" data-id="${esc(p.id)}">Edit this day</button>`:'<section class="card"><p class="muted small" style="margin:0">This day was removed from your program. Past sessions are still in History.</p></section>'}
 else if(it.kind==='emom'){const e=EMOM(it.ref);if(!e)body='<section class="card"><p class="muted small" style="margin:0">This EMOM was removed from your program.</p></section>';else body=`<section class="card">${e.focus?`<p class="muted small" style="margin-top:0">${esc(e.focus)}</p>`:''}<ul class="mini" style="margin-top:0">${e.st.map((s,i)=>`<li><span>Min ${i+1} · ${esc(s.name)}</span><b>${esc(s.target)}</b></li>`).join('')}<li><span>Finisher</span><b>${esc(e.finisher||(e.original?'None prescribed':'—'))}</b></li></ul></section><section class="card"><p class="small muted" style="margin:0">${esc(e.rules||'')}</p></section><button class="btn ghost full" style="margin:-4px 0 8px" data-a="emEd" data-id="${esc(e.id)}">Edit this EMOM</button>`}
 else if(it.kind==='rot')body=`<section class="card"><p class="muted small" style="margin-top:0">One EMOM per week, in this order. Change it under Program → EMOMs.</p>${kvList(((P().rotation||{}).order||[]).filter(EMOM).map((id,i)=>({n:`${i+1}. ${EMOM(id).name}`,d:id===rotFor(localDate())?'this week':''})))}</section>`
 else if(it.kind==='run'){const r=RUNS[it.ref]||RUNS.easy;
  if(r.id==='tempo'){const t=ivGet(it.tpl);body=`<section class="card"><p class="muted small" style="margin-top:0">${esc(r.desc)}</p>${t?segList(ivSegs(t)):''}</section>${t?`<div class="btn-row" style="margin-bottom:8px"><button class="btn ghost sm" data-a="ivNew" data-from="${esc(t.id)}">${t.starter?'Customize a copy':'Edit structure'}</button></div>`:''}`}
  else{const def=(S.meta.runDefaults||{})[r.id]||{};body=`<section class="card"><p class="muted small" style="margin-top:0">${esc(r.desc)}</p><label class="lbl">Default target <span class="muted">· optional, prefilled when you start</span></label><div class="grid2"><input type="text" inputmode="decimal" data-in="rdef" data-r="${r.id}" data-k="dur" value="${esc(def.dur??'')}" placeholder="Minutes" aria-label="Default minutes"><input type="text" inputmode="decimal" data-in="rdef" data-r="${r.id}" data-k="dist" value="${esc(def.dist??'')}" placeholder="Distance (${prefUnit()})" aria-label="Default distance"></div><p class="muted small" style="margin-bottom:0">Logs distance, time, average pace, optional heart rate and notes.</p></section>`}}
 else if(it.kind==='surf')body=`<section class="card"><p class="muted small" style="margin-top:0">Logs duration, intensity, conditions and notes. Optional 10-min mobility:</p>${kvList(MOB())}</section>`;
 else if(it.kind==='soccer')body=`<section class="card"><p class="muted small" style="margin-top:0">Logs duration, intensity and notes. Dynamic warm-up (~10 min):</p>${kvList(WARM())}</section>`;
 else if(it.kind==='recovery')body=`<section class="card"><p class="muted small" style="margin-top:0">Optional — never counted as missed. Rest, mobility, an easy walk or ride, or a light EMOM.</p>${it.ref==='mobility'?kvList(MOB()):''}</section>`;
 else body='<section class="card"><p class="muted small" style="margin:0">Climbing, hiking, biking or anything else. Logs duration, intensity and notes.</p></section>';
 return `${sessionHeader(f.name,f.sub)}${f.tag?`<p style="margin:-6px 0 12px"><span class="pill ${f.tag==='Original'?'ok':''}">${esc(f.tag)}</span></p>`:''}${body}
 <button class="btn primary full big" data-a="detStart">${it.kind==='rot'?'Start this week\'s EMOM':['strength','emom','run'].includes(it.kind)?'Start now':'Log it now'}</button>
 <button class="btn ghost full" data-a="detSched">Add to a day…</button>`}
const ivPrev=()=>{const v=S.iv,segs=ivSegs(v);return segs.length?`<p class="muted small" style="margin-top:0">${esc(ivSummary(v))}</p>${segList(segs)}`:'<p class="muted small" style="margin:0">Add a work interval to see the structure.</p>'};
function viewIv(){const v=S.iv,U=['min','sec','m','km','mi'];
 const sel=k=>`<select data-in="iv" data-k="${k}" aria-label="Unit">${U.map(u=>`<option value="${u}" ${v[k]===u?'selected':''}>${UNIT_L[u]}</option>`).join('')}</select>`;
 const inp=(k,ph,mode='decimal')=>`<input type="text" inputmode="${mode}" data-in="iv" data-k="${k}" value="${esc(v[k]??'')}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
 return `${sessionHeader(v.id?'Edit interval structure':'New interval structure','Saved structures appear under Running')}
 <section class="card"><label class="lbl">Name</label><input type="text" data-in="iv" data-k="name" value="${esc(v.name||'')}" placeholder="e.g. 5 × 1 km">
 <label class="lbl">Warm-up (minutes)</label>${inp('warm','e.g. 10')}
 <label class="lbl">Work intervals</label><div class="grid3 lblrow"><span>Reps</span><span>Length</span><span>Unit</span></div><div class="grid3">${inp('reps','e.g. 5','numeric')}${inp('work','e.g. 3')}${sel('workUnit')}</div>
 <input type="text" style="margin-top:8px" data-in="iv" data-k="workNote" value="${esc(v.workNote||'')}" placeholder="Effort — e.g. tempo, 5K pace">
 <label class="lbl">Recovery between reps</label><div class="grid2">${inp('rec','e.g. 2')}${sel('recUnit')}</div>
 <input type="text" style="margin-top:8px" data-in="iv" data-k="recNote" value="${esc(v.recNote||'')}" placeholder="e.g. easy jog, walk">
 <label class="lbl">Cool-down (minutes)</label>${inp('cool','e.g. 10')}</section>
 <section class="card"><h3>Preview</h3><div id="iv-prev">${ivPrev()}</div></section>
 <button class="btn primary full big" data-a="ivSave">Save structure</button>
 ${v.id?'<button class="btn danger full" data-a="ivDel">Delete structure</button>':''}`}
function viewSession(){const k=S.draft.kind;return k==='strength'?viewStrength():k==='emom'?viewEmom():k==='run'?viewRun():k==='surf'?viewSurf():k==='soccer'?viewSoccer():k==='recovery'?viewRecovery():viewActivity()}

function logSub(l){const p=[];
 if(l.category==='strength'){p.push(`${doneSets(l)} sets`);if(l.durationMin)p.push(l.durationMin+' min')}
 else if(l.category==='run'){const u=l.distUnit||'mi';if(num(l.distance))p.push(`${num(l.distance)} ${u}`);if(l.durationSec)p.push(fmtHMS(l.durationSec));if(l.paceSec)p.push(fmtPace(l.paceSec,u));if(num(l.hr))p.push(num(l.hr)+' bpm')}
 else if(l.rounds){p.push(`${l.roundsCompleted}/${l.rounds} rounds`)}
 else if(l.category==='emom'){p.push(`${doneSets(l)} rounds logged`)}
 else{if(num(l.duration))p.push(num(l.duration)+' min');if(l.intensity&&l.category!=='recovery')p.push(cap(l.intensity))}
 return p.join(' · ')}
function logDetails(l){let h='';
 if(l.exercises&&l.exercises.length)h+=l.exercises.map(e=>{const d=(e.sets||[]).filter(s=>s.done);return `<div class="xr"><b>${esc(e.name)}${(e.sets||[]).some(s=>s.pr)?' <span class="pill warm">PR</span>':''}</b><span>${d.length?d.map(s=>esc(fmtSet(e.kind||'load',s))).join(' · '):'No sets checked'}${e.notes?` — ${esc(e.notes)}`:''}</span></div>`}).join('');
 if(l.stations)h+=l.stations.map(s=>`<div class="xr"><b>${esc(s.name)} <span class="muted">· ${esc(s.target)}</span></b><span>${(s.done||[]).filter(Boolean).length}/${(s.done||[]).length} minutes${s.load!==''&&s.load!=null?` · ${esc(s.load)} ${esc(unitTxt(s.unit))}`:''}</span></div>`).join('');
 const kv=[];
 if(l.category==='run'){const u=l.distUnit||'mi';kv.push(['Run type',(RUNS[l.runType]||{}).name||'Run']);if(num(l.distance))kv.push(['Distance',`${num(l.distance)} ${u}`]);if(l.durationSec)kv.push(['Time',fmtHMS(l.durationSec)]);if(l.paceSec)kv.push(['Average pace',fmtPace(l.paceSec,u)]);if(num(l.hr))kv.push(['Average heart rate',num(l.hr)+' bpm']);if(l.structure)kv.push(['Structure',ivSummary(l.structure)]);if(l.intervals)kv.push(['Work intervals',`${l.intervalsDone??'—'}/${l.intervals}`]);if(l.target)kv.push(['Target',[l.target.dur?l.target.dur+' min':'',l.target.dist?l.target.dist+' '+(l.target.unit||u):''].filter(Boolean).join(' · ')])}
 if(l.finisher)kv.push(['Finisher',`${l.finisherDone?'Done':'Not done'} · ${l.finisher}`]);
 if(l.bw)kv.push(['Bodyweight',l.bw+' lb']);if(l.timerSec)kv.push(['Timer',fmtHMS(l.timerSec)]);if(l.conditions||(l.tags&&l.tags.length))kv.push(['Conditions',[...(l.tags||[]),l.conditions].filter(Boolean).join(', ')]);
 if(l.mobilityDone!=null)kv.push(['Mobility',`${l.mobilityDone}/${MOB().length} drills`]);if(l.warmupDone!=null)kv.push(['Warm-up',`${l.warmupDone}/${WARM().length} drills`]);if(l.warmup)kv.push(['Warm-up','Done']);
 if(l.status&&l.status!=='completed')kv.push(['Status',l.status==='partial'?'Partial / cut short':'Skipped']);if(l.program==='v1')kv.push(['Program','Previous program']);
 h+=kv.map(([a,b])=>`<div class="kv"><span>${a}</span><b>${esc(b)}</b></div>`).join('');
 h+=`<p class="muted" style="margin:10px 0">${l.notes?esc(l.notes):'No notes'}</p><button class="btn sm danger" data-a="del" data-id="${esc(l.id)}">Delete entry</button>`;return h}
function viewHistory(){const f=S.hist;const fl=[['all','All'],['strength','Strength'],['emom','EMOM'],['run','Running'],['surf','Surf'],['soccer','Soccer'],['recovery','Recovery'],['activity','Other']];
 const logs=S.logs.filter(l=>f==='all'||l.category===f).sort(sortDesc);let lastMonth='';
 const rows=logs.slice(0,S.histN).map(l=>{const m=fmtDate(l.date,{month:'long',year:'numeric'});const head=m!==lastMonth?`<div class="mhead">${esc(m)}</div>`:'';lastMonth=m;const c=CATS[l.category]||CATS.activity;
  return `${head}<div class="log ${S.openLog===l.id?'open':''}" id="log-${esc(l.id)}"><button class="log-h" data-a="toggleLog" data-id="${esc(l.id)}"><span class="cat" style="background:color-mix(in srgb, ${c.c} 16%, transparent);color:${c.c}">${c.i}</span><span class="log-t"><b>${esc(l.name||c.l)}</b><small>${esc(fmtDate(l.date))}${logSub(l)?' · '+esc(logSub(l)):''}</small></span>${l.status==='partial'?'<span class="pill warm">Partial</span>':l.status==='skipped'?'<span class="pill">Skipped</span>':''}</button><div class="log-b">${logDetails(l)}</div></div>`}).join('');
 return `<h1>History</h1><div class="filters">${fl.map(([v,l])=>`<button class="chip ${f===v?'on':''}" data-a="hist" data-f="${v}">${l}</button>`).join('')}</div>
 ${rows||'<div class="card empty">Nothing logged here yet.</div>'}${logs.length>S.histN?`<button class="btn ghost full" data-a="more">Show more (${logs.length-S.histN})</button>`:''}
 ${backupCard()}`}
function backupCard(){const mode={idb:'IndexedDB (this device)',local:'localStorage (this device)',memory:'Not saving — blocked'}[Store.mode];
 return `<h2>Data &amp; backup</h2><section class="card"><div class="kv"><span>Storage</span><b>${mode}</b></div>${Store.mode==='idb'?`<div class="kv"><span>Second copy (localStorage)</span><b>${S.mirrorOk===false?'Failing — export a backup':'OK'}</b></div>`:''}<div class="kv"><span>Protected from auto-clearing</span><b>${S.persisted?'Yes':S.persisted===false?'Not granted':'Unknown'}</b></div><div class="kv"><span>Profile</span><b>${esc(activeProfile().name)}</b></div><div class="kv"><span>Sessions stored</span><b>${S.logs.length}${S.otherLogs.length?` <small class="muted">(+${S.otherLogs.length} in other profiles)</small>`:''}</b></div><div class="kv"><span>Program</span><b>v${P().version} · ${(S.versions[S.pid]||[]).length} earlier versions</b></div><div class="kv"><span>Last saved</span><b>${S.lastSaved?esc(new Date(S.lastSaved).toLocaleTimeString()):'—'}</b></div><div class="kv"><span>Last export</span><b>${S.meta.lastExportAt?esc(new Date(S.meta.lastExportAt).toLocaleString()):'Never'}</b></div>
 <p class="small muted">${typeof syncLine==='function'?syncLine():'Stored on this device only.'} Nothing on a phone is guaranteed permanent. Safari can clear site data (e.g. if the app goes unused for weeks, or you clear history), so export a JSON backup regularly and keep it in Files or iCloud Drive. The backup includes your sessions, program (with version history), Training Profile, custom exercises, schedule and interval structures. If you add the app to your Home Screen it gets separate storage from Safari: export here first, then import there.</p>
 <div class="btn-row"><button class="btn primary" data-a="export">Export all (JSON)</button>${(S.meta.profiles||[]).length>1?`<button class="btn ghost" data-a="profExport" data-id="${esc(S.pid)}">Export ${esc(activeProfile().name)}</button>`:''}</div><div class="btn-row" style="margin-top:8px"><label class="btn ghost" for="importf">Import JSON</label><input id="importf" class="vh" type="file" accept=".json,application/json" data-in="import"></div>
 <div class="btn-row" style="margin-top:8px"><button class="btn ghost sm" data-a="csv">Export CSV</button>${S.persisted?'':'<button class="btn ghost sm" data-a="persist">Request protection</button>'}</div>
 ${S.preBackup?`<div class="kv" style="margin-top:10px;border-top:1px solid var(--line)"><span>Automatic copy taken before updating to v${APP_VERSION}</span><b>${S.preBackup.logs.length} sessions<br><button class="btn sm ghost" style="margin-top:4px" data-a="exportSnap">Export it</button></b></div>`:''}
 <p class="small muted" style="margin-bottom:0">App v${APP_VERSION}${S.meta.migratedFromV1At?` · ${S.meta.legacyCount||0} sessions imported from the previous version (original copy left untouched)`:''}</p></section>`}

function viewProgress(){const mon=mondayOf(),weeks=Array.from({length:8},(_,i)=>addDays(mon,-7*(7-i))),wcs=weeks.map(weekCounts),u=prefUnit(),sc=weekScore(weekView(mon));
 const lbl=weeks.map(w=>fmtDate(w,{month:'numeric',day:'numeric'}));
 const cnt=k=>S.logs.filter(l=>l.category===k&&l.status!=='skipped').length;
 const surfMin=S.logs.filter(l=>l.category==='surf'&&l.status!=='skipped').reduce((a,l)=>a+(num(l.duration)||0),0);
 const last4=wcs.slice(-4).reduce((a,w)=>a+Math.min(w.strength,3),0),cond4=wcs.slice(-4).filter(w=>w.emom+w.run>0).length;
 const runs=S.logs.filter(l=>l.category==='run'&&l.status!=='skipped').sort((a,b)=>a.date.localeCompare(b.date)),runDist=runs.reduce((a,l)=>a+distIn(l,u),0);
 // exercises in the current program first (current library name, full history through renames/aliases), then anything else you've logged
 const keys=[];const seen=new Set();P().dayOrder.forEach(id=>(DAY(id)?.ex||[]).forEach(s=>{const k=canon(s.exId);if(!seen.has(k)&&historyFor(k).length){const x=EX(k);seen.add(k);keys.push([k,x?x.name:k,x?x.kind:kindFor(k)])}}));
 strengthLogs().forEach(l=>(l.exercises||[]).forEach(e=>{const k=canon(e.key);if(!seen.has(k)&&e.sets.some(s=>s.done)){const x=EX(k);seen.add(k);keys.push([k,(x?x.name:e.name)+' (not in current program)',e.kind||kindFor(k)])}}));
 if(!S.progEx||!seen.has(S.progEx))S.progEx=keys[0]?.[0]||null;const sel=keys.find(k=>k[0]===S.progEx);
 const stat=(b,s)=>`<div class="stat"><b>${b}</b><span>${s}</span></div>`;
 return `<h1>Progress</h1>
 <div class="stats">${stat(`${sc.done}/${sc.planned}`,'Planned sessions done this week')}${stat(Math.round(last4/12*100)+'%',`Strength · last 4 weeks (${last4}/12)`)}${stat(`${cond4}/4`,'Weeks with conditioning · last 4')}${stat(cnt('emom'),'EMOM sessions')}${stat(runs.length,`Runs · ${r1(runDist)} ${u}`)}${stat(cnt('surf'),`Surf sessions · ${Math.round(surfMin/60*10)/10} h`)}${stat(cnt('soccer'),'Soccer sessions')}${stat(cnt('strength'),'Strength sessions total')}</div>
 <section class="card"><h3>Weekly activity</h3><p class="muted small">Everything you logged each week. Skipped and optional sessions never count against you.</p>${barChart(wcs.map(w=>w.total),lbl,Math.max(6,...wcs.map(w=>w.total)))}</section>
 <section class="card"><h3>Strength consistency</h3><p class="muted small">Strength sessions per week (target 3).</p><div class="sq">${wcs.map((w,i)=>`<div><small>${esc(lbl[i])}</small>${[0,1,2].map(k=>`<i class="${w.strength>k?'on':''}"></i>`).join('')}</div>`).join('')}</div></section>
 <section class="card"><h3>Conditioning</h3><p class="muted small">EMOMs and runs per week.</p><div class="sq">${wcs.map((w,i)=>`<div><small>${esc(lbl[i])}</small>${[0,1,2].map(k=>{const t=k<w.emom?'em':k<w.emom+w.run?'rn':'';return `<i class="${t?'on '+t:''}"></i>`}).join('')}</div>`).join('')}</div><div class="legend"><span><i style="background:var(--warm)"></i>EMOM</span><span><i style="background:var(--pink)"></i>Run</span></div></section>
 ${runCard(runs,wcs,lbl,u)}
 <section class="card"><h3>Strength progression</h3>${keys.length?`<select data-in="progEx" aria-label="Exercise">${keys.map(([k,n])=>`<option value="${esc(k)}" ${k===S.progEx?'selected':''}>${esc(n)}</option>`).join('')}</select>${exProgress(sel)}`:'<div class="empty">Finish a strength workout to see your progression here.</div>'}</section>
 <section class="card prs"><h3>Personal records</h3>${keys.length?keys.map(([k,n,kind])=>{const b=bestFor(k,kind);if(!b.set)return'';return `<div class="kv"><span>${esc(n.replace(' (not in current program)',''))}</span><b>${esc(fmtSet(kind,b.set))}${kind==='load'&&num(b.set.reps)?` <small class="muted">e1RM ${Math.round(b.score)}</small>`:''}<br><small class="muted">${esc(fmtDate(b.date,{month:'short',day:'numeric',year:'2-digit'}))}</small></b></div>`}).join(''):'<div class="empty">PRs show up after your first logged sets.</div>'}</section>
 <section class="card"><h3>Bodyweight</h3><p class="muted small">Used as the baseline for pull-ups, chin-ups and dips — those sets log added weight only.</p><div class="bwrow"><input id="bwDate" type="date" value="${localDate()}" aria-label="Date"><input id="bwVal" type="text" inputmode="decimal" placeholder="lb" aria-label="Bodyweight in pounds"><button class="btn sm primary" data-a="addBW">Add</button></div>
 ${[...(S.meta.weight||[])].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6).map(w=>`<div class="kv"><span>${esc(fmtDate(w.date))}</span><b>${esc(w.value)} lb <button class="btn sm ghost" style="min-height:30px;padding:0 8px;margin-left:6px" data-a="delBW" data-d="${esc(w.date)}" data-v="${esc(w.value)}" aria-label="Delete weigh-in">×</button></b></div>`).join('')||'<p class="muted small">No weigh-ins yet.</p>'}</section>`}
function runCard(runs,wcs,lbl,u){if(!runs.length)return '<section class="card"><h3>Running</h3><div class="empty">Log a run to see distance, pace and records here.</div></section>';
 const longest=runs.reduce((b,l)=>distIn(l,u)>distIn(b,u)?l:b,runs[0]);
 const paced=runs.filter(l=>l.durationSec&&distIn(l,u)>=1).map(l=>({l,p:l.durationSec/distIn(l,u)}));
 const fastest=paced.length?paced.reduce((b,x)=>x.p<b.p?x:b):null;
 const easy=paced.filter(x=>x.l.runType==='easy').slice(-16).map(x=>({d:x.l.date,y:Math.round(x.p)}));
 const sd=d=>esc(fmtDate(d,{month:'short',day:'numeric'}));
 return `<section class="card"><h3>Running</h3><p class="muted small">Distance per week (${u})</p>${barChart(wcs.map(w=>r1(w.dist)),lbl,Math.max(1,...wcs.map(w=>w.dist)))}
 ${easy.length>=2?`<p class="muted small" style="margin:14px 0 0">Easy-run pace (per ${u}) — lower is faster</p>${lineChart(easy,v=>fmtHMS(v))}`:''}
 <div style="margin-top:10px">${distIn(longest,u)?`<div class="kv"><span>Longest run</span><b>${r1(distIn(longest,u))} ${u} <small class="muted">${sd(longest.date)}</small></b></div>`:''}${fastest?`<div class="kv"><span>Fastest average pace</span><b>${fmtPace(Math.round(fastest.p),u)} <small class="muted">${sd(fastest.l.date)}</small></b></div>`:''}</div>
 <div class="mhead">Recent runs</div>${runs.slice(-5).reverse().map(l=>`<div class="kv"><span>${sd(l.date)} · ${esc((RUNS[l.runType]||{}).short||'Run')}</span><b>${esc(logSub(l)||'—')}</b></div>`).join('')}</section>`}
function exProgress(sel){if(!sel)return'';const[k,,kind]=sel;const h=historyFor(k);if(!h.length)return'<div class="empty">No completed sets yet.</div>';
 const anyW=h.some(x=>x.sets.some(s=>(num(s.weight)||0)>0));
 const metric={load:['Top weight (lb)',s=>num(s.weight)||0],bw:anyW?['Most added weight (lb)',s=>num(s.weight)||0]:['Most reps',s=>num(s.reps)||0],carry:['Heaviest carry (lb/hand)',s=>num(s.weight)||0],hold:['Longest hold (sec)',s=>num(s.secs)||0]}[kind]||['Top weight',s=>num(s.weight)||0];
 const pts=h.slice(-16).map(x=>({d:x.date,y:Math.max(...x.sets.map(metric[1]))}));
 return `<p class="muted small" style="margin:10px 0 0">${metric[0]}</p>${lineChart(pts)}<div style="margin-top:8px">${h.slice(-6).reverse().map(x=>`<div class="kv"><span>${esc(fmtDate(x.date,{month:'short',day:'numeric'}))}</span><b>${x.sets.map(s=>esc(fmtSet(kind,s))).join(' · ')}</b></div>`).join('')}</div>`}
function barChart(vals,labels,max){const W=330,H=150,T=22,B=22,bw=W/vals.length,ih=H-T-B;
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly completion: ${vals.join(', ')}">${vals.map((v,i)=>{const h=Math.max(v/max*ih,v?4:0),x=i*bw+bw*.2,w=bw*.6,y=T+ih-h,last=i===vals.length-1;
  return `<rect x="${x}" y="${T}" width="${w}" height="${ih}" rx="6" style="fill:var(--s2)"/>${v?`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" style="fill:${last?'var(--ac)':'var(--ac2)'}"/>`:''}<text x="${x+w/2}" y="${y-6}" text-anchor="middle" class="cv">${v}</text><text x="${x+w/2}" y="${H-5}" text-anchor="middle" class="cl">${esc(labels[i])}</text>`}).join('')}</svg>`}
function lineChart(pts,fmt){if(pts.length<2)return'<p class="muted small">Log this exercise in at least two sessions to see a trend.</p>';
 const W=330,H=160,L=38,R=12,T=16,B=24;let lo=Math.min(...pts.map(p=>p.y)),hi=Math.max(...pts.map(p=>p.y));if(lo===hi){lo=Math.max(0,lo-5);hi+=5}const pd=(hi-lo)*.15;lo=Math.max(0,lo-pd);hi+=pd;
 const X=i=>L+i*(W-L-R)/(pts.length-1),Y=v=>T+(hi-v)/(hi-lo)*(H-T-B),r=fmt||(v=>Math.round(v));
 const grid=[hi,(hi+lo)/2,lo].map(v=>`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--line)"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end" class="cl">${r(v)}</text>`).join('');
 const path=pts.map((p,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');const lp=pts[pts.length-1];
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend from ${r(pts[0].y)} to ${r(lp.y)}">${grid}<path d="${path}" fill="none" style="stroke:var(--ac)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.y)}" r="${i===pts.length-1?4.5:3}" style="fill:${i===pts.length-1?'var(--ac)':'var(--bg)'};stroke:var(--ac)" stroke-width="2"/>`).join('')}<text x="${X(pts.length-1)}" y="${Y(lp.y)-10}" text-anchor="end" class="cv">${r(lp.y)}</text><text x="${L}" y="${H-5}" class="cl">${esc(fmtDate(pts[0].d,{month:'short',day:'numeric'}))}</text><text x="${W-R}" y="${H-5}" text-anchor="end" class="cl">${esc(fmtDate(lp.d,{month:'short',day:'numeric'}))}</text></svg>`}

/* ---------- export / import ---------- */
const validWeek=w=>Array.isArray(w)&&w.length===7&&w.every(Array.isArray);
const cleanWeight=a=>(Array.isArray(a)?a:[]).filter(w=>w&&w.date&&num(w.value)!=null);
const cleanOverrides=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).filter(([k,v])=>/^\d{4}-\d\d-\d\d$/.test(k)&&Array.isArray(v)).map(([k,v])=>[k,v.filter(validItem)])):null;
// repairs a program object from storage or a file; returns null if it isn't one
function normalizeProgram(p){if(!p||typeof p!=='object'||!p.days||typeof p.days!=='object'||Array.isArray(p.days))return null;
 const o=clone(p);o.schema=PROGRAM_SCHEMA;o.version=Math.max(1,parseInt(o.version)||1);
 o.dayOrder=(Array.isArray(o.dayOrder)?o.dayOrder:[]).filter(id=>o.days[id]);Object.keys(o.days).forEach(id=>{if(!o.dayOrder.includes(id))o.dayOrder.push(id)});
 o.dayOrder.forEach(id=>{const d=o.days[id]||{};o.days[id]=d;d.id=id;d.name=String(d.name||'Day '+id);['short','dur','focus','notes','warmup'].forEach(k=>{if(d[k]!=null)d[k]=String(d[k])});
  d.ex=(Array.isArray(d.ex)?d.ex:[]).filter(s=>s&&s.exId).map(s=>{const x={exId:String(s.exId),sets:Math.min(10,Math.max(1,parseInt(s.sets)||3)),reps:String(s.reps??'8–12').slice(0,40),rest:num(s.rest)||null,cue:String(s.cue||''),notes:String(s.notes||'')};if(s.role==='main'||s.role==='acc')x.role=s.role;if(s.carry&&s.carry.from)x.carry={from:String(s.carry.from),factor:num(s.carry.factor)||.9};return x})});
 o.emoms=o.emoms&&typeof o.emoms==='object'&&!Array.isArray(o.emoms)?o.emoms:{};
 o.emomOrder=(Array.isArray(o.emomOrder)?o.emomOrder:[]).filter(id=>o.emoms[id]);Object.keys(o.emoms).forEach(id=>{if(!o.emomOrder.includes(id))o.emomOrder.push(id)});
 o.emomOrder.forEach(id=>{const e=o.emoms[id]||{};o.emoms[id]=e;e.id=id;e.name=String(e.name||'EMOM '+id);e.short=String(e.short||e.name);e.rounds=Math.min(30,Math.max(1,parseInt(e.rounds)||4));
  e.st=(Array.isArray(e.st)?e.st:[]).filter(s=>s&&s.name).map(s=>{const x={...s,name:String(s.name),target:String(s.target??'')};if(!x.load){delete x.load;delete x.unit}return x});if(!e.st.length)e.st=[{name:'Station 1',target:''}]});
 o.week=validWeek(o.week)?o.week.map(d=>d.filter(validItem)):clone(DEFAULT_WEEK);
 const r=o.rotation||{};o.rotation={order:(Array.isArray(r.order)?r.order:[]).filter(id=>o.emoms[id]),anchor:/^\d{4}-\d\d-\d\d$/.test(r.anchor||'')?r.anchor:mondayOf()};
 o.mobility=Array.isArray(o.mobility)?o.mobility.filter(x=>x&&x.n):clone(SEED_MOBILITY);o.warmup=Array.isArray(o.warmup)?o.warmup.filter(x=>x&&x.n):clone(SEED_WARMUP);
 return o}
const activeProfile=()=>(S.meta.profiles||[]).find(p=>p.id===S.pid)||{id:S.pid,name:'Me'};
// everything (incl. version history) as one flat key → value map, the same shape IndexedDB stores
function fullFlat(){const f=flatMeta();Object.entries(S.versions).forEach(([pid,v])=>{if(Array.isArray(v)&&v.length)f[`p:${pid}:versions`]=v});return clone(f)}
const PDATA=['weight','overrides','runTemplates','runDefaults','prefs','program','training','versions','draft'];
function packFromFlat(f,pid){const o={};PDATA.forEach(k=>{o[k]=f[`p:${pid}:${k}`]??null});o.weight=o.weight||[];o.overrides=o.overrides||{};o.runTemplates=o.runTemplates||[];o.versions=o.versions||[];return o}
function backupFromFlat(logs,f,ver,at){const exp=new Date(at||Date.now()).toISOString();
 if(!Array.isArray(f.profiles)||!f.profiles.length)return{app:'hybrid-athlete',schemaVersion:2,appVersion:ver,exportedAt:exp,logs,meta:Object.fromEntries(Object.entries(f).filter(([k])=>k!=='draft'&&k!=='preUpdateBackup')),draft:f.draft||null};
 return{app:'hybrid-athlete',schemaVersion:SCHEMA,appVersion:ver,exportedAt:exp,profiles:f.profiles.map(p=>({...p,data:packFromFlat(f,p.id)})),logs,library:{custom:f.customExercises||[]},meta:{lastExportAt:f.lastExportAt||null}}}
function backupObj(){return backupFromFlat(allLogs(),fullFlat(),APP_VERSION,Date.now())}
async function deliver(name,body,type){const file=new File([body],name,{type});
 if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file]});return true}catch(e){if(e&&e.name==='AbortError')return false}}
 const a=document.createElement('a'),url=URL.createObjectURL(file);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);return true}
async function exportJSON(){const ok=await deliver(`hybrid-athlete-backup-${localDate()}.json`,JSON.stringify(backupObj(),null,2),'application/json');
 if(ok){S.meta.lastExportAt=Date.now();try{await Store.putMeta('lastExportAt',S.meta.lastExportAt)}catch(e){}toast('Backup exported');render()}}
async function exportSnapshot(){const p=S.preBackup;if(!p)return;await deliver(`hybrid-athlete-before-v${APP_VERSION}-${localDate(new Date(p.at||Date.now()))}.json`,JSON.stringify(backupFromFlat(p.logs,p.meta||{},p.fromVersion,p.at),null,2),'application/json')}
function exportCSV(){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const rows=[['date','category','session','status','exercise_or_station','set','weight_or_load','reps','seconds','completed','duration_min','intensity','distance','distance_unit','avg_pace','avg_hr','notes']];
 [...S.logs].sort((a,b)=>a.date.localeCompare(b.date)).forEach(l=>{
  if(l.exercises&&l.exercises.length)l.exercises.forEach(e=>(e.sets||[]).forEach((s,i)=>rows.push([l.date,l.category,l.name,l.status,e.name,i+1,s.weight,s.reps,s.secs,!!s.done,l.durationMin||'',l.intensity||'','','','','',l.notes])));
  else if(l.stations)l.stations.forEach(s=>rows.push([l.date,l.category,l.name,l.status,s.name,'',s.load!==''&&s.load!=null?`${s.load} ${unitTxt(s.unit)}`:'',s.target,'',`${(s.done||[]).filter(Boolean).length}/${(s.done||[]).length}`,Math.round((l.timerSec||0)/60),'','','','','',l.notes]));
  else if(l.category==='run')rows.push([l.date,l.category,l.name,l.status,'','','','',l.durationSec||'','',l.duration,l.intensity||'',l.distance,l.distUnit||'mi',l.paceSec?fmtHMS(l.paceSec):'',l.hr,l.notes]);
  else rows.push([l.date,l.category,l.name,l.status,'','','','','','',l.duration,l.intensity||'','','','','',l.notes])});
 deliver(`hybrid-athlete-log-${localDate()}.csv`,rows.map(r=>r.map(q).join(',')).join('\r\n'),'text/csv')}
// a backup file → one "pack" per profile in it (v2/v1 backups have a single pack with no profile)
function readBackup(d){
 const one=raw=>({weight:cleanWeight(raw.weight),overrides:cleanOverrides(raw.overrides),runTemplates:Array.isArray(raw.runTemplates)?raw.runTemplates.filter(t=>t&&t.id&&t.name):[],
  runDefaults:raw.runDefaults&&typeof raw.runDefaults==='object'?raw.runDefaults:null,prefs:raw.prefs&&typeof raw.prefs==='object'?raw.prefs:null,
  program:normalizeProgram(raw.program),training:raw.training&&typeof raw.training==='object'?raw.training:null,plan:validWeek(raw.plan)?raw.plan.map(x=>x.filter(validItem)):null,
  versions:Array.isArray(raw.versions)?raw.versions.filter(v=>v&&v.program&&normalizeProgram(v.program)):[]});
 if(d.schemaVersion>=3&&Array.isArray(d.profiles)&&d.profiles.length){const ps=d.profiles.filter(p=>p&&p.id),ids=new Set(ps.map(p=>String(p.id)));
  return ps.map((p,i)=>({profile:{id:String(p.id),name:String(p.name||'Profile').slice(0,40),type:p.type==='activity'?'activity':'training',color:p.color||'#7ee0c3',createdAt:p.createdAt||Date.now()},
   data:one(p.data||{}),logs:d.logs.filter(l=>l&&(String(l.profileId)===String(p.id)||(i===0&&!ids.has(String(l.profileId)))))}))}
 const m=d.meta&&typeof d.meta==='object'?d.meta:{};
 return[{profile:null,data:one({...m,weight:Array.isArray(m.weight)?m.weight:d.weight}),logs:d.logs}]}
const progCore=p=>{const o=clone(p);delete o.version;delete o.updatedAt;delete o.label;return JSON.stringify(o)};
// merge one pack into profile pid of a flat map — adds what's new, never overwrites or deletes anything
function mergePack(F,L,pid,pk){const K=k=>`p:${pid}:${k}`,D=pk.data;let added=0,prog=false;
 const ids=new Set(L.map(l=>String(l.id)));
 pk.logs.forEach(l=>{const u=upgradeLog(l,pid);if(!u||ids.has(String(u.id)))return;L.push({...u,profileId:pid});ids.add(String(u.id));added++});
 const w=F[K('weight')]||[],wk=new Set(w.map(x=>x.date+'|'+x.value));F[K('weight')]=[...w,...D.weight.filter(x=>!wk.has(x.date+'|'+x.value))];
 if(D.overrides){const o={...(F[K('overrides')]||{})};Object.entries(D.overrides).forEach(([k,v])=>{if(!Array.isArray(o[k]))o[k]=v});F[K('overrides')]=o}
 if(D.runTemplates.length){const have=new Set([...(F[K('runTemplates')]||[]),...IV_STARTERS].map(t=>t.id));F[K('runTemplates')]=[...(F[K('runTemplates')]||[]),...D.runTemplates.filter(t=>!have.has(t.id))]}
 ['runDefaults','prefs','training'].forEach(k=>{if(D[k]&&!F[K(k)])F[K(k)]=D[k]});
 if(D.plan&&!F[K('program')]&&!F[K('plan')])F[K('plan')]=D.plan;
 if(D.program){const cur=F[K('program')];
  if(!cur)F[K('program')]=D.program;
  else if(progCore(cur)!==progCore(D.program)){F[K('versions')]=[...(F[K('versions')]||[]),{v:D.program.version||0,at:Date.now(),label:'From an imported backup',program:D.program}];prog=true}}
 return{added,prog}}
// where a profile from a backup file should go: the same profile (same ID), a new profile, or merged into one you pick
async function importTarget(pk){const profs=S.meta.profiles||[];
 if(pk.profile&&profs.some(p=>p.id===pk.profile.id))return pk.profile.id;
 if(!pk.profile&&profs.length===1)return S.pid;
 return sheet({title:`Import ${pk.profile?'“'+esc(pk.profile.name)+'”':'this backup'} into…`,body:`${pk.logs.length} sessions. A new profile keeps it completely separate; merging adds sessions and weigh-ins that aren't there yet.`,
  actions:[{label:pk.profile?`New profile “${pk.profile.name}”`:'A new profile',v:'new',cls:pk.profile?'primary':''},...profs.map(p=>({label:`Merge into ${p.name}`,v:p.id,cls:!pk.profile&&p.id===S.pid?'primary':''})),{label:'Skip it',v:null}]})}
async function importFile(file){let d;try{d=JSON.parse(await file.text())}catch(e){toast('That file isn\'t valid JSON');return}
 if(d&&d.type==='program'&&typeof importProgramData==='function')return importProgramData(d);
 if(!d||!Array.isArray(d.logs)){toast('Not a Hybrid Athlete backup');return}
 const packs=readBackup(d),known=new Set((S.meta.profiles||[]).map(p=>p.id));
 const nL=packs.reduce((a,p)=>a+p.logs.length,0),nW=packs.reduce((a,p)=>a+p.data.weight.length,0);
 const who=packs.map(p=>!p.profile?`${activeProfile().name} (this profile)`:known.has(p.profile.id)?p.profile.name:`${p.profile.name} — new profile`);
 const c=await sheet({title:'Import backup',body:`Found <b>${nL}</b> sessions and <b>${nW}</b> weigh-ins${d.exportedAt?` (exported ${esc(new Date(d.exportedAt).toLocaleDateString())})`:''} for: <b>${esc(who.join(', '))}</b>.<br><br><b>Merge</b> keeps everything here and adds anything new. A different program in the file is added to version history instead of replacing yours. <b>Replace</b> wipes this device's data first — you'll be asked to save a safety copy before anything is replaced.`,actions:[{label:'Merge',v:'merge',cls:'primary'},{label:'Replace all data',v:'replace',cls:'danger'},{label:'Cancel',v:null}]});
 if(!c)return;
 if(c==='replace'&&allLogs().length){const saved=await deliver(`hybrid-athlete-before-import-${localDate()}.json`,JSON.stringify(backupObj(),null,2),'application/json');
  // a cancelled share sheet used to go ahead and replace everything without a copy
  if(!saved&&!await ask('Safety copy not saved','Replace all data on this device anyway? This can\'t be undone.','Replace anyway','danger'))return}
 const before={F:fullFlat(),L:allLogs().slice(),pid:S.pid,pre:S.preBackup};let F,L=[],added=0,progN=0,newP=0;
 if(c==='replace'){F=Object.fromEntries(Object.entries(before.F).filter(([k])=>!/^p:/.test(k)));const profs=[];
  packs.forEach(pk=>{const prof=pk.profile||activeProfile();profs.push(prof);const r=mergePack(F,L,prof.id,pk);added+=r.added;if(pk.data.versions.length)F[`p:${prof.id}:versions`]=pk.data.versions});
  F.profiles=profs;if(d.library&&Array.isArray(d.library.custom))F.customExercises=d.library.custom.filter(x=>x&&x.id&&x.name)}
 else{F=clone(before.F);L=before.L.slice();
  for(const pk of packs){const t=await importTarget(pk);if(!t)continue;let pid=t;
   if(t==='new'){const prof=pk.profile||{id:'p'+uid(),name:'Imported',type:'training',color:'#73b9ff',createdAt:Date.now()};pid=prof.id;if(!(F.profiles||[]).some(p=>p.id===pid)){F.profiles=[...(F.profiles||[]),prof];newP++}}
   const r=mergePack(F,L,pid,pk);added+=r.added;if(r.prog)progN++}
  if(d.library&&Array.isArray(d.library.custom)){const have=new Set((F.customExercises||[]).map(x=>x.id));F.customExercises=[...(F.customExercises||[]),...d.library.custom.filter(x=>x&&x.id&&x.name&&!have.has(x.id))]}}
 const keep=(F.profiles||[]).some(p=>p.id===before.pid)?before.pid:null;
 applyFlat(L,F,keep);S.preBackup=before.pre;
 try{await Store.replaceAll();okSaved();
  toast(c==='replace'?`Replaced with ${added} sessions`:`Imported ${added} new session${added===1?'':'s'}${progN?' · program added to version history':''}${newP?` · ${newP} new profile${newP===1?'':'s'} — switch from the top-left`:''}`)}
 catch(e){applyFlat(before.L,before.F,before.pid);S.preBackup=before.pre;try{mirror()}catch(_){}fail(e,'Import failed — your existing data was kept.')}
 render()}

/* ---------- nav / render ---------- */
const ICONS={dash:'<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',week:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8.5 3v4M15.5 3v4"/>',lib:'<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',hist:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',prog:'<path d="M4 20h16M7 16.5v-4M12 16.5V7M17 16.5v-7"/>'};
function renderNav(){const all=[['dash','Today'],['week','Week'],['lib','Program'],['hist','History'],['prog','Progress']],t=isActProfile()?all.filter(x=>!['week','lib'].includes(x[0])):all;
 $('#nav').innerHTML=`<div class="in" style="grid-template-columns:repeat(${t.length},1fr)">${t.map(([id,l])=>`<button class="${S.tab===id?'on':''}" data-a="tab" data-t="${id}" aria-current="${S.tab===id?'page':'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>${l}${id==='dash'&&S.draft&&S.view!=='session'?'<span class="dot"></span>':''}</button>`).join('')}</div>`}
function render(){renderNav();let h;const v=S.view;
 if(v==='session'&&S.draft)h=viewSession();
 else if(v==='pick'&&S.pick)h=viewPick();
 else if(v==='detail'&&S.detail)h=viewDetail();
 else if(v==='plan')h=viewPlan();
 else if(v==='iv'&&S.iv)h=viewIv();
 else if(EDIT_VIEWS[v]&&EDIT_VIEWS[v].ok())h=EDIT_VIEWS[v].view();
 else{S.view=null;const act=isActProfile();if(act&&['week','lib'].includes(S.tab))S.tab='dash';
  h=topbar()+(S.tab==='week'?viewWeek():S.tab==='lib'?viewProgram():S.tab==='hist'?viewHistory():S.tab==='prog'?(act?viewProgressActivity():viewProgress()):(act?viewDashActivity():viewDash()))}
 $('#app').innerHTML=banner()+h;renderRest()}
const topbar=()=>`<div class="topbar">${typeof profChip==='function'?profChip():''}<span class="pill" title="App version">v${APP_VERSION}</span></div>`;
function go(view){S.view=view||null;scrollTo(0,0);render()}

/* ---------- schedule actions ---------- */
function startItem(date,idx){const it=planFor(date)[idx];if(!it)return;
 if(it.kind==='cond'){S.pick={mode:'replace',date,idx,cat:'emom',start:true,back:S.view};go('pick');return}
 openSession(it.kind,it.ref||null,startDate(date),{tpl:it.tpl,rt:it.ref})}
async function confirmLegs(item,soc){const f=info(item);return !(f.legs&&soc)||await ask('Soccer the next day',`${f.short} is heavy on the legs. Schedule it anyway?`,'Schedule anyway')}
async function pickApply(item){const P=S.pick;if(!P)return;item=cleanBase(item);
 if(!await confirmLegs(item,P.date?nextHasSoccer(P.date):defNextHasSoccer(P.wd)))return;let ok;
 if(P.mode==='replace'||P.mode==='add'){const a=planFor(P.date);
  if(P.mode==='replace'&&a[P.idx])a[P.idx]={...item,...(a[P.idx].optional?{optional:true}:{})};else a.push({...item,added:true});ok=await setDay(P.date,a)}
 else{const w=defaultWeek().map(d=>d.map(x=>({...x})));if(P.mode==='defReplace'&&w[P.wd][P.idx])w[P.wd][P.idx]={...item,...(w[P.wd][P.idx].optional?{optional:true}:{})};else w[P.wd].push(item);ok=await setDefaultWeek(w)}
 if(!ok)return;const back=P.back||null;S.pick=null;
 if(P.start&&item.kind!=='cond'){S.view=back;return openSession(item.kind,item.ref||null,startDate(P.date),{tpl:item.tpl,rt:item.ref})}
 toast(P.mode==='add'||P.mode==='defAdd'?'Added':'Updated');go(back)}
async function itemMenu(date,idx){const d=weekView(mondayOf(date)).find(x=>x.date===date),it=d&&d.items.find(x=>x.idx===idx);if(!it)return;const f=info(it),A=[];
 if(it.st==='done')A.push({label:'View in history',v:'log',cls:'primary'},{label:'Log another',v:'start'});
 else if(it.st==='active')A.push({label:'Resume',v:'resume',cls:'warm'});
 else if(!it.skipped)A.push({label:startLabel(it),v:'start',cls:'primary'});
 A.push({label:'Change workout',v:'change'});
 if(!it.log)A.push({label:'Move to another day',v:'move'});
 if(it.skipped)A.push({label:'Undo skip',v:'unskip'});else if(!it.log)A.push({label:'Skip (no penalty)',v:'skip'});
 if(it.kind!=='cond')A.push({label:'Workout details',v:'detail'});
 A.push({label:'Remove from this day',v:'remove',cls:'danger'},{label:'Cancel',v:null});
 const c=await sheet({title:f.short,body:esc(fmtDate(date,{weekday:'long',month:'short',day:'numeric'}))+(it.optional?' · optional':'')+(it.log?' · logged sessions are never deleted from here':''),actions:A});
 if(!c)return;const a=planFor(date);
 if(c==='log')return ACT.openLog({id:it.log.id});
 if(c==='resume')return go('session');
 if(c==='start')return startItem(date,idx);
 if(c==='change')return ACT.change({date,idx:String(idx)});
 if(c==='detail'){S.detail=cleanBase(it);return go('detail')}
 if(c==='move')return moveMenu(date,idx);
 if(c==='skip'||c==='unskip'){if(!a[idx])return;if(c==='skip')a[idx].skipped=true;else delete a[idx].skipped;if(await setDay(date,a))toast(c==='skip'?'Skipped — no penalty':'Back on the plan');return render()}
 if(c==='remove'){a.splice(idx,1);if(await setDay(date,a))toast('Removed from this day');render()}}
async function moveMenu(date,idx){const mon=mondayOf(date),today=localDate();
 const opts=DAYS.map((_,i)=>addDays(mon,i)).filter(ds=>ds!==date).map(ds=>({label:`${DAYS_LONG[wdOf(ds)]} ${fmtDate(ds,{day:'numeric'})}${ds===today?' (today)':''} — ${planFor(ds).filter(x=>!x.skipped).map(x=>info(x).short).join(', ')||'rest'}`,v:ds}));
 const to=await sheet({title:'Move to…',actions:[...opts,{label:'Cancel',v:null}]});if(!to)return;
 const a=planFor(date),[it]=a.splice(idx,1);if(!it)return;
 if(!await confirmLegs(it,nextHasSoccer(to)))return;
 const b=planFor(to);b.push({...cleanBase(it),...(it.optional?{optional:true}:{}),added:true});
 if(await setDays({[date]:a,[to]:b}))toast(`Moved to ${fmtDate(to,{weekday:'long'})}`);render()}
async function dayMenu(date){const ch=hasOverride(date),A=[{label:'Add a workout',v:'add',cls:'primary'},{label:'Make it a recovery day',v:'rec'}];if(ch)A.push({label:'Reset to default plan',v:'reset'});A.push({label:'Cancel',v:null});
 const c=await sheet({title:fmtDate(date,{weekday:'long',month:'short',day:'numeric'}),body:ch?'You changed this day. Resetting brings back your default plan. Logged sessions are never affected.':'',actions:A});
 if(c==='add')ACT.addTo({date});else if(c==='rec')markRecovery(date);else if(c==='reset'){if(await resetDay(date))toast('Day reset to default');render()}}
async function markRecovery(date){const d=weekView(mondayOf(date)).find(x=>x.date===date);
 const a=planFor(date).map((it,i)=>{const v=d&&d.items[i];if(v&&!v.log&&it.kind!=='recovery')it.skipped=true;return it});
 if(!a.some(x=>x.kind==='recovery'&&!x.skipped))a.push({kind:'recovery',added:true});
 if(await setDay(date,a))toast('Recovery day — planned sessions skipped, no penalty');render()}
async function defMenu(wd,idx){const w=defaultWeek().map(d=>d.map(x=>({...x}))),it=w[wd]&&w[wd][idx];if(!it)return;
 const c=await sheet({title:info(it).short,body:'Default for every '+DAYS_LONG[wd],actions:[{label:'Change',v:'change',cls:'primary'},{label:it.optional?'Make it planned':'Make it optional',v:'opt'},{label:'Remove',v:'rm',cls:'danger'},{label:'Cancel',v:null}]});
 if(c==='change'){S.pick={mode:'defReplace',wd,idx,cat:pickCatFor(it),back:'plan'};return go('pick')}
 if(c==='opt'){if(it.optional)delete it.optional;else it.optional=true}else if(c==='rm')w[wd].splice(idx,1);else return;
 if(await setDefaultWeek(w))toast('Default week saved');render()}
async function saveWeekAsDefault(mon){if(!await ask('Save this week as your default?','Weeks you haven\'t customized will start from this plan (skipped items left out). Past weeks and logged sessions don\'t change.','Save as default'))return;
 if(await setDefaultWeek(DAYS.map((_,i)=>planFor(addDays(mon,i)).filter(x=>!x.skipped))))toast('Default week saved');render()}
async function scheduleItem(item){const t=localDate(),opts=Array.from({length:7},(_,i)=>addDays(t,i)).map((ds,i)=>({label:`${i===0?'Today':fmtDate(ds)} — ${planFor(ds).filter(x=>!x.skipped).map(x=>info(x).short).join(', ')||'rest'}`,v:ds}));
 const ds=await sheet({title:'Add '+info(item).short+' to…',actions:[...opts,{label:'Cancel',v:null}]});if(!ds)return;
 if(!await confirmLegs(item,nextHasSoccer(ds)))return;
 const a=planFor(ds),ci=['emom','run'].includes(item.kind)?a.findIndex(x=>x.kind==='cond'&&!x.skipped):-1;
 if(ci>=0)a[ci]={...cleanBase(item),...(a[ci].optional?{optional:true}:{})};else a.push({...cleanBase(item),added:true});
 if(await setDay(ds,a))toast(`${ci>=0?'Set as conditioning for':'Added to'} ${ds===t?'today':fmtDate(ds,{weekday:'long'})}`);render()}

/* ---------- events ---------- */
const ACT={
 tab:D=>{S.tab=D.t;if(D.t==='week')S.weekMon=mondayOf();go(null)},
 start:D=>openSession(D.k,D.r||null,localDate(),{tpl:D.t||null,rt:D.r}),
 openDay:D=>{S.tab='week';S.weekMon=mondayOf(D.date);S.view=null;render();const el=document.getElementById('day-'+D.date);if(el)el.scrollIntoView({block:'start'})},
 resume:()=>go('session'),
 back:()=>{if(S.view==='pick'){const b=S.pick&&S.pick.back;S.pick=null;go(b)}else if(S.view==='iv'){const b=S.ivBack;S.iv=null;go(b==='iv'?null:b)}else go(null)},
 wkNav:D=>{S.weekMon=+D.v?addDays(S.weekMon||mondayOf(),7*(+D.v)):mondayOf();scrollTo(0,0);render()},
 itemMenu:D=>itemMenu(D.date,+D.idx),
 dayMenu:D=>dayMenu(D.date),
 startItem:D=>startItem(D.date,+D.idx),
 change:D=>{const it=planFor(D.date)[+D.idx];S.pick={mode:'replace',date:D.date,idx:+D.idx,cat:pickCatFor(it),back:S.view,start:!!it&&it.kind==='cond'&&D.date===localDate()};go('pick')},
 skip:async D=>{const a=planFor(D.date);if(!a[+D.idx])return;a[+D.idx].skipped=true;if(await setDay(D.date,a))toast('Skipped — no penalty');render()},
 addTo:D=>{S.pick={mode:'add',date:D.date,cat:'emom',back:S.view};go('pick')},
 markRec:D=>markRecovery(D.date),
 choose:async D=>{const it=iparse(D.key),a=planFor(D.date),i=+D.idx;if(a[i])a[i]={...it,...(a[i].optional?{optional:true}:{})};else a.push({...it,added:true});if(!await setDay(D.date,a))return;openSession(it.kind,it.ref||null,startDate(D.date),{tpl:it.tpl,rt:it.ref})},
 pickCat:D=>{if(S.pick){S.pick.cat=D.v;render()}},
 pickSel:D=>pickApply(iparse(D.key)),
 libCat:D=>{S.libCat=D.v;render()},
 libOpen:D=>{S.detail=iparse(D.key);go('detail')},
 detStart:()=>{let it=S.detail;if(!it)return;if(it.kind==='rot'){const r=rotFor(localDate());if(!r)return toast('The rotation is empty');it={kind:'emom',ref:r}}openSession(it.kind,it.ref||null,localDate(),{tpl:it.tpl,rt:it.ref})},
 detSched:()=>{if(S.detail)scheduleItem(S.detail)},
 editDefault:()=>go('plan'),
 defAdd:D=>{S.pick={mode:'defAdd',wd:+D.wd,cat:'emom',back:'plan'};go('pick')},
 defMenu:D=>defMenu(+D.wd,+D.idx),
 defRestore:async()=>{if(!await ask('Restore the default schedule?','Mon Strength A · Tue Strength B · Wed EMOM rotation · Thu Strength C · Fri surf · Sat recovery · Sun soccer. Days you changed individually keep their changes, and the old schedule is kept in version history.','Restore'))return;if(await setDefaultWeek(DEFAULT_WEEK,'Restored the default schedule'))toast('Default schedule restored');render()},
 saveDefault:D=>saveWeekAsDefault(D.mon),
 openLog:D=>{S.tab='hist';S.hist='all';S.view=null;S.openLog=D.id;const i=[...S.logs].sort(sortDesc).findIndex(l=>l.id===D.id);if(i>=S.histN)S.histN=i+10;render();const el=$('#log-'+CSS.escape(D.id));if(el)el.scrollIntoView({block:'center'})},
 emFin:()=>{S.draft.emom.finisher=!S.draft.emom.finisher;touch();render()},
 runTpl:D=>{const d=S.draft;if(!d||d.timer.start)return;const t=ivGet(D.v);if(!t)return;d.tpl=t.id;d.structure={...t};touch();render()},
 runDefault:async()=>{const d=S.draft;S.meta.runDefaults={...(S.meta.runDefaults||{}),[d.ref]:{dur:num(d.f.tDur),dist:num(d.f.tDist)}};if(await saveMeta('runDefaults'))toast('Default target saved')},
 rtStart:()=>{const t=S.draft.timer,n=Date.now();unlockAudio();Object.assign(t,{start:n,segStart:n,pausedAt:null,paused:0,idx:0,done:false});touch();wake(true);beep(1046,.3);refreshRun()},
 rtPause:()=>{const t=S.draft.timer;if(!t.pausedAt){t.pausedAt=Date.now();touch();wake(false);refreshRun()}},
 rtResume:()=>{const t=S.draft.timer;unlockAudio();if(t.pausedAt){const dl=Date.now()-t.pausedAt;t.paused+=dl;t.segStart+=dl;t.pausedAt=null;touch();wake(true);refreshRun()}},
 rtNext:()=>{const d=S.draft,t=d.timer,segs=ivSegs(d.structure);if(!t.start||t.done)return;const n=t.pausedAt||Date.now();t.idx++;t.segStart=n;
  if(t.idx>=segs.length){t.done=true;t.pausedAt=n;rtFinish(d,true);touch();render();return}beep(segs[t.idx].type==='work'?1175:784,.3);touch();refreshRun()},
 rtReset:async()=>{if(!await ask('Reset the run timer?','Your result fields are kept.','Reset','danger'))return;S.draft.timer={start:null,pausedAt:null,paused:0,idx:0,segStart:null,done:false};touch();wake(false);refreshRun()},
 ivNew:D=>{const src=ivGet(D&&D.from);S.iv=src?{...src,id:src.starter?null:src.id,starter:false,name:src.starter?src.name+' (mine)':src.name}:{id:null,name:'',warm:'',reps:'',work:'',workUnit:'min',workNote:'',rec:'',recUnit:'min',recNote:'',cool:''};S.ivBack=S.view;go('iv')},
 ivSave:async()=>{const v=S.iv;if(!(num(v.work)>0)){toast('Add a work interval length');return}
  const t={id:v.id||'u'+uid(),name:String(v.name||'').trim().slice(0,60)||'Intervals',warm:num(v.warm)??0,reps:Math.max(1,Math.round(num(v.reps)||1)),work:num(v.work),workUnit:v.workUnit||'min',workNote:String(v.workNote||'').trim(),rec:num(v.rec)??0,recUnit:v.recUnit||'min',recNote:String(v.recNote||'').trim(),cool:num(v.cool)??0};
  const before=S.meta.runTemplates,list=(Array.isArray(before)?before:[]).slice(),i=list.findIndex(x=>x.id===t.id);if(i>=0)list[i]=t;else list.unshift(t);S.meta.runTemplates=list;
  if(!await saveMeta('runTemplates','Couldn\'t save the interval structure.')){S.meta.runTemplates=before;return}
  const b=S.ivBack;S.iv=null;
  if(b==='session'&&S.draft&&S.draft.kind==='run'&&!S.draft.timer.start){S.draft.tpl=t.id;S.draft.structure={...t};touch()}
  if(b==='detail')S.detail={kind:'run',ref:'tempo',tpl:t.id};
  toast('Interval structure saved');go(b)},
 ivDel:async()=>{const v=S.iv;if(!v||!v.id)return;if(!await ask('Delete this structure?','Past runs keep their own copy of it. Days it was scheduled on fall back to a generic tempo/interval run.','Delete','danger'))return;
  const before=S.meta.runTemplates;S.meta.runTemplates=(before||[]).filter(x=>x.id!==v.id);if(!await saveMeta('runTemplates')){S.meta.runTemplates=before;return}
  S.iv=null;const b=S.ivBack;if(b==='detail'&&S.detail&&S.detail.tpl===v.id)S.detail=null;toast('Structure deleted');go(b==='detail'&&!S.detail?null:b)},
 exportSnap:()=>exportSnapshot(),
 toggleEx:D=>{const e=S.draft.ex[+D.i];e.open=!e.open;touch();const el=$('#ex-'+D.i);el.classList.toggle('open',e.open);el.querySelector('.ex-head').setAttribute('aria-expanded',e.open)},
 checkSet:D=>checkSet(+D.i,+D.j),
 addSet:D=>{const e=S.draft.ex[+D.i],l=e.sets[e.sets.length-1]||{};e.sets.push({weight:l.weight||'',reps:'',secs:'',done:false});touch();refreshEx(+D.i);updateCounter()},
 rmSet:D=>{const e=S.draft.ex[+D.i];if(e.sets.length>1){e.sets.pop();touch();refreshEx(+D.i);updateCounter()}},
 rest:D=>{const e=S.draft.ex[+D.i];startRest(restSec(e),e.name)},
 restAdj:D=>{if(!S.rest)return;const v=+D.v;if(S.rest.fired){S.rest.end=Date.now();S.rest.fired=false}S.rest.end+=v*1000;S.rest.total=Math.max(1,S.rest.total+v);if(S.draft){S.draft.rest=S.rest;touch()}$('#restbar').classList.remove('over');renderRest()},
 restSkip:()=>{$('#restbar').classList.remove('over');clearRest()},
 warmup:()=>{S.draft.warmup=!S.draft.warmup;touch();render()},
 finish:()=>finishSession(),
 discard:()=>discardDraft(),
 seg:D=>{S.draft.f[D.k]=D.v;touch();render()},
 dur:D=>{S.draft.f.duration=D.v;touch();render()},
 tag:D=>{const t=S.draft.f.tags,i=t.indexOf(D.v);if(i<0)t.push(D.v);else t.splice(i,1);touch();render()},
 mob:D=>{S.draft.mob[+D.i]=!S.draft.mob[+D.i];touch();render()},
 warm:D=>{S.draft.warm[+D.i]=!S.draft.warm[+D.i];touch();render()},
 lightEmom:()=>{const d=S.draft;if(!EMOM('L'))return toast('The light EMOM was removed from your program');const n=newEmomDraft('L',d.date);n.notes=d.notes;S.draft=n;touch();scrollTo(0,0);render()},
 emVar:async D=>{const d=S.draft;if(D.v===d.ref)return;if(d.emom.timer.start&&!await ask('Switch EMOM?','This resets the timer and your ticked rounds.','Switch','danger'))return;const n=newEmomDraft(D.v,d.date);n.id=d.id;n.notes=d.notes;n.startedAt=d.startedAt;S.draft=n;touch();render()},
 emStart:()=>{const t=S.draft.emom.timer;unlockAudio();if(!t.start){t.start=Date.now();t.paused=0;t.pausedAt=null;t.lastIdx=0;t.done=false}else if(t.pausedAt){t.paused+=Date.now()-t.pausedAt;t.pausedAt=null}touch();wake(true);beep(1046,.3);refreshTimer()},
 emPause:()=>{const t=S.draft.emom.timer;if(!t.pausedAt){t.pausedAt=Date.now();touch();wake(false);refreshTimer()}},
 emReset:async()=>{if(!await ask('Reset the timer?','Ticked rounds are kept — untick them in the grid if you want a clean slate.','Reset','danger'))return;S.draft.emom.timer={start:null,pausedAt:null,paused:0,lastIdx:0,done:false};touch();wake(false);refreshTimer()},
 emMark:()=>{const c=curIdx();if(!c)return;const g=S.draft.emom.grid;g[c.st][c.rd]=!g[c.st][c.rd];touch();if(g[c.st][c.rd])beep(1320,.07);refreshTimer()},
 emCell:D=>{const g=S.draft.emom.grid;g[+D.s][+D.r]=!g[+D.s][+D.r];touch();refreshTimer()},
 hist:D=>{S.hist=D.f;S.histN=40;render()},
 toggleLog:D=>{const el=$('#log-'+CSS.escape(D.id));if(!el)return;const open=!el.classList.contains('open');el.classList.toggle('open',open);S.openLog=open?D.id:null},
 del:async D=>{if(!await ask('Delete this session?','It will be removed from history and progress. This can\'t be undone unless you have a backup.','Delete','danger'))return;const before=S.logs;S.logs=S.logs.filter(l=>l.id!==D.id);try{await Store.delLog(D.id);okSaved();toast('Deleted')}catch(e){S.logs=before;fail(e,'Couldn\'t delete that session.')}render()},
 more:()=>{S.histN+=40;render()},
 export:()=>exportJSON(),
 csv:()=>exportCSV(),
 persist:async()=>{await checkPersist(true);render();toast(S.persisted?'Storage protected':'Safari didn\'t grant it — add the app to your Home Screen and keep exporting backups')},
 addBW:async()=>{const v=num($('#bwVal').value),d=$('#bwDate').value||localDate();if(!(v>0)){toast('Enter your bodyweight in lb');return}S.meta.weight=(S.meta.weight||[]).filter(w=>w.date!==d);S.meta.weight.push({date:d,value:v});S.meta.weight.sort((a,b)=>a.date.localeCompare(b.date));try{await Store.putMeta('weight',S.meta.weight);okSaved();toast('Weigh-in saved')}catch(e){fail(e)}render()},
 delBW:async D=>{S.meta.weight=(S.meta.weight||[]).filter(w=>!(w.date===D.d&&String(w.value)===D.v));try{await Store.putMeta('weight',S.meta.weight)}catch(e){fail(e)}render()}};
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-a]');if(!b||b.disabled)return;const fn=ACT[b.dataset.a];if(fn){ev.preventDefault();fn(b.dataset,b)}});
function onField(ev){const el=ev.target,k=el.dataset&&el.dataset.in;if(!k||EDIT_IN.has(k))return;const d=S.draft;
 if(k==='import'){if(ev.type==='change'&&el.files&&el.files[0]){importFile(el.files[0]);el.value=''}return}
 if(k==='progEx'){if(ev.type==='change'){S.progEx=el.value;render()}return}
 if(k==='iv'){if(S.iv){S.iv[el.dataset.k]=el.value;const p=$('#iv-prev');if(p)p.innerHTML=ivPrev()}return}
 if(k==='rdef'){if(ev.type==='change'){const r=el.dataset.r,all={...(S.meta.runDefaults||{})};all[r]={...(all[r]||{}),[el.dataset.k]:num(el.value)};S.meta.runDefaults=all;saveMeta('runDefaults').then(ok=>{if(ok)toast('Default saved')})}return}
 if(!d)return;
 if(k==='date'){if(el.value)d.date=el.value}
 else if(k==='notes')d.notes=el.value;
 else if(k==='set'){const s=d.ex[+el.dataset.i].sets[+el.dataset.j];s[el.dataset.f]=el.value.replace(/[^0-9.,]/g,'')}
 else if(k==='exNotes')d.ex[+el.dataset.i].notes=el.value;
 else if(k==='emLoad')d.emom.loads[el.dataset.s]=el.value;
 else if(k==='f')d.f[el.dataset.k]=el.value;
 else if(k==='rf'){d.f[el.dataset.k]=el.value;if(['distance','tmin','tsec'].includes(el.dataset.k)){const p=$('#rpace');if(p)p.textContent=paceTxt(d)}}
 touch()}
document.addEventListener('input',onField);document.addEventListener('change',onField);
document.addEventListener('pointerdown',unlockAudio,{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushSync()}else{const t=S.draft?.emom?.timer;if(t&&t.start&&!t.pausedAt&&!t.done)wake(true);const r=S.draft?.kind==='run'?S.draft.timer:null;if(r&&r.start&&!r.pausedAt&&!r.done)wake(true);if(onEmomScreen())refreshTimer();if(onRunScreen())refreshRun();restTick()}});
window.addEventListener('pagehide',flushSync);
setInterval(()=>{restTick();emTick();runTick()},250);

/* ---------- boot ---------- */
async function checkPersist(request){try{if(!navigator.storage||!navigator.storage.persisted)return;S.persisted=await navigator.storage.persisted();if(!S.persisted&&request&&navigator.storage.persist)S.persisted=await navigator.storage.persist()}catch(e){}}
function mergeData(a,m){ // union of IndexedDB + mirror; never drops a session (used when the two can't be ordered)
 const byId=new Map();[...(a.logs||[]),...(m.logs||[])].forEach(l=>{if(!l||l.id==null)return;const k=String(l.id),o=byId.get(k);if(!o||(l.updatedAt||l.createdAt||0)>(o.updatedAt||o.createdAt||0))byId.set(k,l)});
 const mm=m.meta||{},meta={...mm,...a.meta};
 Object.keys(meta).filter(k=>k==='weight'||/^p:[^:]+:weight$/.test(k)).forEach(k=>{const wk=new Set();meta[k]=[...(a.meta[k]||[]),...(mm[k]||[])].filter(w=>{const x=w&&w.date+'|'+w.value;if(!w||wk.has(x))return false;wk.add(x);return true})});
 Object.keys(meta).filter(k=>k==='draft'||/^p:[^:]+:draft$/.test(k)).forEach(k=>{const ad=a.meta[k]||null,md=mm[k]||null;meta[k]=ad&&md?((md.updatedAt||0)>(ad.updatedAt||0)?md:ad):(ad||md)});
 return{logs:[...byId.values()],meta}}
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
/* Load a flat key → value map (what IndexedDB stores) into S for one profile.
   Also performs the v2 → v3 migration: creates the first profile ("Luciano" when there's existing data),
   moves the old shared keys under it, tags every log with its profileId, and turns the old hard-coded
   program into your editable program (freezing past weeks so they look exactly as before).
   Returns true when anything changed and needs writing back. */
function applyFlat(logs,flat,prefer){
 const meta={...flat};let changed=false;
 let profiles=Array.isArray(meta.profiles)?meta.profiles.filter(p=>p&&p.id):[];
 // the first profile: existing data becomes 'Luciano' (legacy: gets your program and rules); a fresh device gets a blank profile to set up
 if(!profiles.length){const legacy=(logs||[]).length>0;profiles=[{id:'p'+uid(),name:legacy?'Luciano':'Me',type:'training',color:'#7ee0c3',createdAt:Date.now(),...(legacy?{legacy:true}:{needsSetup:true})}];changed=true}
 const owner=profiles[0].id;
 PKEYS.forEach(k=>{if(k in meta){const pk=`p:${owner}:${k}`;if(!(pk in meta)&&meta[k]!=null)meta[pk]=meta[k];delete meta[k];changed=true}});
 let active=prefer||lsGet(ACTIVE_KEY)||meta.activeProfile;if(!profiles.some(p=>p.id===active))active=owner;
 S.pid=active;S.meta={};S.otherMeta={};S.versions={};S.draft=null;
 Object.entries(meta).forEach(([k,v])=>{const m=k.match(/^p:([^:]+):(.+)$/);
  if(!m){if(!['savedAt','preUpdateBackup','draft','syncState'].includes(k))S.meta[k]=v;return}
  const pid=m[1],key=m[2];if(key==='versions'){S.versions[pid]=Array.isArray(v)?v:[];return}
  if(pid===active){if(key==='draft')S.draft=v;else S.meta[key]=v}else S.otherMeta[k]=v});
 S.meta.profiles=profiles;S.meta.activeProfile=active;lsSet(ACTIVE_KEY,active);
 const ids=new Set(profiles.map(p=>p.id));
 const all=(logs||[]).map(l=>{const u=upgradeLog(l,owner);if(!u)return null;if(u!==l)changed=true;return u}).filter(Boolean); // logs of a profile that isn't on this device stay with that profile, never mixed into another
 S.logs=all.filter(l=>l.profileId===active);S.otherLogs=all.filter(l=>l.profileId!==active);
 S.meta.weight=Array.isArray(S.meta.weight)?S.meta.weight:[];
 if(S.meta.overrides&&(typeof S.meta.overrides!=='object'||Array.isArray(S.meta.overrides)))S.meta.overrides={};
 if(S.meta.runTemplates&&!Array.isArray(S.meta.runTemplates))S.meta.runTemplates=[];
 if(S.meta.customExercises&&!Array.isArray(S.meta.customExercises))S.meta.customExercises=[];
 LIB_REV++;
 const prog=normalizeProgram(S.meta.program);
 if(!prog){ // first run on v3 (or a profile without a program): your old schedule keeps showing for past weeks
  const plan=S.meta.plan,oldWeek=validWeek(plan)?plan:DEFAULT_WEEK_V2;
  const mine=activeProfile().legacy||plan!=null;S.meta.overrides=freezePast({week:oldWeek,emoms:{},rotation:{}});S.meta.program=mine?seedProgram(plan):blankProgram();changed=true}
 else if(JSON.stringify(prog)!==JSON.stringify(S.meta.program)){S.meta.program=prog;changed=true}
 if('plan' in S.meta){delete S.meta.plan;changed=true}
 // your rules are only ever seeded into your own (legacy) profile, never into anyone else's
 if(!S.meta.training||typeof S.meta.training!=='object'){S.meta.training=activeProfile().legacy?seedTraining(activeProfile().name):blankTraining(activeProfile().name);changed=true}
 if(!Array.isArray(S.versions[active]))S.versions[active]=[];
 if(S.meta.schemaVersion!==SCHEMA){S.meta.schemaVersion=SCHEMA;changed=true}
 return changed}
async function boot(){
 await Store.init();
 let data=null,src='';
 if(Store.mode==='idb'){try{data=await Store.loadAll()}catch(e){console.warn(e);Store.mode=lsAvailable()?'local':'memory';data=null}}
 const m=readMirror(),idbAt=data?num(data.meta.savedAt)||0:0;if(data)delete data.meta.savedAt;
 const rawKeys=d=>Object.fromEntries(Object.entries(d.meta).filter(([k])=>k==='preUpdateBackup'||k==='syncState'||/^p:[^:]+:versions$/.test(k))); // IndexedDB-only keys
 if(data&&data.meta.schemaVersion){
  if(m&&idbAt&&(m.savedAt||0)>idbAt){data={logs:m.logs,meta:{...m.meta,...rawKeys(data)}};src='recovered'} // IndexedDB missed the latest write
  else if(m&&!idbAt){data=mergeData(data,m);src='merged'} // no write stamps yet: merge so nothing is lost
  else{src='idb';
   // a draft autosaved synchronously during pagehide may be newer in the mirror
   if(m)Object.keys(m.meta).filter(k=>k==='draft'||/^p:[^:]+:draft$/.test(k)).forEach(k=>{const md=m.meta[k],ad=data.meta[k];if(md&&(!ad||(md.updatedAt||0)>(ad.updatedAt||0))&&md.id===(ad?.id??md.id))data.meta[k]=md})}}
 else if(m){data={logs:m.logs,meta:m.meta};src='mirror'}
 else{data=migrateLegacy();src='legacy'}
 const pre=data.meta.preUpdateBackup;delete data.meta.preUpdateBackup;S.preBackup=pre&&Array.isArray(pre.logs)?pre:null;
 S.sync=data.meta.syncState&&typeof data.meta.syncState==='object'?data.meta.syncState:null;delete data.meta.syncState;
 const fromV=data.meta.appVersion||null;
 // safety copy of everything, taken BEFORE this version changes anything (kept in IndexedDB, exportable from History)
 if(fromV!==APP_VERSION&&(data.logs||[]).length&&Store.mode==='idb'){S.preBackup={fromVersion:fromV||'2.0.0',at:Date.now(),logs:clone(data.logs),meta:clone(data.meta)};try{await Store.putRaw('preUpdateBackup',S.preBackup)}catch(e){console.warn(e)}}
 const changed=applyFlat(data.logs||[],data.meta);
 if(fromV!==APP_VERSION)S.meta.appVersion=APP_VERSION;
 S.draft=validDraft(S.draft)?S.draft:null;
 if(S.draft&&S.draft.rest&&S.draft.rest.end>Date.now())S.rest=S.draft.rest;
 if(src!=='idb'||changed||fromV!==APP_VERSION){try{await Store.replaceAll();okSaved()}catch(e){fail(e,'Couldn\'t write to device storage.')}}
 if(src==='legacy'&&S.meta.migratedFromV1At&&fromV==null)setTimeout(()=>toast(`Imported ${S.meta.legacyCount||S.logs.length} sessions from the previous version`),400);
 if(src==='recovered')setTimeout(()=>toast('Recovered changes that hadn\'t finished saving'),400);
 if(fromV&&fromV.startsWith('2.')&&APP_VERSION.startsWith('3.'))setTimeout(()=>toast('Updated: your program is now editable under Program'),900);
 if(S.draft&&Date.now()-(S.draft.updatedAt||0)<3*3600e3)S.view='session';
 render();
 checkPersist(true).then(()=>{if(S.tab==='hist')render()});
 if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
}
// boot() runs from the end of editor.js, once every script has loaded
