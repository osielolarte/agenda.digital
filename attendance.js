'use strict';
let attendanceMode='day',attendanceMonth=today().slice(0,7);
const attendanceCodes=[['A','Presente','Asistencia'],['F','Falta','Falta'],['R','Retardo','Retardo'],['J','Justificada','Falta justificada'],['S','Suspensión','Suspensión']];
const dateObject=value=>new Date(value+'T12:00:00');
const isoLocal=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const monthTitle=()=>{const label=dateObject(attendanceMonth+'-01').toLocaleDateString('es-MX',{month:'long',year:'numeric'});return label.charAt(0).toUpperCase()+label.slice(1)};
function activeGroupRef(targetGroup){return targetGroup||(typeof group==='function'?group():null)}
function manualSuspensionRecord(value,gId=state.active){return (state.suspendedDays||[]).find(d=>d.group===gId&&d.date===value)||null}
function calendarSuspensionInfo(value,targetGroup){return typeof calendarSuspensionForDate==='function'?calendarSuspensionForDate(value,activeGroupRef(targetGroup)):null}
function suspensionInfo(value,targetGroup){
 const g=activeGroupRef(targetGroup),gId=g?.id||state.active;
 const manual=manualSuspensionRecord(value,gId);
 if(manual){
  if(manual.active===false)return null;
  return {date:value,description:manual.description||calendarSuspensionInfo(value,g)?.description||'',source:'manual'};
 }
 return calendarSuspensionInfo(value,g);
}
function suspendedDay(value,targetGroup){return Boolean(suspensionInfo(value,targetGroup))}
function suspensionDescription(value,targetGroup){return suspensionInfo(value,targetGroup)?.description||''}
const storedAttendance=(id,value)=>state.attendance.find(a=>a.group===state.active&&a.student===id&&a.date===value)?.status||'';
function attendanceNote(id,value){return state.attendance.find(a=>a.group===state.active&&a.student===id&&a.date===value)?.note||''}
function attendanceStatus(id,value){return suspendedDay(value)?'Suspensión':storedAttendance(id,value)}
const attendanceCode=status=>attendanceCodes.find(c=>c[1]===status)?.[0]||'';
function monthlyStudents(){const base=students(true).filter(s=>s.active!==false||state.attendance.some(a=>a.student===s.id&&a.group===state.active&&a.date.startsWith(attendanceMonth)));return typeof filterStudentsByGrade==='function'?filterStudentsByGrade(base):base}
function monthDays(){const [year,month]=attendanceMonth.split('-').map(Number),days=[];for(let n=1;n<=new Date(year,month,0).getDate();n++){const value=`${attendanceMonth}-${String(n).padStart(2,'0')}`,day=dateObject(value).getDay();if((day!==0&&day!==6)||suspendedDay(value)||state.attendance.some(a=>a.group===state.active&&a.date===value))days.push({value,n,week:['D','L','M','M','J','V','S'][day]})}return days}
function attendanceTotals(student,days){const counts={A:0,F:0,R:0,J:0,S:0};for(const day of days){const code=attendanceCode(attendanceStatus(student.id,day.value));if(code)counts[code]++}const total=counts.A+counts.F+counts.R;return {...counts,percent:total?Math.round((counts.A+counts.R)/total*100)+'%':'—'}}
async function saveAttendance(id,value,status,note){
 return change(s=>{
  const prev=s.attendance.find(a=>a.group===s.active&&a.student===id&&a.date===value);
  s.attendance=s.attendance.filter(a=>!(a.group===s.active&&a.student===id&&a.date===value));
  if(!status)return;
  const keepsNote=['Justificada','Retardo','Falta'].includes(status);
  const nextNote=keepsNote?(note===undefined?(prev?.note||''):String(note||'').trim().slice(0,240)):'';
  s.attendance.push({group:s.active,student:id,date:value,status,...(nextNote?{note:nextNote}:{})});
 });
}
function editAttendanceNote(studentId,value){
 const st=students(true).find(s=>s.id===studentId),status=storedAttendance(studentId,value);
 if(!st||!['Justificada','Retardo','Falta'].includes(status))return;
 modal('Motivo · '+st.name,`<p>${esc(status)} · ${esc(dateObject(value).toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'}))}</p>`+area('Motivo breve (opcional, máx. 240 caracteres)','note',attendanceNote(studentId,value),false),async f=>{
  const note=String(f.note||'').trim().slice(0,240);
  return saveAttendance(studentId,value,status,note);
 },'Motivo guardado');
}
async function toggleSuspension(value){
 if(!suspendedDay(value)){editSuspension(value);return}
 const msg='¿Reactivar este día? Se recuperarán los registros que tenía antes de suspenderlo.';
 const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Reactivar día',confirmLabel:'Reactivar'}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);
 if(!ok)return;
 const isCalendar=Boolean(calendarSuspensionInfo(value));
 await change(s=>{
  s.suspendedDays=(s.suspendedDays||[]).filter(d=>!(d.group===s.active&&d.date===value));
  if(isCalendar)s.suspendedDays.push({group:s.active,date:value,active:false,description:''});
 });
 toast('Día reactivado');
}
function editSuspension(value){
 const active=state.active,currentDesc=suspensionDescription(value);
 modal(suspendedDay(value)?'Descripción de la suspensión':'Suspender día','<p>'+esc(dateObject(value).toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'}))+'</p>'+area('Descripción de la suspensión','description',currentDesc,false),async data=>{
  await change(s=>{
   s.suspendedDays=(s.suspendedDays||[]).filter(d=>!(d.group===active&&d.date===value));
   s.suspendedDays.push({group:active,date:value,description:data.description.trim()});
  });
  return true;
 });
}
function areConsecutiveSchoolDays(prevIso,nextIso){
 const prev=dateObject(prevIso),next=dateObject(nextIso);
 const diff=Math.round((next-prev)/86400000);
 if(diff===1)return true;
 return diff===3&&prev.getDay()===5&&next.getDay()===1;
}
function groupSuspensionRanges(entries){
 const sorted=[...entries].sort((a,b)=>a.date.localeCompare(b.date));
 const ranges=[];
 for(const item of sorted){
  const desc=item.description||'Sin descripción';
  const last=ranges.at(-1);
  if(last&&last.description===desc&&areConsecutiveSchoolDays(last.end,item.date)){
   last.end=item.date;
   last.dates.push(item.date);
  }else{
   ranges.push({start:item.date,end:item.date,dates:[item.date],description:desc});
  }
 }
 return ranges;
}
function formatSuspensionRangeLabel(start,end){
 const formatOne=v=>dateObject(v).toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'});
 if(!end||start===end)return formatOne(start);
 if(start.slice(0,7)===end.slice(0,7))return `${Number(start.slice(8))} al ${formatOne(end)}`;
 return `${formatOne(start)} al ${formatOne(end)}`;
}
function editSuspensionRange(start,end){
 const active=state.active,dates=[],cur=dateObject(start),last=dateObject(end);
 while(cur<=last){
  const iso=isoLocal(cur);
  if(suspendedDay(iso))dates.push(iso);
  cur.setDate(cur.getDate()+1);
 }
 if(!dates.length)return;
 modal('Descripción de la suspensión',`<p>${esc(formatSuspensionRangeLabel(start,end))}</p>`+area('Descripción de la suspensión','description',suspensionDescription(start),false),async data=>{
  const text=data.description.trim(),targetSet=new Set(dates);
  await change(s=>{
   s.suspendedDays=(s.suspendedDays||[]).filter(d=>!(d.group===active&&targetSet.has(d.date)));
   for(const d of dates)s.suspendedDays.push({group:active,date:d,description:text});
  });
  return true;
 });
}
function suspensionNotes(print=false){
 const [year,month]=attendanceMonth.split('-').map(Number),daysInMonth=new Date(year,month,0).getDate(),dates=new Set();
 for(let n=1;n<=daysInMonth;n++){
  const iso=`${attendanceMonth}-${String(n).padStart(2,'0')}`;
  if(suspendedDay(iso))dates.add(iso);
 }
 for(const a of state.attendance||[]){
  if(a.group===state.active&&a.date.startsWith(attendanceMonth)&&a.status==='Suspensión'){
   const manual=manualSuspensionRecord(a.date);
   if(manual?.active!==false)dates.add(a.date);
  }
 }
 if(!dates.size)return '';
 const entries=[...dates].sort().map(value=>({date:value,description:suspensionDescription(value)||'Sin descripción'}));
 const ranges=groupSuspensionRanges(entries);
 return '<section class="suspension-notes"><h3>Días suspendidos</h3><ul>'+ranges.map(r=>{
  const editBtn=print?'':(r.dates.length===1?` <button data-edit-suspension="${r.start}">Editar descripción</button>`:` <button data-edit-suspension-range="${r.start}..${r.end}">Editar descripción</button>`);
  return `<li><strong>${esc(formatSuspensionRangeLabel(r.start,r.end))}</strong>: ${esc(r.description)}${editBtn}</li>`;
 }).join('')+'</ul></section>';
}

function monthTable(print=false){const days=monthDays(),list=monthlyStudents();return `<table class="attendance-matrix"><colgroup><col class="student-width">${days.map(()=>'<col class="date-width">').join('')}${['A','F','R','J','S'].map(()=>'<col class="count-width">').join('')}<col class="percent-width"></colgroup><thead><tr><th class="student-column">Alumnos</th>${days.map(d=>`<th class="day-column ${suspendedDay(d.value)?'suspended-column':''}">${print?`<span>${d.n}</span>`:`<button class="day-suspension" data-suspend-date="${d.value}" title="${suspendedDay(d.value)?'Reactivar':'Suspender'} ${d.value}" aria-label="${suspendedDay(d.value)?'Reactivar':'Suspender'} día ${d.value}">${d.n}</button>`}<small>${d.week}</small></th>`).join('')}${['A','F','R','J','S','%'].map(c=>`<th class="total-column">${c}</th>`).join('')}</tr></thead><tbody>${list.map(s=>{const totals=attendanceTotals(s,days);return `<tr><td class="student-column name">${esc(s.listNumber||'—')}. ${esc(s.name)}${s.active===false?' <small>(baja)</small>':''}</td>${days.map(d=>{const status=attendanceStatus(s.id,d.value),code=attendanceCode(status),note=attendanceNote(s.id,d.value);return `<td class="attendance-cell status-${code||'empty'}${!print&&note?' has-attendance-note':''}"${!print&&note?` title="${esc(note)}"`:''}>${print?`<span class="printed-mark">${esc(code)||'·'}</span>`:`<span class="cell-print">${code||'·'}</span><select class="month-mark" data-month-student="${s.id}" data-mark-date="${d.value}" aria-label="Asistencia de ${esc(s.name)} el ${d.value}" ${suspendedDay(d.value)?'disabled':''}><option value="" ${!status?'selected':''}>·</option>${attendanceCodes.map(([c,v])=>`<option value="${v}" ${v===status?'selected':''}>${c}</option>`).join('')}</select>`}</td>`}).join('')}${['A','F','R','J','S'].map(c=>`<td class="attendance-total" data-total="${c}">${totals[c]}</td>`).join('')}<td class="attendance-total" data-total="percent"><strong>${totals.percent}</strong></td></tr>`}).join('')}</tbody><tfoot><tr><th class="student-column">Presentes</th>${days.map(d=>`<td>${suspendedDay(d.value)?'S':list.filter(s=>['Presente','Retardo'].includes(attendanceStatus(s.id,d.value))).length}</td>`).join('')}<td colspan="6"></td></tr></tfoot></table>`}
function attendanceView(){const heading=pageHeading('Asistencia','A asistencia · F falta · R retardo · J falta justificada · S suspensión');const tabs=`<div class="attendance-tabs" role="group" aria-label="Vista de asistencia"><button aria-pressed="${attendanceMode==='day'}" data-attendance-view="day">Lista del día</button><button aria-pressed="${attendanceMode==='month'}" data-attendance-view="month">Mes completo</button></div>${typeof multiGradeFilterBar==='function'?multiGradeFilterBar():''}`;
 if(attendanceMode==='month')return heading+tabs+`<div class="toolbar attendance-toolbar"><button data-attendance-step="-1" aria-label="Mes anterior">‹</button><input type="month" id="attendance-month" value="${attendanceMonth}" aria-label="Mes de asistencia"><button data-attendance-step="1" aria-label="Mes siguiente">›</button><button class="print-month-button" data-attendance-print>Imprimir o guardar PDF</button><button data-attendance-csv>Exportar CSV</button></div><section class="panel month-panel">${monthlyStudents().length?`<div class="table-wrap">${monthTable()}</div>`:empty('Agrega alumnos primero','La asistencia mensual aparecerá aquí.')}</section>${suspensionNotes()}<p class="attendance-help">Selecciona una casilla para marcar A, F, R, J, S o dejarla vacía. Toca el número de un día para suspenderlo o reactivarlo para todo el grupo. Los fines de semana aparecen si tienen registros.</p><p class="attendance-help">El porcentaje cuenta A y R como presencia; F cuenta como falta. J, S y las casillas vacías se excluyen.</p>`;
 const rawList=students().concat(students(true).filter(s=>s.active===false&&storedAttendance(s.id,date))),list=typeof filterStudentsByGrade==='function'?filterStudentsByGrade(rawList):rawList,supInfo=suspensionInfo(date),counts=attendanceCodes.map(([code,status])=>`<span class="attendance-count status-${code}">${code} ${list.filter(s=>attendanceStatus(s.id,date)===status).length}</span>`).join('');return heading+tabs+`<div class="toolbar attendance-toolbar"><button data-attendance-step="-1" aria-label="Día anterior">‹</button><input type="date" id="attendance-date" aria-label="Fecha de asistencia" value="${date}"><button data-attendance-step="1" aria-label="Día siguiente">›</button><button data-attendance-today>Hoy</button><div class="day-bulk"><button data-action="all-present" ${supInfo?'disabled':''}>Todos presentes</button><button data-suspend-date="${date}">${supInfo?'Reactivar día':'Suspender día'}</button><button data-attendance-clear>Limpiar el día</button></div></div><section class="panel"><div class="daily-heading"><h2>${esc(dateObject(date).toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</h2><div class="attendance-counts">${counts}<span class="attendance-count">Sin registro ${list.filter(s=>!attendanceStatus(s.id,date)).length}</span></div></div>${supInfo?`<div class="info suspended-info">Día suspendido: ${esc(supInfo.description||'Sin descripción')}${supInfo.source==='sep'?' <span class="badge">Calendario escolar</span>':''} <button data-edit-suspension="${date}">Editar descripción</button></div>`:''}${list.length?`<div class="table-wrap"><table class="daily-list"><tbody>${list.map(s=>{const currentStatus=attendanceStatus(s.id,date),note=attendanceNote(s.id,date),canNote=!suspendedDay(date)&&['Justificada','Retardo','Falta'].includes(currentStatus);return `<tr><td class="name">${esc(s.listNumber||'—')}. ${esc(s.name)}${s.active===false?' <span class="badge">Baja</span>':''}${canNote?`<div class="attendance-note-wrap"><button type="button" class="text-button attendance-note-btn" data-attendance-note="${esc(s.id)}">${note?esc(note):'+ Motivo'}</button></div>`:''}</td><td><div class="attendance-marks">${attendanceCodes.map(([code,status,label])=>`<button class="attendance-mark ${currentStatus===status?'selected status-'+code:''}" data-day-student="${s.id}" data-day-status="${status}" aria-label="${label} para ${esc(s.name)}" aria-pressed="${currentStatus===status}" ${suspendedDay(date)?'disabled':''}>${code}</button>`).join('')}</div></td></tr>`}).join('')}</tbody></table></div>`:empty('Agrega alumnos primero','La lista de asistencia aparecerá aquí.')}</section>`}
function attendanceCsvData(){
 const days=monthDays(),list=monthlyStudents();
 const headers=['N.º','Alumno',...days.map(d=>`${d.n} ${d.week}`),'A','F','R','J','S','%'];
 const rows=list.map(s=>{
  const totals=attendanceTotals(s,days);
  return [s.listNumber||'',s.name+(s.active===false?' (baja)':''),...days.map(d=>attendanceCode(attendanceStatus(s.id,d.value))),totals.A,totals.F,totals.R,totals.J,totals.S,totals.percent==='—'?'':totals.percent];
 });
 rows.push(['','Presentes',...days.map(d=>suspendedDay(d.value)?'S':list.filter(s=>['Presente','Retardo'].includes(attendanceStatus(s.id,d.value))).length),'','','','','','']);
 return {filename:csvFilename(['Asistencia',group()?.name,attendanceMonth]),headers,rows};
}
async function exportMonthlyAttendanceCsv(){
 await saveQueue;
 if(!monthlyStudents().length){toast('Agrega alumnos primero para exportar.');return;}
 const {filename,headers,rows}=attendanceCsvData();
 downloadCsv(filename,headers,rows);
}
async function printMonthlyAttendance(){await saveQueue;const g=group();let print=$('#attendance-print');if(!print){print=document.createElement('section');print.id='attendance-print';document.body.appendChild(print)}print.className='monthly-attendance-print';print.innerHTML=`<style media="print">@page{size:letter landscape;margin:10mm}</style><div class="attendance-print-heading"><div><span class="print-kicker">CONTROL ESCOLAR · ASISTENCIA MENSUAL</span><h1>Registro de asistencia</h1><p class="print-month">${esc(monthTitle())}</p></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.level||'Primaria')} · ${esc(g.name)} · ${esc(g.shift||'')}</p><p>CCT: ${esc(g.cct||'____________________')}</p><p>Ciclo escolar ${esc(g.year)}</p></div></div><div class="print-code-legend" aria-label="Códigos de asistencia">${attendanceCodes.map(([code,,label])=>`<span><b class="status-${code}">${code}</b> ${esc(label)}</span>`).join('')}</div>${monthTable(true)}${suspensionNotes(true)}<div class="attendance-signatures"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div></div>`;await fitAttendanceToPage(print);document.body.classList.add('attendance-printing');print.dataset.printReady='true';window.print()}
window.addEventListener('afterprint',()=>{document.body.classList.remove('attendance-printing');$('#attendance-print')?.remove()});
document.addEventListener('click',async e=>{const el=e.target.closest('button');if(!el)return;if(el.dataset.attendanceView){attendanceMode=el.dataset.attendanceView;if(attendanceMode==='month')attendanceMonth=date.slice(0,7);render()}else if(el.dataset.attendanceStep){const step=Number(el.dataset.attendanceStep);if(attendanceMode==='day'){const d=dateObject(date);d.setDate(d.getDate()+step);date=isoLocal(d);attendanceMonth=date.slice(0,7)}else{const d=dateObject(attendanceMonth+'-01');d.setMonth(d.getMonth()+step);attendanceMonth=isoLocal(d).slice(0,7);date=attendanceMonth+'-01'}render()}else if(el.hasAttribute('data-attendance-today')){date=today();attendanceMonth=date.slice(0,7);render()}else if(el.dataset.dayStudent){const status=storedAttendance(el.dataset.dayStudent,date)===el.dataset.dayStatus?'':el.dataset.dayStatus;await saveAttendance(el.dataset.dayStudent,date,status)}else if(el.dataset.attendanceNote){editAttendanceNote(el.dataset.attendanceNote,date)}else if(el.dataset.editSuspension){editSuspension(el.dataset.editSuspension)}else if(el.dataset.editSuspensionRange){const [s,end]=el.dataset.editSuspensionRange.split('..');editSuspensionRange(s,end)}else if(el.dataset.suspendDate){await toggleSuspension(el.dataset.suspendDate)}else if(el.hasAttribute('data-attendance-clear')){const msg='¿Limpiar todos los registros y la suspensión de este día?';const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Limpiar asistencia',confirmLabel:'Limpiar',danger:true}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);if(ok){const isCalendar=Boolean(calendarSuspensionInfo(date));await change(s=>{s.attendance=s.attendance.filter(a=>!(a.group===s.active&&a.date===date));s.suspendedDays=(s.suspendedDays||[]).filter(d=>!(d.group===s.active&&d.date===date));if(isCalendar)s.suspendedDays.push({group:s.active,date,active:false,description:''})})}}else if(el.hasAttribute('data-attendance-print'))printMonthlyAttendance();else if(el.hasAttribute('data-attendance-csv'))exportMonthlyAttendanceCsv()});
document.addEventListener('change',async e=>{if(e.target.id==='attendance-month'&&e.target.value){attendanceMonth=e.target.value;date=attendanceMonth+'-01';render()}else if(e.target.dataset.monthStudent){const table=$('.month-panel .table-wrap'),scroll=table?.scrollLeft||0;await saveAttendance(e.target.dataset.monthStudent,e.target.dataset.markDate,e.target.value);if($('.month-panel .table-wrap'))$('.month-panel .table-wrap').scrollLeft=scroll}});






