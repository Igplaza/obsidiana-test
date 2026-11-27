'use strict';
/* Obsidiana · intercambio manual por enlace. Sin servidor ni cuentas. */
const shareState={pending:null};
function shareEncode(v){const bytes=new TextEncoder().encode(JSON.stringify(v));let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function shareDecode(s){if(!/^[A-Za-z0-9_-]{1,160000}$/.test(s))throw Error('Enlace inválido o demasiado grande');const bin=atob(s.replace(/-/g,'+').replace(/_/g,'/'));const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
function shareValid(v){return ObsidianaSafeImport.validate(v)}
function shareStudent(){let n=(model.shareStudent||'').trim();if(!n){n=prompt('Tu nombre (para identificar los resultados):','')?.trim()||'';if(!n)return null;if(n.length>80){alert('Máximo 80 caracteres');return null}model.shareStudent=n;persist().catch(console.error)}return n}
function shareDays(scope,type){const w=week(),ds=scope==='day'?[day()]:w.days;return ds.map(d=>({name:d.name||'Día '+d.number,number:d.number,exercises:d.exercises.map(e=>{const p=planOf(e);return {exerciseId:e.exerciseId,name:e.name,videoUrl:e.videoUrl||'',unilateral:!!e.unilateral,plan:{sets:p.sets.map(s=>structuredClone(s)),min:p.min,max:p.max,rir:p.rir,increment:p.increment??null,volumeEnabled:p.volumeEnabled!==false},sets:type==='results'?e.sets.map(s=>structuredClone(s)):[],notes:type==='results'?(e.notes||''):'',updated:type==='results'?e.updated:null}})}))}
function showShareLink(payload){
 shareValid(payload);
 const native=!!window.Capacitor?.isNativePlatform?.();
 const link=native?'':location.origin+location.pathname+'#obs-share='+shareEncode(payload);
 const tooLong=link.length>12000;
 const linkMarkup=native?'':`<div class="share-box"><p>También podés enviar este enlace por WhatsApp (se abrirá en la versión web).</p><input class="share-input" id="outShareLink" readonly value="${escapeHtml(link)}"><button class="button small" id="copyShareLink">Copiar enlace</button></div>`;
 modal('Enviar · '+(payload.type==='plan'?'Planificación':'Resultados'),`<p>${native?'En Android, el enlace local no funciona en otro teléfono. Compartí el archivo de rutina o usá «Compartir con cuenta» si están vinculados.':'Compartí el archivo o el enlace. La otra persona podrá previsualizarlo antes de importar.'}</p>${linkMarkup}<div class="share-actions"><button class="button primary" id="downloadShareFile">${native?'Compartir archivo de rutina':'Descargar archivo de rutina'}</button></div>${tooLong?'<p class="share-warning">El enlace es largo. Es más confiable enviar el archivo.</p>':''}<p class="muted">El archivo contiene la planificación o resultados que seleccionaste. Compartilo solo con la persona correspondiente.</p>`);
 window._outShare={link,payload};
}
async function doShare(scope){if(!guardDirty())return;const student=shareStudent();if(!student)return;const selected=activeWorkspace();const isTrainer=!!selected;const type=isTrainer?'plan':'results';const studentName=isTrainer?selected:student;const obj={app:'obsidiana',v:2,type,scope,student:studentName,week:currentWeek,from:student,created:new Date().toISOString(),days:shareDays(scope,type),id:uid()};showShareLink(obj)}
// Espacios separados: los entrenamientos personales nunca se mezclan con los de un alumno.
function studentWorkspace(name){model.coachWorkspaces??={};return model.coachWorkspaces[name]??={weeks:[{number:1,kind:'normal',days:[{number:1,name:'Día 1',exercises:[]}]}],week:1,effortScale:'rir'};}
function activeWorkspace(){return model.coachWorkspaceActive||'';}
function rememberWorkspace(){
 const active=activeWorkspace();
 if(active){model.coachWorkspaces??={};model.coachWorkspaces[active]={weeks:model.weeks,week:currentWeek,effortScale:model.effortScale||'rir'};}
 else model.personalWorkspace={weeks:model.weeks,week:currentWeek,effortScale:model.effortScale||'rir'};
}
async function enterWorkspace(name){
 if(!guardDirty())return false;
 if(name && !coachData().some(s=>s.name===name)){alert('No se encontró el alumno');return false;}
 rememberWorkspace();
 if(name){const ws=studentWorkspace(name);model.weeks=ws.weeks;currentWeek=ws.week;model.effortScale=ws.effortScale||'rir';model.coachWorkspaceActive=name;}
 else{const ws=model.personalWorkspace||{weeks:model.weeks,week:currentWeek};model.weeks=ws.weeks;currentWeek=ws.week;model.effortScale=ws.effortScale||'rir';model.coachWorkspaceActive='';}
 if(!model.weeks.some(w=>w.number===currentWeek))currentWeek=model.weeks[0].number;
 currentDay=model.weeks.find(w=>w.number===currentWeek).days[0].number;
 model.coachActiveStudent=name;
 await persist();render();updateWorkspaceBar();return true;
}
function updateWorkspaceBar(){const bar=$('workspaceBar'),label=$('workspaceLabel'),back=$('workspaceBack');if(!bar)return;
 const name=activeWorkspace();bar.classList.toggle('coach-active',!!name);label.textContent=name?'Entrenamiento de '+name:'Mi entrenamiento personal';back.hidden=!name;
}
function resultsToWeek(p){
 return {number:0,kind:'normal',receivedOnly:true,sourceWeek:Number(p.week),sourceShareId:p.id,sourceShareIds:[p.id],sourceStudent:p.student,days:p.days.map((d,i)=>({
  number:d.number||i+1,name:d.name||'Día '+(d.number||i+1),exercises:d.exercises.map(e=>({
   id:uid(),exerciseId:e.exerciseId||uid(),name:e.name,videoUrl:e.videoUrl||'',unilateral:!!e.unilateral,
   plan:{sets:(e.plan?.sets||e.sets).map(x=>structuredClone(x)),min:e.plan?.min??8,max:e.plan?.max??12,rir:e.plan?.rir??1,increment:e.plan?.increment??null,volumeEnabled:e.plan?.volumeEnabled!==false,reason:'Resultados importados del alumno'},
   sets:e.sets.map(x=>structuredClone(x)),notes:e.notes||'',updated:e.updated||null
  }))
 }))};
}
async function openStudentResult(index,resultId){
 const st=coachData()[index];if(!st)return;
 const p=(st.received||[]).find(x=>x.id===resultId);if(!p)return;
 if(!await enterWorkspace(st.name))return;
 const snapshot=structuredClone(model),oldWeek=currentWeek,oldDay=currentDay;
 try{
  let target=model.weeks.find(w=>w.sourceShareId===p.id||(w.sourceShareIds||[]).includes(p.id));
  if(!target){
   const incoming=resultsToWeek(p);incoming.sourceStudent=st.name;
   if(!incoming.days.length)throw Error('El envío no contiene días');
   // Agrupar distintos dias de una misma semana original en una sola vista.
   // Si el dia ya existe, guardar la nueva revision en otra semana, sin pisar resultados anteriores.
   target=model.weeks.find(w=>w.receivedOnly===true&&w.sourceStudent===st.name&&w.sourceWeek===Number(p.week)&&incoming.days.every(d=>!w.days.some(old=>old.number===d.number))&&w.days.length+incoming.days.length<=31);
   if(target){
    target.days.push(...incoming.days);
    target.days.sort((a,b)=>a.number-b.number);
    target.sourceShareIds=[...new Set([...(target.sourceShareIds||[target.sourceShareId]),p.id])];
   }else{
    if(model.weeks.length===1&&model.weeks[0].days.every(d=>!d.exercises.length)&&!model.weeks[0].sourceShareId)model.weeks=[];
    if(model.weeks.length>=500)throw Error('No hay espacio para otra semana de resultados');
    incoming.number=Math.max(0,...model.weeks.map(w=>w.number))+1;
    model.weeks.push(incoming);target=incoming;
   }
  }
  currentWeek=target.number;currentDay=p.days[0]?.number||target.days[0].number;
  await persist();$('overlay').classList.remove('open');render();updateWorkspaceBar();
  window.scrollTo({top:0,behavior:'smooth'});
 }catch(error){model=snapshot;currentWeek=oldWeek;currentDay=oldDay;throw error}
}

function coachData(){if(typeof model==='undefined'||!model||!Array.isArray(model.weeks))throw Error('Obsidiana todavía está cargando los datos. Cerrá la ventana y reintentá.');if(!Array.isArray(model.coachStudents))model.coachStudents=[];return model.coachStudents}
function coachView(){
 const rows=coachData();
 const content=rows.map((s,i)=>{
  const n=(s.received||[]).length;
  const active=model.coachActiveStudent===s.name;
  return `<section class="student-tile ${active?'selected':''}">
    <div class="student-avatar">${escapeHtml(s.name.slice(0,1).toUpperCase())}</div>
    <div class="student-tile-main"><div class="student-tile-top"><b>${escapeHtml(s.name)}</b>${active?'<span class="student-chip">Activo</span>':''}</div><small>${n} ${n===1?'envío recibido':'envíos recibidos'}</small>
    <div class="obs-student-online" data-obs-student-online="${i}" role="status"><span class="obs-connection-status">Consultando vinculación…</span><div class="obs-connection-actions"><button type="button" class="button small" data-coach-invite="${i}">Invitación online</button></div></div>
    <div class="student-tile-actions"><button class="button small primary" data-coach-open="${i}">Ver resultados</button><button class="button small" data-coach-select="${i}">Abrir rutina</button><button class="button small" data-coach-edit="${i}">Editar</button><button class="button small danger" data-coach-delete="${i}">Eliminar</button></div></div>
  </section>`}).join('');
 modal('Mis alumnos',`<div class="portal-intro"><span class="portal-tag">ESPACIO ENTRENADOR</span><p>Administrá cada alumno por separado. Abrí sus resultados en la pantalla principal para revisar sus series y progresar su planificación.</p><div class="portal-actions"><button class="button small primary" id="addCoachStudent">+ Agregar alumno</button><button class="button small" id="resetCoachSelection">Mi entrenamiento</button><button class="button small" id="coachInviteOnline">Administrar vinculaciones</button></div></div><div class="student-grid">${content||'<div class="portal-empty">Todavía no tenés alumnos. Creá el primero para empezar.</div>'}</div>`);
 window.obsidianaLinking?.refreshStudentCards?.();
}
function coachResults(index){
 const s=coachData()[index];if(!s)return;
 const content=(s.received||[]).slice().reverse().map(p=>`<article class="result-card"><div class="result-card-head"><div><b>${p.scope==='day'?'Entrenamiento':'Semana'} ${escapeHtml(p.week)}</b><small>${escapeHtml(p.created?.slice(0,10)||'')}</small></div><button class="button small primary" data-open-result="${index}" data-result-id="${escapeHtml(p.id)}">Abrir rutina ↗</button></div><div class="result-days">${p.days.map(d=>`<section class="result-day"><strong>${escapeHtml(d.name)}</strong>${d.exercises.map(e=>`<div class="result-exercise"><b>${escapeHtml(e.name)}</b><small>${e.sets.map(x=>e.unilateral?(['left','right'].map(side=>{const v=x.sides?.[side];return (side==='left'?'Izq.':'Der.')+' '+(v?.kg??'—')+' kg × '+(v?.reps??'—')+' RIR '+(v?.rir??'—')}).join(' / ')):(x.kg===null||x.reps===null?'Pendiente':`${escapeHtml(x.kg)} kg × ${escapeHtml(x.reps)}${x.rir===null?'':' · RIR '+escapeHtml(x.rir)}`)).join(' · ')}</small>${e.notes?`<small>Nota: ${escapeHtml(e.notes)}</small>`:''}</div>`).join('')}</section>`).join('')}</div></article>`).join('');
 modal('Resultados · '+s.name,`<div class="portal-intro"><span class="portal-tag">SEGUIMIENTO DEL ALUMNO</span><p>Los envíos recibidos se guardan en esta ficha. Abrí uno para trabajar con sus ejercicios y progresar la semana.</p><button class="button small" id="coachBack">← Mis alumnos</button></div>${content||'<div class="portal-empty">Todavía no recibiste resultados de este alumno.</div>'}`);
}

function previewIncoming(p,context=null){
 shareValid(p);shareState.pending=p;shareState.context=context;
 const results=p.type==='results';
 const students=coachData();
 const indexByName=students.findIndex(x=>x.name.trim().toLocaleLowerCase()===p.student.trim().toLocaleLowerCase());
 const match=context?.linkId?students.findIndex(s=>s.onlineLinkId===context.linkId):indexByName;
 const linkedResults=results&&!!context?.linkId;
 const assignment=results?`<div class="share-box"><label for="incomingStudent"><b>Guardar resultados en:</b></label><select id="incomingStudent" class="share-student-select" ${linkedResults?'disabled':''}><option value="" ${match<0?'selected':''} disabled>Elegí un alumno existente</option>${students.map((s,i)=>`<option value="${i}" ${i===match?'selected':''}>${escapeHtml(s.name)}</option>`).join('')}${linkedResults?'':'<option value="new">+ Crear alumno nuevo…</option>'}</select><p class="muted">${linkedResults?'Identidad verificada por la cuenta vinculada. No se permite asignar el envío a otra ficha.':'Elegí la ficha correcta antes de confirmar. El nombre del envío no demuestra identidad.'}</p></div>`:'';
 const days=p.days.map(d=>`<section class="obs-receive-day"><strong>${escapeHtml(d.name||'Día '+d.number)} <small>· Día ${d.number}</small></strong><div>${d.exercises.length} ejercicios · ${d.exercises.reduce((a,e)=>a+(e.plan?.sets?.length||e.sets.length),0)} series</div><p>${d.exercises.map(e=>escapeHtml(e.name)).join(' · ')||'Sin ejercicios'}</p></section>`).join('');
 const existing=model.weeks.find(w=>w.number===Number(p.week));
 const hasExercises=existing?.days?.some(d=>d.exercises.length)>0;
 const modeOptions=results?'':`<div class="obs-import-choice"><label for="incomingMode"><b>¿Cómo querés aplicarlo?</b></label><select id="incomingMode"><option value="merge">Aplicar en semana ${Number(p.week)} sin borrar registros</option><option value="new">Crear una semana nueva y conservar la anterior</option></select><p class="muted">${hasExercises?'Esta semana ya tiene ejercicios. La importación segura conserva todos los datos realizados y los días no incluidos.':'Solo se incorporarán los días recibidos; los otros días quedan como están.'}</p><p class="obs-import-impact" id="incomingImpact" role="status"></p></div>`;
 modal('Revisar '+(results?'resultados recibidos':'planificación recibida'),`<div class="portal-intro"><span class="portal-tag">${results?'RESULTADOS RECIBIDOS':'PLANIFICACIÓN RECIBIDA'}</span><div class="incoming-title">${escapeHtml(p.student)}</div><div class="incoming-facts"><span>Semana ${escapeHtml(p.week)}</span><span>${p.scope==='day'?'Un día':'Semana completa'}</span><span>${p.days.length} día(s)</span></div></div>${assignment}<div class="obs-receive-days">${days}</div>${modeOptions}<div class="obs-receive-actions"><button class="button primary" id="acceptShare">${results?'Guardar resultados':'Aplicar planificación segura'}</button><button class="button small" id="discardShare">Cancelar</button></div>`);
 if(!results){const select=$('incomingMode');const refresh=()=>{const box=$('incomingImpact');try{const out=ObsidianaSafeImport.apply(model.weeks,p,select.value);const st=out.stats;box.textContent=`Semana ${st.week} · ${st.updated} objetivos actualizados · ${st.added} ejercicios nuevos · ${st.preserved} ejercicios con datos conservados · ${st.kept} ejercicios anteriores mantenidos.${st.separated?` ${st.separated} cambios de nombre tratados como ejercicios distintos.`:''} No se eliminarán registros.`;}catch(e){box.textContent='Revisar: '+e.message;}};select.onchange=refresh;refresh();}
 if(linkedResults&&match<0){const button=$('acceptShare');button.disabled=true;const warning=document.createElement('p');warning.className='obs-import-impact';warning.textContent='Este envío corresponde a una vinculación que no está asociada a una ficha local. Primero vinculá o recuperá la ficha desde Mis alumnos.';button.before(warning);}
}

async function acceptIncoming(){
 const p=shareState.pending;if(!p)return;shareValid(p);
 if(document.querySelector('[data-dirty="1"]')){alert('Tenés cambios de ejercicios sin guardar. Guardalos antes de importar una rutina para no perder el borrador.');return;}
 if(p.type==='results'){
  const selection=$('incomingStudent')?.value;
  if(selection===undefined||selection===''){alert('Primero elegí a qué alumno corresponden los resultados.');return}
  if(shareState.context?.linkId){const linked=coachData().findIndex(x=>x.onlineLinkId===shareState.context.linkId);if(linked<0||String(linked)!==String(selection))throw Error('El envío online no coincide con la ficha vinculada. Revisá Mis alumnos.');}
  let s,idx;
  if(selection==='new'){
   const n=prompt('Nombre de la nueva ficha:',p.student)?.trim();
   if(!n)return;
   if(n.length>80||coachData().some(x=>x.name.trim().toLocaleLowerCase()===n.toLocaleLowerCase())){alert('Nombre inválido o ya existente. Seleccioná esa ficha en la lista.');return}
   if(!confirm('¿Crear la ficha «'+n+'» e importar estos resultados allí?'))return;
   s={name:n,received:[]};coachData().push(s);idx=coachData().length-1;
  }else{
   idx=Number(selection);
   if(!Number.isInteger(idx)||idx<0||idx>=coachData().length)throw Error('Seleccioná un alumno válido');
   s=coachData()[idx];
   if(s.name.trim().toLocaleLowerCase()!==p.student.trim().toLocaleLowerCase() && !confirm('El enlace dice «'+p.student+'» pero vas a guardar los resultados en «'+s.name+'». ¿Confirmás?'))return;
  }
  if(coachData().some(x=>(x.received||[]).some(r=>r.id===p.id))){alert('Este envío ya fue importado en una ficha. No se importará dos veces.');return}
  s.received??=[];s.received.push(p);
  await persist();$('overlay').classList.remove('open');await openStudentResult(idx,p.id);
 }else{
  const mode=$('incomingMode')?.value||'merge';
  // Calcular en una copia: nunca alterar semanas existentes antes de validar.
  const output=ObsidianaSafeImport.apply(model.weeks,p,mode);
  const st=output.stats;
  if(!confirm(`Aplicar planificación en Semana ${st.week}?\n\n${st.updated} objetivos pendientes se actualizan.\n${st.added} ejercicios se agregan.\n${st.preserved} ejercicios con registros se conservan.\n${st.kept} ejercicios anteriores se mantienen.\n${st.separated} posibles reemplazos conservan historial separado.\n\nNo se borra ningún entrenamiento.`))return;
  const backup=structuredClone(model),oldWeek=currentWeek,oldDay=currentDay;
  model.weeks=output.weeks;currentWeek=st.week;currentDay=p.days[0].number;
  try{await persist()}catch(error){model=backup;currentWeek=oldWeek;currentDay=oldDay;throw error}
  $('overlay').classList.remove('open');render();alert(`Importación lista: Semana ${st.week}. Los registros anteriores siguen intactos.`);

 }
 shareState.pending=null;shareState.context=null;try{globalThis.history.replaceState(null,'',location.pathname+location.search)}catch(error){console.warn('No se pudo limpiar la URL de intercambio',error)}
}
$('shareToggle').onclick=()=>{const e=$('shareChoices');e.classList.toggle('hidden');$('shareToggle').setAttribute('aria-expanded',String(!e.classList.contains('hidden')))};
$('shareTraining').onclick=()=>{$('shareChoices').classList.add('hidden');doShare('day')};$('shareWeek').onclick=()=>{$('shareChoices').classList.add('hidden');doShare('week')};$('coachPanel').onclick=()=>coachView();
$('modalBody').addEventListener('click',async ev=>{const t=ev.target;try{if(t.id==='copyShareLink'){await navigator.clipboard.writeText(window._outShare.link);alert('Enlace copiado')}else if(t.id==='downloadShareFile'){
 const json=JSON.stringify(window._outShare.payload,null,2);
 if(window.Capacitor?.isNativePlatform?.()){
  if(typeof window.obsidianaNativeExchange!=='function')throw Error('No está disponible el envío nativo. Prepará y compilá de nuevo la APK.');
  await window.obsidianaNativeExchange(json);
 }else{
  const blob=new Blob([json],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Obsidiana-compartir.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
}else if(t.id==='openShareFile'){document.getElementById('shareFilePicker')?.click()}else if(t.id==='coachInviteOnline'){await window.obsidianaLinking.showLinks()}else if(t.dataset.coachInvite!==undefined){await window.obsidianaLinking.inviteForStudent(Number(t.dataset.coachInvite))}else if(t.dataset.coachCancelInvite!==undefined){await window.obsidianaLinking.cancelForStudent(Number(t.dataset.coachCancelInvite))}else if(t.dataset.coachManageLink!==undefined){await window.obsidianaLinking.showLinks()}else if(t.dataset.coachUnlink!==undefined){await window.obsidianaLinking.disconnectForStudent(Number(t.dataset.coachUnlink))}else if(t.id==='addCoachStudent'){const n=prompt('Nombre del alumno:')?.trim();if(!n)return;if(n.length>80||coachData().some(x=>x.name.toLowerCase()===n.toLowerCase())){alert('Nombre inválido o repetido');return}coachData().push({name:n,received:[]});await persist();coachView()}else if(t.id==='resetCoachSelection'){await enterWorkspace('');coachView()}else if(t.dataset.coachEdit!==undefined){
  const idx=Number(t.dataset.coachEdit),s=coachData()[idx];if(!s)return;
  const oldName=s.name;
  const n=prompt('Nuevo nombre del alumno:',oldName)?.trim();
  if(n===undefined||!n||n===oldName)return;
  if(n.length>80||coachData().some((x,i)=>i!==idx&&x.name.toLocaleLowerCase()===n.toLocaleLowerCase())){alert('Nombre inválido o repetido');return}
  if(!confirm('¿Cambiar «'+oldName+'» por «'+n+'»?\n\nLos enlaces anteriores seguirán usando el nombre viejo. Pedile al alumno que use el nuevo nombre para próximos envíos.'))return;
  s.name=n;
  if(model.coachActiveStudent===oldName)model.coachActiveStudent=n; if(model.coachWorkspaceActive===oldName)model.coachWorkspaceActive=n; if(model.coachWorkspaces?.[oldName]){model.coachWorkspaces[n]=model.coachWorkspaces[oldName];delete model.coachWorkspaces[oldName];} updateWorkspaceBar();
  await persist();coachView();
}else if(t.dataset.coachDelete!==undefined){
  const idx=Number(t.dataset.coachDelete),s=coachData()[idx];if(!s)return;
  const count=(s.received||[]).length;
  if(s.onlineLinkId){alert('Antes de eliminar «'+s.name+'», cancelá su invitación pendiente o desvinculá su cuenta online desde la ficha. Así no queda una cuenta vinculada sin alumno.');return;}
  if(!confirm('¿Eliminar la ficha de «'+s.name+'»?\n\nTambién se eliminarán '+count+' envío(s) de resultados guardados en esta ficha. Esta acción no se puede deshacer.'))return;
  const verify=prompt('Para confirmar, escribí ELIMINAR:');
  if(verify!=='ELIMINAR'){alert('Eliminación cancelada.');return}
  if(activeWorkspace()===s.name)await enterWorkspace('');
  coachData().splice(idx,1);
  if(model.coachActiveStudent===s.name)model.coachActiveStudent='';
  if(model.coachWorkspaces)delete model.coachWorkspaces[s.name];
  await persist();coachView();alert('La ficha local se eliminó. Si esta persona tenía una cuenta Google vinculada, entrá en «Vinculaciones online» para desvincularla también.');
}else if(t.dataset.coachSelect!==undefined){await enterWorkspace(coachData()[Number(t.dataset.coachSelect)].name);coachView()}else if(t.dataset.coachOpen!==undefined){coachResults(Number(t.dataset.coachOpen))}else if(t.dataset.openResult!==undefined){await openStudentResult(Number(t.dataset.openResult),t.dataset.resultId)}else if(t.id==='coachBack'){coachView()}else if(t.id==='acceptShare'){await acceptIncoming()}else if(t.id==='discardShare'){shareState.pending=null;$('overlay').classList.remove('open');globalThis.history.replaceState(null,'',location.pathname+location.search)}}catch(e){alert('No se pudo completar: '+e.message)}});
window.addEventListener('load',async()=>{
 if(!location.hash.startsWith('#obs-share='))return;
 try{
  if(!window.obsidianaReady || typeof window.obsidianaReady.then!=='function'){
   throw Error('Los módulos de Obsidiana no están actualizados. Actualizá la página sin caché.');
  }
  const ready=await window.obsidianaReady;
  if(!ready || typeof model==='undefined' || !model || !Array.isArray(model.weeks)){
   throw Error('No se pudo cargar el almacenamiento local. No se importaron los datos; revisá los permisos del navegador.');
  }
  const payload=shareDecode(location.hash.slice('#obs-share='.length));
  if(!Array.isArray(model.coachStudents))model.coachStudents=[];
  previewIncoming(payload);
 }catch(e){console.error('Obsidiana: error al abrir enlace',e);alert('No se pudo abrir el enlace: '+e.message)}
});

$('workspaceBack').addEventListener('click',()=>enterWorkspace(''));
window.addEventListener('load',()=>setTimeout(updateWorkspaceBar,200));
