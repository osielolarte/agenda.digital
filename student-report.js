'use strict';
let reportStudentId='';
function reportAttendance(student,period){
 const dates=new Set(state.attendance.filter(a=>a.group===state.active&&a.student===student&&(!period||(a.date>=period.start&&a.date<=period.end))).map(a=>a.date));
 for(const d of state.suspendedDays||[])if(d.group===state.active&&(!period||(d.date>=period.start&&d.date<=period.end)))dates.add(d.date);
 const counts=attendanceTotals({id:student},[...dates].map(value=>({value})));
 return [dates.size,counts.A,counts.F,counts.R,counts.J,counts.S,counts.percent];
}
function reportTaskCounts(student,period,homework){
 const tasks=state.tasks.filter(t=>t.group===state.active&&(homework?t.kind==='Tarea':t.kind!=='Tarea')&&(!period||t.periodId===period.id));
 const count=code=>tasks.filter(t=>t.deliveries?.[student]===code).length,E=count('E'),I=count('I'),N=count('N');
 return [tasks.length,E,I,N,tasks.length-E-I-N,tasks.length?Math.round(E/tasks.length*100)+'%':'—'];
}
function reportTable(headers,rows,footer=''){
 return `<div class="general-report-table-wrap"><table class="general-report-table"><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>${footer}</table></div>`;
}
function generalStudentReport(student){
 const g=group(),config=assessment(),number=value=>value===undefined||value===null?'—':Number(value).toFixed(1),periods=config.periods;
 const summary=periods.map(p=>[p.name,...config.areas.map(a=>{const result=weightedArea(student.id,p.id,a.id);return number(result?.value)+(result&&!result.complete?'*':'')}),number(periodAverage(student.id,p.id))]);
 const section=(title,html)=>`<section class="general-report-section"><h2>${esc(title)}</h2>${html}</section>`;
 const stats=(title,headers,fn)=>section(title,reportTable(['Periodo',...headers],[...periods.map(p=>[p.name,...fn(p)]),['Ciclo completo',...fn(null)]]));
 const criteria=config.areas.map(a=>section(a.name,reportTable(['Criterio','Peso',...periods.map(p=>p.name)],a.criteria.map(c=>[c.name,Number(c.weight.toFixed(2))+'%',...periods.map(p=>number(criterionValue(student.id,p.id,a.id,c.id)))]))));
 return `<article class="general-student-report"><header class="general-report-heading"><div><span class="report-eyebrow">SEGUIMIENTO ESCOLAR</span><h1>Informe general del alumno</h1></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.level||'Primaria')} · ${esc(g.name)} · ${esc(g.shift||'')}</p><p>Ciclo ${esc(g.year)} · CCT: ${esc(g.cct||'—')}</p><p>Docente: ${esc(g.teacher||'—')}</p></div></header><section class="general-report-identity"><h2>${esc(student.name)}</h2><dl>${[['Número de lista',student.listNumber],['CURP',student.curp],['Sexo',student.sex],['Nacimiento',student.birthDate?dateObject(student.birthDate).toLocaleDateString('es-MX'):''],['Tutor',student.guardian],['Teléfono',student.phone]].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl></section>${section('Calificaciones',reportTable(['Periodo',...config.areas.map(a=>a.name),'Promedio'],summary,`<tfoot><tr><th colspan="${config.areas.length+1}">Promedio general</th><td>${number(generalAverage(student.id))}</td></tr></tfoot>`)+ '<p class="general-report-note">* Promedio provisional. Los criterios pendientes no cuentan como cero. Se utilizan las escalas y ponderaciones de Evaluaciones.</p>')}<div class="general-report-criteria"><h2>Criterios de evaluación por campo formativo</h2>${criteria.join('')||'<p>No hay campos formativos configurados.</p>'}</div>${stats('Asistencia',['Días con registro','Asistencias','Faltas','Retardos','Justificadas','Suspensión','% asistencia'],p=>reportAttendance(student.id,p))}${stats('Tareas',['Tareas','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,true))}${stats('Actividades en clase y evidencias',['Actividades','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,false))}<p class="general-report-note">Asistencia: (asistencias + retardos) / (asistencias + retardos + faltas). Cumplimiento: entregadas / total registrado. Actividades incluye los tipos distintos de Tarea. Los registros sin periodo solo aparecen en el total del ciclo.</p><div class="attendance-signatures"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div></div></article>`;
}
function generalReportView(){
 const student=students(true).find(s=>s.id===reportStudentId);
 if(!student)return pageHeading('Informe general del alumno','Selecciona un alumno de este grupo.')+'<button data-page="Alumnos">Volver a Alumnos</button>';
 return `<div class="toolbar"><button data-page="Alumnos">Volver a Alumnos</button><button class="primary" data-general-report-print>Imprimir o guardar PDF</button></div>${generalStudentReport(student)}`;
}
async function printGeneralStudentReport(){
 flushTaskInputs();await saveQueue;const student=students(true).find(s=>s.id===reportStudentId);if(!student)return;
 $('#attendance-print')?.remove();const print=document.createElement('section');print.id='attendance-print';print.className='general-report-print';print.innerHTML='<style media="print">@page{size:letter portrait;margin:12mm}</style>'+generalStudentReport(student);document.body.appendChild(print);await document.fonts.ready;document.body.classList.add('attendance-printing');window.print();
}
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.studentReport){flushTaskInputs();await saveQueue;normalizeTasks(state);reportStudentId=button.dataset.studentReport;navigate('Informe general')}else if(button.hasAttribute('data-general-report-print'))await printGeneralStudentReport()});
