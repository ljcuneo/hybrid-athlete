'use strict';
/* =========================================================================
   Hybrid Athlete · paste or upload a workout (from a Claude chat, notes, a file) + duplicate days/EMOMs.
   Everything is read on the device — no AI, works offline. It understands:
     · JSON in the app's format, a single day, or a list of days (also inside a ```json block in a chat reply)
     · plain text / markdown: "Bench press 4×6–8, rest 2 min", "3 sets of 10", "Plank 3 x 30 sec",
       day headings, warm-up sections, EMOM blocks ("Min 1: 12 KB swings") and markdown tables
   The result goes through the normal import preview, so nothing changes until you confirm.
   ========================================================================= */
EDIT_IN.add('paste');EDIT_IN.add('pastefile');
EDIT_VIEWS.paste={ok:()=>!!S.paste,view:()=>viewPaste()};
EDIT_VIEWS.dupPick={ok:()=>true,view:()=>viewDupPick()};

/* ---------- small parsers ---------- */
const PW_UNIT=[[/^(?:sec(?:ond)?s?|s)$/i,' sec'],[/^min(?:ute)?s?$/i,' min'],[/^(?:m|meters?|metres?)$/i,' m'],[/^(?:yds?|yards?)$/i,' yd'],[/^steps?$/i,' steps'],[/^cal(?:orie)?s?$/i,' cal'],[/^reps?$/i,'']];
const pwUnit=u=>{if(!u)return'';for(const[r,t]of PW_UNIT)if(r.test(u))return t;return''};
function pwReps(r,unit,side){r=String(r||'').trim();if(!r)return'';
 if(/^amrap$/i.test(r))return'AMRAP';if(/^max$/i.test(r))return'Max';if(/^failure$/i.test(r))return'To failure';
 let m=r.match(/^(\d+)?:(\d\d)$/);if(m){r=String((+(m[1]||0))*60+(+m[2]));unit='sec'}
 r=r.replace(/\s*(?:-|—|–|to)\s*/,'–');return(r+pwUnit(unit)+(side?` / ${side}`:'')).slice(0,40)}
const REST_SNAP=[30,45,60,75,90,120,150,180,240,300];
const snapRest=v=>{v=num(v);if(!v||v<=0)return null;return REST_SNAP.reduce((a,b)=>Math.abs(b-v)<Math.abs(a-v)?b:a)};
// "90", "90s", "2 min", "1:30", "60–90 sec", 2 (minutes when ≤ 10 and no unit)
function pwRestSec(txt){const t=String(txt??'').trim().toLowerCase();if(!t)return null;let m=t.match(/^(\d+):(\d\d)/);if(m)return snapRest(+m[1]*60+(+m[2]));
 m=t.match(/(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(s\b|secs?|seconds?|m\b|mins?|minutes?|'|")?/);if(!m)return null;
 let v=m[2]?(+m[1]+(+m[2]))/2:+m[1];const u=m[3]||'';if(/^(m|min|'|minute)/.test(u)||(!u&&v<=10))v*=60;return snapRest(v)}
const RX_REST=[/\brest(?:ing)?\b\s*(?:[:=\-–—]|for|of)?\s*((?:\d+:\d\d)|(?:\d+(?:\.\d+)?(?:\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)?\s*(?:s\b|secs?\b|seconds?\b|m\b|mins?\b|minutes?\b|'|")?))/i,
 /((?:\d+:\d\d)|(?:\d+(?:\.\d+)?(?:\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)?\s*(?:s\b|secs?\b|seconds?\b|mins?\b|minutes?\b|')))\s*(?:of\s*)?rest\b/i];
function takeRest(t){for(const r of RX_REST){const m=t.match(r);if(m)return{rest:pwRestSec(m[1]),t:(t.slice(0,m.index)+' '+t.slice(m.index+m[0].length)).replace(/\(\s*\)/g,'').trim()}}return{rest:null,t}}
const REPS='(\\d+:\\d\\d|:\\d\\d|\\d+(?:\\s*(?:-|–|—|to)\\s*\\d+)?|amrap|max|failure)';
const UNITS='(?:\\s*(sec(?:ond)?s?|s|min(?:ute)?s?|m|meters?|metres?|yds?|yards?|steps?|cal(?:orie)?s?|reps?)\\b)?';
const RX_SR=[ // sets × reps
 new RegExp(`(?:^|[^\\w])(\\d{1,2})\\s*(?:x|×|\\*)\\s*${REPS}${UNITS}`,'i'),
 new RegExp(`(?:^|[^\\w])(\\d{1,2})\\s*(?:sets?|rounds?)\\s*(?:of|x|×|,|:|@|–|-|—)?\\s*(?:${REPS}${UNITS})?`,'i')];
const RX_REPS=new RegExp(`(?:^|[^\\w])(?:x\\s*)?(\\d+(?:\\s*(?:-|–|—|to)\\s*\\d+)?|:\\d\\d|\\d+:\\d\\d)\\s*(reps?|sec(?:ond)?s?|s|min(?:ute)?s?|m|meters?|yds?|yards?|steps?|cal(?:orie)?s?)\\b`,'i');
const RX_SIDE=/^\s*(?:\/|per|each|a)\s*(side|leg|arm|hand|direction|way)?s?\b/i;
// sets/reps in a line → {sets,reps,at,end} or null
function findSR(t){for(const r of RX_SR){const m=t.match(r);if(m){const at=m.index+(m[0].length-m[0].replace(/^[^\d]+/,'').length);let end=m.index+m[0].length;
  const sd=t.slice(end).match(RX_SIDE);let side=null;if(sd&&m[2]){side=sd[1]||'side';end+=sd[0].length}
  return{sets:+m[1],reps:m[2]?pwReps(m[2],m[3],side):'',at,end}}}
 const m=t.match(RX_REPS);if(m&&!/^m$/i.test(m[2]||'')){const at=m.index+(m[0].length-m[0].replace(/^[^\dx:]+/i,'').length);let end=m.index+m[0].length;const sd=t.slice(end).match(RX_SIDE);let side=null;if(sd){side=sd[1]||'side';end+=sd[0].length}
  return{sets:null,reps:pwReps(m[1],m[2],side),at,end}}
 const kv=t.match(/\bsets?\s*[:=]\s*(\d{1,2})/i),kr=t.match(/\breps?\s*[:=]\s*(\S+(?:\s*(?:-|–|to)\s*\d+)?)/i);if(kv||kr)return{sets:kv?+kv[1]:null,reps:kr?pwReps(kr[1]):'',at:Math.min(kv?kv.index:1e9,kr?kr.index:1e9),end:t.length};
 return null}
const stripMd=l=>String(l).replace(/^\s*>+\s*/,'').replace(/^\s*#{1,6}\s*/,'').replace(/\*\*|__|`/g,'').replace(/^\s*(?:[-*•+▪◦–]|\d{1,2}[a-z]?[.)]|[A-Za-z]\d{0,2}[a-z]?[.):]|\[[ xX]\])\s+/,'').replace(/^[\p{Extended_Pictographic}️\s]+/u,'').replace(/\s+/g,' ').trim();
const cleanName=n=>String(n||'').replace(/\([^)]*\)/g,' ').replace(/^(?:superset|tri-?set|giant set|circuit)\s*[:\-–—]\s*/i,'').replace(/[\s:;,.\-–—|@]+$/,'').replace(/^[\s:;,.\-–—|]+/,'').replace(/\s+/g,' ').trim().slice(0,60);
const cleanNote=n=>String(n||'').replace(/^[\s:;,.\-–—|]*reps?\b/i,'').replace(/^[\s:;,.\-–—|]+|[\s:;,.\-–—|]+$/g,'').replace(/^\((.*)\)$/,'$1').replace(/\s+/g,' ').trim().slice(0,120);
const RX_DAYWORD=/^(?:day\s*\w{0,3}\b|workout\b|session\b|training\s+day|(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|upper\b|lower\b|push\b|pull\b|legs?\b|full[\s-]?body\b|glutes?\b|arms\b|chest\b|back\b|shoulders\b)/i;
const RX_WARM=/^(?:warm[\s-]?up|activation|prep|mobility|cool[\s-]?down|stretch)/i,RX_COOL=/^(?:cool[\s-]?down|stretch)/i;
const RX_SKIP=/^(?:notes?|tips?|progression|why|how to|coaching|summary|key points|important|overview|instructions)\b/i;
const RX_SUB=/^(?:main|primary|secondary|accessor|strength|power|conditioning|finisher|core|superset|tri-?set|giant set|circuit|block|part|complex|skill|hypertrophy|metcon)/i;
const RX_EMOM=/\bemom\b|\be\d+mom\b|every\s+minute|every\s+\d+\s*(?:min|minutes)\b|on the minute/i;
const RX_WEEK=/^week\s*\d+\b/i;
function headerOf(raw,clean,hasSR){if(!clean||clean.length>80)return null;
 const md=/^\s*#{1,6}\s/.test(raw),bold=/^\s*(?:[-*•]\s*)?(\*\*|__)[^*_]+\1\s*:?\s*$/.test(raw),colon=/:\s*$/.test(clean);
 if(RX_EMOM.test(clean)&&(md||bold||colon||!hasSR||/^\W*(?:\d+[\s-]*min(?:ute)?s?\s*)?(?:emom|every)/i.test(clean)))return{kind:'emom'};
 if(hasSR&&!md&&!bold)return null;
 const t=clean.replace(/:\s*$/,'');
 if(RX_WEEK.test(t))return{kind:'week'};
 if(RX_WARM.test(t)&&(md||bold||colon||t.split(' ').length<=4))return{kind:RX_COOL.test(t)?'cool':'warm',rest:clean.replace(/^[^:]*:\s*/,'')};
 if(RX_SKIP.test(t)&&(md||bold||colon))return{kind:'skip'};
 if(RX_SUB.test(t)&&(md||bold||colon||t.split(' ').length<=3))return{kind:'sub'};
 if(md||bold||RX_DAYWORD.test(t)||(colon&&t.split(' ').length<=6&&!/\d{2,}/.test(t)))return{kind:'day',name:t};
 return null}
// EMOM station: "Min 1: 12 KB swings", "Odd – 8 pull-ups", "Burpees x 10", "Plank 30 sec"
function parseStation(c){c=c.replace(/^(?:min(?:ute)?s?\s*\d+(?:\s*(?:[-–&,]|and)\s*\d+)*|\d+(?:st|nd|rd|th)\s*min(?:ute)?|odd(?:\s*min(?:ute)?s?)?|even(?:\s*min(?:ute)?s?)?|m\d+)\s*[:.\-–—)]*\s*/i,'');if(!c)return null;
 let m=c.match(/^(\d+(?:\s*(?:-|–)\s*\d+)?|:\d\d|\d+:\d\d)\s*(sec(?:ond)?s?|s|min(?:ute)?s?|cal(?:orie)?s?|m|meters?|yds?|reps?)?\s*(?:x\s+)?([a-z].*)$/i);
 if(m)return{name:cap1(cleanName(m[3])),target:pwReps(m[1],m[2])};
 const sr=findSR(c);if(sr){const nm=cleanName(c.slice(0,sr.at))||cleanName(c.slice(sr.end));return nm?{name:nm,target:sr.reps||(sr.sets?String(sr.sets):'')}:null}
 const nm=cleanName(c);return nm?{name:nm,target:''}:null}
// one exercise line → {name,sets,reps,rest,notes}
function parseExLine(c){const r=takeRest(c);let t=r.t;const sr=findSR(t);if(!sr)return null;
 let name=cleanName(t.slice(0,sr.at)),after=t.slice(sr.end);if(name.length<2||!/[a-z]/i.test(name)){const m=after.match(/^\s*[a-z][^,(;@|–—]*/i);name=m?cleanName(m[0]):'';after=m?after.slice(m[0].length):after}
 if(!name||!/[a-z]{2}/i.test(name.replace(/\b(?:sets?|reps?|rounds?|each|side|leg|arm|per|of|secs?|seconds?|mins?|minutes?|rest)\b/gi,'')))return null;
 const paren=(t.slice(0,sr.at).match(/\(([^)]*)\)/)||[])[1];
 return{name,sets:sr.sets||3,reps:sr.reps||'',rest:r.rest,notes:cleanNote([paren,cleanNote(after)].filter(Boolean).join(' · '))}}
const cap1=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;
const tableCells=l=>l.trim().replace(/^\||\|$/g,'').split('|').map(c=>stripMd(c));
// plain text / markdown → {days,emoms,skipped}
function parseWorkoutText(txt){const lines=String(txt).replace(/\r/g,'').split('\n');const days=[],emoms=[],skipped=[];
 let day=null,emom=null,sec='main',pendingWarm=[],cols=null,last=null;
 const newDay=name=>{const dur=(name.match(/(\d+(?:\s*[-–]\s*\d+)?)\s*(?:min(?:ute)?s?|')/i)||[])[1];day={name:cleanName(name.replace(/\(?\s*\d+(?:\s*[-–]\s*\d+)?\s*(?:min(?:ute)?s?|')\s*\)?/i,''))||'Workout',dur:dur?dur.replace(/\s*-\s*/,'–')+' min':'',ex:[],warm:[...pendingWarm],cool:[]};pendingWarm=[];days.push(day);emom=null;sec='main';last=null};
 const ensureDay=()=>{if(!day)newDay(days.length?'Workout '+(days.length+1):'Pasted workout')};
 const newEmom=c=>{const mins=+((c.match(/(\d+)[\s-]*(?:min(?:ute)?s?)\b/i)||c.match(/emom\s*(\d+)/i)||[])[1]||0),rounds=+((c.match(/(\d+)\s*(?:rounds?|x)\b/i)||[])[1]||0);
  emom={name:cleanName(c.replace(/:\s*$/,''))||'EMOM',mins,rounds,st:[]};emoms.push(emom);sec='emom';last=null};
 const addEx=e=>{if(sec==='warm'||sec==='cool'){(day?day[sec]:pendingWarm).push(e.name+(e.reps?' '+(e.sets?e.sets+'×':'')+e.reps:''));return}ensureDay();e.bare=!e.reps;day.ex.push(e);last=e};
 for(const raw of lines){if(!raw.trim()){continue}
  if(/^\s*\|/.test(raw)){const cells=tableCells(raw);if(cells.every(c=>/^:?-{2,}:?$/.test(c)||!c))continue;
   const lc=cells.map(c=>c.toLowerCase());const ni=lc.findIndex(c=>/^(?:exercise|movement|lift|name|station|exercises)$/.test(c));
   if(ni>=0&&lc.some(c=>/sets?|reps?|time|target|rest/.test(c))){cols={name:ni,sets:lc.findIndex(c=>/^sets?$/.test(c)),sr:lc.findIndex(c=>/sets?\s*(?:x|×|\/|&)\s*reps?/.test(c)),reps:lc.findIndex(c=>/^(?:reps?|time|duration|target|reps?\s*\/\s*time)$/.test(c)),rest:lc.findIndex(c=>/^rest/.test(c)),notes:lc.findIndex(c=>/notes?|cue|tempo|rpe|load|weight|intensity/.test(c))};continue}
   if(!cols){skipped.push(raw.trim());continue}
   const nm=cleanName(cells[cols.name]);if(!nm)continue;
   if(sec==='emom'&&emom){emom.st.push({name:nm,target:cols.reps>=0?pwReps(cells[cols.reps]):''});continue}
   let sets=cols.sets>=0?parseInt(cells[cols.sets]):NaN,reps=cols.reps>=0?(()=>{const r=findSR(cells[cols.reps]);return r?r.reps:pwReps(cells[cols.reps])})():'';
   if(cols.sr>=0){const r=findSR(cells[cols.sr]);if(r){sets=r.sets||sets;reps=r.reps||reps}}
   addEx({name:nm,sets:Number.isFinite(sets)?sets:3,reps,rest:cols.rest>=0?pwRestSec(cells[cols.rest]):null,notes:cols.notes>=0?cleanNote(cells[cols.notes]):''});continue}
  cols=null;
  const c=stripMd(raw);if(!c)continue;const sr=findSR(c);
  const named=!sr&&sec!=='emom'&&c.length<=50&&!/:\s*$/.test(c)&&/[a-z]{3}/i.test(c)&&!RX_EMOM.test(c)?matchEx(c):null,isName=!!(named&&named.x);
  const h=isName?null:headerOf(raw,c,!!sr);
  if(h){last=null;if(h.kind==='emom'){newEmom(c);continue}
   if(h.kind==='week'){continue}
   if(h.kind==='warm'||h.kind==='cool'){sec=h.kind;emom=null;if(h.rest&&h.rest!==c)(day?day[sec]:pendingWarm).push(h.rest);continue}
   if(h.kind==='skip'){sec='skip';emom=null;continue}
   if(h.kind==='sub'){emom=null;sec='main';continue}
   if(h.kind==='day'){newDay(h.name);continue}}
  if(sec==='skip')continue;
  if(sec==='emom'&&emom){if(/^(?:rest|repeat|complete|perform|do\b|total|aim)/i.test(c)&&!/^rest\s*$/i.test(c)){const r=c.match(/(\d+)\s*(?:rounds?|times)/i);if(r)emom.rounds=+r[1];continue}
   const st=parseStation(c);if(st){emom.st.push(st);continue}}
  if(sec==='warm'||sec==='cool'){(day?day[sec]:pendingWarm).push(c);continue}
  // an exercise name on its own line ("1. **Barbell Hip Thrust**"); sets/reps may follow on the next lines
  if(isName){addEx({name:cleanName(c),sets:3,reps:'',rest:null,notes:''});continue}
  const e=parseExLine(c);if(e&&!(last&&last.bare&&!/[a-z]{3}/i.test(e.name.replace(/\b(?:sets?|reps?|rounds?|each|side|leg|arm|per|of)\b/gi,'')))){addEx(e);continue}
  // detail lines under the last exercise: "4 sets × 8–10 reps", "Rest: 2 min", "Tempo: 3-1-1"
  if(last){const r=takeRest(c),s2=findSR(r.t);const left=r.t.replace(/\b(?:sets?|reps?|rounds?|sec(?:ond)?s?|min(?:ute)?s?|each|side|leg|arm|per|of|x)\b/gi,'');
   if((s2||r.rest)&&!/[a-z]{3}/i.test(s2?left.slice(0,s2.at)+left.slice(s2.end):left)){if(s2){if(s2.sets)last.sets=s2.sets;if(s2.reps)last.reps=s2.reps}if(r.rest)last.rest=r.rest;continue}
   if(/^(?:tempo|rpe|rir|load|weight|cue|notes?|focus|tip|form)\b/i.test(c)){last.notes=cleanNote([last.notes,c].filter(Boolean).join(' · '));continue}}
  skipped.push(c)}
 days.forEach(d=>{d.warmup=d.warm.join(' · ').slice(0,300);d.notes=d.cool.length?('Cool-down: '+d.cool.join(' · ')).slice(0,300):''});
 emoms.forEach(e=>{if(!e.rounds)e.rounds=e.mins&&e.st.length?Math.max(1,Math.round(e.mins/e.st.length)):4});
 return{days:days.filter(d=>d.ex.length),emoms:emoms.filter(e=>e.st.length),skipped}}

/* ---------- JSON ---------- */
function extractJSON(t){const tries=[t.trim()];const re=/```(?:json|JSON)?\s*\n([\s\S]*?)```/g;let m;while((m=re.exec(t)))tries.push(m[1]);
 const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a>=0&&b>a)tries.push(t.slice(a,b+1));const c=t.indexOf('['),d=t.lastIndexOf(']');if(c>=0&&d>c)tries.push(t.slice(c,d+1));
 for(const s of tries){try{const v=JSON.parse(s);if(v&&typeof v==='object')return v}catch(e){}}return null}
const isExObj=o=>o&&typeof o==='object'&&(o.name||o.exercise||o.exId)&&(o.sets!=null||o.reps!=null);
// any reasonable JSON shape → {days,emoms} in the import format
function jsonShape(v){if(Array.isArray(v)){if(v.some(isExObj))return{days:[{name:'Pasted workout',ex:v}]};return{days:v}}
 const src=v.program&&typeof v.program==='object'?v.program:v;
 if(src.days||src.emoms)return src;if(Array.isArray(src.workouts))return{days:src.workouts};if(src.workout&&typeof src.workout==='object')return{days:[src.workout]};
 if(Array.isArray(src.ex)||Array.isArray(src.exercises))return{days:[src]};return null}
const arrOf=v=>Array.isArray(v)?v:v&&typeof v==='object'?Object.entries(v).map(([id,o])=>({id,...o})):[];
function tidyJSON(p){return{week:p.week,rotation:p.rotation,
 days:arrOf(p.days).filter(Boolean).map(d=>({...d,name:d.name||d.title,dur:d.dur||d.duration,ex:arrOf(d.ex||d.exercises).filter(Boolean).map(s=>{const o=typeof s==='string'?(parseExLine(s)||{name:s}):s;
   return{...o,name:o.name||o.exercise||o.movement,sets:o.sets!=null?parseInt(o.sets)||3:3,reps:o.reps!=null&&String(o.reps).trim()?pwReps(String(o.reps).replace(/\s*reps?$/i,'')):'__def',rest:o.rest!=null?pwRestSec(o.rest):o.rest_seconds!=null?pwRestSec(o.rest_seconds+'s'):null,notes:o.notes||o.note||o.cue_notes||''}})})),
 emoms:arrOf(p.emoms).filter(Boolean).map(e=>({...e,rounds:parseInt(e.rounds)||4,st:arrOf(e.st||e.stations).filter(Boolean).map(s=>typeof s==='string'?(parseStation(s)||{name:s,target:''}):{...s,name:s.name||s.exercise,target:String(s.target??s.reps??'')})}))}}

/* ---------- read a pasted workout ---------- */
function readWorkout(src){const j=extractJSON(src);let parsed=null,extra=[];
 if(j){const sh=jsonShape(j);if(sh)parsed=parseProgramInput({program:tidyJSON(sh),exercises:j.exercises})}
 if(!parsed){const t=parseWorkoutText(src);if(!t.days.length&&!t.emoms.length)return null;
  parsed=parseProgramInput({program:{days:t.days.map(d=>({...d,ex:d.ex.map(e=>({...e,reps:e.reps||'__def'}))})),emoms:t.emoms}});
  const sk=t.skipped.filter(l=>/\d/.test(l)&&l.length>3&&!/^(?:here|this|i |you|let|note|total|aim|estimated)/i.test(l));
  if(sk.length)extra.push({type:'unsure',text:`Not imported (didn't look like an exercise): ${sk.slice(0,5).map(l=>`“${l.slice(0,60)}”`).join(', ')}${sk.length>5?` and ${sk.length-5} more`:''}`})}
 if(!parsed)return null;
 // exercises with no reps given get a sensible default for their type
 Object.values(parsed.prog.days).forEach(d=>d.ex.forEach(s=>{if(s.reps==='__def')s.reps=defReps(EX(s.exId)||parsed.created.find(c=>c.id===s.exId)||EXDEF)}));
 parsed.notes=[...parsed.notes,...extra];return parsed}

/* ---------- a prompt to paste into Claude ---------- */
const PW_EXAMPLE={days:[{name:'Lower A',focus:'Glutes · hamstrings',dur:'50 min',ex:[{name:'Barbell Hip Thrust',sets:4,reps:'8–10',rest:120,notes:'Pause 1 s at the top'},{name:'Bulgarian Split Squat',sets:3,reps:'10 / side',rest:90}]}],
 emoms:[{name:'Core EMOM',rounds:4,st:[{name:'Plank',target:'30 sec'},{name:'Dead Bug',target:'10 / side'}]}]};
function claudePrompt(want){const tp=S.meta.training||{},have=tp.equipment&&tp.equipment.length?tp.equipment:Object.keys(EQUIP);
 const names=libList().filter(x=>!x.deleted&&eqOK(x,have)).map(x=>x.name).sort();
 const rules=(tp.rules||[]).map(r=>r.label).filter(Boolean);
 return [String(want||'').trim()||'Write me a strength workout.','',
  tp.goals?`My goals: ${tp.goals}`:'',tp.sportNotes?`My sports: ${tp.sportNotes}`:'',tp.experience?`Experience: ${tp.experience}.`:'',tp.sessionMin?`Sessions are about ${tp.sessionMin} minutes.`:'',
  `Equipment I have: ${have.map(k=>EQUIP[k]||k).join(', ')}.`,rules.length?`Rules I follow: ${rules.join('; ')}.`:'','',
  'Explain it briefly, then give the finished workout as JSON in a single ```json code block, in exactly this shape, so I can paste it into my training app:',
  '```json',JSON.stringify(PW_EXAMPLE,null,1),'```',
  'JSON rules: "days" are strength days (one or more); "emoms" are EMOM circuits — leave "emoms" out if there are none. "reps" is text ("8–10", "30 sec", "10 / side", "AMRAP"). "rest" is seconds. "notes" is optional (tempo, RPE, supersets).',
  `Use these exercise names exactly whenever one fits; otherwise use a clear standard name: ${names.join(', ')}.`].filter(l=>l!=='').join('\n').replace(/\n```json/,'\n\n```json')}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch(e){}
 try{const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();a.setSelectionRange(0,t.length);const ok=document.execCommand('copy');a.remove();return ok}catch(e){return false}}

/* ---------- views ---------- */
function viewPaste(){const s=S.paste,ai=typeof aiAvailable==='function'&&aiAvailable();
 return `${sessionHeader('Paste a workout','From Claude, notes or a file')}
 <section class="card"><h3>1 · Ask Claude <span class="muted small" style="font-weight:400">optional</span></h3>
 <p class="muted small" style="margin-top:0">Copy a ready-made prompt, paste it into Claude, then copy Claude's whole reply and paste it below. The prompt includes your equipment, rules and exercise names, so everything maps cleanly.</p>
 <label class="lbl" for="pwant">What do you want?</label><input id="pwant" type="text" data-in="paste" data-f="want" value="${esc(s.want||'')}" placeholder="e.g. a 45-min glute-focused lower day" maxlength="300">
 <button class="btn ghost full" data-a="pasteCopy" style="margin-top:10px">Copy prompt for Claude</button>
 ${s.prompt?`<p class="small muted">Couldn't copy automatically — select all of this and copy it:</p><textarea readonly class="sm" aria-label="Prompt for Claude">${esc(s.prompt)}</textarea>`:''}</section>
 <section class="card"><h3>2 · Paste or upload</h3>
 <textarea id="psrc" data-in="paste" data-f="src" placeholder="Paste Claude's reply (or any workout) here…&#10;&#10;Day 1 – Lower&#10;Hip thrust 4×8–10, rest 2 min&#10;RDL 3×8&#10;Plank 3 × 45 sec" aria-label="Workout text" style="min-height:180px">${esc(s.src||'')}</textarea>
 <label class="btn ghost full" for="pastef">Upload a file (.json .txt .md .csv)</label><input id="pastef" class="vh" type="file" accept=".json,.txt,.md,.csv,.text,application/json,text/plain,text/markdown,text/csv" data-in="pastefile">
 <button class="btn primary full big" data-a="pasteGo">Create workout</button>
 ${ai?`<button class="btn ai full" data-a="pasteAI" ${S.aiBusy?'disabled':''}>${AI_ICON} Read it with AI instead</button>${S.aiBusy?aiBusyCard():''}`:''}
 <p class="muted small" style="margin-bottom:0">Read on your phone — works offline. Understands Claude's JSON, lists like “Bench press 4×6–8, rest 2 min”, tables, warm-ups and EMOMs. You'll see a preview first; nothing changes until you confirm.</p></section>`}
function viewDupPick(){const p=P();
 const row=(act,id,ic,cat,name,sub)=>`<button class="day-row lib-row" data-a="${act}" data-id="${esc(id)}"><span class="dr-ic" style="${icStyle(cat)}">${esc(ic)}</span><span class="dr-t"><b>${esc(name)}</b><small>${esc(sub)}</small></span><span class="go">${FWD}</span></button>`;
 return `${sessionHeader('Duplicate','Pick one to copy — you can edit the copy before saving')}
 <div class="mhead">Strength days</div>${p.dayOrder.filter(DAY).map(id=>{const d=DAY(id);return row('dupDay',id,info({kind:'strength',ref:id}).ic,'strength',d.name,`${d.ex.length} exercises${d.focus?' · '+d.focus:''}`)}).join('')||'<p class="muted small">No strength days yet.</p>'}
 <div class="mhead">EMOMs</div>${p.emomOrder.filter(EMOM).map(id=>{const e=EMOM(id),f=info({kind:'emom',ref:id});return row('dupEm',id,f.ic,f.cat,e.name,`${e.st.length} stations × ${e.rounds} rounds`)}).join('')||'<p class="muted small">No EMOMs yet.</p>'}`}

/* ---------- copies ---------- */
const dayCopy=src=>{const id=newDayId(P());return{type:'day',id,isNew:true,dirty:true,obj:{...clone(src),id,name:(src.name+' (copy)').slice(0,60),short:''}}};
function emCopy(src){const id=newEmomId(P()),o={...clone(src),id,name:(src.name+' (copy)').slice(0,60),short:((src.short||src.name)+' (copy)').slice(0,60),original:false};delete o.n;return{type:'emom',id,isNew:true,dirty:true,obj:o}}

/* ---------- actions ---------- */
async function pasteGo(){const src=String(S.paste.src||'').trim();if(src.length<3){toast('Paste a workout or upload a file first');return}
 let r=null;try{r=readWorkout(src)}catch(e){console.warn('paste',e)}
 if(!r){toast(typeof aiAvailable==='function'&&aiAvailable()?'Couldn\'t find exercises in that — try “Read it with AI”':'Couldn\'t find any exercises in that text');return}
 S.imp={parsed:r,mode:'add',from:'paste'};edGo('progImp')}
const _impApply=ACT.impApply;
Object.assign(ACT,{
 pasteOpen:()=>{S.paste=S.paste||{src:'',want:''};edGo('paste')},
 pasteGo:()=>pasteGo(),
 pasteCopy:async()=>{const t=claudePrompt(S.paste.want);if(await copyText(t)){S.paste.prompt='';toast('Prompt copied — paste it into Claude');render()}else{S.paste.prompt=t;render()}},
 pasteAI:()=>{S.aiSrc=S.paste.src;return aiImport()},
 dupOpen:()=>edGo('dupPick'),
 dupDay:D=>{const d=DAY(D.id);if(!d)return;S.ed=dayCopy(d);S.vstack=[];go('dayEd');toast('Copy made — edit it, then Save')},
 dupEm:D=>{const e=EMOM(D.id);if(!e)return;S.ed=emCopy(e);S.vstack=[];go('emEd');toast('Copy made — edit it, then Save')},
 emDup:()=>{S.ed=emCopy(S.ed.obj);render()},
 // after an import adds exactly one day (or one EMOM), open it so it can be renamed or tweaked right away
 impApply:async D=>{const I=S.imp,beforeD=new Set(P().dayOrder),beforeE=new Set(P().emomOrder),v=P().version;await _impApply(D);if(P().version===v)return;
  if(I&&I.from==='paste')S.paste=null;if(I&&I.mode!=='add')return;
  const nd=P().dayOrder.filter(id=>!beforeD.has(id)),ne=P().emomOrder.filter(id=>!beforeE.has(id));
  if(nd.length===1&&!ne.length){S.ed={type:'day',id:nd[0],obj:clone(DAY(nd[0])),dirty:false,flash:'Imported — rename it, tweak it, or add it to your week below.'};S.vstack=[];go('dayEd')}
  else if(ne.length===1&&!nd.length){S.ed={type:'emom',id:ne[0],obj:clone(EMOM(ne[0])),dirty:false};S.vstack=[];go('emEd')}}});
document.addEventListener('input',ev=>{const el=ev.target;if(!el.dataset||el.dataset.in!=='paste'||!S.paste)return;S.paste[el.dataset.f]=el.value});
document.addEventListener('change',ev=>{const el=ev.target;if(!el.dataset||el.dataset.in!=='pastefile'||!el.files||!el.files[0])return;const f=el.files[0];el.value='';
 if(f.size>300000){toast('That file is too big — paste the part with the workout instead');return}
 f.text().then(t=>{S.paste=S.paste||{src:'',want:''};S.paste.src=t.slice(0,60000);render();pasteGo()}).catch(()=>toast('Couldn\'t read that file'))});
