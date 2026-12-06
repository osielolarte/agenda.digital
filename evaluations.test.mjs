import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
function context(){
 const g={id:'g',pass:6,assessment:{version:1,periods:[{id:'p',name:'I',start:'2026-08-31',end:'2026-11-13'}],areas:[{id:'a',name:'Lenguajes',color:'#29624f',criteria:[{id:'c',name:'Tareas',weight:100}]}],cells:[{student:'s',period:'p',area:'a',criterion:'c',value:9.5}],scales:{}}};
 const c=vm.createContext({group:()=>g,state:{active:'g',groups:[g],tasks:[]},document:{addEventListener(){}},linkedTasks:()=>[],structuredClone});
 vm.runInContext(fs.readFileSync(new URL('./evaluations.js',import.meta.url),'utf8'),c);return c;
}
test('concentrado redondea al entero, conserva vacíos y pinta según nota redondeada',()=>{
 const c=context();for(const [v,result] of [[0,'0'],[6.4,'6'],[6.5,'7'],[9.4,'9'],[9.5,'10'],[10,'10'],[null,'—'],[undefined,'—']])assert.equal(c.summaryGradeDisplay(v).replace(/<[^>]*>/g,''),result);
 assert.doesNotMatch(c.summaryGradeDisplay(5.5),/grade-failing/);assert.match(c.summaryGradeDisplay(5.4),/grade-failing/);
});
test('cierre conserva resultados aunque cambien las notas de origen y permite recalcular al reabrir',()=>{
 const c=context(),p=c.group().assessment.periods[0];assert.equal(c.weightedArea('s','p','a').value,9.5);
 p.closure={date:'2026-11-13',criteria:[{student:'s',area:'a',criterion:'c',value:9.5}],areas:[{student:'s',area:'a',result:{value:9.5,filled:1,complete:true}}]};c.group().assessment.cells[0].value=2;
 assert.equal(c.criterionValue('s','p','a','c'),9.5);assert.equal(c.periodAverage('s','p'),9.5);c.validateAssessment(c.group());
 delete p.closure;assert.equal(c.periodAverage('s','p'),2);
});
test('protege edición, eliminación y nuevas actividades en periodos cerrados',()=>{
 const c=context();c.group().assessment.periods[0].closure={};c.state.tasks=[{id:'t',group:'g',periodId:'p',grades:{s:8}}];
 for(const update of [s=>s.tasks[0].grades.s=9,s=>s.tasks=[],s=>s.tasks.push({id:'new',group:'g',periodId:'p'})]){const next=structuredClone(c.state);update(next);assert.throws(()=>c.protectClosedTasks(c.state,next),/Reabre|cerrado/);}
 assert.doesNotThrow(()=>c.protectClosedTasks(c.state,structuredClone(c.state)));
});
test('rechaza cierres malformados en respaldos',()=>{const c=context();c.group().assessment.periods[0].closure={date:'2026-11-13',criteria:[],areas:[{student:'s',area:'a',result:{value:'9'}}]};assert.throws(()=>c.validateAssessment(c.group()),/Cierre/)});

test('concentrado conserva promedio del periodo con un decimal y campos enteros',()=>{
 const c=context();c.students=()=>[{id:'s',name:'Ana',listNumber:1}];c.esc=v=>String(v??'');
 vm.runInContext("evaluationSummary='p'",c);
 let html=c.summaryTable();
 assert.match(html,/<td><strong class="">10<\/strong><\/td><td><strong class="">9.5<\/strong><\/td>/);
 assert.match(html,/<tfoot>.*<td><strong class="">9.5<\/strong><\/td><\/tr><\/tfoot>/);
 c.group().assessment.cells[0].value=0;assert.match(c.summaryTable(),/>0.0<\/strong>/);
 c.group().assessment.cells=[];assert.match(c.summaryTable(),/<td>—<\/td><td>—<\/td>/);
 c.group().assessment.cells=[{student:'s',period:'p',area:'a',criterion:'c',value:9.5}];
 vm.runInContext("evaluationSummary='all'",c);html=c.summaryTable();assert.match(html,/>9.5<\/strong>/);
});
test('reabrir periodo exige escribir REABRIR sin contraseña fija y recalcula al confirmar',()=>{
 const source=fs.readFileSync(new URL('./evaluations.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/['"]admin['"]/);
 const c=context(),p=c.group().assessment.periods[0];
 p.closure={date:'2026-11-13',criteria:[{student:'s',area:'a',criterion:'c',value:9.5}],areas:[{student:'s',area:'a',result:{value:9.5,filled:1,complete:true}}]};
 c.group().assessment.cells[0].value=4;
 let captured=null;const submitButton={textContent:'Guardar'};
 c.field=(label,name,type='text',value='',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${value}" ${extra}></label>`;
 c.modal=(title,fields,submit,successMessage)=>{captured={title,fields,submit,successMessage}};
 c.$=selector=>selector==='#form button[type=submit]'?submitButton:null;
 c.change=fn=>{fn(c.state);return true};
 c.reopenEvaluationPeriod('p');
 assert.ok(captured,'Debe abrir diálogo de confirmación');
 assert.doesNotMatch(captured.fields,/type="password"/i);
 assert.match(captured.fields,/REABRIR/);
 assert.equal(submitButton.textContent,'Reabrir evaluación');
 for(const value of ['', 'admin', 'otra']){
  assert.throws(()=>captured.submit({confirmation:value}),/REABRIR/);
  assert.ok(p.closure,'El cierre debe mantenerse ante confirmación inválida');
 }
 assert.equal(captured.submit({confirmation:'  reabrir  '}),true);
 assert.equal(p.closure,undefined);
 assert.equal(c.periodAverage('s','p'),4);
});

test('cteSummaryData y cteSummaryView calculan barras de desempeño por campo formativo',()=>{
 const g={
  id:'g',pass:6,
  assessment:{
   version:1,
   periods:[{id:'p',name:'Primer periodo',start:'2026-08-31',end:'2026-11-13'}],
   areas:[
    {id:'a1',name:'Lenguajes',color:'#29624f',criteria:[{id:'c1',name:'Tareas',weight:100}]},
    {id:'a2',name:'Saberes',color:'#2c5c9c',criteria:[{id:'c2',name:'Tareas',weight:100}]},
   ],
   cells:[
    {student:'s1',period:'p',area:'a1',criterion:'c1',value:8.5},
    {student:'s2',period:'p',area:'a1',criterion:'c1',value:5.0},
   ],
   scales:{},
  },
 };
 const c=vm.createContext({
  group:()=>g,
  students:()=>[{id:'s1',name:'Ana',listNumber:1},{id:'s2',name:'Luis',listNumber:2}],
  state:{active:'g',groups:[g],tasks:[]},
  document:{addEventListener(){}},
  linkedTasks:()=>[],
  today:()=>'2026-10-01',
  esc:v=>String(v??''),
  structuredClone,
 });
 vm.runInContext(fs.readFileSync(new URL('./evaluations.js',import.meta.url),'utf8'),c);
 vm.runInContext("evaluationSummary='p'",c);
 const rows=c.cteSummaryData();
 assert.equal(rows.length,2);
 assert.equal(rows[0].area.name,'Lenguajes');
 assert.equal(rows[0].evaluated,2);
 assert.equal(rows[0].passing,1);
 assert.equal(rows[0].risk,1);
 assert.equal(rows[0].passPct,50);
 assert.equal(rows[1].evaluated,0);
 assert.equal(rows[1].passPct,null);

 const html=c.evaluationSummaryView();
 assert.match(html,/Resumen para Consejo Técnico/);
 assert.match(html,/cte-bar-fill/);
 assert.match(html,/50%/);
});
