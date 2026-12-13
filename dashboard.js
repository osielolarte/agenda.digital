'use strict';
function dashboardActiveOrLatestPeriod(config,now){
 const active=config.periods?.find(p=>p.start&&p.end&&now>=p.start&&now<=p.end);
 if(active)return active;
 return (config.periods||[]).filter(p=>p.start&&p.start<=now).sort((a,b)=>b.start.localeCompare(a.start))[0]||null;
}
function dashboardRiskStudents(g,list,now,config,period){
 const evalPeriod=period||dashboardActiveOrLatestPeriod(config,now),month=now.slice(0,7),risks=[];
 for(const student of list){
  const reasons=[];
  if(evalPeriod&&typeof weightedArea==='function'){
   for(const area of config.areas||[]){
    const value=weightedArea(student.id,evalPeriod.id,area.id)?.value;
    const pass=typeof evaluationScale==='function'?evaluationScale(evalPeriod.id,area.id).pass:g.pass;
    if(value!==undefined&&value!==null&&value<pass)reasons.push(`${area.name} (${value.toFixed(1)})`);
   }
  }
  const marks=(state.attendance||[]).filter(a=>a.group===g.id&&a.student===student.id&&a.date.startsWith(month)&&!suspendedDay(a.date)&&['Presente','Retardo','Falta'].includes(a.status));
  if(marks.length>=3){
   const present=marks.filter(a=>a.status!=='Falta').length,pct=Math.round(present/marks.length*100);
   if(pct<80)reasons.push(`Asistencia ${pct}% (${present}/${marks.length})`);
  }
  if(reasons.length)risks.push({student,reasons});
 }
 return risks.sort((a,b)=>b.reasons.length-a.reasons.length||(a.student.listNumber??Infinity)-(b.student.listNumber??Infinity));
}
function dashboardUpcomingBirthdays(list,now,daysAhead=7){
 const base=dateObject(now),year=base.getFullYear(),upcoming=[];
 for(const student of list){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(student.birthDate||''))continue;
  const [,m,d]=student.birthDate.split('-').map(Number);
  let candidate=new Date(year,m-1,d,12,0,0);
  let diffDays=Math.round((candidate-base)/86400000);
  if(diffDays<0){
   candidate=new Date(year+1,m-1,d,12,0,0);
   diffDays=Math.round((candidate-base)/86400000);
  }
  if(diffDays>=0&&diffDays<=daysAhead){
   const label=diffDays===0?'Hoy':diffDays===1?'Mañana':`En ${diffDays} días`;
   upcoming.push({student,diffDays,label});
  }
 }
 return upcoming.sort((a,b)=>a.diffDays-b.diffDays||a.student.name.localeCompare(b.student.name,'es'));
}
function dashboardPendingIncidents(g){
 return (state.records||[]).filter(r=>r.group===g.id&&r.type==='Incidencias'&&r.status!=='Cerrada').sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.folio||0)-(a.folio||0));
}
function dashboardPendingDiary(g){
 return (state.records||[]).filter(r=>r.group===g.id&&r.type==='Diario'&&r.isTask&&!r.done).sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||String(a.date||'').localeCompare(String(b.date||'')));
}
function dashboardAlertsView(g,list,now,config,period){
 const risks=dashboardRiskStudents(g,list,now,config,period);
 const birthdays=dashboardUpcomingBirthdays(list,now,7);
 const pending=dashboardPendingIncidents(g);
 const diaryPending=dashboardPendingDiary(g);
 const resolveName=id=>typeof studentName==='function'?studentName(id):(list.find(s=>s.id===id)?.name||'Todo el grupo');
 const riskHtml=risks.length
  ?`<ul class="dashboard-alert-list">${risks.slice(0,5).map(({student,reasons})=>`<li class="dashboard-alert-item"><div><strong>${esc(student.name)}</strong><small>${esc(reasons.join(' · '))}</small></div><button class="text-button" data-student-report="${esc(student.id)}">Informe</button></li>`).join('')}</ul>${risks.length>5?`<p class="muted">+ ${risks.length-5} alumno(s) más en seguimiento.</p>`:''}`
  :'<p class="muted">Sin alumnos por debajo del mínimo esperado.</p>';
 const birthdayHtml=birthdays.length
  ?`<ul class="dashboard-alert-list">${birthdays.map(({student,label})=>`<li class="dashboard-alert-item"><div><strong>${esc(student.name)}</strong><small>${esc(label)}</small></div><span class="badge">${esc(label)}</span></li>`).join('')}</ul><div class="actions"><button class="text-button" data-page="Cumpleaños">Ver cumpleaños</button></div>`
  :'<p class="muted">Sin cumpleaños en los próximos 7 días.</p>';
 const incidentHtml=pending.length
  ?`<ul class="dashboard-alert-list">${pending.slice(0,3).map(r=>`<li class="dashboard-alert-item"><div><strong>Folio ${String(r.folio||'—').padStart(4,'0')} · ${esc(resolveName(r.student))}</strong><small>${esc(r.date||'')} · ${esc(r.status||'Abierta')}</small></div></li>`).join('')}</ul><div class="actions"><button class="text-button" data-page="Incidencias">Ver incidencias (${pending.length})</button></div>`
  :'<p class="muted">Sin incidencias abiertas o en seguimiento.</p>';
 const diaryHtml=diaryPending.length
  ?`<ul class="dashboard-alert-list">${diaryPending.slice(0,4).map(r=>`<li class="dashboard-alert-item"><label class="dashboard-diary-check"><input type="checkbox" data-diary-toggle-done="${esc(r.id)}" aria-label="Marcar ${esc(r.title)}"><div><strong>${esc(r.title)}</strong><small>${esc([r.category,r.date].filter(Boolean).join(' · '))}</small></div></label></li>`).join('')}</ul><div class="actions"><button class="text-button" data-page="Diario">Abrir diario (${diaryPending.length})</button></div>`
  :'<p class="muted">Sin pendientes abiertos en el diario.</p><div class="actions"><button class="text-button" data-page="Diario">Abrir diario</button></div>';
 return `<section class="panel dashboard-alerts"><h2>Atención oportuna</h2><div class="dashboard-alerts-grid"><article class="dashboard-alert-card"><h3>Alumnos en riesgo (${risks.length})</h3>${riskHtml}</article><article class="dashboard-alert-card"><h3>Cumpleaños próximos (${birthdays.length})</h3>${birthdayHtml}</article><article class="dashboard-alert-card"><h3>Incidencias pendientes (${pending.length})</h3>${incidentHtml}</article><article class="dashboard-alert-card"><h3>Pendientes del grupo (${diaryPending.length})</h3>${diaryHtml}</article></div></section>`;
}
function dashboardGroupsOverview(now=today()){
 const activeGroups=(state.groups||[]).filter(item=>!item.archived);
 if(activeGroups.length<2)return '';
 const rows=activeGroups.map(item=>{
  const roster=(state.students||[]).filter(s=>s.group===item.id&&s.active!==false);
  const suspended=typeof suspendedDay==='function'?suspendedDay(now,item):(state.suspendedDays||[]).some(d=>d.group===item.id&&d.date===now&&d.active!==false);
  const dayMarks=(state.attendance||[]).filter(a=>a.group===item.id&&a.date===now&&roster.some(s=>s.id===a.student));
  const presentToday=dayMarks.filter(a=>['Presente','Retardo'].includes(a.status)).length;
  const attLabel=suspended?'Día suspendido':dayMarks.length?`${presentToday}/${roster.length} presentes`:'Sin registro hoy';
  const pendingCount=(state.records||[]).filter(r=>r.group===item.id&&r.type==='Incidencias'&&r.status!=='Cerrada').length;
  const isCurrent=item.id===state.active;
  return `<article class="dashboard-group-row${isCurrent?' is-current':''}"><div><strong>${esc(item.name)}</strong><small>${esc([item.shift||'','Ciclo '+(item.year||'')].filter(Boolean).join(' · '))}</small><small>${roster.length} alumno(s) · ${esc(attLabel)} · ${pendingCount} incidencia(s) pendiente(s)</small></div><div>${isCurrent?'<span class="badge">Activo</span>':`<button type="button" data-switch-group="${esc(item.id)}">Abrir</button>`}</div></article>`;
 }).join('');
 return `<section class="panel dashboard-groups"><h2>Mis grupos (${activeGroups.length})</h2><div class="dashboard-groups-list">${rows}</div></section>`;
}
function dashboardBackupStatus(backupDate,now=today(),driveConnected=(typeof driveLedger!=='undefined'&&!!driveLedger?.key)){
 const valid=/^\d{4}-\d{2}-\d{2}$/.test(backupDate||'');
 if(!valid)return {overdue:true,days:null,driveConnected:!!driveConnected};
 const diff=Math.max(0,Math.round((dateObject(now)-dateObject(backupDate))/86400000));
 return {overdue:diff>15,days:diff,driveConnected:!!driveConnected};
}
function groupDashboard(){normalizeTasks(state);const g=group(),list=students(),now=today(),month=now.slice(0,7),config=assessment(),day=dateObject(now);const daily=Object.fromEntries(attendanceCodes.map(([code,status])=>[code,list.filter(s=>attendanceStatus(s.id,now)===status).length]));let present=0,total=0;for(const a of state.attendance.filter(a=>a.group===g.id&&a.date.startsWith(month)&&list.some(s=>s.id===a.student))){if(suspendedDay(a.date))continue;if(['Presente','Retardo','Falta'].includes(a.status))total++;if(['Presente','Retardo'].includes(a.status))present++}const period=config.periods.find(p=>now>=p.start&&now<=p.end),values=period?list.map(s=>periodAverage(s.id,period.id)).filter(v=>v!==null):[],avg=values.length?(values.reduce((a,b)=>a+b,0)/values.length).toFixed(1):'—',backup=/^\d{4}-\d{2}-\d{2}$/.test(state.lastBackupDate||'')?state.lastBackupDate:null,backupStatus=dashboardBackupStatus(backup,now);const archivedBanner=g.archived?`<div class="info archived-banner"><span>Este grupo está archivado. Puedes consultarlo o reactivarlo cuando lo necesites.</span><button data-toggle-archive-group="${esc(g.id)}">Reactivar grupo</button></div>`:'';const backupLead=backupStatus.overdue?'<strong class="backup-alert-title">Recordatorio de respaldo:</strong> ':'';const backupNote=backup?`Última descarga de respaldo: <strong>${esc(dateObject(backup).toLocaleDateString('es-MX'))}</strong>${backupStatus.overdue?` (hace ${backupStatus.days} días). Conviene descargar una copia actualizada.`:'.'}`:'Todavía no has descargado un respaldo desde este dispositivo.';const driveNote=backupStatus.driveConnected?' Google Drive está conectado como respaldo adicional, pero conviene conservar un archivo cifrado local.':'';return pageHeading(g.name,[g.level||'Primaria',g.school||'', 'Ciclo '+g.year].filter(Boolean).join(' · '),'<button data-action="edit-group">Editar grupo</button>')+archivedBanner+`<section class="panel dashboard-today"><h2>Hoy, ${esc(day.toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</h2><p>${suspendedDay(now)?'Día suspendido.':daily.A+daily.F+daily.R+daily.J+daily.S?`Lista registrada: <strong>${daily.A} presentes</strong>, ${daily.F} faltas, ${daily.R} retardos, ${daily.J} justificadas${daily.S?', '+daily.S+' suspensiones':''}.`:'La asistencia de hoy aún no tiene registros.'}</p><div class="actions"><button class="primary" data-dashboard-today>Ver la lista de hoy</button><button data-new-task>Registrar tarea</button><button type="button" data-dashboard-new-diary>Nota en diario</button><button data-page="Cumpleaños">Cumpleaños</button></div></section>${dashboardAlertsView(g,list,now,config,period)}${dashboardGroupsOverview(now)}<div class="dashboard-grid"><section class="panel">${sepCalendarView(now)}</section><section class="panel"><h2>El grupo en números</h2><div class="dashboard-numbers"><div><strong>${list.length}</strong><span>alumnos activos</span></div><div><strong>${total?Math.round(present/total*100)+'%':'—'}</strong><span>asistencia de ${esc(day.toLocaleDateString('es-MX',{month:'long',year:'numeric'}))}</span></div><div><strong>${avg}</strong><span>promedio del grupo${period?', '+esc(period.name):' · sin periodo activo'}</span></div><div><strong>${state.tasks.filter(t=>t.group===g.id&&t.kind==='Tarea').length}</strong><span>tareas registradas</span></div></div></section></div><section class="dashboard-backup${backupStatus.overdue?' backup-overdue':''}"><p>${backupLead}${backupNote}${driveNote} Los datos están guardados en este navegador. <strong>Descarga un respaldo</strong> periódicamente para conservar tu información.</p><button data-action="export">Descargar respaldo ahora</button></section>`}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-dashboard-today')){date=today();attendanceMonth=date.slice(0,7);attendanceMode='day';navigate('Asistencia')}else if(b.dataset.dashboardTask){taskGroup=state.active;taskPeriodFilter='';taskAreaFilter='';selectedTask=b.dataset.dashboardTask;navigate('Tareas')}else if(b.hasAttribute('data-add-calendar-event')){addCalendarEvent()}else if(b.dataset.deleteCalendarEvent){await deleteCalendarEvent(b.dataset.deleteCalendarEvent)}else if(b.dataset.switchGroup){await change(s=>{s.active=b.dataset.switchGroup})}});

function nextIsoDay(iso){
 const d=dateObject(iso);
 d.setDate(d.getDate()+1);
 return isoLocal(d);
}
function calendarEventsForGroup(g){
 const sep=typeof sepCalendarEventsForCycle==='function'?sepCalendarEventsForCycle(g?.year):[];
 const custom=(Array.isArray(g?.customEvents)?g.customEvents:[]).map(ev=>({...ev,source:'custom'}));
 return [...sep,...custom].sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end)||String(a.title||'').localeCompare(String(b.title||''),'es'));
}
function calendarDateLabel(event){
 const first=dateObject(event.start);
 const last=dateObject(event.end);
 last.setDate(last.getDate()-1);
 const format=d=>d.toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'});
 return event.end>event.start&&isoLocal(last)!==event.start?format(first)+' al '+format(last):format(first);
}
function sepCalendarView(now=today()){
 const g=group();
 const cycle=typeof normalizeSchoolCycle==='function'?normalizeSchoolCycle(g?.year):String(g?.year||'').replace(/[–—]/g,'-').replace(/\s+/g,'');
 const hasSep=typeof sepCalendarEventsForCycle==='function'&&sepCalendarEventsForCycle(cycle).length>0;
 const allEvents=calendarEventsForGroup(g);
 const upcoming=allEvents.filter(e=>e.end>now||(e.end===e.start&&e.start>=now));
 const isOngoing=e=>(e.start<=now&&e.end>now)||(e.end===e.start&&e.start===now);
 const row=e=>{
  const badges=[];
  if(isOngoing(e))badges.push('<span class="badge">En curso</span>');
  if(e.source==='custom')badges.push('<span class="badge badge-custom">Grupo</span>');
  const removeBtn=e.source==='custom'?`<button type="button" class="text-button danger" data-delete-calendar-event="${esc(e.id)}" aria-label="Eliminar fecha ${esc(e.title)}">Eliminar</button>`:'';
  return `<article class="dashboard-calendar-event"><div class="dashboard-calendar-event-head"><strong>${esc(e.title)}</strong>${removeBtn}</div><small>${esc(calendarDateLabel(e))}${e.source==='custom'&&e.category?' · '+esc(e.category):''}</small>${badges.length?`<div class="dashboard-calendar-badges">${badges.join('')}</div>`:''}</article>`;
 };
 const missingSepNote=hasSep?'':`<p class="muted dashboard-calendar-note">No hay calendario SEP precargado para el ciclo ${esc(cycle||g?.year||'actual')}; puedes registrar las fechas importantes de tu grupo.</p>`;
 const summaryLabel=hasSep?`Ciclo escolar ${esc(cycle)} · SEP y grupo`:`Ciclo escolar ${esc(cycle||g?.year||'—')} · Fechas del grupo`;
 return `<div class="dashboard-calendar-head"><h2>Fechas importantes</h2><button type="button" class="text-button" data-add-calendar-event>+ Agregar fecha</button></div><p class="calendar-cycle">${summaryLabel}</p>${missingSepNote}${upcoming.length?upcoming.slice(0,4).map(row).join(''):'<p class="muted">No hay próximas fechas registradas.</p>'}${allEvents.length?`<details class="dashboard-calendar-all"><summary>Ver todas las fechas (${allEvents.length})</summary>${allEvents.map(row).join('')}</details>`:''}<p class="calendar-source">${hasSep?'Incluye calendario SEP oficial y fechas personalizadas de tu grupo.':'Las fechas que agregues se guardan en tus respaldos y sincronización.'}</p>`;
}
function addCalendarEvent(){
 if(!group())return;
 const categories=[['Escolar','Escolar'],['Junta','Junta de padres'],['Entrega','Entrega / Evaluación'],['Festival','Festival / Evento'],['CTE','CTE / Reunión']];
 modal('Agregar fecha importante',field('Título','title','text','','required maxlength="140"')+field('Fecha de inicio','start','date',today(),'required')+field('Fecha de fin (opcional)','endDate','date','')+selectField('Categoría','category',categories,'Escolar'),f=>{
  const title=String(f.title||'').trim();
  if(!title)throw Error('Escribe el título de la fecha');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.start||''))throw Error('Selecciona una fecha de inicio válida');
  const endInput=String(f.endDate||'').trim();
  if(endInput&&!/^\d{4}-\d{2}-\d{2}$/.test(endInput))throw Error('Selecciona una fecha de fin válida');
  if(endInput&&endInput<f.start)throw Error('La fecha de fin no puede ser anterior al inicio');
  const end=nextIsoDay(endInput||f.start);
  const category=String(f.category||'').trim().slice(0,60);
  return change(s=>{
   const target=s.groups.find(item=>item.id===s.active);
   if(!target)return;
   if(!Array.isArray(target.customEvents))target.customEvents=[];
   target.customEvents.push({id:uid(),start:f.start,end,title,...(category?{category}:{})});
  });
 },'Fecha agregada al calendario');
}
async function deleteCalendarEvent(id){
 const msg='¿Eliminar esta fecha personalizada?';
 const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Eliminar fecha',confirmLabel:'Eliminar',danger:true}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);
 if(!ok)return;
 await change(s=>{
  const target=s.groups.find(item=>item.id===s.active);
  if(target&&Array.isArray(target.customEvents))target.customEvents=target.customEvents.filter(ev=>ev.id!==id);
 });
}
