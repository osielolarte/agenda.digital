'use strict';
let reportStudentId='',reportIncludeIncidents=false,reportIncludeNotes=false,reportIncludeObservations=true,reportIncludeTutorSignature=true;
const observationPhrases=[
 'Muestra avance constante en lectura y comprensión.',
 'Se sugiere reforzar el cumplimiento de tareas en casa.',
 'Requiere apoyo en cálculo mental y resolución de problemas.',
 'Mantiene excelente convivencia y participación en clase.',
 'Se recomienda practicar escritura y ortografía diariamente.',
];
function reportAttendance(student,period){
 const dates=new Set(state.attendance.filter(a=>a.group===state.active&&a.student===student&&(!period||(a.date>=period.start&&a.date<=period.end))).map(a=>a.date));
 for(const d of state.suspendedDays||[])if(d.group===state.active&&d.active!==false&&(!period||(d.date>=period.start&&d.date<=period.end)))dates.add(d.date);
 if(period&&typeof calendarSuspendedDatesInRange==='function'&&typeof suspendedDay==='function'){
  const g=typeof group==='function'?group():null;
  for(const item of calendarSuspendedDatesInRange(period.start,period.end,g))if(suspendedDay(item.date))dates.add(item.date);
 }
 const counts=attendanceTotals({id:student},[...dates].map(value=>({value})));
 return [dates.size,counts.A,counts.F,counts.R,counts.J,counts.S,counts.percent];
}
function reportTaskCounts(student,period,homework){
 const tasks=state.tasks.filter(t=>t.group===state.active&&(homework?t.kind==='Tarea':t.kind!=='Tarea')&&(!period||t.periodId===period.id));
 const count=code=>tasks.filter(t=>t.deliveries?.[student]===code).length,E=count('E'),I=count('I'),N=count('N');
 return [tasks.length,E,I,N,tasks.length-E-I-N,tasks.length?Math.round(E/tasks.length*100)+'%':'—'];
}
function reportTable(headers,rows,footer=''){
 return `<div class="general-report-table-wrap"><table class="general-report-table"><colgroup><col style="width:18%">${headers.slice(1).map(()=>`<col style="width:${82/(headers.length-1)}%">`).join('')}</colgroup><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>${footer}</table></div>`;
}
function studentIncidentsSection(student,section){
 const list=(state.records||[]).filter(r=>r.group===state.active&&r.type==='Incidencias'&&r.student===student.id).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.folio||0)-(b.folio||0));
 if(!list.length)return section('Incidencias','<p class="general-report-note">Sin incidencias registradas para este alumno.</p>');
 const rows=list.map(r=>[String(r.folio||'—').padStart(4,'0'),esc(r.date||'—'),esc(r.status||'Abierta'),`<span class="general-report-wrap-cell">${esc(r.body||'—')}</span>`]);
 return section('Incidencias',reportTable(['Folio','Fecha','Estado','Descripción'],rows));
}
function studentNotesSection(student,section){
 const text=String(student.notes||'').trim();
 return section('Notas del alumno',text?`<p class="general-report-notes">${esc(text)}</p>`:'<p class="general-report-note">Sin notas registradas para este alumno.</p>');
}
function getPeriodFieldObservation(obs,periodId,areaId){
 const entry=obs?.[periodId];
 if(!entry||typeof entry!=='object'||Array.isArray(entry))return '';
 return String(entry[areaId]||'').trim();
}
function getPeriodGeneralObservation(obs,periodId){
 const entry=obs?.[periodId];
 if(typeof entry==='string')return entry.trim();
 if(entry&&typeof entry==='object'&&!Array.isArray(entry))return String(entry._general||'').trim();
 return '';
}
function hasStructuredPeriodObservations(obs,config){
 if(!obs||typeof obs!=='object'||Array.isArray(obs))return false;
 return (config.periods||[]).some(p=>{
  const entry=obs[p.id];
  return Boolean(entry&&typeof entry==='object'&&!Array.isArray(entry)&&(config.areas||[]).some(a=>String(entry[a.id]||'').trim()));
 });
}
function studentPeriodObservationsSection(student,config,section){
 const obs=student?.periodObservations;
 if(!obs||typeof obs!=='object'||Array.isArray(obs))return '';
 const periods=config.periods||[],areas=config.areas||[];
 if(hasStructuredPeriodObservations(obs,config)){
  const activePeriods=periods.filter(p=>areas.some(a=>getPeriodFieldObservation(obs,p.id,a.id)));
  const activeAreas=areas.filter(a=>activePeriods.some(p=>getPeriodFieldObservation(obs,p.id,a.id)));
  const headers=['Campo formativo',...activePeriods.map(p=>p.name)];
  const rows=activeAreas.map(a=>[a.name,...activePeriods.map(p=>{
   const text=getPeriodFieldObservation(obs,p.id,a.id);
   return `<span class="general-report-wrap-cell">${text?esc(text):'—'}</span>`;
  })]);
  const tableHtml=`<div class="general-report-table-wrap"><table class="general-report-table boleta-observations-table"><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const generals=periods.map(p=>[p.name,getPeriodGeneralObservation(obs,p.id)]).filter(([,text])=>text);
  const generalsHtml=generals.map(([periodName,text])=>`<div class="report-period-observation"><strong>${esc(periodName)}:</strong> <span class="general-report-notes">${esc(text)}</span></div>`).join('');
  if(!rows.length&&!generals.length)return '';
  return section('Observaciones y recomendaciones por periodo',(rows.length?tableHtml:'')+generalsHtml);
 }
 const rows=periods.map(p=>[p.name,getPeriodGeneralObservation(obs,p.id)]).filter(([,text])=>text);
 if(!rows.length)return '';
 return section('Observaciones y recomendaciones por periodo',rows.map(([periodName,text])=>`<div class="report-period-observation"><strong>${esc(periodName)}:</strong> <span class="general-report-notes">${esc(text)}</span></div>`).join(''));
}
function generalStudentReport(student,options={includeIncidents:reportIncludeIncidents,includeNotes:reportIncludeNotes,includeObservations:reportIncludeObservations,includeTutorSignature:reportIncludeTutorSignature}){
 const g=group(),config=assessment(),number=value=>value===undefined||value===null?'—':String(Math.round(Number(value))),average=value=>value===undefined||value===null?'—':Number(value).toFixed(1),periods=config.periods;
 const summary=periods.map(p=>[p.name,...config.areas.map(a=>{const result=weightedArea(student.id,p.id,a.id);return number(result?.value)+(result&&!result.complete?'*':'')}),average(periodAverage(student.id,p.id))]);
 const section=(title,html)=>`<section class="general-report-section"><h2>${esc(title)}</h2>${html}</section>`;
 const stats=(title,headers,fn)=>section(title,reportTable(['Periodo',...headers],[...periods.map(p=>[p.name,...fn(p)]),['Ciclo completo',...fn(null)]]));
 const observations=options?.includeObservations!==false?studentPeriodObservationsSection(student,config,section):'';
 const extras=(options?.includeIncidents?studentIncidentsSection(student,section):'')+(options?.includeNotes?studentNotesSection(student,section):'');
 const tutorSigner=options?.includeTutorSignature?`<div><div class="signature-line"></div><strong>${esc(student.guardian||'Nombre de madre, padre o tutor: ____________________')}</strong><p>Madre, padre o tutor · Firma de enterado</p></div>`:'';
 return `<article class="general-student-report"><header class="general-report-heading"><div><span class="report-eyebrow">SEGUIMIENTO ESCOLAR</span><h1>Informe general del alumno</h1></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.level||'Primaria')} · ${esc(g.name)} · ${esc(g.shift||'')}</p><p>Ciclo ${esc(g.year)} · CCT: ${esc(g.cct||'—')}</p><p>Docente: ${esc(g.teacher||'—')}</p></div></header><section class="general-report-identity"><h2>${esc(student.name)}</h2><dl>${[['Número de lista',student.listNumber],['CURP',student.curp],['Sexo',student.sex],['Nacimiento',student.birthDate?dateObject(student.birthDate).toLocaleDateString('es-MX'):''],['Tutor',student.guardian],['Teléfono',student.phone]].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl></section>${section('Calificaciones',reportTable(['Periodo',...config.areas.map(a=>a.name),'Promedio'],summary,`<tfoot><tr><th colspan="${config.areas.length+1}">Promedio general</th><td>${average(generalAverage(student.id))}</td></tr></tfoot>`)+ '<p class="general-report-note">* Promedio provisional. Los criterios pendientes no cuentan como cero.</p>')}${stats('Asistencia',['Días con registro','Asistencias','Faltas','Retardos','Justificadas','Suspensión','% asistencia'],p=>reportAttendance(student.id,p))}${stats('Tareas',['Tareas','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,true))}${stats('Actividades en clase y evidencias',['Actividades','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,false))}${observations}${extras}<div class="attendance-signatures${options?.includeTutorSignature?' attendance-signatures-3':''}"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div>${tutorSigner}</div></article>`;
}
function generalReportView(){
 const student=students(true).find(s=>s.id===reportStudentId);
 if(!student)return pageHeading('Informe general del alumno','Selecciona un alumno de este grupo.')+'<button data-page="Alumnos">Volver a Alumnos</button>';
 return `<div class="toolbar"><button data-page="Alumnos">Volver a Alumnos</button><button data-edit-period-observations="${esc(student.id)}">Observaciones del periodo</button><label class="check-label report-option"><input type="checkbox" id="report-include-observations" ${reportIncludeObservations?'checked':''}>Incluir observaciones</label><label class="check-label report-option"><input type="checkbox" id="report-include-tutor-signature" ${reportIncludeTutorSignature?'checked':''}>Firma del tutor</label><label class="check-label report-option"><input type="checkbox" id="report-include-incidents" ${reportIncludeIncidents?'checked':''}>Incluir incidencias</label><label class="check-label report-option"><input type="checkbox" id="report-include-notes" ${reportIncludeNotes?'checked':''}>Incluir notas del alumno</label><button class="primary" data-general-report-print>Imprimir o guardar PDF</button></div>${generalStudentReport(student)}`;
}
function editPeriodObservationsModal(studentId){
 const student=state.students.find(s=>s.id===studentId);
 if(!student)return;
 const config=assessment(),periods=config.periods||[],areas=config.areas||[];
 if(!periods.length){toast('Configura al menos un periodo en Evaluaciones.');return;}
 const obs=student.periodObservations||{};
 const g=typeof group==='function'?group():null;
 const nowIso=typeof today==='function'?today():'';
 let activePeriodId=periods.find(p=>p.start&&p.end&&nowIso>=p.start&&nowIso<=p.end)?.id||periods[0].id;
 let activeAreaId=areas[0]?.id||'';
 let activeGrade=typeof nemResolveStudentGrade==='function'?nemResolveStudentGrade(student,g):1;
 let activeSource='contents';
 let activeLevel='logrado';
 let manualLevel=false;
 let activeQuery='';
 let currentItems=[];

 const periodTabsHtml=`<div class="nem-obs-tabs" role="tablist" aria-label="Periodos">${periods.map(p=>`<button type="button" role="tab" class="nem-obs-tab" data-obs-period-tab="${esc(p.id)}" aria-selected="${p.id===activePeriodId}">${esc(p.name)}</button>`).join('')}</div>`;
 const areaTabsHtml=`<div class="nem-obs-tabs nem-obs-areas" role="tablist" aria-label="Campos formativos">${areas.map(a=>`<button type="button" role="tab" class="nem-obs-tab" data-obs-area-tab="${esc(a.id)}" aria-selected="${a.id===activeAreaId}"><span>${esc(a.name)}</span><span class="badge" data-obs-area-score="${esc(a.id)}">—</span><span class="nem-dot" data-obs-area-dot="${esc(a.id)}" hidden>●</span></button>`).join('')}</div>`;

 const panesHtml=periods.map(p=>{
  const areaPanes=areas.map(a=>{
   const val=getPeriodFieldObservation(obs,p.id,a.id);
   const visible=p.id===activePeriodId&&a.id===activeAreaId;
   return `<div class="nem-obs-pane" data-obs-period="${esc(p.id)}" data-obs-area="${esc(a.id)}" ${visible?'':'hidden'}><div class="nem-obs-editor-head"><strong>${esc(a.name)} · ${esc(p.name)}</strong><small data-obs-count="${esc(p.id)}__${esc(a.id)}">${val.length}/600</small></div><textarea name="obs-${esc(p.id)}__${esc(a.id)}" maxlength="600" placeholder="Escribe o inserta una observación del banco NEM para este campo formativo...">${esc(val)}</textarea><div class="nem-obs-editor-actions"><button type="button" class="text-button" data-obs-clear>Limpiar este campo</button></div></div>`;
  }).join('');
  const legacyText=getPeriodGeneralObservation(obs,p.id);
  const legacyPane=legacyText?`<div class="nem-obs-legacy" data-obs-legacy-period="${esc(p.id)}" ${p.id===activePeriodId?'':'hidden'}><label>Observación general anterior (${esc(p.name)})<textarea name="obs-${esc(p.id)}" maxlength="1000">${esc(legacyText)}</textarea></label></div>`:'';
  return areaPanes+legacyPane;
 }).join('');

 const phrasesHtml=`<div id="nem-phrases-box" class="observation-phrases" role="group" aria-label="Frases frecuentes" hidden><small>Frases rápidas (clic para insertar):</small><div class="actions">${observationPhrases.map((phrase,i)=>`<button type="button" class="text-button observation-phrase-chip" data-insert-phrase="${i}">${esc(phrase)}</button>`).join('')}</div></div>`;

 const bankPanelHtml=`<section id="nem-bank-panel" class="nem-obs-bank" aria-label="Banco de observaciones NEM">
  <div class="nem-bank-head">
   <div><strong>Banco de observaciones NEM</strong><small id="nem-level-hint">Sugerencia automática según evaluación</small></div>
   <label class="nem-grade-select">Grado <select id="nem-bank-grade" aria-label="Grado del banco NEM">${[1,2,3,4,5,6].map(n=>`<option value="${n}" ${n===activeGrade?'selected':''}>${n}.º</option>`).join('')}</select></label>
  </div>
  <div class="nem-bank-controls">
   <div class="nem-obs-tabs" role="tablist" aria-label="Fuente de observaciones">
    <button type="button" role="tab" data-nem-source="contents" aria-selected="true">Contenidos y proyectos</button>
    <button type="button" role="tab" data-nem-source="skills" aria-selected="false">Habilidades</button>
    <button type="button" role="tab" data-nem-source="phrases" aria-selected="false">Frases rápidas</button>
   </div>
   <div id="nem-filter-row" class="nem-bank-filter-row">
    <div class="nem-level-pills" role="group" aria-label="Nivel de desempeño">
     <button type="button" data-nem-level="logrado" aria-pressed="true">Logrado</button>
     <button type="button" data-nem-level="en-proceso" aria-pressed="false">En proceso</button>
     <button type="button" data-nem-level="necesita-ayuda" aria-pressed="false">Necesita ayuda</button>
    </div>
    <input type="search" id="nem-bank-search" placeholder="Buscar proyecto, contenido o tema..." aria-label="Buscar observaciones NEM">
    <label class="check-label nem-suggestion-opt"><input type="checkbox" id="nem-include-suggestion" checked>Incluir sugerencia</label>
   </div>
  </div>
  ${phrasesHtml}
  <div id="nem-bank-results" class="nem-bank-results"><p class="muted">Cargando banco de ${activeGrade}.º grado...</p></div>
 </section>`;

 const fieldsHtml=`<p class="nem-obs-student">${esc(student.name)}</p>${periodTabsHtml}${areaTabsHtml}<div class="nem-obs-panes">${panesHtml}</div>${bankPanelHtml}`;

 modal('Observaciones por periodo y campo formativo',fieldsHtml,async f=>{
  const next={};
  for(const p of periods){
   const areaMap={};
   for(const a of areas){
    const text=String(f[`obs-${p.id}__${a.id}`]||'').trim().slice(0,600);
    if(text)areaMap[a.id]=text;
   }
   const general=String(f[`obs-${p.id}`]||'').trim().slice(0,1000);
   if(Object.keys(areaMap).length){
    next[p.id]=general?{...areaMap,_general:general}:areaMap;
   }else if(general){
    next[p.id]=general;
   }
  }
  return change(s=>{
   const target=s.students.find(a=>a.id===studentId);
   if(!target)return;
   if(Object.keys(next).length)target.periodObservations=next;
   else delete target.periodObservations;
  });
 },'Observaciones guardadas');

 const dialog=typeof $==='function'?$('#dialog'):null;
 dialog?.classList?.add?.('group-dialog','nem-obs-dialog');
 const form=typeof $==='function'?$('#form'):null;
 if(!form||typeof form.querySelector!=='function')return;

 const getActiveTextarea=()=>form.querySelector(`textarea[name="obs-${activePeriodId}__${activeAreaId}"]`)||form.querySelector(`textarea[name="obs-${activePeriodId}"]`);

 function syncSuggestedLevel(){
  const score=typeof weightedArea==='function'?weightedArea(studentId,activePeriodId,activeAreaId)?.value:null;
  const scale=typeof evaluationScale==='function'?evaluationScale(activePeriodId,activeAreaId):(g||{min:5,max:10,pass:6});
  const suggested=typeof nemSuggestedLevel==='function'?nemSuggestedLevel(score,scale):'logrado';
  const labels={logrado:'Logrado','en-proceso':'En proceso','necesita-ayuda':'Necesita ayuda'};
  const hintEl=form.querySelector('#nem-level-hint');
  if(hintEl){
   hintEl.textContent=score!==null&&score!==undefined
    ?`Calificación en el periodo: ${Number(score).toFixed(1)} · Sugerido: ${labels[suggested]}`
    :'Sin calificación en el periodo · Nivel predeterminado: Logrado';
  }
  if(!manualLevel)activeLevel=suggested;
  for(const btn of form.querySelectorAll('[data-nem-level]')){
   btn.setAttribute('aria-pressed',String(btn.dataset.nemLevel===activeLevel));
  }
 }

 function refreshTabsAndPanes(){
  for(const btn of form.querySelectorAll('[data-obs-period-tab]')){
   btn.setAttribute('aria-selected',String(btn.dataset.obsPeriodTab===activePeriodId));
  }
  for(const btn of form.querySelectorAll('[data-obs-area-tab]')){
   const areaId=btn.dataset.obsAreaTab;
   btn.setAttribute('aria-selected',String(areaId===activeAreaId));
   const score=typeof weightedArea==='function'?weightedArea(studentId,activePeriodId,areaId)?.value:null;
   const scoreEl=btn.querySelector('[data-obs-area-score]');
   if(scoreEl)scoreEl.textContent=score!==null&&score!==undefined?String(Math.round(Number(score))):'—';
   const ta=form.querySelector(`textarea[name="obs-${activePeriodId}__${areaId}"]`);
   const dot=btn.querySelector('[data-obs-area-dot]');
   if(dot)dot.hidden=!String(ta?.value||'').trim();
  }
  for(const pane of form.querySelectorAll('.nem-obs-pane')){
   pane.hidden=!(pane.dataset.obsPeriod===activePeriodId&&pane.dataset.obsArea===activeAreaId);
  }
  for(const leg of form.querySelectorAll('.nem-obs-legacy')){
   leg.hidden=leg.dataset.obsLegacyPeriod!==activePeriodId;
  }
  const activeTa=getActiveTextarea();
  if(activeTa){
   const countEl=form.querySelector(`[data-obs-count="${activePeriodId}__${activeAreaId}"]`);
   if(countEl)countEl.textContent=`${activeTa.value.length}/600`;
  }
  syncSuggestedLevel();
 }

 async function refreshBank(){
  const resultsEl=form.querySelector('#nem-bank-results');
  const phrasesBox=form.querySelector('#nem-phrases-box');
  const filterRow=form.querySelector('#nem-filter-row');
  for(const btn of form.querySelectorAll('[data-nem-source]')){
   btn.setAttribute('aria-selected',String(btn.dataset.nemSource===activeSource));
  }
  if(activeSource==='phrases'){
   if(phrasesBox)phrasesBox.hidden=false;
   if(filterRow)filterRow.hidden=true;
   if(resultsEl)resultsEl.hidden=true;
   return;
  }
  if(phrasesBox)phrasesBox.hidden=true;
  if(filterRow)filterRow.hidden=false;
  if(resultsEl)resultsEl.hidden=false;
  if(!resultsEl||typeof loadNemObservationBank!=='function')return;
  try{
   const bank=await loadNemObservationBank(activeGrade);
   const areaObj=areas.find(a=>a.id===activeAreaId);
   const fieldName=areaObj?.name||'';
   let items=searchNemObservations(bank,{field:fieldName,source:activeSource,query:activeQuery,level:activeLevel});
   if(!items.length&&fieldName){
    items=searchNemObservations(bank,{field:'',source:activeSource,query:activeQuery,level:activeLevel});
   }
   currentItems=items.slice(0,40);
   if(!currentItems.length){
    resultsEl.innerHTML='<p class="muted">Sin observaciones que coincidan con la búsqueda.</p>';
    return;
   }
   resultsEl.innerHTML=currentItems.map((item,idx)=>{
    const meta=item.kind==='skill'
     ?`<span class="badge">${esc(item.categoryLabel)}</span>`
     :(item.projects.length?`<small class="nem-project-tags">${esc(item.projects.slice(0,2).join(' · '))}</small>`:'');
    return `<article class="nem-bank-item">
     <div class="nem-bank-item-body">
      <div class="nem-bank-item-head"><strong>${esc(item.title)}</strong>${meta}</div>
      <p>${esc(item.observation)}</p>
      ${item.suggestion?`<small class="nem-bank-suggestion">Sugerencia: ${esc(item.suggestion)}</small>`:''}
     </div>
     <button type="button" class="primary" data-nem-insert="${idx}">+ Insertar</button>
    </article>`;
   }).join('');
  }catch{
   resultsEl.innerHTML='<p class="muted">No se pudo cargar el banco de este grado. Verifica tu conexión la primera vez para guardarlo sin conexión.</p>';
  }
 }

 function insertIntoActive(text){
  const ta=getActiveTextarea();
  if(!ta||!text)return;
  const max=Number(ta.maxLength)||600;
  const current=ta.value.trim();
  const combined=current?`${current} ${text}`:text;
  if(combined.length>max){
   ta.value=combined.slice(0,max);
   toast(`Texto ajustado al límite de ${max} caracteres.`);
  }else{
   ta.value=combined;
  }
  refreshTabsAndPanes();
  ta.focus();
 }

 form.oninput=e=>{
  if(e.target.id==='nem-bank-search'){
   activeQuery=e.target.value;
   refreshBank();
  }else if(e.target.name?.startsWith('obs-')){
   refreshTabsAndPanes();
  }
 };

 form.onchange=e=>{
  if(e.target.id==='nem-bank-grade'){
   activeGrade=Number(e.target.value)||1;
   refreshBank();
  }
 };

 form.onclick=e=>{
  const periodBtn=e.target.closest?.('[data-obs-period-tab]');
  if(periodBtn){
   activePeriodId=periodBtn.dataset.obsPeriodTab;
   manualLevel=false;
   refreshTabsAndPanes();
   refreshBank();
   return;
  }
  const areaBtn=e.target.closest?.('[data-obs-area-tab]');
  if(areaBtn){
   activeAreaId=areaBtn.dataset.obsAreaTab;
   manualLevel=false;
   refreshTabsAndPanes();
   refreshBank();
   return;
  }
  const srcBtn=e.target.closest?.('[data-nem-source]');
  if(srcBtn){
   activeSource=srcBtn.dataset.nemSource;
   refreshBank();
   return;
  }
  const lvBtn=e.target.closest?.('[data-nem-level]');
  if(lvBtn){
   activeLevel=lvBtn.dataset.nemLevel;
   manualLevel=true;
   syncSuggestedLevel();
   refreshBank();
   return;
  }
  if(e.target.closest?.('[data-obs-clear]')){
   const ta=getActiveTextarea();
   if(ta){ta.value='';refreshTabsAndPanes();ta.focus();}
   return;
  }
  const insertBtn=e.target.closest?.('[data-nem-insert]');
  if(insertBtn){
   const item=currentItems[Number(insertBtn.dataset.nemInsert)];
   if(!item)return;
   const includeSuggestion=form.querySelector('#nem-include-suggestion')?.checked!==false;
   const text=typeof formatNemInsertion==='function'
    ?formatNemInsertion({observation:item.observation,suggestion:item.suggestion,includeSuggestion})
    :item.observation;
   insertIntoActive(text);
   return;
  }
  const chip=e.target.closest?.('[data-insert-phrase]');
  if(chip){
   const phrase=observationPhrases[Number(chip.dataset.insertPhrase)]||'';
   insertIntoActive(phrase);
  }
 };

 refreshTabsAndPanes();
 refreshBank();
}
function buildGroupStudentReportsHtml({includeIncidents=false,includeNotes=false,includeInactive=false,includeObservations=true,includeTutorSignature=true}={}){
 return students(includeInactive).map(student=>`<div class="general-report-page">${generalStudentReport(student,{includeIncidents,includeNotes,includeObservations,includeTutorSignature})}</div>`).join('');
}
function openGroupReportsModal(){
 const activeCount=students().length,totalCount=students(true).length;
 if(!totalCount){toast('Agrega alumnos primero para imprimir sus informes.');return;}
 modal('Imprimir informes del grupo',`<p>Se generará un único PDF en formato Carta (una hoja por alumno). Elige qué secciones adicionales deseas incluir:</p><label class="check-label"><input type="checkbox" name="includeObservations" checked>Incluir observaciones por periodo</label><label class="check-label"><input type="checkbox" name="includeTutorSignature" checked>Incluir firma de enterado del tutor</label><label class="check-label"><input type="checkbox" name="includeIncidents">Incluir incidencias</label><label class="check-label"><input type="checkbox" name="includeNotes">Incluir notas del alumno</label><label class="check-label"><input type="checkbox" name="includeInactive">Incluir alumnos dados de baja (${totalCount-activeCount})</label><p class="attendance-help" id="group-reports-count">Se imprimirán ${activeCount} informe(s).</p>`,async f=>{
  const includeInactive=f.includeInactive==='on';
  if(!students(includeInactive).length)throw Error('No hay alumnos para imprimir.');
  $('#dialog').close();
  await printGroupStudentReports({includeIncidents:f.includeIncidents==='on',includeNotes:f.includeNotes==='on',includeObservations:f.includeObservations==='on',includeTutorSignature:f.includeTutorSignature==='on',includeInactive});
  return false;
 });
 $('#form').onchange=()=>{const includeInactive=$('#form').elements.includeInactive.checked;$('#group-reports-count').textContent=`Se imprimirán ${students(includeInactive).length} informe(s).`;};
 const submitButton=$('#form button[type=submit]');if(submitButton)submitButton.textContent='Imprimir o guardar PDF';
}
async function printGeneralStudentReport(){
 flushTaskInputs();await saveQueue;const student=students(true).find(s=>s.id===reportStudentId);if(!student)return;
 $('#attendance-print')?.remove();const print=document.createElement('section');print.id='attendance-print';print.className='general-report-print';print.innerHTML='<style media="print">@page{size:letter portrait;margin:10mm}</style>'+generalStudentReport(student);document.body.appendChild(print);await fitGeneralReportToPage(print);document.body.classList.add('attendance-printing');window.print();
}
async function printGroupStudentReports(options){
 flushTaskInputs();await saveQueue;const html=buildGroupStudentReportsHtml(options);if(!html)return;
 $('#attendance-print')?.remove();const print=document.createElement('section');print.id='attendance-print';print.className='general-report-print general-report-batch';print.innerHTML='<style media="print">@page{size:letter portrait;margin:10mm}</style>'+html;document.body.appendChild(print);await fitGeneralReportsToPages(print);document.body.classList.add('attendance-printing');window.print();
}
function buildCitationSlipHtml(g,student,details,copyLabel){
 const dateText=details.date?dateObject(details.date).toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'____________________';
 return `<section class="citation-slip"><header class="citation-slip-head"><div><span class="print-kicker">${esc(copyLabel)}</span><h2>Citatorio escolar</h2><p>${esc(g.school||'Escuela: ____________________')} · CCT ${esc(g.cct||'—')}</p></div><div class="citation-slip-group"><strong>${esc(g.name||'')}</strong><p>Ciclo ${esc(g.year||'')}</p></div></header><div class="citation-meta"><span><strong>Alumno(a):</strong> ${esc(student?.name||'____________________')}</span><span><strong>Madre, padre o tutor:</strong> ${esc(student?.guardian||'____________________')}</span><span><strong>Cita:</strong> ${esc(dateText)} · ${esc(details.time||'—')} h</span><span><strong>Lugar:</strong> ${esc(details.place||'Salón de clases')}</span></div><div class="citation-body"><strong>Asunto / motivo de la cita:</strong><p>${esc(details.reason||'Atender asuntos relacionados con el aprovechamiento y seguimiento escolar del alumno(a).')}</p></div><div class="citation-signers"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Docente del grupo')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(student?.guardian||'Madre, padre o tutor')}</strong><p>Firma de enterado</p></div></div></section>`;
}
function buildCitationPrintHtml({studentId,date,time,place,reason,twoCopies=true}={}){
 const g=group()||{};
 const student=students(true).find(s=>s.id===studentId)||students(true)[0];
 const details={date,time,place,reason};
 const original=buildCitationSlipHtml(g,student,details,'ORIGINAL · PARA MADRE, PADRE O TUTOR');
 if(!twoCopies)return `<article class="activity-print-page"><div class="activity-page-content citation-sheet">${original}</div></article>`;
 const receipt=buildCitationSlipHtml(g,student,details,'ACUSE DE RECIBIDO · PARA EL DOCENTE');
 return `<article class="activity-print-page"><div class="activity-page-content citation-sheet">${original}<div class="citation-cut-line"><span>✂ Cortar por la línea punteada</span></div>${receipt}</div></article>`;
}
async function printCitation(details){
 if(typeof flushTaskInputs==='function')flushTaskInputs();
 if(typeof saveQueue!=='undefined')await saveQueue;
 $('#attendance-print')?.remove();
 const print=document.createElement('section');
 print.id='attendance-print';
 print.className='activity-report-print student-report-print citation-print';
 print.innerHTML='<style media="print">@page{size:letter portrait;margin:10mm}</style>'+buildCitationPrintHtml(details);
 document.body.appendChild(print);
 await fitStudentReportPage(print,print.querySelector('.activity-page-content'));
 print.dataset.printReady='true';
 document.body.classList.add('attendance-printing');
 window.print();
}
function openCitationModal({studentId='',reason=''}={}){
 const list=students(true);
 if(!list.length){toast('Agrega alumnos primero para generar un citatorio.');return;}
 const selectedId=list.some(s=>s.id===studentId)?studentId:list[0].id;
 const fieldsHtml=selectField('Alumno(a)','studentId',list.map(s=>[s.id,`${s.listNumber||'—'}. ${s.name}`]),selectedId)+field('Fecha de la cita','date','date',today(),'required')+field('Hora','time','time','08:00','required')+field('Lugar','place','text','Salón de clases','required maxlength="120"')+area('Motivo / asunto','reason',reason,true)+'<label class="check-label"><input type="checkbox" name="twoCopies" checked>Imprimir 2 tantos en la misma hoja (original y acuse recortable)</label>';
 modal('Generar citatorio',fieldsHtml,async f=>{
  if(!f.reason.trim())throw Error('Escribe el motivo del citatorio');
  $('#dialog').close();
  await printCitation({studentId:f.studentId,date:f.date,time:f.time,place:f.place.trim(),reason:f.reason.trim(),twoCopies:f.twoCopies==='on'});
  return false;
 });
 const submitButton=$('#form button[type=submit]');
 if(submitButton)submitButton.textContent='Imprimir o guardar PDF';
}
document.addEventListener('change',event=>{
 if(event.target.id==='report-include-incidents'){reportIncludeIncidents=event.target.checked;render();}
 else if(event.target.id==='report-include-notes'){reportIncludeNotes=event.target.checked;render();}
 else if(event.target.id==='report-include-observations'){reportIncludeObservations=event.target.checked;render();}
 else if(event.target.id==='report-include-tutor-signature'){reportIncludeTutorSignature=event.target.checked;render();}
});
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.studentReport){flushTaskInputs();await saveQueue;normalizeTasks(state);reportStudentId=button.dataset.studentReport;reportIncludeIncidents=false;reportIncludeNotes=false;reportIncludeObservations=true;reportIncludeTutorSignature=true;navigate('Informe general')}else if(button.dataset.editPeriodObservations){editPeriodObservationsModal(button.dataset.editPeriodObservations)}else if(button.hasAttribute('data-open-citation')){openCitationModal()}else if(button.dataset.incidentCitation){const rec=(state.records||[]).find(r=>r.id===button.dataset.incidentCitation);openCitationModal({studentId:rec?.student||'',reason:rec?`Seguimiento a incidencia folio ${String(rec.folio||'—').padStart(4,'0')}: ${rec.body||''}`:''})}else if(button.hasAttribute('data-general-report-print'))await printGeneralStudentReport();else if(button.hasAttribute('data-print-group-reports'))openGroupReportsModal()});
