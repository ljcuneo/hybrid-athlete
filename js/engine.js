'use strict';
/* =========================================================================
   Hybrid Athlete · rule engine (works fully offline, no AI)
   - library lookup (built-ins + your custom/edited exercises, aliases)
   - constraint checks against the ACTIVE profile's Training Profile
   - swap ranking with plain-language reasons and trade-offs
   - carrying progression over after a swap
   - program diffs (version history, imports)
   ========================================================================= */
const KIND_L={load:'weight × reps',bw:'added weight × reps',carry:'weight × time',hold:'time'};
const FATN={low:0,med:1,high:2};
const RULE_TYPES={
 exEx:{l:'Never use these exercises',hard:true},
 exTag:{l:'Avoid a type of exercise',hard:true},
 exPat:{l:'Avoid a movement pattern',hard:true},
 exEq:{l:'Avoid a piece of equipment',hard:true},
 reqTag:{l:'Do a pattern a certain way',hard:true},
 lowBack:{l:'Limit heavy lower-back loading',hard:false},
 preSport:{l:'Go easy the day before a sport',hard:false},
 mainLift:{l:'Main lift for a pattern',hard:false},
 anchor:{l:'Keep these exercises (anchors)',hard:false},
 simple:{l:'Keep it simple (avoid technique-heavy lifts)',hard:false}};

/* ---------- library ---------- */
let LIB_REV=0,_lib=null,_alias=null,_libRev=-1;
function libMap(){
 if(_lib&&_libRev===LIB_REV)return _lib;
 const m=new Map(),al=new Map();
 EXLIB.forEach(x=>m.set(x.id,x));
 const cust=(typeof S!=='undefined'&&S.meta&&Array.isArray(S.meta.customExercises))?S.meta.customExercises:[];
 cust.forEach(c=>{if(!c||!c.id||c.deleted)return;const base=m.get(c.id);m.set(c.id,base?{...base,...c,builtin:true,edited:true}:{...EXDEF,...c,custom:true})});
 m.forEach(x=>{al.set(norm(x.name),x.id);(x.aliases||[]).forEach(a=>{const k=norm(a);if(k&&!m.has(k)&&!al.has(k))al.set(k,x.id)})});
 _lib=m;_alias=al;_libRev=LIB_REV;return m}
const libList=()=>[...libMap().values()];
function canon(k){if(!k)return k;const m=libMap();if(m.has(k))return k;return _alias.get(k)||_alias.get(norm(k))||k}
function EX(id){if(!id)return null;const m=libMap();return m.get(id)||m.get(canon(id))||null}
const exName=id=>{const x=EX(id);return x?x.name:String(id||'')};
function findEx(name){const k=norm(name);if(!k)return null;const m=libMap();return m.get(k)||m.get(_alias.get(k))||null}
// fuzzy match for names typed by people or written by Claude ("DB incline press", "Barbell Hip Thrusts (pause)").
// → {x} a library exercise, {base} a near match with different equipment (make a new exercise from it), or null
const EQ_WORDS={dumbbell:'dumbbell',barbell:'barbell',kettlebell:'kettlebell',cable:'cable',machine:'machine',band:'band',banded:'band',ring:'rings',landmine:'landmine',trap:'trapbar',hex:'trapbar',smith:'machine',rope:'cable',plate:'plate',medball:'medball'};
const EX_SYN={db:'dumbbell',dbs:'dumbbell',kb:'kettlebell',kbs:'kettlebell',bb:'barbell',ohp:'overhead press',rdl:'romanian deadlift',sl:'single leg',bw:'bodyweight',bodyweight:'',bulgarians:'bulgarian split squat',bss:'bulgarian split squat',rfess:'bulgarian split squat',ghr:'nordic hamstring curl',med:'medball',ball:''};
const EX_STOP=new Set(['the','a','an','with','and','of','on','each','per','side','sides','alternating','alt','slow','tempo','paused','pause','heavy','light','moderate','both','your','for','to','in','at','or','set','sets']);
function exToks(s){s=String(s||'').toLowerCase().replace(/\([^)]*\)/g,' ').replace(/[’']/g,'').replace(/\b(pull|push|chin|step|sit)[\s-]*ups?\b/g,'$1up').replace(/\bdead[\s-]*lifts?\b/g,'deadlift').replace(/\b(pull|push)[\s-]*downs?\b/g,'$1down').replace(/\bmed(?:icine)?[\s-]*ball\b/g,'medball');
 const out=[];s.split(/[^a-z0-9]+/).forEach(w=>{if(!w)return;if(w in EX_SYN){EX_SYN[w].split(' ').forEach(v=>v&&out.push(v));return}if(w.length>=3&&w.endsWith('s')&&!w.endsWith('ss'))w=w.slice(0,-1);if(!EX_STOP.has(w))out.push(w)});return out}
function matchEx(name){const x0=findEx(name)||findEx(String(name).replace(/\([^)]*\)/g,''));if(x0)return{x:x0};
 const P=new Set(exToks(name));if(!P.size)return null;const pe=[...new Set([...P].map(w=>EQ_WORDS[w]).filter(Boolean))];let full=null,near=null;
 libList().forEach(x=>{if(x.deleted)return;const vars=[x.name,...(x.aliases||[])].map(v=>[...new Set(exToks(v))]).filter(L=>L.length),allT=new Set(vars.flat());
  const xeq=new Set([...eqGroups(x).flat(),...[...allT].map(w=>EQ_WORDS[w]).filter(Boolean)]),eqFit=pe.every(e=>xeq.has(e));
  const extra=[...P].filter(w=>!allT.has(w)&&!(EQ_WORDS[w]&&xeq.has(EQ_WORDS[w])));
  vars.forEach(L=>{const inter=L.filter(w=>P.has(w)).length,all=inter===L.length,jac=inter/(new Set([...L,...P]).size),sc=inter+jac;
   const sub=[...P].every(w=>L.includes(w))&&jac>=.6;
   if((all||sub)&&eqFit&&!extra.length){if(!full||sc>full.sc)full={x,sc}}
   else if(all||(jac>=.5&&inter>=2)||[...P].every(w=>L.includes(w))){if(!near||sc>near.sc)near={x,sc}}})});
 return full?{x:full.x}:near?{base:near.x,eq:pe}:null}
const eqGroups=x=>(x.eq||[]).map(g=>String(g).split('|'));
function eqOK(x,have){return eqGroups(x).every(g=>g.some(o=>o==='bodyweight'||have.includes(o)))}
const eqText=x=>eqGroups(x).map(g=>g.map(o=>EQUIP[o]||o).join(' or ')).join(' + ')||'Bodyweight';
const ovl=(a,b)=>(a||[]).filter(x=>(b||[]).includes(x));
const listTxt=a=>{a=a.map(m=>(MUSCLES[m]||m).toLowerCase());return a.length<=2?a.join(' and '):a.slice(0,-1).join(', ')+' and '+a[a.length-1]};
const patTxt=a=>(a||[]).map(p=>(PATTERNS[p]||p).toLowerCase()).join(' / ');
const legHeavy=x=>!!x&&(x.pat||[]).some(p=>LOWER_FAM.has(PAT_FAMILY[p])||p==='power')&&(x.fat==='high'||x.lb===2||(x.tags||[]).includes('jumping'));
function libSearch(q,o={}){const qs=norm(q),list=libList().filter(x=>!o.pat||(x.pat||[]).includes(o.pat));
 if(!qs)return list.sort((a,b)=>a.name.localeCompare(b.name));
 const sc=x=>{const n=norm(x.name);if(n.startsWith(qs))return 4;if(n.includes(qs))return 3;if((x.aliases||[]).some(a=>norm(a).includes(qs)))return 2;
  const blob=norm([...(x.pat||[]).map(p=>PATTERNS[p]),...(x.pm||[]).map(m=>MUSCLES[m]),...(x.sm||[]).map(m=>MUSCLES[m]),...(x.eq||[]).join('|').split('|').map(e=>EQUIP[e]),...(x.tags||[]).map(t=>TAGS[t])].join(' '));return blob.includes(qs)?1:0};
 return list.map(x=>[x,sc(x)]).filter(p=>p[1]>0).sort((a,b)=>b[1]-a[1]||a[0].name.localeCompare(b[0].name)).map(p=>p[0])}

/* ---------- constraints (active profile only) ---------- */
function ruleHard(r){return r.hard!=null?!!r.hard:!!(RULE_TYPES[r.t]||{}).hard}
function violations(x,ctx){const out=[];if(!x)return out;
 (ctx.rules||[]).forEach(r=>{const hard=ruleHard(r);let why=null;
  if(r.t==='exEx'&&(r.ids||[]).includes(x.id))why=`${x.name} is on your never-list`;
  else if(r.t==='exTag'&&(x.tags||[]).includes(r.tag))why=`${x.name} is ${(TAGS[r.tag]||r.tag).toLowerCase()}`;
  else if(r.t==='exPat'&&(x.pat||[]).includes(r.pat))why=`${x.name} is a ${(PATTERNS[r.pat]||r.pat).toLowerCase()}`;
  else if(r.t==='exEq'&&eqGroups(x).some(g=>g.every(o=>o===r.eq)))why=`${x.name} needs ${(EQUIP[r.eq]||r.eq).toLowerCase()}`;
  else if(r.t==='reqTag'&&(x.pat||[]).includes(r.pat)&&!(x.tags||[]).includes(r.tag))why=`${x.name} isn't ${(TAGS[r.tag]||r.tag).toLowerCase()}`;
  else if(r.t==='lowBack'&&x.lb===2)why=`${x.name} loads the lower back heavily`;
  else if(r.t==='simple'&&(x.tags||[]).includes('technical'))why=`${x.name} is technique-heavy`;
  else if(r.t==='preSport'&&ctx.before&&ctx.before.has(r.sport)&&legHeavy(x))why=`${x.name} is leg-heavy and ${SPORTS[r.sport]||r.sport} is the next day`;
  if(why)out.push({rule:r,label:r.label||RULE_TYPES[r.t]?.l||'Rule',hard,why})});
 if(ctx.equip&&!eqOK(x,ctx.equip))out.push({rule:{t:'equip'},label:'Equipment you don\'t have',hard:true,why:`Needs ${eqText(x)}`});
 return out}
// context for a strength day in a program (which weekday it's on, what's the next day, weekly lower-back load)
function dayCtx(prog,dayId,dayEx,tpIn){const tp=tpIn||(typeof S!=='undefined'&&S.meta.training)||{};const before=new Set(),wds=[];
 (prog.week||[]).forEach((items,wd)=>{if((items||[]).some(it=>it.kind==='strength'&&it.ref===dayId)){wds.push(wd);(prog.week[(wd+1)%7]||[]).forEach(n=>{if(n.kind==='soccer')before.add('soccer');if(n.kind==='surf')before.add('surf')})}});
 const weekLB=[];(prog.dayOrder||[]).forEach(id=>{if(id===dayId)return;const d=prog.days[id];(d&&d.ex||[]).forEach(s=>{const x=EX(s.exId);if(x&&x.lb===2)weekLB.push(x.name)})});
 const rules=Array.isArray(tp.rules)?tp.rules:[];
 return{rules,equip:Array.isArray(tp.equipment)&&tp.equipment.length?tp.equipment:Object.keys(EQUIP),sports:tp.sports||[],focus:tp.focus||[],
  lowBack:rules.some(r=>r.t==='lowBack'),simple:rules.some(r=>r.t==='simple'),backGoal:(tp.focus||[]).includes('lowerback'),
  before,wds,weekLB,inDay:new Set((dayEx||[]).map(s=>canon(s.exId)))}}
function anchorNotes(id,ctx){const out=[];(ctx.rules||[]).forEach(r=>{if((r.t==='anchor'||r.t==='mainLift')&&((r.ids||[]).includes(id)||r.id===id))out.push(r.label||RULE_TYPES[r.t].l)});return out}
function programIssues(prog){const out={};(prog.dayOrder||[]).forEach(id=>{const d=prog.days[id];if(!d)return;const ctx=dayCtx(prog,id,d.ex);
 out[id]=(d.ex||[]).map((s,i)=>({i,v:violations(EX(s.exId),ctx)})).filter(o=>o.v.length)});return out}

/* ---------- swap ranking ---------- */
function scoreSwap(c,o,ctx){let s=0,ex=null;const fac=[],pros=[],cons=[];const add=(p,t)=>{s+=p;fac.push([p,t])};
 const same=ovl(c.pat,o.pat),fam=!same.length&&(c.pat||[]).some(p=>(o.pat||[]).some(q=>PAT_FAMILY[p]&&PAT_FAMILY[p]===PAT_FAMILY[q]));
 if(same.length){add(40,`Same movement pattern — ${patTxt(same)}`);pros.push('same '+patTxt([same[0]]))}
 else if(fam){add(18,`Related pattern — ${patTxt(c.pat)} instead of ${patTxt(o.pat)}`);cons.push(`a ${patTxt(c.pat)} instead of a ${patTxt(o.pat)}`)}
 else add(0,`Different pattern — ${patTxt(c.pat)}`);
 const hitP=ovl(o.pm,c.pm),hitS=ovl(o.pm,c.sm).filter(m=>!hitP.includes(m)),miss=(o.pm||[]).filter(m=>!(c.pm||[]).includes(m)&&!(c.sm||[]).includes(m));
 const mp=Math.min(30,hitP.length*12+hitS.length*4);
 add(mp,hitP.length?`Prime movers: ${listTxt(hitP)}${hitS.length?` (plus ${listTxt(hitS)} as helpers)`:''}`:hitS.length?`Only hits ${listTxt(hitS)} as a helper`:'Trains different muscles');
 if(hitP.length)pros.push(listTxt(hitP));
 if(miss.length)cons.push(`less ${listTxt(miss)}`);
 const extra=(c.pm||[]).filter(m=>!(o.pm||[]).includes(m)&&!(o.sm||[]).includes(m));if(extra.length)fac.push([0,`Also works ${listTxt(extra)}`]);
 if(c.kind===o.kind)add(6,`Logged the same way (${KIND_L[c.kind]})`);else{fac.push([0,`Logged as ${KIND_L[c.kind]} instead of ${KIND_L[o.kind]}`]);cons.push(`logged as ${KIND_L[c.kind]}`)}
 if(c.role===o.role)add(6,c.role==='main'?'Can be loaded heavy, like a main lift':'Accessory-sized, like the original');
 else if(o.role==='main'){add(-6,'Accessory-sized — less of a heavy strength anchor');cons.push('less of a heavy strength lift')}
 else fac.push([0,'A heavier main-lift movement — more recovery cost']);
 const fd=FATN[c.fat]-FATN[o.fat];
 if(fd<0){add(3,`Lower fatigue cost (${FAT_L[c.fat]} vs ${FAT_L[o.fat]})`);pros.push('easier to recover from')}
 else if(fd>0){add(-4,`Higher fatigue cost (${FAT_L[c.fat]} vs ${FAT_L[o.fat]})`);cons.push('costs more recovery')}
 if(c.lb<o.lb){add(ctx.lowBack?8:4,`Less lower-back load (${LB_L[c.lb]} vs ${LB_L[o.lb]})`);pros.push(c.lb===0?'no lower-back load':'less lower-back load')}
 else if(c.lb>o.lb){add(ctx.lowBack?-10:-4,`More lower-back load (${LB_L[c.lb]} vs ${LB_L[o.lb]})`);cons.push('more lower-back load')}
 if(c.lb===2&&o.lb<2&&ctx.weekLB.length>=2)add(-10,`Another heavy lower-back lift this week (already: ${ctx.weekLB.slice(0,3).join(', ')})`);
 if(ctx.before.size&&legHeavy(c)&&!legHeavy(o))add(-15,`Leg-heavy, and this day is the day before ${[...ctx.before].map(x=>SPORTS[x]||x).join(' / ')}`);
 if(ctx.backGoal&&(c.tags||[]).includes('backbuilder')&&(o.pat||[]).includes('hinge'))add(3,'Fits your goal of a very strong lower back');
 const sp=ovl(c.sport,ctx.sports);if(sp.length){add(Math.min(9,sp.length*3),`Carries over to ${sp.map(x=>SPORTS[x]||x).join(', ')}`);pros.push('good for '+sp.map(x=>(SPORTS[x]||x).toLowerCase()).join(' & '))}
 const lost=ovl(o.sport,ctx.sports).filter(x=>!(c.sport||[]).includes(x));if(lost.length)cons.push(`less carry-over to ${lost.map(x=>(SPORTS[x]||x).toLowerCase()).join(' & ')}`);
 if((ctx.focus||[]).includes('grip')&&(c.sport||[]).includes('grip')&&!(o.sport||[]).includes('grip'))add(2,'Extra grip work — one of your priorities');
 if((c.tags||[]).includes('unilateral')&&!(o.tags||[]).includes('unilateral')){fac.push([0,'Single-arm / single-leg: evens out sides, takes a little longer']);pros.push('single-side work')}
 if((o.tags||[]).includes('unilateral')&&!(c.tags||[]).includes('unilateral'))cons.push('loses the single-side work');
 if((c.tags||[]).includes('chestsupported')&&!(o.tags||[]).includes('chestsupported'))pros.push('chest-supported');
 if((c.pat||[]).includes('power')&&!(o.pat||[]).includes('power')&&o.role==='main')cons.push('explosive and lighter — not a slow, heavy strength lift');
 if(ctx.simple&&(c.tags||[]).includes('gymfriendly'))add(2,'Quick to set up — easy to superset in a busy gym');
 fac.push([0,`Equipment: ${eqText(c)}`]);
 const soft=[];violations(c,ctx).forEach(v=>{if(v.hard){if(!ex)ex=v.rule.t==='equip'?v.why:`Breaks your rule “${v.label}”`}else{soft.push(`${v.label} — ${v.why}`);add(-12,`Against your rule “${v.label}” — ${v.why}`)}});
 if(ctx.inDay.has(c.id))ex=ex||'Already in this day';
 const cap=t=>t.charAt(0).toUpperCase()+t.slice(1);
 const reason=cap(pros.slice(0,3).join(' · ')||patTxt(c.pat));
 const known=typeof prevFor==='function'&&!!prevFor(c.id);
 const trade=cons.length?'Trade-off: '+cons.slice(0,2).join('; '):known?'Trade-off: nothing significant — and you\'ve done it before':'Trade-off: nothing significant beyond learning a new movement';
 return{x:c,score:s,fac,reason,trade,soft,excluded:ex}}
function swapCandidates(origId,ctx){const o=EX(origId);if(!o)return{top:[],rest:[]};
 const pool=libList().filter(c=>c.id!==o.id&&((c.pat||[]).some(p=>(o.pat||[]).some(q=>PAT_FAMILY[p]&&PAT_FAMILY[p]===PAT_FAMILY[q]))||ovl(c.pm,o.pm).length));
 const all=pool.map(c=>scoreSwap(c,o,ctx)).sort((a,b)=>b.score-a.score||a.x.name.localeCompare(b.x.name));
 return{top:all.filter(r=>!r.excluded).slice(0,5),rest:all}}
// after a swap: start from history, carry a weight over, or say "new movement — start light"
function carryPlan(oldId,newId){const n=EX(newId),o=EX(oldId);if(!n)return{mode:'new',text:'New movement — start light.'};
 const h=prevFor(canon(newId));if(h)return{mode:'history',text:`You've logged ${n.name} before — it starts from your last session (${fmtDate(h.date,{month:'short',day:'numeric'})}).`};
 const op=o?prevFor(canon(oldId)):null,sameEq=o&&String(n.eq[0]||'')===String(o.eq[0]||''),samePat=o&&ovl(n.pat,o.pat).length;
 if(op&&n.kind===o.kind&&samePat&&sameEq&&n.kind!=='hold'){const top=Math.max(0,...op.sets.map(s=>num(s.weight)||0));
  if(top>0){const w=Math.max(5,Math.round(top*.9/5)*5);return{mode:'carry',from:o.id,factor:.9,w,text:`Same pattern and equipment, so your strength mostly carries over: start around ${w} lb (≈90% of your last ${o.name} at ${top} lb) and adjust after the first set.`}}}
 return{mode:'new',text:'New movement — start light and find your working weight over 2–3 sessions.'}}

/* ---------- diffs ---------- */
function slotTxt(s){return `${s.sets} × ${s.reps}${s.rest?` · rest ${s.rest}s`:''}`}
function diffPrograms(a,b){const out=[];if(!a||!b)return out;const push=(type,text)=>out.push({type,text});
 const dn=(p,id)=>(p.days[id]&&p.days[id].name)||id;
 (b.dayOrder||[]).forEach(id=>{const A=a.days&&a.days[id],B=b.days[id];if(!B)return;if(!A){push('add',`New day: ${B.name} (${(B.ex||[]).length} exercises)`);return}
  ['name','focus','dur','notes','warmup'].forEach(k=>{if((A[k]||'')!==(B[k]||''))push('edit',`${dn(b,id)}: ${k==='dur'?'duration':k} “${A[k]||'—'}” → “${B[k]||'—'}”`)});
  const ai=(A.ex||[]).map(s=>canon(s.exId)),bi=(B.ex||[]).map(s=>canon(s.exId));
  const rem=ai.filter(x=>!bi.includes(x)),addd=bi.filter(x=>!ai.includes(x));
  const n=Math.min(rem.length,addd.length);
  for(let i=0;i<n;i++)push('swap',`${dn(b,id)}: ${exName(rem[i])} → ${exName(addd[i])}`);
  rem.slice(n).forEach(x=>push('remove',`${dn(b,id)}: removed ${exName(x)}`));
  addd.slice(n).forEach(x=>{const s=B.ex.find(y=>canon(y.exId)===x);push('add',`${dn(b,id)}: added ${exName(x)} (${slotTxt(s)})`)});
  (B.ex||[]).forEach(s=>{const p=(A.ex||[]).find(y=>canon(y.exId)===canon(s.exId));if(!p)return;
   const ch=[];if(slotTxt(p)!==slotTxt(s))ch.push(`${slotTxt(p)} → ${slotTxt(s)}`);if((p.cue||'')!==(s.cue||''))ch.push('cue edited');if((p.notes||'')!==(s.notes||''))ch.push('notes edited');
   if(ch.length)push('edit',`${dn(b,id)} · ${exName(s.exId)}: ${ch.join(', ')}`)});
  const common=ai.filter(x=>bi.includes(x)),order=bi.filter(x=>ai.includes(x));if(common.join()!==order.join())push('edit',`${dn(b,id)}: exercises reordered`)});
 (a.dayOrder||[]).forEach(id=>{if(!b.days[id])push('remove',`Removed day: ${dn(a,id)}`)});
 {const ao=(a.dayOrder||[]).filter(id=>b.days[id]),bo=(b.dayOrder||[]).filter(id=>a.days&&a.days[id]);if(ao.join()!==bo.join())push('edit','Day order changed')}
 const en=(p,id)=>(p.emoms[id]&&p.emoms[id].name)||id;
 (b.emomOrder||[]).forEach(id=>{const A=a.emoms&&a.emoms[id],B=b.emoms[id];if(!B)return;if(!A){push('add',`New EMOM: ${B.name}`);return}
  ['name','rounds','focus','finisher','rules'].forEach(k=>{if(String(A[k]??'')!==String(B[k]??''))push('edit',`${en(b,id)}: ${k} “${A[k]??'—'}” → “${B[k]??'—'}”`)});
  const an=(A.st||[]).map(s=>`${s.name} · ${s.target}`),bn=(B.st||[]).map(s=>`${s.name} · ${s.target}`);
  bn.forEach(x=>{if(!an.includes(x))push('add',`${en(b,id)}: station ${x}`)});an.forEach(x=>{if(!bn.includes(x))push('remove',`${en(b,id)}: station ${x}`)})});
 (a.emomOrder||[]).forEach(id=>{if(!b.emoms[id])push('remove',`Removed EMOM: ${en(a,id)}`)});
 const ro=p=>((p.rotation||{}).order||[]).join(' → ');if(ro(a)!==ro(b)||((a.rotation||{}).anchor!==(b.rotation||{}).anchor))push('edit',`EMOM rotation: ${ro(a)||'—'} → ${ro(b)||'—'}`);
 for(let wd=0;wd<7;wd++){const A=JSON.stringify((a.week||[])[wd]||[]),B=JSON.stringify((b.week||[])[wd]||[]);if(A!==B)push('edit',`${DAYS_LONG[wd]}: ${weekTxt((a.week||[])[wd])} → ${weekTxt((b.week||[])[wd])}`)}
 ['mobility','warmup'].forEach(k=>{if(JSON.stringify(a[k]||[])!==JSON.stringify(b[k]||[]))push('edit',`${k==='mobility'?'Mobility routine':'Soccer warm-up'} edited`)});
 return out}
const weekTxt=items=>(items||[]).map(it=>(typeof info==='function'?info(it).short:it.kind)+(it.optional?' (optional)':'')).join(', ')||'rest';
