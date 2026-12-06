'use strict';
let reportStudentId='',reportIncludeIncidents=false,reportIncludeNotes=false;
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
function generalStudentReport(student,options={includeIncidents:reportIncludeIncidents,includeNotes:reportIncludeNotes}){
 const g=group(),config=assessment(),number=value=>value===undefined||value===null?'—':String(Math.round(Number(value))),average=value=>value===undefined||value===null?'—':Number(value).toFixed(1),periods=config.periods;
 const summary=periods.map(p=>[p.name,...config.areas.map(a=>{const result=weightedArea(student.id,p.id,a.id);return number(result?.value)+(result&&!result.complete?'*':'')}),average(periodAverage(student.id,p.id))]);
 const section=(title,html)=>`<section class="general-report-section"><h2>${esc(title)}</h2>${html}</section>`;
 const stats=(title,headers,fn)=>section(title,reportTable(['Periodo',...headers],[...periods.map(p=>[p.name,...fn(p)]),['Ciclo completo',...fn(null)]]));
 const extras=(options?.includeIncidents?studentIncidentsSection(student,section):'')+(options?.includeNotes?studentNotesSection(student,section):'');
 return `<article class="general-student-report"><header class="general-report-heading"><div><span class="report-eyebrow">SEGUIMIENTO ESCOLAR</span><h1>Informe general del alumno</h1></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.level||'Primaria')} · ${esc(g.name)} · ${esc(g.shift||'')}</p><p>Ciclo ${esc(g.year)} · CCT: ${esc(g.cct||'—')}</p><p>Docente: ${esc(g.teacher||'—')}</p></div></header><section class="general-report-identity"><h2>${esc(student.name)}</h2><dl>${[['Número de lista',student.listNumber],['CURP',student.curp],['Sexo',student.sex],['Nacimiento',student.birthDate?dateObject(student.birthDate).toLocaleDateString('es-MX'):''],['Tutor',student.guardian],['Teléfono',student.phone]].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl></section>${section('Calificaciones',reportTable(['Periodo',...config.areas.map(a=>a.name),'Promedio'],summary,`<tfoot><tr><th colspan="${config.areas.length+1}">Promedio general</th><td>${average(generalAverage(student.id))}</td></tr></tfoot>`)+ '<p class="general-report-note">* Promedio provisional. Los criterios pendientes no cuentan como cero.</p>')}${stats('Asistencia',['Días con registro','Asistencias','Faltas','Retardos','Justificadas','Suspensión','% asistencia'],p=>reportAttendance(student.id,p))}${stats('Tareas',['Tareas','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,true))}${stats('Actividades en clase y evidencias',['Actividades','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,false))}${extras}<div class="attendance-signatures"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div></div></article>`;
}
function generalReportView(){
 const student=students(true).find(s=>s.id===reportStudentId);
 if(!student)return pageHeading('Informe general del alumno','Selecciona un alumno de este grupo.')+'<button data-page="Alumnos">Volver a Alumnos</button>';
 return `<div class="toolbar"><button data-page="Alumnos">Volver a Alumnos</button><label class="check-label report-option"><input type="checkbox" id="report-include-incidents" ${reportIncludeIncidents?'checked':''}>Incluir incidencias</label><label class="check-label report-option"><input type="checkbox" id="report-include-notes" ${reportIncludeNotes?'checked':''}>Incluir notas del alumno</label><button class="primary" data-general-report-print>Imprimir o guardar PDF</button></div>${generalStudentReport(student)}`;
}
function buildGroupStudentReportsHtml({includeIncidents=false,includeNotes=false,includeInactive=false}={}){
 return students(includeInactive).map(student=>`<div class="general-report-page">${generalStudentReport(student,{includeIncidents,includeNotes})}</div>`).join('');
}
function openGroupReportsModal(){
 const activeCount=students().length,totalCount=students(true).length;
 if(!totalCount){toast('Agrega alumnos primero para imprimir sus informes.');return;}
 modal('Imprimir informes del grupo',`<p>Se generará un único PDF en formato Carta (una hoja por alumno). Elige qué secciones adicionales deseas incluir:</p><label class="check-label"><input type="checkbox" name="includeIncidents">Incluir incidencias</label><label class="check-label"><input type="checkbox" name="includeNotes">Incluir notas del alumno</label><label class="check-label"><input type="checkbox" name="includeInactive">Incluir alumnos dados de baja (${totalCount-activeCount})</label><p class="attendance-help" id="group-reports-count">Se imprimirán ${activeCount} informe(s).</p>`,async f=>{
  const includeInactive=f.includeInactive==='on';
  if(!students(includeInactive).length)throw Error('No hay alumnos para imprimir.');
  $('#dialog').close();
  await printGroupStudentReports({includeIncidents:f.includeIncidents==='on',includeNotes:f.includeNotes==='on',includeInactive});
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
document.addEventListener('change',event=>{
 if(event.target.id==='report-include-incidents'){reportIncludeIncidents=event.target.checked;render();}
 else if(event.target.id==='report-include-notes'){reportIncludeNotes=event.target.checked;render();}
});
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.studentReport){flushTaskInputs();await saveQueue;normalizeTasks(state);reportStudentId=button.dataset.studentReport;reportIncludeIncidents=false;reportIncludeNotes=false;navigate('Informe general')}else if(button.hasAttribute('data-general-report-print'))await printGeneralStudentReport();else if(button.hasAttribute('data-print-group-reports'))openGroupReportsModal()});

async function fitGeneralReportPages(print,targets){
 const width=195.9,height=259.4,pxPerMm=96/25.4;
 const frame=document.createElement('iframe');frame.style.cssText=`position:fixed;left:-10000px;width:${width}mm;height:${height}mm;visibility:hidden`;document.body.appendChild(frame);
 try{
  const doc=frame.contentDocument;doc.open();doc.write('<!doctype html><html><head></head><body class="attendance-printing"></body></html>');doc.close();
  doc.documentElement.dataset.theme=document.documentElement.dataset.theme||'blue';
  let rules='';for(const sheet of document.styleSheets){try{for(const rule of sheet.cssRules){rules+=rule.cssText+'\n';if(rule.type===CSSRule.MEDIA_RULE&&rule.conditionText.includes('print'))rules+=Array.from(rule.cssRules).map(r=>r.cssText).join('\n')+'\n'}}catch{}}
  const style=doc.createElement('style');style.textContent=rules;doc.head.appendChild(style);
  const copy=print.cloneNode(true);doc.body.appendChild(copy);await doc.fonts.ready;
  const availableHeight=height*pxPerMm-8;
  const copyTargets=targets.length?Array.from(copy.querySelectorAll('.general-report-page')):[copy];
  const realTargets=targets.length?targets:[print];
  for(let idx=0;idx<copyTargets.length;idx++){
   const copyPage=copyTargets[idx],realPage=realTargets[idx];
   copyPage.style.setProperty('--general-report-scale','1');
   const report=copyPage.querySelector('.general-student-report');
   if(!report)continue;
   if(print.classList.contains('incident-report-print')){
    let fontLow=10,fontHigh=15;
    for(let i=0;i<18;i++){const font=(fontLow+fontHigh)/2;copyPage.style.setProperty('--incident-font-size',font+'px');if(report.scrollHeight<=availableHeight)fontLow=font;else fontHigh=font}
    copyPage.style.setProperty('--incident-font-size',fontLow+'px');realPage.style.setProperty('--incident-font-size',fontLow+'px');
   }
   let low=.01,high=1;
   // Reflow at each candidate width: the final result fills the printable width.
   for(let i=0;i<24;i++){const candidate=(low+high)/2;copyPage.style.setProperty('--general-report-scale',String(candidate));const measured=Math.max(report.scrollHeight*candidate,report.getBoundingClientRect().height);if(measured<=availableHeight)low=candidate;else high=candidate}
   realPage.style.setProperty('--general-report-scale',String(low));
  }
 }finally{frame.remove()}
}
async function fitGeneralReportToPage(print){return fitGeneralReportPages(print,[])}
async function fitGeneralReportsToPages(print){return fitGeneralReportPages(print,Array.from(print.querySelectorAll('.general-report-page')))}
