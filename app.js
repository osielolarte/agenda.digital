'use strict';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),uid=()=>crypto.randomUUID(),today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const sections=[['Inicio','⌂','Tu agenda, en un solo lugar.'],['Alumnos','♙','Administra la información de tus estudiantes.'],['Asistencia','▦','Registra asistencias, faltas y retardos.'],['Evaluaciones','▤','Captura calificaciones y consulta promedios.'],['Tareas','☑','Organiza actividades y registra entregas.'],['Incidencias','⚑','Registra hechos, acuerdos y seguimiento.'],['Diario','✎','Anota pendientes, acuerdos y notas del grupo.'],['Cumpleaños','☆','Consulta los cumpleaños del grupo.'],['Fichas descriptivas','◫','Genera e imprime fichas descriptivas del alumno.'],['Sincronización','⇄','Sincroniza con Google Drive.'],['Importar y exportar','⇅','Descarga o restaura tus respaldos.']];
let state={version:1,groups:[],students:[],attendance:[],evaluations:[],tasks:[],records:[],active:''},db,page='Inicio',date=today(),filter='',studentFilter='',selectedStudent='',installEvent;
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4000)}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('agenda-digital',1);r.onupgradeneeded=()=>r.result.createObjectStore('notebook');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)})}
let notebookRevision = 0;

function readNotebook() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('notebook');
    const store = tx.objectStore('notebook');
    const data = store.get('data');
    const sync = store.get('drive-sync');
    const revision = store.get('revision');
    tx.oncomplete = () => resolve({ data: data.result, sync: sync.result || null, revision: revision.result || 0 });
    tx.onabort = () => reject(tx.error);
  });
}

function loadNotebook(saved) {
  if (saved.data) {
    state = validateBackup(saved.data);
    normalizeTasks(state);
  }
  driveLedger = saved.sync;
  notebookRevision = saved.revision;
}

async function commitNotebook(next, ledger) {
  const revision = notebookRevision;
  await new Promise((resolve, reject) => {
    const tx = db.transaction('notebook', 'readwrite');
    const store = tx.objectStore('notebook');
    const stored = store.get('revision');
    let stale = false;
    stored.onsuccess = () => {
      stale = (stored.result || 0) !== revision;
      if (stale) {
        tx.abort();
        return;
      }
      store.put(next, 'data');
      if (ledger) store.put(ledger, 'drive-sync');
      store.put(revision + 1, 'revision');
    };
    tx.oncomplete = resolve;
    tx.onabort = () => {
      if (stale) {
        const error = Error('Otra pestaña guardó cambios. Revisa la Agenda y vuelve a intentarlo.');
        error.staleNotebook = true;
        reject(error);
      } else {
        reject(tx.error || Error('No se pudieron guardar los cambios.'));
      }
    };
  }).catch(error => {
    if (error.staleNotebook) driveRefreshFromTab();
    throw error;
  });
  state = next;
  driveLedger = ledger;
  notebookRevision = revision + 1;
  driveChannel?.postMessage(notebookRevision);
}

async function persist(next = state) {
  const ledger = driveLedger ? structuredClone(driveLedger) : null;
  if (ledger) {
    for (const group of next.groups) ensureAssessment(group, next);
    driveTrackChanges(ledger, state, next);
  }
  await commitNotebook(next, ledger);
  if (ledger?.pending.length) driveSchedule();
}
let saveQueue=Promise.resolve();
function change(fn){const operation=saveQueue.then(async()=>{const next=structuredClone(state);try{fn(next);protectClosedTasks(state,next);}catch(e){toast(e.message);return false}normalizeTasks(next);try{await persist(next);render();return true}catch(e){toast(e.staleNotebook ? e.message : 'No se pudo guardar. Conserva esta ventana y exporta un respaldo.');return false}});saveQueue=operation.catch(()=>{});return operation}
const group=()=>state.groups.find(g=>g.id===state.active),students=(all=false)=>state.students.filter(s=>s.group===state.active&&(all||s.active!==false)).sort((a,b)=>(a.listNumber??Infinity)-(b.listNumber??Infinity)||a.name.localeCompare(b.name,'es')),records=()=>state.records.filter(r=>r.group===state.active),studentName=id=>state.students.find(s=>s.id===id)?.name||'Todo el grupo';
function options(){return '<option value="">Todo el grupo</option>'+students(true).map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}
function field(label,name,type='text',value='',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`}
function selectField(label,name,choices,value=''){return `<label>${label}<select name="${name}">${choices.map(([v,t])=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`}
function area(label,name,value='',required=true){return `<label>${label}<textarea name="${name}" ${required?'required':''}>${esc(value)}</textarea></label>`}
function modal(title,fields,submit,successMessage='Guardado en tu dispositivo'){$('#dialog').classList.remove('group-dialog');$('#dialog-title').textContent=title;$('#fields').innerHTML=fields;const sb=$('#form')?.querySelector?.('[type=submit]');if(sb)sb.hidden=!submit;$('#form').onchange=null;$('#form').onsubmit=async e=>{e.preventDefault();if(!submit){$('#dialog').close();return}const f=e.currentTarget;const button=f.querySelector('[type=submit]');button.disabled=true;try{if(await submit(Object.fromEntries(new FormData(f)))){for(const input of f.querySelectorAll('input[type=password]'))input.value='';$('#dialog').close();toast(successMessage)}}catch(err){toast(err.message||'No se pudo guardar')}finally{button.disabled=false}};$('#dialog').showModal()}
function confirmDialog(message,{title='Confirmar acción',confirmLabel='Confirmar',cancelLabel='Cancelar',danger=false}={}){
 const dialog=$('#confirm-dialog');
 if(!dialog||typeof dialog.showModal!=='function')return Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(message):true);
 $('#confirm-title').textContent=title;$('#confirm-message').textContent=message;
 const ok=$('#confirm-ok'),cancel=$('#confirm-cancel'),close=$('#confirm-close');
 ok.textContent=confirmLabel;ok.classList.toggle('danger-primary',!!danger);cancel.textContent=cancelLabel;
 return new Promise(resolve=>{
  let settled=false;
  const finish=result=>{if(settled)return;settled=true;ok.onclick=null;cancel.onclick=null;close.onclick=null;dialog.removeEventListener('cancel',onCancel);if(dialog.open)dialog.close();resolve(result)};
  const onCancel=e=>{e.preventDefault();finish(false)};
  ok.onclick=()=>finish(true);cancel.onclick=()=>finish(false);close.onclick=()=>finish(false);
  dialog.addEventListener('cancel',onCancel);dialog.showModal();
 });
}
function addGroup(editId){
 const previous=typeof editId==='string'?state.groups.find(g=>g.id===editId):null;
 const grades=[1,2,3,4,5,6];
 const fields=`<div class="group-grid">${selectField('Nivel','level',[['Primaria','Primaria']])}<fieldset class="group-type"><legend>Tipo de grupo</legend><label class="choice"><input type="radio" name="groupType" value="single" checked>Un solo grado</label><label class="choice"><input type="radio" name="groupType" value="multi">Multigrado</label></fieldset><div id="single-grade">${selectField('Grado','grade',grades.map(g=>[String(g),`${g}.º`]))}</div><fieldset id="multi-grades" hidden><legend>Grados que atiende</legend><div class="grade-checks">${grades.map(g=>`<label><input type="checkbox" name="grades" value="${g}" checked disabled>${g}.º</label>`).join('')}</div><small>Selecciona los grados que atiende este grupo.</small></fieldset>${field('Sección','section','text','A','maxlength="20"')}${field('Nombre del grupo','name','text','','maxlength="80" placeholder="Si lo dejas vacío se sugiere"')}${field('Ciclo escolar','year','text','2026-2027','required maxlength="30"')}${selectField('Turno','shift',[['Matutino','Matutino'],['Vespertino','Vespertino'],['Tiempo completo','Tiempo completo']])}<div class="full-width">${field('Escuela','school','text','','maxlength="150" placeholder="Nombre de la escuela"')}</div>${field('CCT','cct','text','','maxlength="20" placeholder="Clave del centro de trabajo"')}${field('Docente','teacher','text','','maxlength="140" placeholder="Nombre del docente"')}${selectField('Identificación del docente','teacherGender',[['','Sin especificar'],['male','Maestro 👨‍🏫'],['female','Maestra 👩‍🏫']])}${selectField('Gama de colores','teacherTheme',[['auto','Automática según docente'],['blue','Azul petróleo y celeste'],['plum','Ciruela y lavanda']])}${field('Director(a)','director','text','','maxlength="140" placeholder="Nombre del Director(a)"')}<div class="full-width">${selectField('Configuración inicial','configuration',[['standard','Cuatro campos formativos, tres periodos y escala de 5 a 10'],['empty','Sin evaluaciones iniciales · Escala de 5 a 10']])}<small>Puedes cambiar los criterios y las escalas en Evaluaciones.</small></div></div>`;
 modal(previous?'Editar grupo':'Nuevo grupo',fields,f=>{const formData=new FormData($('#form'));const selected=f.groupType==='multi'?formData.getAll('grades').map(Number):[Number(f.grade)];if(!selected.length)throw Error('Selecciona al menos un grado');const section=f.section.trim();const suggested=f.groupType==='multi'?`Multigrado ${selected.map(g=>g+'.º').join(', ')}${section?' · '+section:''}`:`${selected[0]}.º${section?' '+section:''}`;return change(s=>{const id=previous?.id||uid();const details={name:f.name.trim()||suggested,school:f.school.trim(),year:f.year.trim(),level:'Primaria',groupType:f.groupType,grades:selected,section,shift:f.shift,cct:f.cct.trim(),teacher:f.teacher.trim(),teacherGender:f.teacherGender,teacherTheme:f.teacherTheme,director:f.director.trim()};if(previous)Object.assign(s.groups.find(g=>g.id===id),details);else s.groups.push({id,...details,configuration:f.configuration,min:5,max:10,pass:6});s.active=id})});
 $('#dialog').classList.add('group-dialog');$('#form').onchange=e=>{if(e.target.name!=='groupType')return;const multi=e.target.value==='multi';$('#single-grade').hidden=multi;$('#single-grade select').disabled=multi;$('#multi-grades').hidden=!multi;$('#multi-grades').querySelectorAll('input').forEach(input=>input.disabled=!multi)};
 if(previous){for(const key of ['name','school','year','section','shift','cct','teacher','teacherGender','teacherTheme','director'])if(previous[key]!=null)$('#form').elements[key].value=previous[key];$('#form').elements.grade.value=String(previous.grades?.[0]||1);const type=previous.groupType||'single';$('#form').querySelector(`input[name=groupType][value=${type}]`).checked=true;$('#form').onchange({target:{name:'groupType',value:type}});$('#multi-grades').querySelectorAll('input').forEach(input=>input.checked=(previous.grades||[1]).includes(Number(input.value)));const config=$('#form').elements.configuration.closest('.full-width');config.innerHTML=`<small>La edición conserva los alumnos, evaluaciones y registros existentes.</small><div class="actions"><button type="button" data-clone-group="${esc(previous.id)}">Duplicar para nuevo ciclo</button><button type="button" data-toggle-archive-group="${esc(previous.id)}">${previous.archived?'Reactivar grupo':'Archivar grupo'}</button><button type="button" class="danger" data-delete-group="${esc(previous.id)}">Eliminar grupo</button></div>`}
}
function splitName(name){const parts=String(name||'').trim().split(/\s+/);return {paternal:parts.length>1?parts.shift():'',maternal:parts.length>1?parts.shift():'',given:parts.join(' ')}}
function nextNumber(){return Math.max(0,...students(true).map(s=>Number(s.listNumber)||0))+1}
function addStudent(id){const old=state.students.find(s=>s.id===id)||{},parts=old.given!==undefined?old:splitName(old.name);const g=group();modal(id?'Editar alumno':'Agregar alumno',`<div class="group-grid">${field('Número de lista','listNumber','number',old.listNumber||nextNumber(),'required min="1" step="1"')}${field('Apellido paterno','paternal','text',parts.paternal||'','maxlength="70"')}${field('Apellido materno','maternal','text',parts.maternal||'','maxlength="70"')}${field('Nombre(s)','given','text',parts.given||'','required maxlength="100"')}${field('CURP','curp','text',old.curp||'','maxlength="18" pattern="[A-Za-z0-9]{18}" placeholder="18 caracteres (opcional)"')}${selectField('Sexo','sex',[['','Sin especificar'],['Femenino','Femenino'],['Masculino','Masculino']],old.sex||'')}${field('Fecha de nacimiento','birthDate','date',old.birthDate||'')}${field('Madre, padre o tutor','guardian','text',old.guardian||'','maxlength="140"')}${field('Teléfono de contacto','phone','tel',old.phone||'','maxlength="30"')}${g.groupType==='multi'?selectField('Grado del alumno','studentGrade',(g.grades||[]).map(n=>[String(n),n+'.º']),String(old.studentGrade||g.grades[0])):''}<div class="full-width">${area('Notas','notes',old.notes||'',false)}</div><label class="full-width check-label"><input type="checkbox" name="active" ${old.active!==false?'checked':''}>Alumno activo en el grupo (desmarca para dar de baja sin borrar su historial)</label>${id?`<div class="full-width"><button type="button" class="danger" data-delete-student="${esc(id)}">Eliminar alumno</button></div>`:''}</div>`,f=>{if(!f.given.trim())throw Error('Escribe el nombre del alumno');const listNumber=Number(f.listNumber);if(students(true).some(s=>s.id!==id&&s.listNumber===listNumber))throw Error('Ese número de lista ya está asignado');const details={...f,listNumber,paternal:f.paternal.trim(),maternal:f.maternal.trim(),given:f.given.trim(),curp:f.curp.trim().toUpperCase(),active:f.active==='on',name:[f.paternal,f.maternal,f.given].map(t=>t.trim()).filter(Boolean).join(' '),studentGrade:Number(f.studentGrade||g.grades?.[0]||1)};return change(s=>{if(id)Object.assign(s.students.find(a=>a.id===id),details);else s.students.push({id:uid(),group:s.active,...details})})});$('#dialog').classList.add('group-dialog')}
function normalizeBirthDate(raw){
 const v=String(raw||'').trim();
 let year,month,day;
 let m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
 if(m){year=Number(m[1]);month=Number(m[2]);day=Number(m[3]);}
 else if((m=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v))){day=Number(m[1]);month=Number(m[2]);year=Number(m[3]);}
 else return '';
 const d=new Date(year,month-1,day);
 if(d.getFullYear()!==year||d.getMonth()!==month-1||d.getDate()!==day)return '';
 return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function normalizeSex(raw){
 const v=String(raw||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 if(['f','femenino','mujer','nina'].includes(v))return 'Femenino';
 if(['m','h','masculino','hombre','nino','varon'].includes(v))return 'Masculino';
 return '';
}
function parseNameEntry(text){
 const clean=String(text||'').trim();
 if(clean.includes(',')){const [last,...given]=clean.split(',');const surnames=last.trim().split(/\s+/);return {paternal:surnames.shift()||'',maternal:surnames.join(' '),given:given.join(' ').trim()}}
 return splitName(clean);
}
function detectPasteHeader(cells){
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const map={};
 const patterns=[
  ['listNumber',/^(no|n\.?o\.?|num|numero|#|lista)$/],
  ['paternal',/^(apellido paterno|paterno|primer apellido|ap\.? paterno)$/],
  ['maternal',/^(apellido materno|materno|segundo apellido|ap\.? materno)$/],
  ['given',/^(nombre|nombres|nombre\(s\))$/],
  ['fullName',/^(alumno|alumno\(a\)|nombre completo)$/],
  ['curp',/^curp$/],
  ['birthDate',/^(fecha de nacimiento|nacimiento|f\.?\s*nac\.?|fecha nac\.?)$/],
  ['sex',/^(sexo|genero)$/],
  ['guardian',/^(tutor|madre.*tutor|padre.*tutor|madre, padre o tutor)$/],
  ['phone',/^(telefono|tel\.?|celular|contacto)$/],
  ['notes',/^(notas|observaciones)$/]
 ];
 cells.forEach((cell,idx)=>{const val=norm(cell);for(const [key,rx] of patterns){if(map[key]===undefined&&rx.test(val)){map[key]=idx;break}}});
 return Object.keys(map).length>=2&&(map.given!==undefined||map.fullName!==undefined)?map:null;
}
function parsePastedStudents(raw){
 const lines=String(raw||'').split(/\r?\n/).map(l=>l.trimEnd()).filter(l=>l.trim());
 if(!lines.length)return [];
 if(!lines.some(l=>l.includes('\t'))){
  return lines.map(line=>line.replace(/^\s*\d+[.)\-\s]+/,'').trim()).filter(Boolean).map(line=>{
   const p=parseNameEntry(line);
   return {...p,name:[p.paternal,p.maternal,p.given].filter(Boolean).join(' '),curp:'',birthDate:'',sex:'',guardian:'',phone:'',notes:''};
  });
 }
 const rows=lines.map(l=>l.split('\t').map(c=>c.trim()));
 const header=detectPasteHeader(rows[0]);
 const dataRows=header?rows.slice(1):rows;
 return dataRows.filter(cells=>cells.some(Boolean)).map(cells=>{
  if(header){
   const get=k=>header[k]!==undefined?(cells[header[k]]||'').trim():'';
   let paternal=get('paternal'),maternal=get('maternal'),given=get('given');
   if(!paternal&&!maternal&&get('fullName')){const p=parseNameEntry(get('fullName'));paternal=p.paternal;maternal=p.maternal;given=p.given;}
   else if(!paternal&&!maternal&&given&&given.includes(',')){const p=parseNameEntry(given);paternal=p.paternal;maternal=p.maternal;given=p.given;}
   return {paternal,maternal,given,name:[paternal,maternal,given].filter(Boolean).join(' '),curp:get('curp').toUpperCase(),birthDate:normalizeBirthDate(get('birthDate')),sex:normalizeSex(get('sex')),guardian:get('guardian'),phone:get('phone'),notes:get('notes')};
  }
  const rest=[...cells];
  if(rest.length>1&&/^\d{1,3}[.)]?$/.test(rest[0]))rest.shift();
  let curp='',birthDate='',sex='',phone='',firstTyped=-1;
  const textBefore=[],textAfter=[];
  rest.forEach(cell=>{
   if(!cell)return;
   if(!curp&&/^[A-Za-z]{4}\d{6}[A-Za-z0-9]{8}$/.test(cell)){curp=cell.toUpperCase();if(firstTyped<0)firstTyped=1;return;}
   const bd=normalizeBirthDate(cell);
   if(!birthDate&&bd){birthDate=bd;if(firstTyped<0)firstTyped=1;return;}
   const sx=normalizeSex(cell);
   if(!sex&&sx){sex=sx;if(firstTyped<0)firstTyped=1;return;}
   if(!phone&&/^[+\d()\s-]{7,20}$/.test(cell)&&cell.replace(/\D/g,'').length>=7){phone=cell;if(firstTyped<0)firstTyped=1;return;}
   if(firstTyped<0)textBefore.push(cell);else textAfter.push(cell);
  });
  let nameParts={paternal:'',maternal:'',given:''};
  if(textBefore.length>=3){nameParts={paternal:textBefore[0],maternal:textBefore[1],given:textBefore[2]};if(textBefore.length>3)textAfter.unshift(...textBefore.slice(3));}
  else if(textBefore.length===2){nameParts={paternal:textBefore[0],maternal:'',given:textBefore[1]};}
  else if(textBefore.length===1){nameParts=parseNameEntry(textBefore[0]);}
  return {...nameParts,name:[nameParts.paternal,nameParts.maternal,nameParts.given].filter(Boolean).join(' '),curp,birthDate,sex,guardian:textAfter[0]||'',phone,notes:textAfter.slice(1).join(' · ')};
 });
}
function pasteStudents(){
 modal('Pegar lista de alumnos',`<p>Pega un alumno por renglón (<strong>apellido paterno, apellido materno y nombre</strong> o «Apellidos, Nombre») o copia varias columnas directo desde <strong>Excel / Hojas de cálculo</strong> (nombre, CURP, nacimiento, sexo, tutor y teléfono).</p>${area('Lista de alumnos','names')}<p id="paste-preview" class="attendance-help" role="status"></p><label class="check-label"><input type="checkbox" name="numberInOrder" checked>Asignar número de lista en el orden pegado</label>`,f=>{
  const parsed=parsePastedStudents(f.names);
  if(!parsed.length||parsed.some(s=>!s.given))throw Error('Revisa que cada línea incluya el nombre del alumno');
  if(parsed.length>500)throw Error('Puedes agregar hasta 500 alumnos por lista');
  if(f.numberInOrder!=='on')parsed.sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const first=nextNumber();
  return change(s=>parsed.forEach((p,i)=>s.students.push({id:uid(),group:s.active,...p,listNumber:first+i,active:true,studentGrade:group().grades?.[0]||1})));
 });
 $('#form').elements.names.oninput=e=>{
  const parsed=parsePastedStudents(e.target.value);
  const extras=parsed.filter(p=>p.curp||p.birthDate||p.sex||p.guardian||p.phone).length;
  $('#paste-preview').textContent=parsed.length?`${parsed.length} alumno(s) detectados${extras?` · ${extras} con datos adicionales (CURP, nacimiento, tutor o teléfono)`:''}.`:'';
 };
}
async function renumberStudents(){const list=students(true).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));if(await confirmDialog('¿Renumerar por apellido a todos los alumnos del grupo, incluidos los dados de baja?',{title:'Ordenar por apellido',confirmLabel:'Renumerar'}))return change(s=>list.forEach((student,i)=>s.students.find(a=>a.id===student.id).listNumber=i+1))}
function pageHeading(title,sub,action=''){return `<div class="page-top"><div><div class="eyebrow">${esc(group()?.name||'MI ESPACIO DOCENTE')}</div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${action}</div>`}
function empty(title,sub,action=''){return `<div class="panel empty"><div class="symbol">▤</div><h2>${esc(title)}</h2><p>${esc(sub)}</p>${action}</div>`}
function home(){if(group())return groupDashboard();const g=group(),n=students().length;return pageHeading('Bienvenida a Agenda Digital','Un espacio para organizar lo que sucede en tu aula.')+`<section class="welcome"><div><div class="eyebrow">CADA DÍA CUENTA</div><h2>${g?esc(g.name)+' · Todo listo para tu clase':'Tu agenda digital, en tu dispositivo'}</h2><p>${g?'Alumnos, asistencia, calificaciones y seguimiento. Lo que necesitas para acompañar a tu grupo, siempre a mano.':'Crea tu primer grupo y comienza a llevar la lista, la asistencia y el expediente de cada alumno. Tus datos se guardan en este navegador.'}</p><div class="actions"><button class="primary" data-action="${g?'students':'group'}">${g?'Ver mis alumnos':'Crear mi primer grupo'}</button><button data-action="${g?'attendance':'restore'}">${g?'Pasar asistencia':'Restaurar un respaldo'}</button></div></div><div class="welcome-mark">▤</div></section>`+(g?`<div class="stats"><div class="stat"><small>ALUMNOS</small><strong>${n}</strong><small>En este grupo</small></div><div class="stat"><small>ASISTENCIA HOY</small><strong>${state.attendance.filter(a=>a.group===g.id&&a.date===today()&&a.status==='Presente'&&students().some(s=>s.id===a.student)).length}/${n}</strong><small>Presentes registrados</small></div><div class="stat"><small>EVALUACIONES</small><strong>${state.evaluations.filter(e=>e.group===g.id).length}</strong><small>En el ciclo escolar</small></div><div class="stat"><small>TAREAS</small><strong>${state.tasks.filter(t=>t.group===g.id).length}</strong><small>Actividades registradas</small></div></div>`:'')+`<div class="section-label">Todo para acompañar a tu grupo</div><div class="cards">${sections.slice(1).map(([name,symbol,desc])=>`<button class="card" data-page="${name}"><span class="symbol">${symbol}</span><h2>${name}</h2><p>${desc}</p></button>`).join('')}</div><div class="info">Sin conexión, con tranquilidad. Abre la app una vez con internet para descargarla. Haz respaldos periódicos para conservar tu información.</div>`}
let gradeFilter='',gradeFilterGroup='';
function activeGradeFilter(){
 const g=group();
 if(!g||g.groupType!=='multi'||!Array.isArray(g.grades)||g.grades.length<2){gradeFilter='';gradeFilterGroup=g?.id||'';return ''}
 if(gradeFilterGroup!==g.id){gradeFilter='';gradeFilterGroup=g.id}
 return gradeFilter;
}
function filterStudentsByGrade(list){
 const active=activeGradeFilter();
 if(!active)return list;
 return list.filter(s=>String(s.studentGrade||'')===active);
}
function multiGradeFilterBar(){
 const g=group();
 if(!g||g.groupType!=='multi'||!Array.isArray(g.grades)||g.grades.length<2)return '';
 const active=activeGradeFilter();
 return `<div class="grade-filter-bar" role="group" aria-label="Filtrar por grado"><small>Grado:</small><button type="button" data-grade-filter="" aria-pressed="${!active}">Todos</button>${g.grades.map(n=>`<button type="button" data-grade-filter="${n}" aria-pressed="${active===String(n)}">${n}.º</button>`).join('')}</div>`;
}
function studentsResultsMarkup(){const list=filterStudentsByGrade(students(true)).filter(s=>[s.name,s.curp,s.guardian,s.code].join(' ').toLowerCase().includes(filter.toLowerCase()));return list.length?'<section class="panel table-wrap"><table class="students-table"><thead><tr><th>#</th><th>Alumno</th><th>CURP</th><th>Tutor</th><th>Teléfono</th><th></th></tr></thead><tbody>'+list.map(s=>'<tr class="'+(s.active===false?'inactive-row':'')+'"><td>'+esc(s.listNumber||'—')+'</td><td class="name">'+esc(s.name)+(s.active===false?' <span class="badge">Baja</span>':'')+(group().groupType==='multi'?'<br><span class="muted">'+esc(s.studentGrade||'—')+'.º grado</span>':'')+'</td><td class="privacy-mask">'+esc(s.curp||'')+'</td><td>'+esc(s.guardian||'')+'</td><td class="privacy-mask">'+esc(s.phone||'')+'</td><td><div class="row-actions"><button data-edit="'+esc(s.id)+'">Editar</button><button data-student-report="'+esc(s.id)+'">Informe general</button></div></td></tr>').join('')+'</tbody></table></section>':empty(students(true).length?'Sin coincidencias':'Aún no hay alumnos',students(true).length?'Prueba con otro nombre, CURP o tutor.':'Agrega uno por uno o pega la lista completa del grupo.',students(true).length?'':'<button class="primary" data-action="paste-students">Pegar lista</button>')}
function studentsCsvData(){
 const g=group(),multi=g?.groupType==='multi';
 const headers=multi?['N.º','Alumno','Estado','Grado','CURP','Fecha de nacimiento','Sexo','Tutor','Teléfono','Notas']:['N.º','Alumno','Estado','CURP','Fecha de nacimiento','Sexo','Tutor','Teléfono','Notas'];
 const list=students(true);
 const rows=list.map(s=>multi
  ?[s.listNumber||'',s.name,s.active===false?'Baja':'Activo',s.studentGrade||'',s.curp||'',s.birthDate||'',s.sex||'',s.guardian||'',s.phone||'',s.notes||'']
  :[s.listNumber||'',s.name,s.active===false?'Baja':'Activo',s.curp||'',s.birthDate||'',s.sex||'',s.guardian||'',s.phone||'',s.notes||'']);
 return {filename:csvFilename(['Alumnos',g?.name]),headers,rows};
}
async function exportStudentsCsv(){
 if(typeof saveQueue!=='undefined')await saveQueue;
 const {filename,headers,rows}=studentsCsvData();
 downloadCsv(filename,headers,rows);
}
function buildGuardiansPrintHtml({includeInactive=false,includePhone=true}={}){
 const g=group()||{};
 const list=students(includeInactive);
 const body=list.map(s=>`<tr><td>${esc(s.listNumber||'—')}</td><td>${esc(s.name)}${s.active===false?' <span class="badge">Baja</span>':''}</td><td>${esc(s.guardian||'')}</td>${includePhone?`<td>${esc(s.phone||'')}</td>`:''}<td></td></tr>`).join('');
 return `<article class="activity-print-page"><div class="activity-page-content"><div class="attendance-print-heading"><div><span class="print-kicker">JUNTA DE PADRES Y TUTORES</span><h1>Lista de asistencia y firmas</h1><p>${list.length} alumno(s)</p></div><div><strong>${esc(g.school||'Escuela: ____________________')}</strong><p>${esc(g.name||'')} · Ciclo ${esc(g.year||'')}</p><p>Docente: ${esc(g.teacher||'____________________')}</p></div></div><table class="guardians-table"><thead><tr><th>#</th><th>Alumno(a)</th><th>Madre, padre o tutor</th>${includePhone?'<th>Teléfono</th>':''}<th>Firma</th></tr></thead><tbody>${body}</tbody></table></div></article>`;
}
async function printGuardiansList(options={}){
 if(typeof flushTaskInputs==='function')flushTaskInputs();
 if(typeof saveQueue!=='undefined')await saveQueue;
 if(!students(options.includeInactive).length){toast('No hay alumnos para imprimir.');return}
 $('#attendance-print')?.remove();
 const print=document.createElement('section');
 print.id='attendance-print';
 print.className='activity-report-print student-report-print guardians-print';
 print.innerHTML='<style media="print">@page{size:letter portrait;margin:10mm}</style>'+buildGuardiansPrintHtml(options);
 document.body.appendChild(print);
 await fitStudentReportPage(print,print.querySelector('.activity-page-content'));
 print.dataset.printReady='true';
 document.body.classList.add('attendance-printing');
 window.print();
}
function openGuardiansPrintModal(){
 const hasInactive=students(true).some(s=>s.active===false);
 modal('Lista de firmas para junta','<p>Genera una hoja tamaño Carta con espacio para firma de madres, padres o tutores.</p><label class="check-label"><input type="checkbox" name="includePhone" checked>Incluir teléfono de contacto</label>'+(hasInactive?'<label class="check-label"><input type="checkbox" name="includeInactive">Incluir alumnos dados de baja</label>':''),async f=>{
  await printGuardiansList({includePhone:f.includePhone==='on',includeInactive:f.includeInactive==='on'});
  return true;
 },'Lista lista para imprimir');
 $('#form button[type=submit]').textContent='Imprimir o guardar PDF';
}
function studentView(){return pageHeading('Alumnos',students().length+' alumnos activos')+'<div class="toolbar students-toolbar"><input type="search" id="search" value="'+esc(filter)+'" placeholder="Buscar por nombre, CURP o tutor" aria-label="Buscar alumnos"><button class="primary" data-action="add-student">Agregar alumno</button><button data-action="paste-students">Pegar lista</button><button data-action="renumber" '+(!students(true).length?'disabled':'')+'>Ordenar por apellido</button><button data-print-guardians '+(!students(true).length?'disabled':'')+'>Lista de firmas</button><button data-open-citation '+(!students(true).length?'disabled':'')+'>Citatorio</button><button data-students-csv '+(!students(true).length?'disabled':'')+'>Exportar CSV</button><button data-print-group-reports '+(!students(true).length?'disabled':'')+'>Imprimir informes del grupo</button></div>'+multiGradeFilterBar()+'<div id="students-results">'+studentsResultsMarkup()+'</div>'}
function average(id){if(!group())return '—';ensureAssessment();const value=generalAverage(id);return value===null?'—':value.toFixed(1)}
function backupsView(){return pageHeading('Importar y exportar','Tu información, siempre bajo tu control.')+`<section class="panel"><h2>Guardar una copia de seguridad</h2><p>Descarga un archivo cifrado con todos tus grupos, alumnos y registros. Elige y confirma una contraseña de al menos 12 caracteres. Comprueba que aparezca en tus descargas y guárdalo en un lugar seguro; el navegador puede bloquear o cancelar la descarga.</p><div class="actions"><button class="primary" data-action="export">Descargar respaldo</button></div><p id="storage-usage" class="attendance-help"></p></section><section class="panel"><h2>Restaurar o verificar un respaldo</h2><p>Selecciona un respaldo cifrado y escribe su contraseña, o importa un JSON anterior. La restauración reemplaza la información actual: puedes verificar antes que el archivo esté íntegro sin sobrescribir tus datos.</p><div class="actions"><button data-action="restore">Seleccionar archivo para restaurar</button><button data-action="verify-backup">Verificar respaldo (sin restaurar)</button></div><p id="backup-verify-status" class="attendance-help" role="status"></p></section><div class="info">Los datos se guardan en este navegador. Si activas Drive, la Agenda envía una copia cifrada. Los respaldos se cifran con una contraseña que solo tú conoces. Los JSON anteriores siguen siendo compatibles, pero no están cifrados. No lo compartas sin autorización y protégelo en el dispositivo o almacenamiento donde lo guardes. Puedes activar la sincronización cifrada en la sección Sincronización. Borrar datos del navegador, usar modo privado o perder el dispositivo puede eliminar los registros: conserva copias periódicas y prueba que se pueden restaurar.</div>`}
function groupSelectorOptions(groups,activeId){
 if(!groups.length)return '<option>Sin grupo</option>';
 const active=groups.filter(g=>!g.archived),archived=groups.filter(g=>g.archived);
 const opt=(g,suffix='')=>`<option value="${esc(g.id)}" ${activeId===g.id?'selected':''}>${esc(g.name+suffix)}</option>`;
 if(!archived.length)return groups.map(g=>opt(g)).join('');
 return (active.length?`<optgroup label="Grupos activos">${active.map(g=>opt(g)).join('')}</optgroup>`:'')+`<optgroup label="Archivados">${archived.map(g=>opt(g,' (archivado)')).join('')}</optgroup>`;
}
function deleteGroupData(s,id){
 s.groups=s.groups.filter(g=>g.id!==id);
 s.students=s.students.filter(a=>a.group!==id);
 s.attendance=s.attendance.filter(a=>a.group!==id);
 s.evaluations=s.evaluations.filter(e=>e.group!==id);
 s.tasks=s.tasks.filter(t=>t.group!==id);
 s.records=s.records.filter(r=>r.group!==id);
 if(Array.isArray(s.suspendedDays))s.suspendedDays=s.suspendedDays.filter(d=>d.group!==id);
 if(s.curriculumProgress){
  if(Array.isArray(s.curriculumProgress.addressed))s.curriculumProgress.addressed=s.curriculumProgress.addressed.filter(r=>r.group!==id);
  if(Array.isArray(s.curriculumProgress.levels))s.curriculumProgress.levels=s.curriculumProgress.levels.filter(r=>r.group!==id);
 }
 if(s.active===id)s.active=s.groups.find(g=>!g.archived)?.id||s.groups[0]?.id||'';
}
async function toggleArchiveGroup(id){
 const target=state.groups.find(g=>g.id===id);
 if(!target)return;
 const nextArchived=!target.archived;
 const saved=await change(s=>{
  const g=s.groups.find(item=>item.id===id);
  if(!g)return;
  g.archived=nextArchived;
  if(nextArchived&&s.active===id)s.active=s.groups.find(item=>item.id!==id&&!item.archived)?.id||id;
 });
 if(!saved)return;
 if(typeof $==='function'&&$('#dialog')?.open)$('#dialog').close();
 toast(nextArchived?'Grupo archivado':'Grupo reactivado');
}
function deleteGroupModal(id){
 const target=state.groups.find(g=>g.id===id);
 if(!target)return;
 const studentsCount=state.students.filter(a=>a.group===id).length;
 const attendanceCount=state.attendance.filter(a=>a.group===id).length;
 const tasksCount=state.tasks.filter(t=>t.group===id).length;
 const recordsCount=state.records.filter(r=>r.group===id).length;
 modal('Eliminar grupo · '+target.name,`<p>Esta acción eliminará permanentemente el grupo <strong>${esc(target.name)}</strong> y todos sus datos (${studentsCount} alumno(s), ${attendanceCount} registro(s) de asistencia, ${tasksCount} actividad(es) y ${recordsCount} registro(s)/incidencia(s)). Esta acción no se puede deshacer.</p>`+field('Escribe ELIMINAR para confirmar','confirmation','text','','required autocomplete="off" placeholder="ELIMINAR"'),f=>{
  if(String(f.confirmation||'').trim().toUpperCase()!=='ELIMINAR')throw Error('Escribe ELIMINAR para confirmar.');
  return change(s=>deleteGroupData(s,id));
 },'Grupo eliminado');
 const submitButton=typeof $==='function'?$('#form button[type=submit]'):null;
 if(submitButton)submitButton.textContent='Eliminar grupo';
}
function suggestNextSchoolCycle(year){
 const match=String(year||'').match(/^(\d{4})\s*[-–—]\s*(\d{4})$/);
 if(match)return `${Number(match[1])+1}-${Number(match[2])+1}`;
 const currentYear=new Date().getFullYear();
 return `${currentYear}-${currentYear+1}`;
}
function shiftIsoYear(iso,delta=1){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||''))return iso||'';
 const [y,m,d]=iso.split('-');
 return `${Number(y)+delta}-${m}-${d}`;
}
function cloneGroupData(s,sourceId,{year,name,grades,copyStudents=true}={}){
 const src=s.groups.find(g=>g.id===sourceId);
 if(!src)throw Error('Grupo no encontrado');
 const nextGrades=Array.isArray(grades)&&grades.length?grades:(src.grades||[1]).map(n=>Math.min(6,Number(n)+1));
 const id=uid();
 const cloned={
  id,
  name:String(name||src.name).trim(),
  school:src.school||'',
  year:String(year||suggestNextSchoolCycle(src.year)).trim(),
  level:src.level||'Primaria',
  groupType:nextGrades.length>1?'multi':(src.groupType||'single'),
  grades:nextGrades,
  section:src.section||'',
  shift:src.shift||'Matutino',
  cct:src.cct||'',
  teacher:src.teacher||'',
  teacherGender:src.teacherGender||'',
  teacherTheme:src.teacherTheme||'auto',
  director:src.director||'',
  configuration:src.configuration||'standard',
  min:src.min,
  max:src.max,
  pass:src.pass,
 };
 if(src.numericScales)cloned.numericScales=structuredClone(src.numericScales);
 if(src.assessment){
  const nextAssessment=structuredClone(src.assessment);
  nextAssessment.scales={};
  nextAssessment.cells=[];
  nextAssessment.periods=(nextAssessment.periods||[]).map(p=>{
   const copy={...p,start:shiftIsoYear(p.start,1),end:shiftIsoYear(p.end,1)};
   delete copy.closure;
   return copy;
  });
  cloned.assessment=nextAssessment;
 }
 s.groups.push(cloned);
 if(copyStudents){
  const activeStudents=s.students.filter(a=>a.group===sourceId&&a.active!==false);
  for(const st of activeStudents){
   const nextGrade=cloned.groupType==='multi'?Math.min(6,Number(st.studentGrade||nextGrades[0]||1)+1):(nextGrades[0]||1);
   s.students.push({...structuredClone(st),id:uid(),group:id,studentGrade:nextGrade,active:true});
  }
 }
 s.active=id;
 return cloned;
}
function cloneGroupModal(id){
 const target=state.groups.find(g=>g.id===id);
 if(!target)return;
 const nextYear=suggestNextSchoolCycle(target.year);
 const nextGrades=(target.grades||[1]).map(n=>Math.min(6,Number(n)+1));
 const sec=target.section?` ${target.section}`:'';
 const suggestedName=nextGrades.length>1?`Multigrado ${nextGrades.map(g=>g+'.º').join(', ')}${target.section?' · '+target.section:''}`:`${nextGrades[0]}.º${sec}`;
 modal('Duplicar grupo para nuevo ciclo','<p>Se copiarán escuela, docente, áreas y criterios de evaluación (sin asistencia, tareas ni calificaciones anteriores).</p>'+field('Ciclo escolar nuevo','year','text',nextYear,'required maxlength="30"')+field('Grado(s) (1 a 6, separados por coma)','gradesText','text',nextGrades.join(', '),'required')+field('Nombre del nuevo grupo','name','text',suggestedName,'required maxlength="80"')+'<label class="check-label"><input type="checkbox" name="copyStudents" checked>Copiar alumnos activos y promoverlos al siguiente grado</label>',f=>{
  const year=String(f.year||'').trim(),name=String(f.name||'').trim();
  const grades=Array.from(new Set(String(f.gradesText||'').split(/[,\s]+/).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=6))).sort((a,b)=>a-b);
  if(!year||!name)throw Error('Indica el ciclo escolar y el nombre del grupo');
  if(!grades.length)throw Error('Indica al menos un grado válido entre 1 y 6');
  return change(s=>{cloneGroupData(s,id,{year,name,grades,copyStudents:f.copyStudents==='on'})});
 },'Grupo duplicado para el nuevo ciclo');
 const submitButton=typeof $==='function'?$('#form button[type=submit]'):null;
 if(submitButton)submitButton.textContent='Duplicar grupo';
}
function render(resetScroll=false){renderTeacher();const winScroll={x:window.scrollX||0,y:window.scrollY||0};const monthWrap=document.querySelector('.month-panel .table-wrap');const monthScroll=monthWrap?{top:monthWrap.scrollTop,left:monthWrap.scrollLeft}:null;const focused=$('#main').contains(document.activeElement)?document.activeElement:null;const focusId=focused?.id;const focusData=focused?Object.entries(focused.dataset):[];const focusTag=focused?.tagName;const taskScroll=document.querySelector(".task-list")?.scrollTop||0;const rosterWrap=document.querySelector("[data-task-roster-id]");const rosterScroll=rosterWrap?{id:rosterWrap.dataset.taskRosterId,group:rosterWrap.dataset.taskRosterGroup,top:rosterWrap.scrollTop,left:rosterWrap.scrollLeft}:null; $('#edit-group').hidden=!group();$('#group').innerHTML=groupSelectorOptions(state.groups,state.active);$('#nav').innerHTML=sections.map(([name,symbol])=>`<button class="${page===name?'active':''}" data-page="${name}"><span>${navigationIcon(name)}</span>${name}</button>`).join('');let html;if(page==='Inicio')html=home();else if(page==='Importar y exportar')html=backupsView();else if(page==='Sincronización')html=driveSyncView();else if(!group())html=pageHeading(page,'Primero crea un grupo para organizar tu agenda.')+empty('Cada grupo tiene su propia agenda','Agrega tu grupo para comenzar.','<button class="primary" data-action="group">Crear un grupo</button>');else html=({'Alumnos':studentView,'Informe general':generalReportView,'Asistencia':attendanceView,'Evaluaciones':evaluationsView,'Tareas':tasksView,'Incidencias':incidentsView,'Diario':typeof diaryView==='function'?diaryView:home,'Cumpleaños':birthdaysView,'Fichas descriptivas':typeof descriptiveSheetsView==='function'?descriptiveSheetsView:home}[page]||home)();$('#main').innerHTML=html;const updatedRoster=document.querySelector('[data-task-roster-id]');if(rosterScroll&&updatedRoster?.dataset.taskRosterId===rosterScroll.id&&updatedRoster.dataset.taskRosterGroup===rosterScroll.group){updatedRoster.scrollTop=rosterScroll.top;updatedRoster.scrollLeft=rosterScroll.left}if(document.querySelector('.task-list'))document.querySelector('.task-list').scrollTop=taskScroll;const updatedMonthWrap=document.querySelector('.month-panel .table-wrap');if(monthScroll&&updatedMonthWrap){updatedMonthWrap.scrollTop=monthScroll.top;updatedMonthWrap.scrollLeft=monthScroll.left;}if($('#record-filter'))$('#record-filter').value=studentFilter;if(focused){const replacement=focusId?document.getElementById(focusId):focusData.length?[...$('#main').querySelectorAll(focusTag)].find(el=>focusData.every(([key,value])=>el.dataset[key]===value)):null;replacement?.focus({preventScroll:true})}if(!resetScroll&&typeof window.scrollTo==='function')window.scrollTo(winScroll.x,winScroll.y);if(page==='Importar y exportar'&&typeof updateStorageUsage==='function')updateStorageUsage();connection()}
function navigate(p){if(p!=='Informe general'&&!sections.some(s=>s[0]===p))return;page=p;filter='';studentFilter='';render(true);setSidebarOpen(false);const title=$('#main h1');if(title){title.tabIndex=-1;title.focus({preventScroll:true})}}
async function download(){await exportEncryptedBackup()}
document.addEventListener('click',async e=>{const el=e.target.closest('button');if(!el)return;if(el.dataset.page)return navigate(el.dataset.page);if(el.dataset.edit)return addStudent(el.dataset.edit);for(const [key,collection]of [['deleteRecord','records'],['deleteTask','tasks'],['deleteEvaluation','evaluations']])if(el.dataset[key]){if(await confirmDialog('¿Eliminar este registro? Esta acción no se puede deshacer.',{title:'Eliminar registro',confirmLabel:'Eliminar',danger:true}))await change(s=>s[collection]=s[collection].filter(r=>r.id!==el.dataset[key]));return}if(el.hasAttribute('data-sw-update')){await applyServiceWorkerUpdate();return}if(el.hasAttribute('data-sw-dismiss')){hideUpdateBanner();return}if(el.hasAttribute('data-print-guardians')){openGuardiansPrintModal();return}if(el.hasAttribute('data-students-csv')){await exportStudentsCsv();return}if(el.dataset.gradeFilter!==undefined){gradeFilter=el.dataset.gradeFilter;gradeFilterGroup=state.active;render();return}if(el.dataset.cloneGroup){cloneGroupModal(el.dataset.cloneGroup);return}if(el.dataset.toggleArchiveGroup){await toggleArchiveGroup(el.dataset.toggleArchiveGroup);return}if(el.dataset.deleteGroup){deleteGroupModal(el.dataset.deleteGroup);return}if(el.dataset.deleteStudent){if(await confirmDialog('¿Eliminar al alumno y todos sus registros?',{title:'Eliminar alumno',confirmLabel:'Eliminar',danger:true}))await change(s=>{const id=el.dataset.deleteStudent;s.students=s.students.filter(a=>a.id!==id);if(s.curriculumProgress)s.curriculumProgress.levels=s.curriculumProgress.levels.filter(r=>r.student!==id);s.attendance=s.attendance.filter(a=>a.student!==id);s.records=s.records.filter(a=>a.student!==id);s.evaluations.forEach(a=>delete a.grades[id]);s.tasks.forEach(a=>{delete a.done[id];delete a.deliveries?.[id];delete a.grades?.[id];delete a.notes?.[id]});s.groups.forEach(g=>{if(g.assessment)g.assessment.cells=g.assessment.cells.filter(c=>c.student!==id)})});$('#dialog').close();return}switch(el.dataset.action){case'group':addGroup();break;case'edit-group':addGroup(state.active);break;case'paste-students':pasteStudents();break;case'renumber':await renumberStudents();break;case'students':navigate('Alumnos');break;case'attendance':navigate('Asistencia');break;case'add-student':addStudent();break;case'print':window.print();break;case'export':download();break;case'restore':$('#import').click();break;case'verify-backup':$('#verify-backup')?.click();break;case'all-present':if(suspendedDay(date))break;await change(s=>{for(const student of students()){let r=s.attendance.find(a=>a.student===student.id&&a.date===date);if(r)r.status='Presente';else s.attendance.push({group:s.active,student:student.id,date,status:'Presente'})}});toast('Asistencia guardada');break;case'scale':{const g=group();modal('Editar escala',field('Mínimo','min','number',g.min,'required step="0.1"')+field('Máximo','max','number',g.max,'required step="0.1"')+field('Nota de aprobación','pass','number',g.pass,'required step="0.1"'),f=>{const min=Number(f.min),max=Number(f.max),pass=Number(f.pass);if(max<=min||pass<min||pass>max)throw Error('Revisa los límites y la nota de aprobación');return change(s=>Object.assign(s.groups.find(g=>g.id===s.active),{min,max,pass}))});break}}});
document.addEventListener('change',async e=>{const el=e.target;if(el.id==='group'){await change(s=>s.active=el.value);return}if(el.id==='attendance-date'){date=el.value||today();attendanceMonth=date.slice(0,7);render();return}if(el.id==='record-filter'){studentFilter=el.value;render();return}if(el.id==='report-student'){selectedStudent=el.value;render();return}if(el.dataset.attendance){const id=el.dataset.attendance,status=el.value;await change(s=>{s.attendance=s.attendance.filter(a=>!(a.student===id&&a.date===date));if(status)s.attendance.push({group:s.active,student:id,date,status})});return}if(el.dataset.grade){if(!el.validity.valid){toast('La nota debe estar dentro de la escala');el.reportValidity();return}const value=el.value,id=el.dataset.student;await change(s=>{const ev=s.evaluations.find(a=>a.id===el.dataset.grade);if(value==='')delete ev.grades[id];else ev.grades[id]=Number(value)});return}if(el.dataset.task){const checked=el.checked;await change(s=>s.tasks.find(t=>t.id===el.dataset.task).done[el.dataset.student]=checked)}});
document.addEventListener('input',e=>{if(e.target.id==='search'){filter=e.target.value;const box=$('#students-results');if(box)box.innerHTML=studentsResultsMarkup();else render();}});
function validateBackupIds(value,seen=new Set(),depth=0){if(depth>64)throw Error('Respaldo demasiado anidado');if(!value||typeof value!=='object')return;if(seen.has(value))return;seen.add(value);if(Array.isArray(value)){value.forEach(item=>validateBackupIds(item,seen,depth+1));return}for(const [key,item] of Object.entries(value)){if(['__proto__','prototype','constructor'].includes(key))throw Error('Clave de respaldo reservada');if(/^(?:id|group|student|periodId|areaId|criterionId)$/.test(key)&&item!==undefined&&item!==null&&item!==''&&(typeof item!=='string'||['__proto__','prototype','constructor'].includes(item)||/[&<>"'`=\s\\]/.test(item)))throw Error('Identificador de respaldo inválido');if(key==='id'&&item==='')throw Error('Identificador de respaldo vacío');validateBackupIds(item,seen,depth+1)}}
function validateBackup(s){if(s?.version!==1||!['groups','students','attendance','evaluations','tasks','records'].every(k=>Array.isArray(s[k])))throw Error('El archivo no es un respaldo compatible');validateBackupIds(s);if(s.lastBackupDate!==undefined&&(typeof s.lastBackupDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s.lastBackupDate)))throw Error('Fecha de respaldo inválida');if(s.suspendedDays!==undefined&&!Array.isArray(s.suspendedDays))throw Error('Suspensiones inválidas');const ids=new Set();for(const g of s.groups){if(typeof g.id!=='string'||ids.has(g.id)||typeof g.name!=='string'||typeof g.year!=='string'||![g.min,g.max,g.pass].every(Number.isFinite)||g.max<=g.min||g.pass<g.min||g.pass>g.max||(g.archived!==undefined&&typeof g.archived!=='boolean'))throw Error('Grupos o escalas inválidos');validateAssessment(g);if(g.numericScales&&(!Array.isArray(g.numericScales)||!g.numericScales.length||g.numericScales.some(sc=>typeof sc.id!=='string'||typeof sc.name!=='string'||![sc.min,sc.max,sc.pass].every(Number.isFinite)||sc.min<0||sc.max<=sc.min||sc.pass<sc.min||sc.pass>sc.max)))throw Error('Escalas numéricas inválidas');if(g.customEvents!==undefined&&(!Array.isArray(g.customEvents)||g.customEvents.some(ev=>!ev||typeof ev!=='object'||typeof ev.id!=='string'||!ev.id.trim()||typeof ev.title!=='string'||!ev.title.trim()||ev.title.length>140||typeof ev.start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(ev.start)||typeof ev.end!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(ev.end)||ev.end<ev.start||(ev.category!==undefined&&(typeof ev.category!=='string'||ev.category.length>60)))))throw Error('Fechas personalizadas inválidas');ids.add(g.id)}for(const d of s.suspendedDays||[])if(!ids.has(d.group)||typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||(d.description!==undefined&&typeof d.description!=='string')||(d.active!==undefined&&typeof d.active!=='boolean'))throw Error('Suspensiones inválidas');const studentIds=new Set();for(const a of s.students){for(const key of ['curp','guardian','phone','birthDate','sex','given','paternal','maternal','notes'])if(a[key]!==undefined&&typeof a[key]!=='string')throw Error('Datos del alumno inválidos');if(a.periodObservations!==undefined&&(!a.periodObservations||typeof a.periodObservations!=='object'||Array.isArray(a.periodObservations)||Object.values(a.periodObservations).some(v=>typeof v==='string'?v.length>1000:(!v||typeof v!=='object'||Array.isArray(v)||Object.values(v).some(t=>typeof t!=='string'||t.length>1000)))))throw Error('Observaciones por periodo inválidas');if(a.listNumber!==undefined&&(!Number.isInteger(a.listNumber)||a.listNumber<1))throw Error('Número de lista inválido');if(!ids.has(a.group)||typeof a.name!=='string'||typeof a.id!=='string'||studentIds.has(a.id))throw Error('Alumnos inválidos');studentIds.add(a.id)}for(const g of s.groups){let next=Math.max(0,...s.students.filter(a=>a.group===g.id).map(a=>Number(a.listNumber)||0))+1;for(const a of s.students.filter(a=>a.group===g.id)){if(a.listNumber===undefined)a.listNumber=next++;if(a.active===undefined)a.active=true}}for(const a of s.attendance)if(!ids.has(a.group)||!studentIds.has(a.student)||typeof a.date!=='string'||!['Presente','Falta','Retardo','Justificada','Suspensión'].includes(a.status)||(a.note!==undefined&&(typeof a.note!=='string'||a.note.length>240)))throw Error('Asistencia inválida');for(const a of s.evaluations){if(!ids.has(a.group)||typeof a.title!=='string'||!a.grades||typeof a.grades!=='object'||Array.isArray(a.grades)||![a.min,a.max].every(Number.isFinite)||a.max<=a.min||Object.values(a.grades).some(v=>!Number.isFinite(v)||v<a.min||v>a.max))throw Error('Evaluaciones inválidas')}for(const task of s.tasks){for(const key of ['kind','date','body'])if(task[key]!==undefined&&typeof task[key]!=='string')throw Error('Datos de tarea inválidos');validateTaskDetails(task);}for(const a of s.tasks)if(!ids.has(a.group)||typeof a.title!=='string'||!a.done||typeof a.done!=='object'||Array.isArray(a.done)||Object.values(a.done).some(v=>typeof v!=='boolean'))throw Error('Tareas inválidas');for(const a of s.records)if(!ids.has(a.group)||typeof a.title!=='string'||typeof a.body!=='string'||typeof a.type!=='string')throw Error('Registros inválidos');for(const r of s.records.filter(r=>r.type==='ICE e IDAI')){if(!studentIds.has(r.student)||!['ICE','IDAI'].includes(r.instrument)||!['initial','middle','final'].includes(r.moment)||typeof r.date!=='string')throw Error('Evaluación diagnóstica inválida');if(r.instrument==='ICE'&&(!Array.isArray(r.answers)||r.answers.length!==23||r.answers.some(v=>v!==null&&typeof v!=='boolean')))throw Error('Resultados ICE inválidos');if(r.instrument==='IDAI'&&(!Array.isArray(r.letters)||r.letters.length!==27||r.letters.some(l=>typeof l.letter!=='string'||typeof l.response!=='string'||(l.known!==null&&typeof l.known!=='boolean'))||!['','A','B','C','D'].includes(r.level)))throw Error('Resultados IDAI inválidos')}for(const r of s.records.filter(r=>r.type==='Incidencias')){if(r.folio!==undefined&&(!Number.isInteger(r.folio)||r.folio<1))throw Error('Folio de incidencia inválido');if(r.situations!==undefined&&(!Array.isArray(r.situations)||r.situations.some(v=>typeof v!=='string')))throw Error('Situaciones inválidas');if(r.followup!==undefined&&(!Array.isArray(r.followup)||r.followup.some(n=>typeof n.date!=='string'||typeof n.text!=='string')))throw Error('Seguimiento inválido')}for(const r of s.records.filter(r=>r.type==='Diario')){if((typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date))||(typeof r.category!=='string'||!['Pendiente','Diario de clase','Acuerdo de junta','Comisión / rol','Materiales / recado'].includes(r.category))||(typeof r.title!=='string'||!r.title.trim()||r.title.length>140)||(r.body!==undefined&&(typeof r.body!=='string'||r.body.length>2000))||(r.isTask!==undefined&&typeof r.isTask!=='boolean')||(r.done!==undefined&&typeof r.done!=='boolean')||(r.pinned!==undefined&&typeof r.pinned!=='boolean')||(r.grade!==undefined&&r.grade!==''&&(typeof r.grade!=='string'||!/^[1-6]$/.test(r.grade))))throw Error('Entrada de diario inválida')}for(const r of s.records.filter(r=>r.type==='FichaDescriptiva')){if(!studentIds.has(r.student)||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||(r.strengths!==undefined&&(typeof r.strengths!=='string'||r.strengths.length>1500))||(r.areasOpportunity!==undefined&&(typeof r.areasOpportunity!=='string'||r.areasOpportunity.length>1500))||(r.recClassroom!==undefined&&(typeof r.recClassroom!=='string'||r.recClassroom.length>1000))||(r.recHome!==undefined&&(typeof r.recHome!=='string'||r.recHome.length>1000))||(r.fieldFollowup!==undefined&&(!r.fieldFollowup||typeof r.fieldFollowup!=='object'||Array.isArray(r.fieldFollowup)||Object.values(r.fieldFollowup).some(v=>typeof v!=='string'||v.length>600)))||(r.edited!==undefined&&typeof r.edited!=='boolean'))throw Error('Ficha descriptiva inválida')}if(s.curriculumProgress){const p=s.curriculumProgress;if(!Array.isArray(p.addressed)||!Array.isArray(p.levels)||p.addressed.some(r=>!ids.has(r.group)||typeof r.content!=='string'||!Number.isInteger(r.pda)||typeof r.date!=='string')||p.levels.some(r=>!ids.has(r.group)||!studentIds.has(r.student)||typeof r.content!=='string'||!['P','L'].includes(r.level)))throw Error('Avance curricular inválido')}s.active=ids.has(s.active)?s.active:(s.groups.find(g=>!g.archived)?.id||s.groups[0]?.id||'');return s}
$('#import').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{await importBackupFile(file)}catch(err){toast(err.message||'No se pudo restaurar el archivo')}finally{e.target.value=''}};
$('#verify-backup')?.addEventListener?.('change',async e=>{const file=e.target.files[0];if(!file)return;try{await verifyBackupFile(file)}catch(err){const statusEl=$('#backup-verify-status');if(statusEl)statusEl.textContent=err.message||'No se pudo verificar el archivo';toast(err.message||'No se pudo verificar el archivo')}finally{e.target.value=''}});
$('#new-group').onclick=addGroup;$('#close').onclick=$('#cancel').onclick=()=>$('#dialog').close();
function setSidebarOpen(open){const mobile=matchMedia('(max-width:700px)').matches;$('#sidebar').classList.toggle('open',mobile&&open);$('#sidebar').inert=mobile&&!open;$('#menu').setAttribute('aria-expanded',String(mobile&&open));$('#menu').setAttribute('aria-label',mobile&&open?'Cerrar menú':'Abrir menú')}
$('#menu').onclick=()=>{const open=$('#menu').getAttribute('aria-expanded')!=='true';setSidebarOpen(open);if(open)$('#nav button')?.focus()};
window.addEventListener('resize',()=>setSidebarOpen($('#menu').getAttribute('aria-expanded')==='true'));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#menu').getAttribute('aria-expanded')==='true'){setSidebarOpen(false);$('#menu').focus()}});
function openShortcutsModal(){
 modal('Atajos de teclado','<div class="shortcuts-list"><div><kbd>Alt+1</kbd> … <kbd>Alt+9</kbd><span>Cambiar entre Inicio, Alumnos, Asistencia, Evaluaciones, Tareas, Incidencias, Diario, Cumpleaños y Fichas descriptivas</span></div><div><kbd>/</kbd><span>Enfocar el buscador de la vista actual (Alumnos, Tareas, Diario o Fichas descriptivas)</span></div><div><kbd>?</kbd><span>Mostrar esta guía de atajos</span></div><div><kbd>Esc</kbd><span>Cerrar ventana modal o menú móvil</span></div></div>',null);
}
function handleGlobalShortcut(e){
 if(!e||e.ctrlKey||e.metaKey)return;
 const tag=e.target?.tagName;
 if(['INPUT','TEXTAREA','SELECT'].includes(tag)||e.target?.isContentEditable)return;
 if($('#dialog')?.open||$('#confirm-dialog')?.open)return;
 if(e.altKey&&/^[1-9]$/.test(e.key)){
  const target=sections[Number(e.key)-1]?.[0];
  if(target){e.preventDefault();navigate(target);}
  return;
 }
 if(!e.altKey&&e.key==='/'){
  const input=$('#search')||$('#task-search')||$('#diary-search')||$('#sheet-search');
  if(input){e.preventDefault();input.focus();input.select?.();}
  return;
 }
 if(!e.altKey&&e.key==='?'){
  e.preventDefault();
  openShortcutsModal();
 }
}
document.addEventListener('keydown',handleGlobalShortcut);
$('#shortcuts-help')?.addEventListener?.('click',openShortcutsModal);
setSidebarOpen(false);
let privacyMode=false;
function togglePrivacyMode(force){
 privacyMode=typeof force==='boolean'?force:!privacyMode;
 const root=document.documentElement;
 if(root?.dataset){
  if(privacyMode)root.dataset.privacy='true';
  else delete root.dataset.privacy;
 }
 const btn=$('#privacy-toggle');
 if(btn){
  btn.setAttribute('aria-pressed',String(privacyMode));
  btn.textContent=privacyMode?'Mostrar datos':'Ocultar datos';
 }
 return privacyMode;
}
function connection(){$('#connection').textContent=driveHeader()}window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('#install').hidden=false});$('#install').onclick=async()=>{await installEvent?.prompt();$('#install').hidden=true};$('#privacy-toggle')?.addEventListener?.('click',()=>togglePrivacyMode());
let swWaitingWorker=null,swUpdateRequested=false,swReloading=false;
const COLOR_MODE_KEY='agenda-color-mode';
function readColorMode(){
 try{const v=typeof localStorage!=='undefined'?localStorage.getItem(COLOR_MODE_KEY):null;return ['auto','light','dark'].includes(v)?v:'auto'}catch{return 'auto'}
}
function resolveColorScheme(mode,systemDark=!!matchMedia?.('(prefers-color-scheme: dark)')?.matches){
 if(mode==='dark'||mode==='light')return mode;
 return systemDark?'dark':'light';
}
function updateMetaThemeColor(theme=document.documentElement?.dataset?.theme||'blue',colorMode=document.documentElement?.dataset?.colorMode||'light'){
 const color=colorMode==='dark'?(theme==='plum'?'#1B1520':'#121C22'):(theme==='plum'?'#704266':'#24566B');
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',color);
}
function applyColorMode(mode=readColorMode(),persistChoice=true){
 const normalized=['auto','light','dark'].includes(mode)?mode:'auto';
 if(persistChoice){try{if(typeof localStorage!=='undefined')localStorage.setItem(COLOR_MODE_KEY,normalized)}catch{}}
 const resolved=resolveColorScheme(normalized);
 if(document.documentElement?.dataset)document.documentElement.dataset.colorMode=resolved;
 const select=$('#color-mode');
 if(select)select.value=normalized;
 updateMetaThemeColor(document.documentElement?.dataset?.theme||'blue',resolved);
 return resolved;
}
$('#color-mode')?.addEventListener?.('change',e=>applyColorMode(e.target.value,true));
const darkMediaQuery=matchMedia?.('(prefers-color-scheme: dark)');
darkMediaQuery?.addEventListener?.('change',()=>{if(readColorMode()==='auto')applyColorMode('auto',false)});
applyColorMode(readColorMode(),false);
function showUpdateBanner(worker){
 swWaitingWorker=worker;
 let banner=$('#update-banner');
 if(!banner){
  banner=document.createElement('div');
  banner.id='update-banner';
  banner.className='update-banner';
  const workspace=$('.workspace'),header=$('header');
  if(workspace&&header)workspace.insertBefore(banner,header.nextSibling);
  else document.body?.prepend?.(banner);
 }
 banner.hidden=false;
 banner.innerHTML='<span>Hay una nueva versión de Agenda Digital disponible.</span><div class="actions"><button class="primary" data-sw-update>Actualizar ahora</button><button data-sw-dismiss>Más tarde</button></div>';
}
function hideUpdateBanner(){const banner=$('#update-banner');if(banner)banner.hidden=true;}
async function applyServiceWorkerUpdate(){
 if(!swWaitingWorker)return;
 if(typeof flushTaskInputs==='function')flushTaskInputs();
 if(typeof saveQueue!=='undefined')await saveQueue;
 swUpdateRequested=true;
 swWaitingWorker.postMessage({type:'SKIP_WAITING'});
}
function watchServiceWorkerRegistration(registration,swContainer=navigator.serviceWorker){
 if(!registration||!swContainer)return;
 if(registration.waiting&&swContainer.controller)showUpdateBanner(registration.waiting);
 registration.addEventListener('updatefound',()=>{
  const worker=registration.installing;
  if(!worker)return;
  worker.addEventListener('statechange',()=>{
   if(worker.state==='installed'&&swContainer.controller)showUpdateBanner(worker);
  });
 });
 swContainer.addEventListener('controllerchange',()=>{
  if(!swUpdateRequested||swReloading)return;
  swReloading=true;
  location.reload();
 });
}
function initialSectionFromSearch(search=typeof location!=='undefined'?location.search:''){
 try{
  const requested=new URLSearchParams(search).get('section');
  if(requested&&sections.some(s=>s[0]===requested))return requested;
 }catch{}
 return 'Inicio';
}
document.addEventListener('DOMContentLoaded',()=>{(async()=>{try{db=await openDB();const saved=await readNotebook();const previousTasks=JSON.stringify(saved.data?.tasks);loadNotebook(saved);if(saved.data&&JSON.stringify(state.tasks)!==previousTasks)await persist(state);page=initialSectionFromSearch();render();driveStart();if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').then(reg=>watchServiceWorkerRegistration(reg)).catch(()=>toast('No se pudo preparar el modo sin conexión. Vuelve a abrir la app con internet.'));if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})}catch(err){console.error('Error al iniciar Agenda Digital:',err);$('#main').innerHTML=pageHeading('No se pudo abrir Agenda Digital','No se pudo cargar la información de este navegador. Conserva tus respaldos e intenta actualizar la página.');toast('No se pudo iniciar la aplicación')}})()});


function navigationIcon(name){const paths={'Inicio':'M3 10l9-7 9 7 M5 9v12h14V9 M9 21v-8h6v8','Alumnos':'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.9','Asistencia':'M8 2v4 M16 2v4 M3 10h18 M8 15l3 3 5-5','Evaluaciones':'M7 17v-4 M12 17V7 M17 17v-7','Tareas':'M8 7h8 M8 12h8 M8 17h4','Incidencias':'M12 8v5 M12 17h.01 M12 3L2 21h20z','Diario':'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z','Cumpleaños':'M3 12h18v9H3z M5 12V8h14v4 M8 8V5 M12 8V5 M16 8V5','Fichas descriptivas':'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5','Sincronización':'M3 8h16m-4-4 4 4-4 4M21 16H5m4-4-4 4 4 4','Importar y exportar':'M8 3v13 M4 7l4-4 4 4 M16 21V8 M12 17l4 4 4-4'};const box=['Asistencia','Evaluaciones','Tareas'].includes(name)?'<rect x="3" y="4" width="18" height="18" rx="3"/>':'';const circle=name==='Alumnos'?'<circle cx="9" cy="7" r="4"/>':'';return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+box+circle+'<path d="'+(paths[name]||'')+'"/></svg>'}

function renderTeacher(){const g=group(),gender=g?.teacherGender;const theme=['blue','plum'].includes(g?.teacherTheme)?g.teacherTheme:gender==='female'?'plum':'blue';document.documentElement.dataset.theme=theme;updateMetaThemeColor(theme,document.documentElement?.dataset?.colorMode||'light');const label=gender==='female'?'Maestra':gender==='male'?'Maestro':'Docente';const symbol=gender==='female'?'👩‍🏫':gender==='male'?'👨‍🏫':'🧑‍🏫';$('#teacher-avatar').textContent=symbol;$('#teacher-avatar').setAttribute('aria-label',label);$('#teacher-name').textContent=g?.teacher?.trim()||'Mi espacio docente';$('#teacher-role').textContent=g?.teacher?.trim()?label+' de grupo':'Datos en este dispositivo';}




