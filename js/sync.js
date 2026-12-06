'use strict';
/* =========================================================================
   Hybrid Athlete · accounts + cloud sync (Supabase). Offline-first:
   IndexedDB on the device stays the source of truth and the app works with no signal.
   Sync runs in the background when you're signed in and online:
   - every local save is fingerprinted per record; changed records are queued with the time
     they changed (works offline, survives reloads)
   - pull: rows changed on the server since the last checkpoint (minus a 2-minute overlap, so
     writes that commit out of order aren't missed), de-duplicated by id + content/updated_at
   - conflicts: newest change wins (the database enforces it too) — except workout logs, where
     two different edits of the same session are BOTH kept
   - deletes are tombstones; nothing is ever hard-deleted on the server
   Config: the URL and publishable key below are meant to be public — row-level security in the
   database is what keeps each account's data private.
   ========================================================================= */
const SUPABASE_URL='https://uueolaqoxgysrpqqbwkg.supabase.co';
const SUPABASE_KEY='sb_publishable_m0rETeUGGjUIue8PQOHJtg_yf5rLD4F';
const SUPABASE_JS='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
const SB_DEV='hybridAthleteSupabaseDev'; // local testing only: {"url","key"} here points the app at a local Supabase
const SYNC_TABLES=['profiles','custom_exercises','training_profiles','programs','program_versions','profile_settings','weigh_ins','logs']; // profiles first (foreign keys)
const PROFILE_T=new Set(['training_profiles','programs','program_versions','profile_settings','weigh_ins','logs']);
const PULL_OVERLAP_MS=2*60*1000,PAGE=1000,PUSH_BATCH=200;
EDIT_IN.add('acct');EDIT_IN.add('prof');EDIT_IN.add('onb');

function sbConf(){try{const d=JSON.parse(localStorage.getItem(SB_DEV)||'null');if(d&&d.url&&d.key)return d}catch(e){}return{url:SUPABASE_URL,key:SUPABASE_KEY}}
// order-independent JSON (jsonb doesn't keep key order) → fingerprint
function stable(v){if(v===null||v===undefined||typeof v!=='object')return JSON.stringify(v===undefined?null:v);if(Array.isArray(v))return'['+v.map(stable).join(',')+']';return'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}'}
function fnv(s,seed){let h=seed>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h.toString(36)}
const rowHash=d=>{const s=stable(d);return fnv(s,2166136261)+'.'+fnv(s,374761393)+'.'+s.length.toString(36)};

// everything on this device as server rows: key "table:id" → {t,id,profile_id,key,data}
function localRows(F,L){const m=new Map(),put=(t,id,pid,data,key)=>m.set(t+':'+id,{t,id:String(id),profile_id:pid,key,data});
 (F.profiles||[]).forEach(p=>{put('profiles',p.id,null,p);const g=k=>F[`p:${p.id}:${k}`];
  if(g('training'))put('training_profiles',p.id,p.id,g('training'));
  if(g('program'))put('programs',p.id,p.id,g('program'));
  (g('versions')||[]).forEach(v=>put('program_versions',`${p.id}:${v.v}:${v.at}`,p.id,v));
  (g('weight')||[]).forEach(w=>put('weigh_ins',`${p.id}:${w.date}`,p.id,w));
  Object.entries(g('overrides')||{}).forEach(([ds,items])=>put('profile_settings',`${p.id}:overrides:${ds}`,p.id,{items},'overrides:'+ds));
  ['runTemplates','runDefaults','prefs'].forEach(k=>{const v=g(k);if(v!=null)put('profile_settings',`${p.id}:${k}`,p.id,{value:v},k)})});
 (F.customExercises||[]).forEach(x=>put('custom_exercises',x.id,null,x));
 L.forEach(l=>put('logs',l.id,l.profileId,l));
 return m}
// a server row → into the flat map / log list
function applyRow(F,L,t,r){const del=!!r.deleted_at,d=r.data,pid=r.profile_id,K=k=>`p:${pid}:${k}`;
 switch(t){
  case'profiles':{const ps=(F.profiles||[]).slice(),i=ps.findIndex(p=>p.id===r.id);
   if(del){if(i>=0)ps.splice(i,1);Object.keys(F).forEach(k=>{if(k.startsWith(`p:${r.id}:`))delete F[k]});for(let j=L.length-1;j>=0;j--)if(L[j].profileId===r.id)L.splice(j,1)}
   else if(i>=0)ps[i]=d;else ps.push(d);F.profiles=ps;break}
  case'training_profiles':if(del)delete F[K('training')];else F[K('training')]=d;break;
  case'programs':if(del)delete F[K('program')];else F[K('program')]=d;break;
  case'program_versions':{const a=(F[K('versions')]||[]).filter(v=>`${pid}:${v.v}:${v.at}`!==r.id);if(!del)a.push(d);a.sort((x,y)=>(x.at||0)-(y.at||0));F[K('versions')]=a;break}
  case'weigh_ins':{const date=r.id.slice(String(pid).length+1),a=(F[K('weight')]||[]).filter(w=>w.date!==date);if(!del)a.push(d);a.sort((x,y)=>x.date.localeCompare(y.date));F[K('weight')]=a;break}
  case'custom_exercises':{const a=(F.customExercises||[]).filter(x=>x.id!==r.id);if(!del)a.push(d);F.customExercises=a;break}
  case'profile_settings':{const key=r.key||'';if(key.startsWith('overrides:')){const o={...(F[K('overrides')]||{})};if(del)delete o[key.slice(10)];else o[key.slice(10)]=d.items;F[K('overrides')]=o}else if(del)delete F[K(key)];else F[K(key)]=d.value;break}
  case'logs':{const i=L.findIndex(l=>String(l.id)===r.id);if(del){if(i>=0)L.splice(i,1)}else if(i>=0)L[i]=d;else L.push(d);break}}}

function addVersion(F,pid,prog,label){if(!prog)return;const k=`p:${pid}:versions`;F[k]=[...(F[k]||[]),{v:prog.version,at:Date.now()+Math.floor(Math.random()*1000),label,program:prog}]}
const Sync={sb:null,user:null,state:'off',msg:'',running:false,again:false,timer:null,scanT:null,draftSave:false,step:'email',email:'',mode:'code',vtype:'email',pw:'',newpw:'',pwOpen:false,
 configured(){const c=sbConf();return/^https:\/\/[a-z0-9]{10,40}\.supabase\.co$/.test(c.url)||/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(c.url)},
 linked(){return!!(S.sync&&this.user&&S.sync.uid===this.user.id)},
 pending(){return S.sync?Object.keys(S.sync.pending||{}).length:0},
 badge(){if(!this.user||!this.linked())return null;if(this.state==='error')return'err';if(this.pending())return'pend';return null},
 load(){if(window.supabase)return Promise.resolve(true);return new Promise(res=>{const s=document.createElement('script');s.src=SUPABASE_JS;s.crossOrigin='anonymous';s.onload=()=>res(!!window.supabase);s.onerror=()=>{s.remove();res(false)};document.head.appendChild(s)})},
 async init(){if(!this.configured()||this.sb)return;this.state='loading';
  if(!await this.load()){this.state='offline';this.msg='Couldn\'t load sign-in right now (offline?). Everything still works on this device.';refreshUi();return}
  const c=sbConf();this.sb=window.supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'hybridAthleteAuth'}});
  this.sb.auth.onAuthStateChange((ev,session)=>{const u=session&&session.user,was=this.user&&this.user.id;this.user=u?{id:u.id,email:u.email}:null;
   if(u&&u.id!==was)setTimeout(()=>this.afterSignIn(),0);else if(!u&&was){this.state='off';refreshUi()}});
  if(/[?&](code|token_hash|error)=/.test(location.search))setTimeout(()=>{try{history.replaceState(null,'',location.pathname)}catch(e){}},1500);
  this.state='idle';refreshUi();
  window.addEventListener('online',()=>this.soon(800));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)this.soon(1200)});
  setInterval(()=>{if(!document.hidden)this.soon(0)},120000)},
 soon(ms){const due=Date.now()+ms;if(this.timer&&this.due<=due)return;clearTimeout(this.timer);this.due=due;this.timer=setTimeout(()=>{this.timer=null;this.sync()},ms)}, // never postpones a sync that's already due sooner
 changed(){if(!this.linked()||this.draftSave)return;clearTimeout(this.scanT);this.scanT=setTimeout(()=>{this.scan();this.saveState();refreshUi();this.soon(2500)},600)},
 async saveState(){try{if(S.sync&&Store.mode==='idb')await Store.putRaw('syncState',S.sync)}catch(e){console.warn(e)}},
 // queue every record that differs from what was last synced (time-stamped now = when it changed)
 scan(){const st=S.sync;if(!st)return 0;const rows=localRows(fullFlat(),allLogs()),now=Date.now();let n=0;
  rows.forEach((r,k)=>{const h=rowHash(r.data),last=st.last[k],p=st.pending[k];if(last&&last.h===h&&!last.del){if(p)delete st.pending[k];return}if(p&&p.h===h&&!p.del)return;st.pending[k]={t:now,h};n++});
  Object.keys(st.last).forEach(k=>{if(!rows.has(k)&&!st.last[k].del&&!(st.pending[k]&&st.pending[k].del)){st.pending[k]={t:now,del:true};n++}});
  return n},
 async counts(){const n=async t=>{const{count,error}=await this.sb.from(t).select('id',{count:'exact',head:true}).is('deleted_at',null);if(error)throw error;return count||0};return{profiles:await n('profiles'),logs:await n('logs')}},
 async afterSignIn(){if(!this.user)return;
  if(this.linked()){refreshUi();return this.soon(0)}
  if(S.meta.accountId&&S.meta.accountId!==this.user.id){
   await sheet({title:'This device belongs to another account',body:`Its data is linked to <b>${esc(S.meta.accountEmail||'another account')}</b>. To keep everyone's data separate, sign in with that account here, or use your own phone. (To stop syncing this device with that account: sign in as it, then “Disconnect this device”.)`,actions:[{label:'OK — sign out',v:1,cls:'primary'}]});
   return this.signOut()}
  let remote;try{remote=await this.counts()}catch(e){this.fail(e);return}
  const fresh=allLogs().length===0&&(S.meta.profiles||[]).length===1&&activeProfile().needsSetup;
  if(fresh&&remote.profiles>0)return this.link({adopt:S.pid});
  const loc={p:(S.meta.profiles||[]).length,l:allLogs().length};
  const c=await sheet({title:'Sync this device with your account?',body:`Signed in as <b>${esc(this.user.email)}</b>.<br><br>This device: <b>${loc.p}</b> profile${loc.p===1?'':'s'}, <b>${loc.l}</b> sessions.<br>Your account: <b>${remote.profiles}</b> profile${remote.profiles===1?'':'s'}, <b>${remote.logs}</b> sessions.<br><br>${remote.profiles?'Uploading merges the two. Nothing is deleted; sessions with the same ID aren\'t duplicated; if both have the same session with different details you keep both copies; a program that differs is kept in version history.':'Your data is uploaded to your account and then kept in sync. It stays on this device too.'}`,
   actions:[{label:remote.profiles?'Upload & merge':'Upload & start syncing',v:'up',cls:'primary'},{label:'Not now — sign out',v:null}]});
  if(!c)return this.signOut();return this.link({})},
 async link(o){S.sync={uid:this.user.id,email:this.user.email,last:{},pending:{},cp:{},lastSyncAt:null,lastError:null};
  S.meta.accountId=this.user.id;S.meta.accountEmail=this.user.email;
  try{await Store.putMany([['accountId',S.meta.accountId],['accountEmail',S.meta.accountEmail]])}catch(e){return fail(e)}
  await this.saveState();await this.sync({first:true,adopt:o.adopt||null})},
 async sync(o={}){if(!this.sb||!this.linked())return;
  if(this.running){this.again=true;return}
  if(!navigator.onLine){this.scan();this.saveState();this.state='offline';this.msg='Offline — changes are saved on this device and will sync when you\'re back online.';refreshUi();return}
  this.running=true;this.state='syncing';refreshUi();
  try{if(!o.adopt)this.scan();const r=await this.pull(o);this.scan();await this.push();
   S.sync.lastSyncAt=Date.now();S.sync.lastError=null;this.state='ok';this.msg='';
   if(r.conflicts)toast(`Synced · kept both versions of ${r.conflicts} session${r.conflicts===1?'':'s'} edited on two devices`);else if(o.first)toast('Synced with your account')}
  catch(e){this.fail(e)}
  finally{this.running=false;await this.saveState();refreshUi();if(this.again){this.again=false;this.soon(300)}}},
 fail(e){console.warn('sync',e);const m=String(e&&(e.message||e.error_description)||e);
  this.state='error';this.msg=/fetch|network|Failed to|Load failed/i.test(m)?'Couldn\'t reach the server. Your changes are safe on this device and will sync later.':/JWT|token|401/i.test(m)?'Your sign-in expired — sign in again to keep syncing.':'Sync problem: '+m.slice(0,160);
  if(S.sync)S.sync.lastError=this.msg;refreshUi()},
 async pull(o){const st=S.sync;let F=null,L=null,changed=false,conflicts=0;const ensure=()=>{if(!F){F=fullFlat();L=allLogs().slice()}};
  for(const t of SYNC_TABLES){const since=st.cp[t]?new Date(Date.parse(st.cp[t])-PULL_OVERLAP_MS).toISOString():'1970-01-01T00:00:00Z';let off=0,max=st.cp[t]||null;
   for(;;){const{data,error}=await this.sb.from(t).select('*').gt('server_updated_at',since).order('server_updated_at',{ascending:true}).order('id',{ascending:true}).range(off,off+PAGE-1);if(error)throw error;
    for(const r of data){if(!max||Date.parse(r.server_updated_at)>Date.parse(max))max=r.server_updated_at;
     const k=t+':'+r.id,del=!!r.deleted_at,h=del?'del':rowHash(r.data),u=Date.parse(r.updated_at),last=st.last[k],p=st.pending[k],rec={h,u,pid:r.profile_id||undefined,key:r.key||undefined,del};
     if(last&&last.h===h&&last.u===u)continue;                                   // already have exactly this version (overlap window)
     if(last&&last.h===h){st.last[k]=rec;continue}                                // same content, newer stamp
     if(p){
      if(!del&&!p.del&&p.h===h){st.last[k]=rec;delete st.pending[k];continue}     // both sides made the same change
      if(t==='logs'&&!p.del&&del){p.t=Date.now();continue}                        // never drop a session you just edited: it's re-uploaded
      if(t==='logs'&&!p.del&&!del){ensure();const i=L.findIndex(l=>String(l.id)===r.id);   // same session edited on two devices → keep both
       if(i>=0){const mine=L[i];L.push({...mine,id:String(mine.id)+'~'+uid().slice(-5),conflictOf:String(mine.id),updatedAt:Date.now(),notes:[mine.notes,'(Kept both: this copy was edited on this device while another device changed the same session.)'].filter(Boolean).join(' ')});conflicts++}
       applyRow(F,L,t,r);st.last[k]=rec;delete st.pending[k];changed=true;continue}
      // programs are versioned: whichever side loses a conflict is kept in version history, so no edit is ever lost
      if(t==='programs'&&!del&&!p.del){ensure();const pid=r.profile_id,cur=F[`p:${pid}:program`];
       if(!o.first&&u<p.t){addVersion(F,pid,r.data,'Edit from another device — replaced by a newer edit on this device');st.last[k]=rec;changed=true;continue}
       if(cur)addVersion(F,pid,cur,o.first?'This device\'s program before syncing':'Edit on this device — replaced by a newer edit from another device')}
      else if(!o.first&&u<p.t){st.last[k]=rec;continue}                          // your change is newer — it gets uploaded
      delete st.pending[k]}
     ensure();applyRow(F,L,t,r);st.last[k]=rec;changed=true}
    if(data.length<PAGE)break;off+=PAGE}
   if(max)st.cp[t]=max}
  let prefer=null;
  if(o.adopt){ensure();const fid=o.adopt;if((F.profiles||[]).some(p=>p.id!==fid)){F.profiles=F.profiles.filter(p=>p.id!==fid);Object.keys(F).forEach(k=>{if(k.startsWith(`p:${fid}:`))delete F[k]});prefer=F.profiles[0].id;changed=true}}
  if(changed){const pidBefore=S.pid,draft=S.draft;
   applyFlat(L,F,prefer||((F.profiles||[]).some(p=>p.id===pidBefore)?pidBefore:null));
   if(S.pid===pidBefore&&draft)S.draft=draft;else S.draft=validDraft(S.draft)?S.draft:null;
   try{await Store.replaceAll();_okSaved()}catch(e){fail(e,'Couldn\'t save synced data on this device.');throw e}
   const a=document.activeElement;if(!(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))&&S.view!=='session')render()}
  return{changed,conflicts}},
 async push(){const st=S.sync,keys=Object.keys(st.pending);if(!keys.length)return;const rows=localRows(fullFlat(),allLogs());
  for(const t of SYNC_TABLES){const ks=keys.filter(k=>k.startsWith(t+':'));
   for(let i=0;i<ks.length;i+=PUSH_BATCH){const payload=[],done=[];
    ks.slice(i,i+PUSH_BATCH).forEach(k=>{const p=st.pending[k];if(!p)return;const r=rows.get(k),id=k.slice(t.length+1),ts=new Date(p.t).toISOString(),last=st.last[k]||{};
     if(p.del||!r){if(!st.last[k]){delete st.pending[k];return}
      payload.push({user_id:st.uid,id,...(PROFILE_T.has(t)?{profile_id:last.pid||id.split(':')[0]}:{}),...(t==='profile_settings'?{key:last.key||id.split(':').slice(1).join(':')}:{}),data:{deleted:true},updated_at:ts,deleted_at:ts});done.push([k,{h:'del',u:p.t,pid:last.pid,key:last.key,del:true},p])}
     else{payload.push({user_id:st.uid,id,...(PROFILE_T.has(t)?{profile_id:r.profile_id}:{}),...(r.key?{key:r.key}:{}),data:r.data,updated_at:ts,deleted_at:null});done.push([k,{h:p.h,u:p.t,pid:r.profile_id||undefined,key:r.key},p])}});
    if(!payload.length)continue;
    const{error}=await this.sb.from(t).upsert(payload,{onConflict:'user_id,id'});if(error)throw error;
    done.forEach(([k,rec,p])=>{st.last[k]=rec;if(st.pending[k]===p)delete st.pending[k]})}}},
 async send(email){const{error}=await this.sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+location.pathname,shouldCreateUser:true}});if(error)throw error},
 async verify(email,token){let{error}=await this.sb.auth.verifyOtp({email,token,type:'email'});
  if(error&&this.vtype==='signup')({error}=await this.sb.auth.verifyOtp({email,token,type:'signup'}));if(error)throw error},
 // email + password: a backup for when a code is slow to arrive
 async pwIn(email,password){const{error}=await this.sb.auth.signInWithPassword({email,password});if(error)throw error},
 async pwUp(email,password){const{data,error}=await this.sb.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});if(error)throw error;return!!data.session},
 async pwSet(password){const{error}=await this.sb.auth.updateUser({password});if(error)throw error},
 async signOut(){try{await this.sb.auth.signOut({scope:'local'})}catch(e){}this.user=null;this.state='off';this.step='email';refreshUi()},
 async unlink(){S.sync=null;S.meta.accountId=null;S.meta.accountEmail=null;try{await Store.putMany([['accountId',null],['accountEmail',null]]);await Store.putRaw('syncState',null)}catch(e){}await this.signOut()}};
// every successful local save → re-check what needs syncing (in-progress session autosaves don't sync)
const _okSaved=okSaved;okSaved=function(){_okSaved();Sync.changed()};
const _saveDraftNow=saveDraftNow;saveDraftNow=async function(){Sync.draftSave=true;try{return await _saveDraftNow()}finally{Sync.draftSave=false}};
function refreshUi(){const c=document.querySelector('.pchip');if(c&&typeof profChip==='function')c.outerHTML=profChip();
 if(S.view==='acct'){const a=document.activeElement;if(!(a&&/^(INPUT|TEXTAREA)$/.test(a.tagName)))render()}}
const syncLine=()=>Sync.linked()?`Synced to your account (${esc(S.sync.email)})${S.sync.lastSyncAt?` · last sync ${esc(fmtAgo(S.sync.lastSyncAt))}`:''}. This device also keeps a full copy and works offline.`:'Stored on this device only — sign in under Account &amp; sync to keep a copy in your account.';

/* ---------- Account & sync screen ---------- */
function viewAcct(){const c=Sync.configured();let body='';
 if(!c)body='<section class="card"><p class="muted small" style="margin:0">Cloud sync isn\'t set up in this version of the app. Everything is stored on this device.</p></section>';
 else if(!Sync.sb)body=`<section class="card"><p class="muted small" style="margin-top:0">${esc(Sync.msg||'Loading sign-in…')}</p><button class="btn ghost full" data-a="acctRetry">Try again</button></section>`;
 else if(!Sync.user)body=Sync.step==='code'
  ?`<section class="card"><h3>${Sync.vtype==='signup'?'Confirm your email':'Check your email'}</h3><p class="muted small">We sent a 6-digit code to <b style="color:var(--tx)">${esc(Sync.email)}</b>. Type it here — this works in Safari and in the Home Screen app. (In Safari on this phone you can also just tap the link in the email.)</p>
    <input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" data-in="acct" data-f="code" placeholder="123456" aria-label="Sign-in code" style="font-size:24px;letter-spacing:6px;text-align:center">
    <button class="btn primary full big" data-a="acctVerify">Sign in</button><button class="btn ghost full" data-a="acctSend">Send a new code</button><button class="btn ghost full" data-a="acctEmail">Use a different email</button></section>`
  :`<section class="card"><h3>Sign in</h3><p class="muted small">Optional. Signing in keeps a copy of your data in your account and syncs it across your devices. Without it, everything stays on this device exactly like before.</p>
    <div class="seg" role="group" style="margin-bottom:4px"><button class="${Sync.mode==='code'?'on':''}" data-a="acctMode" data-v="code">Email code</button><button class="${Sync.mode==='password'?'on':''}" data-a="acctMode" data-v="password">Password</button></div>
    <label class="lbl" for="acctemail">Email</label><input id="acctemail" type="email" inputmode="email" autocomplete="email" data-in="acct" data-f="email" value="${esc(Sync.email)}" placeholder="you@example.com">
    ${Sync.mode==='password'
     ?`<label class="lbl" for="acctpw">Password</label><input id="acctpw" type="password" autocomplete="current-password" data-in="acct" data-f="pw" placeholder="At least 8 characters">
       <button class="btn primary full big" data-a="acctPwIn">Sign in</button><button class="btn ghost full" data-a="acctPwUp">Create an account with this password</button>
       <p class="muted small" style="margin-bottom:0">A backup to email codes. New accounts get one code by email to confirm the address. Forgot it? Sign in with an email code, then set a new password.</p>`
     :`<button class="btn primary full big" data-a="acctSend">Email me a sign-in code</button><p class="muted small" style="margin-bottom:0">No password needed. Each person uses their own email; one account can hold several profiles (e.g. you and your dog).</p>`}</section>`;
 else{const st=S.sync,linked=Sync.linked(),state={ok:'Up to date',syncing:'Syncing…',offline:'Offline',error:'Problem',idle:'Waiting',loading:'Loading'}[Sync.state]||'—';
  body=`<section class="card"><div class="kv"><span>Signed in as</span><b>${esc(Sync.user.email)}</b></div>
   ${linked?`<div class="kv"><span>Status</span><b class="${Sync.state==='error'?'bad':''}">${state}</b></div><div class="kv"><span>Last synced</span><b>${st.lastSyncAt?esc(fmtAgo(st.lastSyncAt)):'Not yet'}</b></div><div class="kv"><span>Changes waiting to upload</span><b>${Sync.pending()}</b></div>
   ${Sync.msg||st.lastError?`<div class="warn ${Sync.state==='error'?'bad':''}">${esc(Sync.msg||st.lastError)}</div>`:''}<button class="btn primary full" data-a="acctSync" ${Sync.running?'disabled':''}>${Sync.running?'Syncing…':'Sync now'}</button>`:'<p class="muted small">Not syncing yet.</p><button class="btn primary full" data-a="acctLink">Set up sync on this device</button>'}
   <p class="muted small">This device keeps a full copy of your data and works offline; your account (stored with Supabase) keeps a synced copy. It's still worth exporting a backup now and then.</p>
   ${Sync.pwOpen?`<label class="lbl" for="newpw">New password</label><input id="newpw" type="password" autocomplete="new-password" data-in="acct" data-f="newpw" placeholder="At least 8 characters"><button class="btn primary full" data-a="acctPwSet">Save password</button>`:'<button class="btn ghost full" data-a="acctPwOpen">Set or change password</button>'}
   <button class="btn ghost full" data-a="acctOut">Sign out</button>${linked?'<button class="btn danger full" data-a="acctUnlink">Disconnect this device</button>':''}</section>`}
 return `${sessionHeader('Account & sync',Sync.user?Sync.user.email:'Optional')}${body}
 <section class="card"><div class="kv"><span>Profiles</span><b>${(S.meta.profiles||[]).length} on this device <button class="btn sm ghost" style="min-height:32px;margin-left:6px" data-a="acctProfiles">Manage</button></b></div><div class="kv"><span>App</span><b>v${APP_VERSION}</b></div></section>`}
EDIT_VIEWS.acct={ok:()=>true,view:()=>viewAcct()};
Object.assign(ACT,{
 acctOpen:()=>{S.vstack=S.vstack||[];edGo('acct');Sync.init()},
 acctProfiles:()=>edGo('profiles'),
 acctRetry:()=>{Sync.sb=null;Sync.init().then(()=>render())},
 acctEmail:()=>{Sync.step='email';Sync.vtype='email';render()},
 acctMode:D=>{Sync.mode=D.v;render()},
 acctPwIn:async()=>{const e=String(Sync.email||'').trim();if(!e||!Sync.pw){toast('Enter your email and password');return}
  try{await Sync.pwIn(e,Sync.pw);Sync.pw='';toast('Signed in')}catch(err){toast(/invalid login/i.test(err.message)?'Wrong email or password':/not confirmed/i.test(err.message)?'Confirm your email first — sign in with an email code':'Couldn\'t sign in: '+err.message)}},
 acctPwUp:async()=>{const e=String(Sync.email||'').trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){toast('Enter your email address');return}if(String(Sync.pw).length<8){toast('Use at least 8 characters');return}
  try{const signedIn=await Sync.pwUp(e,Sync.pw);Sync.pw='';if(signedIn){toast('Account created')}else{Sync.vtype='signup';Sync.step='code';render();toast('Check your email for a code to confirm')}}
  catch(err){toast(/already registered|exists/i.test(err.message)?'That email already has an account — sign in instead':'Couldn\'t create the account: '+err.message)}},
 acctPwOpen:()=>{Sync.pwOpen=true;render()},
 acctPwSet:async()=>{if(String(Sync.newpw).length<8){toast('Use at least 8 characters');return}
  try{await Sync.pwSet(Sync.newpw);Sync.newpw='';Sync.pwOpen=false;render();toast('Password saved')}catch(err){toast('Couldn\'t save the password: '+err.message)}},
 acctSend:async()=>{const e=String(Sync.email||'').trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){toast('Enter your email address');$('#acctemail')?.focus();return}
  try{await Sync.send(e);Sync.step='code';render();toast('Code sent — check your email')}catch(err){toast(/rate|seconds|429/i.test(err.message)?'Please wait a minute before asking for another code':'Couldn\'t send the code: '+err.message)}},
 acctVerify:async()=>{const code=String(Sync.code||'').replace(/\D/g,'');if(code.length<6){toast('Enter the 6-digit code');return}
  try{await Sync.verify(Sync.email.trim(),code);Sync.code='';Sync.vtype='email';toast('Signed in')}catch(err){toast(/expired|invalid/i.test(err.message)?'That code is wrong or expired — try again or send a new one':'Couldn\'t sign in: '+err.message)}},
 acctSync:()=>Sync.sync(),
 acctLink:()=>Sync.afterSignIn(),
 acctOut:async()=>{if(!await ask('Sign out?','Your data stays on this device and keeps working offline. Sign in again any time to resume syncing.','Sign out'))return;await Sync.signOut();render()},
 acctUnlink:async()=>{if(!await ask('Disconnect this device?','It stops syncing and signs out. Everything stays on this device and in your account; nothing is deleted. Another account can then be used here.','Disconnect','danger'))return;await Sync.unlink();render();toast('Disconnected')}});
document.addEventListener('input',ev=>{const el=ev.target;if(!el.dataset||el.dataset.in!=='acct')return;Sync[el.dataset.f]=el.value});

boot().then(()=>Sync.init()).catch(e=>{console.error(e);$('#app').innerHTML=`<section class="card banner err"><b>Something went wrong starting the app</b><p class="small muted">${esc(e&&e.message)}</p><p class="small muted">Your data has not been deleted. Try reloading.</p></section>`});
