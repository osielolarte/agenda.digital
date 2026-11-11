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
