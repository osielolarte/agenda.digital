const birthdayMonths=[8,9,10,11,12,1,2,3,4,5,6,7],birthdayMonthNames=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'],birthdayColors=['#2870bc','#63a838','#8052b7','#ef9316','#ec5364','#12a5b5','#1696a5','#e96091','#66a82c','#e7ad16','#398dcb','#8063be'];
function birthdayCalendar(){
 const g=group(),raw=students();
 const list=typeof filterStudentsByGrade==='function'?filterStudentsByGrade(raw):raw;
 const grade=typeof activeGradeFilter==='function'?activeGradeFilter():'';
 const groupLabel=g.name+(grade?` · ${grade}.º grado`:'');
 return `<div class="birthday-heading"><span aria-hidden="true">🎈</span><div><h1>Cumpleaños del grupo</h1><p>Una mirada a los cumpleaños del ciclo escolar</p></div><span aria-hidden="true">🎂</span></div><div class="birthday-meta"><span><strong>Ciclo escolar:</strong> ${esc(g.year)}</span><span><strong>Grupo:</strong> ${esc(groupLabel)}</span><span><strong>Docente:</strong> ${esc(g.teacher||'—')}</span></div><div class="birthday-grid">${birthdayMonths.map((month,i)=>{const roster=list.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.birthDate||'')&&Number(s.birthDate.slice(5,7))===month).sort((a,b)=>Number(a.birthDate.slice(8))-Number(b.birthDate.slice(8))||a.name.localeCompare(b.name,'es'));return `<section class="birthday-month" style="--birthday-color:${birthdayColors[i]}"><h2>${birthdayMonthNames[month-1]}</h2><div class="birthday-labels"><span>Nombre</span><span>Día</span></div>${roster.length?roster.map(s=>`<div class="birthday-row"><span>${esc(s.name)}</span><strong>${Number(s.birthDate.slice(8))}</strong></div>`).join(''):'<p class="birthday-empty">Sin cumpleaños registrados</p>'}</section>`}).join('')}</div>`;
}
function birthdaysView(){
 const raw=students(),list=typeof filterStudentsByGrade==='function'?filterStudentsByGrade(raw):raw,missing=list.filter(s=>!s.birthDate).length;
 const gradeBar=typeof multiGradeFilterBar==='function'?multiGradeFilterBar():'';
 return pageHeading('Cumpleaños','Las fechas se toman automáticamente de los datos de Alumnos.','<button class="primary" data-print-birthdays>Imprimir o guardar PDF</button>')+gradeBar+`<section class="panel birthday-calendar">${birthdayCalendar()}</section>${missing?`<p class="attendance-help">${missing} alumno(s) sin fecha de nacimiento. Agrégala desde Alumnos → Editar para que aparezcan aquí.</p>`:''}`;
}
async function printBirthdays(){
 await printLetterPage({
  className:'birthday-print',
  html:`<article class="activity-print-page"><div class="activity-page-content">${birthdayCalendar()}</div></article>`,
 });
}
document.addEventListener('click',e=>{if(e.target.closest('[data-print-birthdays]'))printBirthdays()});
