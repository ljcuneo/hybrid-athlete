'use strict';
/* =========================================================================
   Hybrid Athlete · starter programs for new profiles (library-based, app program schema).
   Exercises are library IDs. During onboarding each template is adapted to the new person's
   equipment and limits by the swap engine, and every change is shown before the profile is created.
   ========================================================================= */
const T=(exId,sets,reps,rest)=>({exId,sets,reps,rest:rest||null,cue:'',notes:''});
const TD=(id,name,focus,dur,ex)=>({id,name,focus,dur,notes:'',warmup:'5–10 min easy cardio + 2 lighter sets of the first exercise',ex});
const W=(...days)=>days.map(d=>d?[{kind:'strength',ref:d}]:[]);
const TEMPLATES=[
 {id:'fullbody3',name:'Full body · 3 days',sub:'Mon · Wed · Fri. Every session trains legs, push, pull and core. Great first program.',days:3,level:'beginner',
  program:{days:{
   A:TD('A','Full Body A','Squat · press · row · core','45–60 min',[T('gobletsquat',3,'8–10',120),T('dumbbellbenchpress',3,'8–10',120),T('chestsupportedrow',3,'10–12'),T('dumbbellrdl',3,'8–10'),T('plank',3,'30–45 sec')]),
   B:TD('B','Full Body B','Leg press · overhead · pulldown · glutes','45–60 min',[T('legpress',3,'10–12',120),T('seateddumbbellshoulderpress',3,'8–10'),T('latpulldown',3,'10–12'),T('hipthrust',3,'10'),T('pallofpress',3,'12 / side')]),
   C:TD('C','Full Body C','Single-leg · incline · cable row · back','45–60 min',[T('stepups',3,'8 / leg'),T('inclinedumbbellpress',3,'8–10'),T('seatedcablerow',3,'10–12'),T('backextension',2,'12–15'),T('deadbug',2,'8 / side')])},
   week:W('A',null,'B',null,'C',null,null)}},
 {id:'upperlower4',name:'Upper / lower · 4 days',sub:'Mon upper · Tue lower · Thu upper · Fri lower. More volume per muscle.',days:4,level:'intermediate',
  program:{days:{
   U1:TD('U1','Upper 1','Horizontal push & pull','50–60 min',[T('benchpress',3,'6–8',150),T('chestsupportedrow',3,'8–10',120),T('seateddumbbellshoulderpress',3,'8–10'),T('latpulldown',3,'10–12'),T('dumbbelllateralraises',2,'12–15'),T('tricepspushdown',2,'10–12')]),
   L1:TD('L1','Lower 1','Leg press · hinge','50–60 min',[T('legpress',3,'8–10',150),T('romaniandeadlift',3,'6–8',150),T('seatedorlyinglegcurl',3,'10–12'),T('standingcalfraises',3,'12–15'),T('plank',3,'30–45 sec')]),
   U2:TD('U2','Upper 2','Incline · vertical pull','50–60 min',[T('inclinedumbbellpress',3,'8–10',120),T('seatedcablerow',3,'10–12'),T('pullups',3,'6–10',120),T('facepulls',2,'15–20'),T('hammercurl',2,'10–12')]),
   L2:TD('L2','Lower 2','Glutes · single-leg','50–60 min',[T('hipthrust',3,'8–10',120),T('bulgariansplitsquat',3,'8 / leg'),T('gobletsquat',2,'10–12'),T('legextension',2,'12–15'),T('pallofpress',3,'12 / side')])},
   week:W('U1','L1',null,'U2','L2',null,null)}},
 {id:'glutes',name:'Glutes & lower body · 3–4 days',sub:'Two glute-focused lower days, one upper day, plus an optional upper/core day. Hip thrusts, RDLs, split squats, abduction, step-ups, back extensions.',days:4,level:'any',
  program:{days:{
   LA:TD('LA','Lower A · glutes & hamstrings','Hip thrust · RDL · split squat','50–60 min',[T('hipthrust',4,'8–10',120),T('romaniandeadlift',3,'8–10',120),T('bulgariansplitsquat',3,'10 / leg'),T('hipabductionmachine',3,'15–20'),T('backextension',3,'12–15'),T('deadbug',2,'8 / side')]),
   UA:TD('UA','Upper A','Push · pull · shoulders','45–50 min',[T('dumbbellbenchpress',3,'8–10'),T('latpulldown',3,'10–12'),T('seatedcablerow',3,'10–12'),T('seateddumbbellshoulderpress',2,'10–12'),T('dumbbelllateralraises',2,'12–15'),T('pallofpress',2,'12 / side')]),
   LB:TD('LB','Lower B · glutes & quads','Step-ups · single-leg · abduction','50–60 min',[T('stepups',3,'10 / leg'),T('singlelegrdl',3,'8 / side'),T('machinehipthrust',3,'12–15'),T('legpress',3,'10–12'),T('cablehipabduction',2,'15 / side'),T('sideplank',2,'30 sec / side')]),
   UB:TD('UB','Upper & core B (optional)','Incline · row · core','35–45 min',[T('inclinedumbbellpress',3,'10–12'),T('chestsupportedrow',3,'10–12'),T('assistedpullup',3,'6–10'),T('facepulls',2,'15'),T('plank',3,'30–45 sec'),T('hollowbodyhold',2,'20–30 sec')])},
   week:[[{kind:'strength',ref:'LA'}],[{kind:'strength',ref:'UA'}],[],[{kind:'strength',ref:'LB'}],[],[{kind:'strength',ref:'UB',optional:true}],[]]}},
 {id:'activity',name:'Activity only',sub:'No gym days — just walks, runs, hikes, fetch and other activities with a weekly streak. (Yes, dogs welcome.)',days:0,level:'any',type:'activity',
  program:{days:{},week:[[],[],[],[],[],[],[]]}},
 {id:'blank',name:'Blank program',sub:'Start empty and build your own days in the Program tab, or import a program file.',days:0,level:'any',
  program:{days:{},week:[[],[],[],[],[],[],[]]}}];
