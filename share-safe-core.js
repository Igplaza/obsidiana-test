/* Obsidiana: importacion segura de planes. Sin acceso a DOM, Supabase ni IndexedDB. */
(function(root){'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
function fail(message){throw Error(message)}
function integer(x,min,max){return Number.isSafeInteger(x)&&x>=min&&x<=max}
function field(x,max=1000){return x===null||x===undefined||Number.isFinite(x)&&x>=0&&x<=max}
function validSet(s,isPlan=false){
 if(!s||typeof s!=='object'||Array.isArray(s))fail('Serie no valida');
 if(!field(s.kg)||!field(s.reps,200)||!field(s.rir,10))fail('Peso, repeticiones o esfuerzo no validos');
 if(s.reps!=null&&!integer(s.reps,0,200))fail('Las repeticiones deben ser enteras');
 if(s.sides!==undefined){if(!s.sides||typeof s.sides!=='object')fail('Lados no validos');for(const side of ['left','right']){
  const v=s.sides[side];if(v===undefined)continue;if(!v||typeof v!=='object'||!field(v.kg)||!field(v.reps,200)||!field(v.rir,10))fail('Serie por lado no valida');if(v.reps!=null&&!integer(v.reps,0,200))fail('Repeticiones por lado no validas');
 }}
}
function validate(p){
 if(!p||p.app!=='obsidiana'||![1,2].includes(p.v)||!['plan','results'].includes(p.type)||!['day','week'].includes(p.scope))fail('Este archivo no es un intercambio compatible');
 if(typeof p.id!=='string'||p.id.length<1||p.id.length>120)fail('Identificador de envio no valido');
 if(!integer(Number(p.week),1,500)||typeof p.student!=='string'||p.student.length>80||!Array.isArray(p.days)||!p.days.length||p.days.length>31)fail('Semana o alumno no valido');
 if(p.scope==='day'&&p.days.length!==1)fail('Un envio de un dia debe contener exactamente un dia');
 const seen=new Set();let count=0;
 for(const d of p.days){
  if(!integer(d.number,1,31)||seen.has(d.number)||typeof d.name!=='string'||d.name.length>60||!Array.isArray(d.exercises)||d.exercises.length>200)fail('Dia o numero de dia invalido');seen.add(d.number);
  for(const e of d.exercises){
   if(++count>1200||!e||typeof e.name!=='string'||!e.name.trim()||e.name.length>150||typeof e.exerciseId!=='string'||e.exerciseId.length<1||e.exerciseId.length>100||!Array.isArray(e.sets)||e.sets.length>30)fail('Ejercicio no valido');
   if(e.videoUrl!==undefined&&(typeof e.videoUrl!=='string'||e.videoUrl.length>2048||e.videoUrl!==''&&!/^https:\/\//i.test(e.videoUrl)))fail('Enlace de video no valido');
   if(e.notes!==undefined&&(typeof e.notes!=='string'||e.notes.length>5000))fail('Notas no validas');
   for(const s of e.sets)validSet(s);
   if(e.unilateral!==undefined&&typeof e.unilateral!=='boolean')fail('Tipo de ejercicio no valido');
   if(p.type==='plan'&&!e.plan)fail('Falta el objetivo planificado');
   if(e.plan!==undefined){
    if(!e.plan||!Array.isArray(e.plan.sets)||(!e.plan.sets.length&&p.type==='plan')||e.plan.sets.length>30)fail('Objetivo no valido');
    for(const s of e.plan.sets)validSet(s,true);
    if(!field(e.plan.min,200)||!field(e.plan.max,200)||!field(e.plan.rir,10)||!field(e.plan.increment))fail('Objetivo no valido');
    if(e.plan.min!=null&&!integer(e.plan.min,0,200)||e.plan.max!=null&&!integer(e.plan.max,0,200)||e.plan.min>e.plan.max)fail('Rango de repeticiones no valido');
    if(e.plan.volumeEnabled!==undefined&&typeof e.plan.volumeEnabled!=='boolean')fail('Preferencia de volumen no valida');
   }
  }
 }
 if(JSON.stringify(p).length>120000)fail('El envio supera el limite de tamano');
 return true;
}
function activity(e){return !!(e.updated||String(e.notes||'').trim()||(e.sets||[]).some(s=>{
 const recorded=v=>v&&(v.reps!==null&&v.reps!==undefined||v.kg!==null&&v.kg!==undefined||v.rir!==null&&v.rir!==undefined);
 return recorded(s)||recorded(s.sides?.left)||recorded(s.sides?.right);
}));}
function blankSet(unilateral){return unilateral?{kg:null,reps:null,rir:null,sides:{left:{kg:null,reps:null,rir:null},right:{kg:null,reps:null,rir:null}}}:{kg:null,reps:null,rir:null}}
function makeExercise(e,prior,newIdentity=false){
 const plan=clone(e.plan);plan.reason='Planificacion recibida';
 return {id:prior?.id||('import-'+uniqueId()),exerciseId:newIdentity?uniqueId():e.exerciseId,name:e.name,videoUrl:e.videoUrl||'',unilateral:!!e.unilateral,plan,sets:plan.sets.map(()=>blankSet(!!e.unilateral)),notes:prior?.notes||'',updated:null};
}
function uniqueId(){return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function used(weeks,id){return weeks.some(w=>w.sourceShareId===id||(w.shareImportIds||[]).includes(id)||(w.days||[]).some(d=>(d.shareImportIds||[]).includes(id)))}
function mergeDay(before,d,id,stats){
 const previous=before?.exercises||[],seen=new Set(),out=[];
 for(const e of d.exercises){
  // Nunca fusionar dos movimientos con nombres distintos usando el mismo ID.
  // Podria ser un ejercicio reemplazado (p. ej., peso muerto rumano -> sumo).
  const sameName=x=>x.name.trim().toLocaleLowerCase('es')===e.name.trim().toLocaleLowerCase('es');
  const key=previous.find(x=>!seen.has(x.id)&&x.exerciseId===e.exerciseId&&sameName(x));
  if(key){seen.add(key.id);if(activity(key)){out.push(key);stats.preserved++;}else{out.push(makeExercise(e,key));stats.updated++;}}
  else{
   const conflict=previous.some(x=>x.exerciseId===e.exerciseId&&!sameName(x));
   out.push(makeExercise(e,null,conflict));stats.added++;if(conflict)stats.separated++;
  }
 }
 for(const x of previous)if(!seen.has(x.id)){out.push(x);stats.kept++;if(activity(x))stats.preserved++;}
 return {...(before||{}),number:d.number,name:d.name||before?.name||'Dia '+d.number,exercises:out,shareImportIds:[...new Set([...(before?.shareImportIds||[]),id])].slice(-200)};
}
function nextWeek(weeks){const taken=new Set(weeks.map(w=>w.number));for(let n=Math.max(1,...taken)+1;n<=500;n++)if(!taken.has(n))return n;fail('No quedan numeros de semana disponibles')}
function apply(weeks,p,mode='merge'){
 validate(p);if(!Array.isArray(weeks)||!weeks.length||weeks.length>500)fail('No se pudieron leer las semanas locales');
 if(!['merge','new'].includes(mode))fail('Modo de importacion invalido');
 if(used(weeks,p.id))fail('Este envio ya fue aplicado. No se duplicaron ejercicios');
 const all=clone(weeks),requested=Number(p.week),weekNumber=mode==='new'?nextWeek(all):requested;
 let target=all.find(w=>w.number===weekNumber);
 if(!target){if(all.length>=500)fail('Maximo de semanas alcanzado');target={number:weekNumber,kind:'normal',days:[]};all.push(target)}
 const stats={added:0,updated:0,preserved:0,kept:0,separated:0,days:[],week:weekNumber};
 for(const d of p.days){
  const idx=target.days.findIndex(x=>x.number===d.number),before=idx>=0?target.days[idx]:null;
  if(idx<0&&target.days.length>=31)fail('Maximo de dias alcanzado en la semana');
  const updated=mergeDay(before,d,p.id,stats);
  if(idx>=0)target.days[idx]=updated;else target.days.push(updated);
  stats.days.push({number:d.number,name:d.name,exists:!!before,performed:!!before?.exercises?.some(activity)});
 }
 // Un dia nunca reemplaza los demas dias. Una semana se fusiona sin borrar historial.
 target.days.sort((a,b)=>a.number-b.number);
 target.shareImportIds=[...new Set([...(target.shareImportIds||[]),p.id])].slice(-200);
 return {weeks:all,stats};
}
const api={validate,activity,used,apply};
root.ObsidianaSafeImport=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
