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
 return `<div class="general-report-table-wrap"><table class="general-report-table"><colgroup><col style="width:18%">${headers.slice(1).map(()=>`<col style="width:${82/(headers.length-1)}%">`).join('')}</colgroup><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>${footer}</table></div>`;
}
function generalStudentReport(student){
 const g=group(),config=assessment(),number=value=>value===undefined||value===null?'—':String(Math.round(Number(value))),average=value=>value===undefined||value===null?'—':Number(value).toFixed(1),periods=config.periods;
 const summary=periods.map(p=>[p.name,...config.areas.map(a=>{const result=weightedArea(student.id,p.id,a.id);return number(result?.value)+(result&&!result.complete?'*':'')}),average(periodAverage(student.id,p.id))]);
 const section=(title,html)=>`<section class="general-report-section"><h2>${esc(title)}</h2>${html}</section>`;
 const stats=(title,headers,fn)=>section(title,reportTable(['Periodo',...headers],[...periods.map(p=>[p.name,...fn(p)]),['Ciclo completo',...fn(null)]]));
 return `<article class="general-student-report"><header class="general-report-heading"><div><span class="report-eyebrow">SEGUIMIENTO ESCOLAR</span><h1>Informe general del alumno</h1></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.level||'Primaria')} · ${esc(g.name)} · ${esc(g.shift||'')}</p><p>Ciclo ${esc(g.year)} · CCT: ${esc(g.cct||'—')}</p><p>Docente: ${esc(g.teacher||'—')}</p></div></header><section class="general-report-identity"><h2>${esc(student.name)}</h2><dl>${[['Número de lista',student.listNumber],['CURP',student.curp],['Sexo',student.sex],['Nacimiento',student.birthDate?dateObject(student.birthDate).toLocaleDateString('es-MX'):''],['Tutor',student.guardian],['Teléfono',student.phone]].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl></section>${section('Calificaciones',reportTable(['Periodo',...config.areas.map(a=>a.name),'Promedio'],summary,`<tfoot><tr><th colspan="${config.areas.length+1}">Promedio general</th><td>${average(generalAverage(student.id))}</td></tr></tfoot>`)+ '<p class="general-report-note">* Promedio provisional. Los criterios pendientes no cuentan como cero.</p>')}${stats('Asistencia',['Días con registro','Asistencias','Faltas','Retardos','Justificadas','Suspensión','% asistencia'],p=>reportAttendance(student.id,p))}${stats('Tareas',['Tareas','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,true))}${stats('Actividades en clase y evidencias',['Actividades','Entregadas','Incompletas','No entregadas','Sin registro','% cumplimiento'],p=>reportTaskCounts(student.id,p,false))}<div class="attendance-signatures"><div><div class="signature-line"></div><strong>${esc(g.teacher||'Nombre del docente: ____________________')}</strong><p>Docente del grupo · Firma</p></div><div><div class="signature-line"></div><strong>${esc(g.director||'Nombre del Director(a): ____________________')}</strong><p>Director(a) · Firma</p></div></div></article>`;
}
function generalReportView(){
 const student=students(true).find(s=>s.id===reportStudentId);
 if(!student)return pageHeading('Informe general del alumno','Selecciona un alumno de este grupo.')+'<button data-page="Alumnos">Volver a Alumnos</button>';
 return `<div class="toolbar"><button data-page="Alumnos">Volver a Alumnos</button><button class="primary" data-general-report-print>Imprimir o guardar PDF</button></div>${generalStudentReport(student)}`;
}
async function printGeneralStudentReport(){
 flushTaskInputs();await saveQueue;const student=students(true).find(s=>s.id===reportStudentId);if(!student)return;
 $('#attendance-print')?.remove();const print=document.createElement('section');print.id='attendance-print';print.className='general-report-print';print.innerHTML='<style media="print">@page{size:letter portrait;margin:10mm}</style>'+generalStudentReport(student);document.body.appendChild(print);await fitGeneralReportToPage(print);document.body.classList.add('attendance-printing');window.print();
}
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.studentReport){flushTaskInputs();await saveQueue;normalizeTasks(state);reportStudentId=button.dataset.studentReport;navigate('Informe general')}else if(button.hasAttribute('data-general-report-print'))await printGeneralStudentReport()});

async function fitGeneralReportToPage(print){
 const width=195.9,height=259.4,pxPerMm=96/25.4;
 const frame=document.createElement('iframe');frame.style.cssText=`position:fixed;left:-10000px;width:${width}mm;height:${height}mm;visibility:hidden`;document.body.appendChild(frame);
 try{
  const doc=frame.contentDocument;doc.open();doc.write('<!doctype html><html><head></head><body class="attendance-printing"></body></html>');doc.close();
  doc.documentElement.dataset.theme=document.documentElement.dataset.theme||'blue';
  let rules='';for(const sheet of document.styleSheets){try{for(const rule of sheet.cssRules){rules+=rule.cssText+'\n';if(rule.type===CSSRule.MEDIA_RULE&&rule.conditionText.includes('print'))rules+=Array.from(rule.cssRules).map(r=>r.cssText).join('\n')+'\n'}}catch{}}
  const style=doc.createElement('style');style.textContent=rules;doc.head.appendChild(style);
  const copy=print.cloneNode(true);doc.body.appendChild(copy);await doc.fonts.ready;
  copy.style.setProperty('--general-report-scale','1');
  const report=copy.querySelector('.general-student-report');
  const availableHeight=height*pxPerMm-8;
  if(print.classList.contains('incident-report-print')){
   let fontLow=10,fontHigh=15;
   for(let i=0;i<18;i++){const font=(fontLow+fontHigh)/2;copy.style.setProperty('--incident-font-size',font+'px');if(report.scrollHeight<=availableHeight)fontLow=font;else fontHigh=font}
   copy.style.setProperty('--incident-font-size',fontLow+'px');print.style.setProperty('--incident-font-size',fontLow+'px');
  }
  let low=.01,high=1;
  // Reflow at each candidate width: the final result fills the printable width.
  for(let i=0;i<24;i++){const candidate=(low+high)/2;copy.style.setProperty('--general-report-scale',String(candidate));const measured=Math.max(report.scrollHeight*candidate,report.getBoundingClientRect().height);if(measured<=availableHeight)low=candidate;else high=candidate}
  const scale=low;
  print.style.setProperty('--general-report-scale',String(scale));
 }finally{frame.remove()}
}
