import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
function reportContext(){
 const state={active:'g',attendance:[{group:'g',student:'s',date:'2026-09-01',status:'Presente'},{group:'g',student:'s',date:'2026-09-02',status:'Falta'}],suspendedDays:[{group:'g',date:'2026-09-03'}],tasks:[{group:'g',kind:'Tarea',periodId:'p',deliveries:{s:'E'}},{group:'g',kind:'Tarea',periodId:'p',deliveries:{s:'I'}},{group:'otro',kind:'Tarea',periodId:'p',deliveries:{s:'E'}},{group:'g',kind:'Examen',periodId:'p',deliveries:{}},{group:'g',kind:'Tarea',deliveries:{s:'N'}}]};
 const c=vm.createContext({state,document:{addEventListener(){}},window:{addEventListener(){}},today:()=> '2026-09-01'});
 vm.runInContext(fs.readFileSync(new URL('./attendance.js',import.meta.url),'utf8'),c);
 vm.runInContext(fs.readFileSync(new URL('./student-report.js',import.meta.url),'utf8'),c);return c;
}
test('asistencia por periodo incluye suspensiones sin duplicar fechas',()=>{
 const c=reportContext(),p={start:'2026-09-01',end:'2026-09-30'};
 assert.deepEqual(Array.from(c.reportAttendance('s',p)),[3,1,1,0,0,1,'50%']);
 assert.deepEqual(Array.from(c.reportAttendance('s',{start:'2027-01-01',end:'2027-03-01'})),[0,0,0,0,0,0,'—']);
});
test('cumplimiento separa tareas de evidencias y conserva pendientes y totales del ciclo',()=>{
 const c=reportContext();
 assert.deepEqual(Array.from(c.reportTaskCounts('s',{id:'p'},true)),[2,1,1,0,0,'50%']);
 assert.deepEqual(Array.from(c.reportTaskCounts('s',{id:'p'},false)),[1,0,0,0,1,'0%']);
 assert.deepEqual(Array.from(c.reportTaskCounts('s',null,true)),[3,1,1,1,0,'33%']);
 assert.deepEqual(Array.from(c.reportTaskCounts('s',{id:'vacío'},true)),[0,0,0,0,0,'—']);
});

test('informe redondea campos y mantiene promedios con un decimal, ceros, vacíos y notas provisionales',()=>{
 const c=reportContext();
 Object.assign(c,{
  group:()=>({name:'4 A',year:'2026-2027'}),
  assessment:()=>({periods:[{id:'p',name:'Primer periodo'}],areas:[{id:'a',name:'Lenguajes'},{id:'b',name:'Saberes'},{id:'c',name:'Ética'},{id:'d',name:'Comunitario'}]}),
  weightedArea:(_student,_period,area)=>({a:{value:9.4,complete:true},b:{value:9.5,complete:false},c:{value:0,complete:true}}[area]),
  periodAverage:()=>6.3,
  generalAverage:()=>6.5,
  esc:value=>String(value??'')
 });
 const html=c.generalStudentReport({id:'s',name:'Ana'});
 assert.match(html,/<th scope="row">Primer periodo<\/th><td>9<\/td><td>10\*<\/td><td>0<\/td><td>—<\/td><td>6.3<\/td>/);
 assert.match(html,/<th colspan="5">Promedio general<\/th><td>6.5<\/td>/);
 assert.match(html,/\* Promedio provisional/);
 // The printed report uses this same renderer.
 const source=fs.readFileSync(new URL('./student-report.js',import.meta.url),'utf8');
 assert.match(source,/print.innerHTML=.*generalStudentReport\(student\)/);
});

test('informe excluye incidencias y notas por defecto y las incluye escapadas solo cuando se activan',()=>{
 const c=reportContext();
 c.state.records=[
  {id:'i2',group:'g',type:'Incidencias',student:'s',folio:12,date:'2026-09-12',status:'Cerrada',body:'Seguimiento'},
  {id:'i1',group:'g',type:'Incidencias',student:'s',folio:3,date:'2026-09-10',status:'Abierta',body:'<img src=x> Empujón'},
  {id:'i3',group:'otro',type:'Incidencias',student:'s',folio:1,date:'2026-09-01',status:'Abierta',body:'Ajeno'}
 ];
 Object.assign(c,{
  group:()=>({name:'4 A',year:'2026-2027'}),
  assessment:()=>({periods:[{id:'p',name:'Primer periodo'}],areas:[{id:'a',name:'Lenguajes'}]}),
  weightedArea:()=>({value:8,complete:true}),
  periodAverage:()=>8,
  generalAverage:()=>8,
  esc:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
 });
 const student={id:'s',name:'Ana',notes:'<b>Observación privada</b>'};
 const def=c.generalStudentReport(student);
 assert.doesNotMatch(def,/Incidencias|Notas del alumno|Empujón|Observación privada/);

 const withIncidents=c.generalStudentReport(student,{includeIncidents:true,includeNotes:false});
 assert.match(withIncidents,/Incidencias/);
 assert.match(withIncidents,/0003/);
 assert.match(withIncidents,/&lt;img src=x&gt; Empujón/);
 assert.doesNotMatch(withIncidents,/Ajeno|Observación privada/);
 assert.ok(withIncidents.indexOf('0003')<withIncidents.indexOf('0012'));

 const withNotes=c.generalStudentReport(student,{includeIncidents:false,includeNotes:true});
 assert.match(withNotes,/Notas del alumno/);
 assert.match(withNotes,/&lt;b&gt;Observación privada&lt;\/b&gt;/);
 assert.doesNotMatch(withNotes,/Incidencias|Empujón/);

 c.state.records=[];
 const emptyBoth=c.generalStudentReport({id:'s',name:'Ana',notes:''},{includeIncidents:true,includeNotes:true});
 assert.match(emptyBoth,/Sin incidencias registradas para este alumno\./);
 assert.match(emptyBoth,/Sin notas registradas para este alumno\./);
});

test('buildGroupStudentReportsHtml genera una página por alumno respetando filtro de bajas y opciones',()=>{
 const c=reportContext();
 c.state.records=[{id:'i1',group:'g',type:'Incidencias',student:'s1',folio:1,date:'2026-09-10',status:'Abierta',body:'Nota incidencia'}];
 Object.assign(c,{
  group:()=>({name:'4 A',year:'2026-2027'}),
  assessment:()=>({periods:[{id:'p',name:'Primer periodo'}],areas:[{id:'a',name:'Lenguajes'}]}),
  weightedArea:()=>({value:9,complete:true}),
  periodAverage:()=>9,
  generalAverage:()=>9,
  esc:value=>String(value??''),
  students:(all=false)=>all?[{id:'s1',name:'Ana',notes:'Nota s1',active:true},{id:'s2',name:'Luis',notes:'Nota s2',active:false}]:[{id:'s1',name:'Ana',notes:'Nota s1',active:true}]
 });
 const activeOnly=c.buildGroupStudentReportsHtml({includeInactive:false});
 assert.equal((activeOnly.match(/class="general-report-page"/g)||[]).length,1);
 assert.match(activeOnly,/Ana/);
 assert.doesNotMatch(activeOnly,/Luis|Nota incidencia|Nota s1/);

 const allWithExtras=c.buildGroupStudentReportsHtml({includeInactive:true,includeIncidents:true,includeNotes:true});
 assert.equal((allWithExtras.match(/class="general-report-page"/g)||[]).length,2);
 assert.match(allWithExtras,/Ana/);
 assert.match(allWithExtras,/Luis/);
 assert.match(allWithExtras,/Nota incidencia/);
 assert.match(allWithExtras,/Nota s1/);
 assert.match(allWithExtras,/Nota s2/);
});

test('observaciones por periodo y firma de enterado del tutor se editan y se reflejan en informes individuales y grupales',async()=>{
 const c=reportContext();
 const student={id:'s1',group:'g',name:'Ana López',guardian:'María López',periodObservations:{p:'<b>Avanza</b> en lectura.'}};
 let captured=null;
 Object.assign(c,{
  state:{active:'g',attendance:[],suspendedDays:[],tasks:[],records:[],students:[student]},
  group:()=>({name:'4 A',year:'2026-2027',teacher:'Mtro. Juan',director:'Dir. Luz'}),
  assessment:()=>({periods:[{id:'p',name:'Primer periodo'},{id:'p2',name:'Segundo periodo'}],areas:[{id:'a',name:'Lenguajes'}]}),
  weightedArea:()=>({value:9,complete:true}),
  periodAverage:()=>9,
  generalAverage:()=>9,
  students:()=>[student],
  esc:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),
  area:(label,name,value='')=>`<label>${label}<textarea name="${name}">${value}</textarea></label>`,
  modal:(title,fields,submit)=>{captured={title,fields,submit}},
  change:async fn=>{fn(c.state);return true},
  $:()=>({querySelectorAll:()=>[],elements:{}}),
 });

 const withObs=c.generalStudentReport(student,{includeObservations:true,includeTutorSignature:true});
 assert.match(withObs,/Observaciones y recomendaciones por periodo/);
 assert.match(withObs,/&lt;b&gt;Avanza&lt;\/b&gt; en lectura\./);
 assert.match(withObs,/attendance-signatures-3/);
 assert.match(withObs,/Madre, padre o tutor · Firma de enterado/);
 assert.match(withObs,/María López/);

 const withoutObs=c.generalStudentReport(student,{includeObservations:false,includeTutorSignature:false});
 assert.doesNotMatch(withoutObs,/Observaciones y recomendaciones por periodo/);
 assert.doesNotMatch(withoutObs,/Firma de enterado/);

 const batch=c.buildGroupStudentReportsHtml({includeObservations:true,includeTutorSignature:true});
 assert.match(batch,/Observaciones y recomendaciones por periodo/);
 assert.match(batch,/Firma de enterado/);

 c.editPeriodObservationsModal('s1');
 assert.ok(captured);
 assert.match(captured.fields,/data-insert-phrase/);
 await captured.submit({'obs-p':'  Reforzar cálculo mental  ','obs-p2':'   '});
 assert.deepEqual({...student.periodObservations},{p:'Reforzar cálculo mental'});
 await captured.submit({'obs-p':'  ','obs-p2':''});
 assert.equal(student.periodObservations,undefined);
});

test('buildCitationPrintHtml genera citatorio en modo doble (original + acuse) o sencillo con escape HTML',()=>{
 const c=reportContext();
 const student={id:'s1',group:'g',name:'Ana López',guardian:'María <Tutor>'};
 Object.assign(c,{
  state:{active:'g',attendance:[],suspendedDays:[],tasks:[],records:[],students:[student]},
  group:()=>({id:'g',name:'4.º A',year:'2026-2027',school:'Esc. Juárez',cct:'15EPR0001A',teacher:'Mtro. Juan',director:'Dir. Luz'}),
  students:()=>[student],
  esc:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),
  dateObject:v=>new Date(v+'T12:00:00'),
 });

 const dual=c.buildCitationPrintHtml({studentId:'s1',date:'2026-12-10',time:'08:30',place:'Salón 4.º A',reason:'<script>x</script>Seguimiento académico',twoCopies:true});
 assert.match(dual,/ORIGINAL · PARA MADRE, PADRE O TUTOR/);
 assert.match(dual,/ACUSE DE RECIBIDO · PARA EL DOCENTE/);
 assert.match(dual,/citation-cut-line/);
 assert.match(dual,/María &lt;Tutor&gt;/);
 assert.match(dual,/&lt;script&gt;x&lt;\/script&gt;Seguimiento académico/);
 assert.doesNotMatch(dual,/<script>/);
 assert.equal((dual.match(/class="citation-slip"/g)||[]).length,2);

 const single=c.buildCitationPrintHtml({studentId:'s1',date:'2026-12-10',time:'08:30',place:'Dirección',reason:'Entrega de boleta',twoCopies:false});
 assert.equal((single.match(/class="citation-slip"/g)||[]).length,1);
 assert.doesNotMatch(single,/citation-cut-line/);
});
