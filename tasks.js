'use strict';
let taskPeriodFilter='',taskAreaFilter='',taskKindFilter='',taskSearch='',selectedTask='',taskGroup='',lastTaskPrintKind='all';
const taskKinds=['Tarea','Actividad en clase','Examen','Proyecto','Exposición','Participación','Otro'];
function linkedTasks(period,area,criterion){return state.tasks.filter(t=>t.group===state.active&&t.graded&&t.periodId===period&&t.areaId===area&&t.criterionId===criterion)}
function taskCriterionResult(student,period,area,criterion){const tasks=linkedTasks(period,area,criterion),scale=evaluationScale(period,area),scores=tasks.filter(t=>t.grades?.[student]!==undefined).map(t=>t.grades[student]/(t.maxScore||10)*scale.max);return {value:meanEvaluation(scores),filled:scores.length,total:tasks.length}}
function normalizeTasks(source){for(const task of source.tasks){task.kind??='Tarea';task.deliveries??=Object.fromEntries(Object.entries(task.done||{}).filter(([,done])=>done).map(([id])=>[id,'E']));task.grades??={};task.notes??={};task.graded??=false;task.maxScore??=10;task.done??={};applyDeliveryGrades(task)}}
function taskRoster(task){const base=students(true).filter(s=>s.active!==false||task.deliveries?.[s.id]||task.grades?.[s.id]!==undefined||task.notes?.[s.id]);return typeof filterStudentsByGrade==='function'?filterStudentsByGrade(base):base}
function taskCounts(task){const list=taskRoster(task);return {E:list.filter(s=>task.deliveries?.[s.id]==='E').length,I:list.filter(s=>task.deliveries?.[s.id]==='I').length,N:list.filter(s=>task.deliveries?.[s.id]==='N').length,empty:list.filter(s=>!task.deliveries?.[s.id]).length,total:list.length}}
function filteredTasks(){
 const query=taskSearch.trim().toLowerCase();
 return state.tasks.filter(t=>t.group===state.active&&(!taskPeriodFilter||t.periodId===taskPeriodFilter)&&(!taskAreaFilter||t.areaId===taskAreaFilter)&&(!taskKindFilter||t.kind===taskKindFilter)&&(!query||[t.title,t.body].join(' ').toLowerCase().includes(query))).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
}
function tasksLayoutMarkup(config=assessment(),all=state.tasks.filter(t=>t.group===state.active)){
 const list=filteredTasks();
 if(!list.some(t=>t.id===selectedTask))selectedTask=list[0]?.id||'';
 const task=list.find(t=>t.id===selectedTask);
 return `<div class="tasks-layout"><div class="task-list" tabindex="0" role="region" aria-label="Lista de actividades, de más reciente a más antigua">${list.length?list.map(t=>{const c=taskCounts(t);return `<button class="task-card ${t.id===selectedTask?'selected':''}" data-select-task="${t.id}"><div><strong>${esc(t.title)}</strong><small>${esc(t.date||'')}</small></div><p>${esc(config.areas.find(a=>a.id===t.areaId)?.name||'Sin área')} · ${c.E} de ${c.total} entregadas${c.I?', '+c.I+' incompletas':''}</p><progress value="${c.E}" max="${c.total||1}" aria-label="Entregas de ${esc(t.title)}"></progress></button>`}).join(''):empty('Sin tareas',all.length?'No hay actividades con estos filtros.':'Registra la primera tarea o actividad y marca quién la entregó.','<button class="primary" data-new-task>Nueva tarea</button>')}</div><div>${task?taskDetails(task):empty('Selecciona una tarea','Elige una actividad para registrar entregas y calificaciones.')}</div></div>`;
}
function tasksView(){normalizeTasks(state);const config=assessment();if(taskGroup!==state.active){taskGroup=state.active;taskPeriodFilter='';taskAreaFilter='';taskKindFilter='';taskSearch='';selectedTask=''}if(taskPeriodFilter&&!config.periods.some(p=>p.id===taskPeriodFilter))taskPeriodFilter='';if(taskAreaFilter&&!config.areas.some(a=>a.id===taskAreaFilter))taskAreaFilter='';const all=state.tasks.filter(t=>t.group===state.active),list=filteredTasks();return pageHeading('Tareas y actividades',`${all.length} registradas · Todas se califican y su criterio se asigna automáticamente según el tipo.`)+`<div class="toolbar"><input type="search" id="task-search" value="${esc(taskSearch)}" placeholder="Buscar actividad" aria-label="Buscar actividades"><select id="task-period-filter" aria-label="Filtrar tareas por periodo"><option value="">Todos los periodos</option>${config.periods.map(p=>`<option value="${p.id}" ${p.id===taskPeriodFilter?'selected':''}>${esc(p.name)}</option>`).join('')}</select><select id="task-area-filter" aria-label="Filtrar tareas por área"><option value="">Todas las áreas</option>${config.areas.map(a=>`<option value="${a.id}" ${a.id===taskAreaFilter?'selected':''}>${esc(a.name)}</option>`).join('')}</select><select id="task-kind-filter" aria-label="Filtrar tareas por tipo"><option value="">Todos los tipos</option>${taskKinds.map(k=>`<option value="${k}" ${k===taskKindFilter?'selected':''}>${k}</option>`).join('')}</select><button data-open-task-print>Imprimir concentrado</button><button data-tasks-csv ${list.length?'':'disabled'}>Exportar CSV</button><button class="primary print-month-button" data-new-task>Nueva tarea</button></div>${typeof multiGradeFilterBar==='function'?multiGradeFilterBar():''}<div id="tasks-results">${tasksLayoutMarkup(config,all)}</div>`}
function taskDetails(task){const config=assessment(),ar=config.areas.find(a=>a.id===task.areaId),period=config.periods.find(p=>p.id===task.periodId),criterion=ar?.criteria.find(c=>c.id===task.criterionId),valid=task.graded&&ar&&period&&criterion,c=taskCounts(task),list=taskRoster(task),avg=meanEvaluation(list.map(s=>task.grades?.[s.id]));return `<section class="panel task-details"><div class="task-header-row"><div><h2>${esc(task.title)}</h2><p>${esc(task.kind)} · Entrega: ${esc(task.date)} · ${esc(ar?.name||'Sin área')} · ${esc(period?.name||'Sin periodo')}</p></div><button type="button" data-duplicate-task="${task.id}">Duplicar</button></div>${task.body?`<p class="task-body">${esc(task.body)}</p>`:''}${period?.closure?'<p class="info">Evaluación cerrada. Reabre el periodo en Evaluaciones → Configurar para modificar esta actividad.</p>':''}<fieldset ${period?.closure?'disabled':''} style="border:0;padding:0;margin:0;min-width:0"><div class="actions"><button data-edit-task="${task.id}">Editar</button><button data-task-bulk="E" data-task-id="${task.id}">Todas entregadas</button>${valid?`<button data-task-bulk="max" data-task-id="${task.id}">${task.maxScore} a entregadas</button>`:''}</div>${valid?`<div class="info">Cuenta para <strong>${esc(criterion.name)} (${Number(criterion.weight.toFixed(2))}%)</strong> de ${esc(ar.name)}, ${esc(period.name)}. Las actividades de este criterio se promedian por igual. Notas de 0 a ${task.maxScore}. Promedio de esta actividad: <strong id="task-average">${avg===null?'—':avg.toFixed(1)}</strong> · <span id="task-rated">${list.filter(s=>task.grades?.[s.id]!==undefined).length}</span> calificadas de ${list.length}.<button class="text-button" data-view-task-evaluation="${task.id}">Ver en Evaluaciones</button></div>`:task.graded?'<div class="info">El periodo, área o criterio de esta actividad fue eliminado. Sus notas se conservan. Edita la actividad para vincularla a un criterio vigente.</div>':''}<div class="task-status-counts">${[['E','Entregada'],['I','Incompleta'],['N','No entregada']].map(([code,label])=>`<span class="badge delivery-${code}" data-delivery-count="${code}" title="${label}">${code} ${c[code]}</span>`).join('')}<span class="badge" data-delivery-count="empty">Sin registro ${c.empty}</span></div><div class="table-wrap" data-task-roster-id="${esc(task.id)}" data-task-roster-group="${esc(state.active)}"><table class="task-roster"><thead><tr><th>Alumno</th><th>Entrega</th>${task.graded?'<th>Calificación</th>':''}<th>Observación</th></tr></thead><tbody>${list.map(s=>`<tr><td class="name">${esc(s.listNumber)}. ${esc(s.name)}${s.active===false?' <span class="badge">Baja</span>':''}</td><td><div class="attendance-marks">${[['E','Entregada'],['I','Incompleta'],['N','No entregada']].map(([code,label])=>`<button class="attendance-mark ${task.deliveries?.[s.id]===code?'selected delivery-'+code:''}" data-task-delivery="${code}" data-task-id="${task.id}" data-task-student="${s.id}" aria-label="${label} para ${esc(s.name)}" aria-pressed="${task.deliveries?.[s.id]===code}">${code}</button>`).join('')}</div></td>${task.graded?`<td><input class="task-score" ${task.deliveries?.[s.id]==='N'?'readonly aria-readonly="true" title="Calificación automática según la entrega"':''} type="number" min="0" max="${task.maxScore}" step="0.1" placeholder="0–${task.maxScore}" value="${task.grades?.[s.id]??''}" data-task-id="${task.id}" data-task-student="${s.id}" aria-label="Calificación para ${esc(s.name)}"></td>`:''}<td><input class="task-note" type="text" maxlength="1000" placeholder="Observación para el alumno" value="${esc(task.notes?.[s.id]||'')}" data-task-id="${task.id}" data-task-student="${s.id}" aria-label="Observación para ${esc(s.name)}"></td></tr>`).join('')}</tbody></table></div><p class="attendance-help">E entregada · I incompleta · N no entregada. Vuelve a tocar una marca para quitarla. Las notas y observaciones se guardan al escribir. Una nota vacía no cuenta como cero.</p><span id="task-save-status" role="status" class="evaluation-save-status"></span></fieldset></section>`}
function automaticTaskCriterion(areaId,kind){
 const criteria=assessment().areas.find(a=>a.id===areaId)?.criteria||[];
 const normalize=name=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const names={Tarea:['tareas','tarea'],Examen:['examen','examenes','evaluacion del periodo'],Proyecto:['proyecto','proyectos'],Exposición:['exposicion','exposiciones'],Participación:['participacion','participacion en clase'],Otro:['otro','otros'],'Actividad en clase':['actividad en clase','actividades en clase']};
 const available=criteria.filter(c=>normalize(c.name)!=='asistencia y participacion');
 for(const name of names[kind]||[]) {const criterion=available.find(c=>normalize(c.name)===name);if(criterion)return criterion;}
 if(!['Tarea','Examen'].includes(kind))return available.find(c=>['trabajo en clase y evidencias','trabajo en clase','actividades en clase','evidencias'].includes(normalize(c.name)));
}
function editTask(id,template=null){
 if(id&&taskPeriodClosed(state.tasks.find(t=>t.id===id))){toast('Reabre el periodo en Evaluaciones → Configurar para editar esta actividad.');return;}
 normalizeTasks(state);
 const old=id?state.tasks.find(t=>t.id===id):null,seed=old||template,config=assessment(),areaId=seed?.areaId||taskAreaFilter||config.areas[0]?.id||'',openPeriods=config.periods.filter(p=>!p.closure),periodId=(old?old.periodId:(template&&!taskPeriodClosed(template)?template.periodId:taskPeriodFilter))||'';
 const activePeriodId=openPeriods.some(p=>p.id===periodId)?periodId:(openPeriods.find(p=>p.start<=today()&&p.end>=today())?.id||openPeriods[0]?.id||'');
 modal(old?'Editar tarea o actividad':(template?'Duplicar actividad':'Nueva tarea o actividad'),`<div class="task-form-grid"><div class="full-width">${field('Título','title','text',seed?.title||'','required maxlength="180" placeholder="Ejercicios, maqueta, examen de la unidad…"')}</div>${selectField('Tipo','kind',taskKinds.map(t=>[t,t]),seed?.kind||'Tarea')}${field('Fecha de entrega','date','date',old?.date||today(),'required')}${selectField('Área','areaId',config.areas.map(a=>[a.id,a.name]),areaId)}${selectField('Periodo','periodId',openPeriods.map(p=>[p.id,p.name]),activePeriodId)}<div class="full-width"><p id="task-automatic-criterion" class="info" role="status"></p><p class="attendance-help">Todas las actividades se califican. El criterio se asigna según el tipo y el área. Las actividades del mismo criterio se promedian por igual. Sin nota, no cuenta; con cero, sí cuenta.</p></div><div class="full-width">${area('Descripción o indicaciones','body',seed?.body||'',false)}</div>${old?`<div class="full-width"><button type="button" class="danger" data-remove-task="${old.id}">Eliminar tarea</button></div>`:''}</div>`,async f=>{
  if(!f.title.trim())throw Error('Escribe el título de la actividad');
  const ar=assessment().areas.find(a=>a.id===f.areaId),period=assessment().periods.find(p=>p.id===f.periodId),criterion=automaticTaskCriterion(f.areaId,f.kind);
  if(!taskKinds.includes(f.kind))throw Error('Selecciona un tipo de actividad válido');
  if(!ar||!period)throw Error('Selecciona un área y un periodo abierto');
  if(period.closure)throw Error('Reabre el periodo antes de agregar actividades.');
  if(!criterion)throw Error('Configura el criterio correspondiente a este tipo en Evaluaciones → Configurar.');
  const maxScore=old?.maxScore||(evaluationScale(f.periodId,f.areaId).max>0?evaluationScale(f.periodId,f.areaId).max:10);
  if(old?.graded&&(old.periodId!==f.periodId||old.areaId!==f.areaId||old.criterionId!==criterion.id)&&Object.keys(old.grades||{}).length){const msg='Las notas se conservan, pero cambiará el criterio que recibe su promedio. ¿Continuar?';const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Cambiar criterio',confirmLabel:'Continuar'}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);if(!ok)return false;}
  return change(s=>{
   const details={title:f.title.trim(),kind:f.kind,date:f.date,areaId:f.areaId,periodId:f.periodId,criterionId:criterion.id,graded:true,body:f.body,maxScore};
   if(old)Object.assign(s.tasks.find(t=>t.id===old.id),details);
   else{const id=uid();s.tasks.push({id,group:s.active,...details,deliveries:{},grades:{},notes:{},done:{}});selectedTask=id;}
   taskPeriodFilter='';taskAreaFilter='';
   const conf=ensureAssessment(s.groups.find(g=>g.id===s.active),s),key=f.periodId+'|'+f.areaId;
   if(!conf.scales[key]){const g=s.groups.find(g=>g.id===s.active);conf.scales[key]={min:g.min,max:g.max,pass:g.pass};}
  });
 });
 $('#dialog').classList.add('group-dialog');
 const update=()=>{const form=$('#form'),criterion=automaticTaskCriterion(form.elements.areaId.value,form.elements.kind.value);$('#task-automatic-criterion').textContent=criterion?'Criterio automático: '+criterion.name+' ('+Number(criterion.weight.toFixed(2))+'%)':'Falta configurar un criterio para este tipo de actividad en Evaluaciones → Configurar.';};
 update();$('#form').onchange=e=>{if(['areaId','kind'].includes(e.target.name))update();};
}
function refreshTaskGradeSummary(){const task=state.tasks.find(t=>t.id===selectedTask);if(!task||page!=='Tareas')return;const list=taskRoster(task),values=list.map(s=>task.grades?.[s.id]).filter(v=>v!==undefined);if($('#task-average'))$('#task-average').textContent=values.length?(values.reduce((a,b)=>a+b,0)/values.length).toFixed(1):'—';if($('#task-rated'))$('#task-rated').textContent=values.length}
function saveTaskInput(input){if(taskPeriodClosed(state.tasks.find(t=>t.id===input.dataset.taskId))){toast('Reabre el periodo en Configurar para modificar esta actividad.');render();return;}if(!input.validity.valid){input.classList.add('invalid-grade');if($('#task-save-status'))$('#task-save-status').textContent='Revisa la nota: debe estar dentro del rango, con máximo un decimal.';return}input.classList.remove('invalid-grade');const id=input.dataset.taskId,student=input.dataset.taskStudent,score=input.classList.contains('task-score'),value=input.value;const operation=saveQueue.then(async()=>{const next=structuredClone(state),task=next.tasks.find(t=>t.id===id);if(!task)return;if(taskPeriodClosed(task,next)){toast('Reabre el periodo en Configurar para modificar esta actividad.');return;}normalizeTasks(next);if(score){if(value==='')delete task.grades[student];else task.grades[student]=Number(value);applyDeliveryGrades(task)}else task.notes[student]=value;try{await persist(next);refreshTaskGradeSummary();for(const el of document.querySelectorAll('.task-score,.task-note')){if(el!==document.activeElement&&el.dataset.taskId===id&&el.dataset.taskStudent===student)el.value=el.classList.contains('task-score')?(task.grades[student]??''):(task.notes[student]||'')}refreshEvaluationTotals();if($('#task-save-status'))$('#task-save-status').textContent='Guardado · Evaluaciones actualizadas'}catch(error){toast(error.staleNotebook ? error.message : 'No se pudo guardar. Conserva esta ventana y vuelve a intentarlo.')}});saveQueue=operation.catch(()=>{});return operation}
const pendingTaskInputs=new Map();
function flushTaskInputs(){for(const [input,timer] of pendingTaskInputs){clearTimeout(timer);pendingTaskInputs.delete(input);saveTaskInput(input)}}
function findAdjacentTaskInput(inputs,current,direction){
 const index=inputs.indexOf(current);
 if(index<0)return null;
 for(let i=index+direction;i>=0&&i<inputs.length;i+=direction){
  const candidate=inputs[i];
  if(!candidate.readOnly&&!candidate.disabled)return candidate;
 }
 return null;
}
document.addEventListener('keydown',e=>{
 const target=e.target;
 if(!target?.classList||(!target.classList.contains('task-score')&&!target.classList.contains('task-note')))return;
 const dir=e.key==='Enter'?(e.shiftKey?-1:1):e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
 if(!dir)return;
 e.preventDefault();
 const selector=target.classList.contains('task-score')?'.task-score':'.task-note';
 const next=findAdjacentTaskInput(Array.from(document.querySelectorAll(selector)),target,dir);
 if(next){next.focus();if(typeof next.select==='function')next.select();}
});
async function duplicateTask(id){
 flushTaskInputs();await saveQueue;
 const source=state.tasks.find(t=>t.id===id&&t.group===state.active);
 if(!source)return;
 if(taskPeriodClosed(source)){editTask(null,source);return;}
 const newId=uid();
 const ok=await change(s=>{
  const orig=s.tasks.find(t=>t.id===id&&t.group===s.active);
  if(!orig)return;
  s.tasks.push({
   id:newId,
   group:s.active,
   title:orig.title,
   kind:orig.kind||'Tarea',
   date:today(),
   areaId:orig.areaId,
   periodId:orig.periodId,
   criterionId:orig.criterionId,
   graded:orig.graded!==false,
   body:orig.body||'',
   maxScore:orig.maxScore||10,
   deliveries:{},
   grades:{},
   notes:{},
   done:{},
  });
  selectedTask=newId;
 });
 if(ok)toast('Actividad duplicada');
}
function tasksCsvData(){
 const g=group(),list=filteredTasks(),roster=students();
 const headers=['N.º','Alumno',...list.map(t=>`${t.title} (${t.date||'Sin fecha'})`),'Entregadas','Promedio'];
 const rows=roster.map(s=>{
  const cells=list.map(t=>t.grades?.[s.id]??t.deliveries?.[s.id]??'');
  const delivered=list.filter(t=>t.deliveries?.[s.id]==='E').length;
  const avg=meanEvaluation(list.map(t=>t.grades?.[s.id]));
  return [s.listNumber||'',s.name,...cells,delivered,avg===null?'':avg.toFixed(1)];
 });
 return {filename:csvFilename(['Tareas',g?.name]),headers,rows};
}
async function exportTasksCsv(){
 flushTaskInputs();await saveQueue;
 if(!filteredTasks().length){toast('No hay actividades con estos filtros.');return;}
 const {filename,headers,rows}=tasksCsvData();
 downloadCsv(filename,headers,rows);
}
document.addEventListener('input',e=>{const input=e.target;if(input.id==='task-search'){taskSearch=input.value;const box=$('#tasks-results');if(box)box.innerHTML=tasksLayoutMarkup();else render();return;}if(!input.classList.contains('task-score')&&!input.classList.contains('task-note'))return;clearTimeout(pendingTaskInputs.get(input));pendingTaskInputs.set(input,setTimeout(()=>{pendingTaskInputs.delete(input);saveTaskInput(input)},450));if($('#task-save-status'))$('#task-save-status').textContent='Guardando cambios…'});
document.addEventListener('focusout',e=>{const input=e.target;if(!pendingTaskInputs.has(input))return;clearTimeout(pendingTaskInputs.get(input));pendingTaskInputs.delete(input);saveTaskInput(input)});
document.addEventListener('click',flushTaskInputs,true);
document.addEventListener('change',flushTaskInputs,true);
window.addEventListener('beforeunload',e=>{if(pendingTaskInputs.size){e.preventDefault();e.returnValue=''}});
document.addEventListener('change',async e=>{if(e.target.id==='task-period-filter'){await saveQueue;taskPeriodFilter=e.target.value;render()}if(e.target.id==='task-area-filter'){await saveQueue;taskAreaFilter=e.target.value;render()}if(e.target.id==='task-kind-filter'){await saveQueue;taskKindFilter=e.target.value;render()}});
document.addEventListener('click',async e=>{const el=e.target.closest('button');if(!el)return;if(el.hasAttribute('data-open-task-print')){openTaskPrintModal()}else if(el.hasAttribute('data-tasks-csv')){await exportTasksCsv()}else if(el.dataset.duplicateTask){await duplicateTask(el.dataset.duplicateTask)}else if(el.dataset.taskPrint){await printTaskSummary(el.dataset.taskPrint)}else if(el.hasAttribute('data-new-task')){await saveQueue;editTask()}else if(el.dataset.editTask){await saveQueue;editTask(el.dataset.editTask)}else if(el.dataset.selectTask){await saveQueue;selectedTask=el.dataset.selectTask;render()}else if(el.dataset.taskDelivery){const id=el.dataset.taskId,student=el.dataset.taskStudent,status=el.dataset.taskDelivery;await change(s=>{normalizeTasks(s);const task=s.tasks.find(t=>t.id===id);applyDeliverySelection(task,student,status)})}else if(el.dataset.taskBulk){const id=el.dataset.taskId,action=el.dataset.taskBulk;await change(s=>{normalizeTasks(s);const task=s.tasks.find(t=>t.id===id);for(const student of students()){if(action==='E'){task.deliveries[student.id]='E';task.done[student.id]=true}else if(action==='max'&&task.deliveries[student.id]==='E')task.grades[student.id]=task.maxScore;else if(action==='zero'&&task.deliveries[student.id]==='N')task.grades[student.id]=0}})}else if(el.dataset.removeTask){const msg='¿Eliminar esta actividad y sus notas? Se recalcularán los criterios y promedios vinculados.';const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Eliminar actividad',confirmLabel:'Eliminar',danger:true}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);if(ok){await change(s=>s.tasks=s.tasks.filter(t=>t.id!==el.dataset.removeTask));$('#dialog').close()}}else if(el.dataset.viewTaskEvaluation){await saveQueue;const task=state.tasks.find(t=>t.id===el.dataset.viewTaskEvaluation);evaluationGroup=state.active;evaluationPeriod=task.periodId;evaluationArea=task.areaId;evaluationTab='capture';navigate('Evaluaciones')}});
function validateTaskDetails(task){if(task.graded!==undefined&&typeof task.graded!=='boolean')throw Error('Actividad calificada inválida');if(task.maxScore!==undefined&&(!Number.isFinite(task.maxScore)||task.maxScore<=0))throw Error('Escala de actividad inválida');if(task.grades!==undefined&&(typeof task.grades!=='object'||!task.grades||Array.isArray(task.grades)||Object.values(task.grades).some(v=>!Number.isFinite(v)||v<0||v>(task.maxScore||10))))throw Error('Notas de actividad inválidas');if(task.deliveries!==undefined&&(!task.deliveries||typeof task.deliveries!=='object'||Array.isArray(task.deliveries)||Object.values(task.deliveries).some(v=>!['E','I','N'].includes(v))))throw Error('Entregas inválidas');if(task.notes!==undefined&&(!task.notes||typeof task.notes!=='object'||Array.isArray(task.notes)||Object.values(task.notes).some(v=>typeof v!=='string')))throw Error('Observaciones de actividad inválidas')}

function applyDeliverySelection(task,student,status){
 if(task.deliveries[student]===status)delete task.deliveries[student];
 else{
  task.deliveries[student]=status;
  if(status==='I'&&task.grades[student]===undefined)task.grades[student]=Math.min(5,task.maxScore||10);
 }
 task.done[student]=task.deliveries[student]==='E';
 applyDeliveryGrades(task);
}
function applyDeliveryGrades(task){for(const [student,status] of Object.entries(task.deliveries||{})){if(status==='N')task.grades[student]=0}}

const taskPrintTitles={'all':'Concentrado de tareas y actividades','':'Concentrado de tareas y actividades','Tarea':'Concentrado de tareas','Actividad en clase':'Concentrado de actividades en clase','Examen':'Concentrado de exámenes','Proyecto':'Concentrado de proyectos','Exposición':'Concentrado de exposiciones','Participación':'Concentrado de participaciones','Otro':'Concentrado de otras actividades'};
function taskPrintTitle(kind){return taskPrintTitles[kind]||`Concentrado de ${String(kind||'').toLowerCase()}`}
function openTaskPrintModal(){
 normalizeTasks(state);
 modal('Imprimir concentrado',`<p>Genera el concentrado imprimible (Carta horizontal) respetando los filtros de periodo y área actuales.</p>${selectField('Tipo de actividad','kind',[['all','Todos los tipos'],...taskKinds.map(k=>[k,k])],lastTaskPrintKind)}<p class="attendance-help" id="task-print-summary"></p>`,async f=>{
  const batches=taskPrintBatches(f.kind);
  if(!batches.length)throw Error('No hay actividades de este tipo con los filtros actuales.');
  lastTaskPrintKind=f.kind;
  $('#dialog').close();
  await printTaskSummary(f.kind);
  return false;
 });
 const update=()=>{const kind=$('#form').elements.kind.value;const total=taskPrintBatches(kind).reduce((n,b)=>n+b.entries.length,0);$('#task-print-summary').textContent=total?`${total} actividad(es) encontradas con los filtros actuales.`:'No hay actividades de este tipo con los filtros actuales.';};
 update();$('#form').onchange=e=>{if(e.target.name==='kind')update()};
 const submitButton=$('#form button[type=submit]');if(submitButton)submitButton.textContent='Imprimir o guardar PDF';
}

// Keep the printed identifiers stable across batches within each field.
function taskPrintBatches(kind){
 const config=assessment(),tasks=state.tasks.filter(t=>t.group===state.active&&(!kind||kind==='all'||t.kind===kind)&&(!taskPeriodFilter||t.periodId===taskPeriodFilter)&&(!taskAreaFilter||t.areaId===taskAreaFilter)).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||a.title.localeCompare(b.title,'es')||a.id.localeCompare(b.id));
 const areas=[...new Set(tasks.map(t=>t.areaId||''))],batches=[];
 for(const areaId of areas){const entries=tasks.filter(t=>(t.areaId||'')===areaId).map((task,index)=>({task,number:index+1}));for(let offset=0;offset<entries.length;offset+=15)batches.push({area:config.areas.find(a=>a.id===areaId)?.name||'Sin campo formativo',entries:entries.slice(offset,offset+15)})}
 return batches;
}
function taskPrintTable(entries,roster){
 return `<table class="task-summary-table"><colgroup><col class="task-summary-number"><col class="task-summary-name">${entries.map(()=>'<col>').join('')}</colgroup><thead><tr><th scope="col">N.º</th><th scope="col">Alumno</th>${entries.map(({number})=>`<th scope="col">${number}</th>`).join('')}</tr></thead><tbody>${roster.map(s=>`<tr><td>${esc(s.listNumber||'—')}</td><th scope="row">${esc(s.name)}${s.active===false?' (baja)':''}</th>${entries.map(({task})=>`<td>${esc(task.grades?.[s.id]??task.deliveries?.[s.id]??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function taskPrintDescriptions(entries,showKind=false){
 const column=items=>`<ol start="${items[0]?.number||1}">${items.map(({task,number})=>`<li value="${number}"><strong>${esc(task.title)}</strong> <span>(${esc(task.date||'Sin fecha')}${showKind?' · '+esc(task.kind||'Tarea'):''})</span>${task.body?`<div>${esc(task.body)}</div>`:''}</li>`).join('')}</ol>`;
 return `<div class="task-summary-descriptions">${column(entries.slice(0,8))}${column(entries.slice(8))}</div>`;
}
async function printTaskSummary(kind){
 flushTaskInputs();await saveQueue;normalizeTasks(state);
 const batches=taskPrintBatches(kind);
 if(!batches.length){toast('No hay actividades con estos filtros.');return}
 const showKind=!kind||kind==='all',title=taskPrintTitle(kind);
 const g=group(),print=document.createElement('section');print.id='attendance-print';print.className='task-summary-print';
 try{
  await withPrintFrame({widthMm:259,heightMm:195},async doc=>{
   doc.body.appendChild(print);await doc.fonts?.ready;
   const maxHeight=190*96/25.4;let current;
   const newPage=(batch,description=false)=>{const page=doc.createElement('div');page.className='task-summary-page';page.innerHTML=`<div class="attendance-print-heading"><div><h1>${esc(title)}</h1><p class="task-summary-field">${esc(batch.area)}</p><p>${description?'Descripciones · ':''}${batch.entries[0].number}–${batch.entries.at(-1).number}</p><p>${esc(assessment().periods.find(p=>p.id===taskPeriodFilter)?.name||'Todos los periodos')}</p></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.name)} · Ciclo ${esc(g.year)}</p><p>CCT: ${esc(g.cct||'____________________')}</p></div></div>`;print.appendChild(page);current=page;return page};
   const fits=()=>current.getBoundingClientRect().height<=maxHeight;
   const appendHTML=html=>{const box=doc.createElement('div');box.innerHTML=html;const node=box.firstElementChild;current.appendChild(node);return node};
   for(const batch of batches){
    newPage(batch);
    const roster=students(true).filter(s=>s.active!==false||batch.entries.some(({task})=>task.deliveries?.[s.id]||task.grades?.[s.id]!==undefined));
    let table=appendHTML(taskPrintTable(batch.entries,[]));
    for(const student of roster){
     const rowBox=doc.createElement('tbody');rowBox.innerHTML=taskPrintTable(batch.entries,[student]).split('<tbody>')[1].split('</tbody>')[0];const row=rowBox.firstElementChild;table.tBodies[0].appendChild(row);
     if(!fits()&&table.tBodies[0].rows.length>1){row.remove();newPage(batch);table=appendHTML(taskPrintTable(batch.entries,[]));table.tBodies[0].appendChild(row)}
    }
    let descriptions=appendHTML(taskPrintDescriptions(batch.entries,showKind));
    if(!fits()){descriptions.remove();newPage(batch,true);descriptions=appendHTML(taskPrintDescriptions(batch.entries,showKind))}
    // Long instructions may need multiple description pages; never drop their text.
    if(!fits()){
     descriptions.remove();
     for(const entry of batch.entries){let item=appendHTML(taskPrintDescriptions([entry],showKind));if(!fits()&&current.querySelectorAll('.task-summary-descriptions').length>1){item.remove();newPage(batch,true);item=appendHTML(taskPrintDescriptions([entry],showKind))}}
    }
   }
   const signatures=`<div class="attendance-signatures"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div></div>`;
   const signatureBlock=appendHTML(signatures);if(!fits()){signatureBlock.remove();newPage(batches.at(-1),true);appendHTML(signatures)}
   $('#attendance-print')?.remove();document.body.appendChild(print);print.insertAdjacentHTML('afterbegin','<style media="print">@page{size:letter landscape;margin:10mm}</style>');
   document.body.classList.add('attendance-printing');print.dataset.printReady='true';window.print();
  });
 }catch(error){print.remove();document.body.classList.remove('attendance-printing');toast('No se pudo preparar el concentrado. Vuelve a intentarlo.');console.error(error)}
}
