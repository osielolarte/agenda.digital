import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function context(tasks,filters={}) {
 const sandbox=vm.createContext({state:{active:'g',tasks},assessment:()=>({areas:[{id:'a',name:'Lenguajes'},{id:'b',name:'Saberes'}]}),document:{addEventListener(){}},window:{addEventListener(){}},esc:value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))});
 vm.runInContext(fs.readFileSync(new URL('./tasks.js',import.meta.url),'utf8'),sandbox);
 sandbox.filters=filters;vm.runInContext("taskPeriodFilter=filters.period||'';taskAreaFilter=filters.area||''",sandbox);
 return sandbox;
}
const task=(i,extra={})=>({id:'t'+i,group:'g',kind:'Actividad en clase',areaId:'a',periodId:'p',title:'Actividad '+i,date:'2026-09-'+String(i+1).padStart(2,'0'),...extra});

test('concentrados independientes, separados por campo, en lotes de hasta 15',()=>{
 const c=context([...Array.from({length:16},(_,i)=>task(i)),task(16,{areaId:'b'}),task(17,{kind:'Tarea'}),task(18,{group:'otro'})]);
 const batches=c.taskPrintBatches('Actividad en clase');
 assert.deepEqual(Array.from(batches,b=>b.entries.length),[15,1,1]);
 assert.equal(batches[1].entries[0].number,16);
 assert.equal(batches[2].entries[0].number,1);
 assert.equal(c.taskPrintBatches('Tarea').length,1);
});

test('respeta filtros de periodo y campo y ordena por fecha',()=>{
 const c=context([task(2),task(0),task(1,{periodId:'otro'}),task(3,{areaId:'b'})],{period:'p',area:'a'});
 assert.deepEqual(Array.from(c.taskPrintBatches('Actividad en clase')[0].entries,e=>e.task.id),['t0','t2']);
});

test('descripciones en columnas de 8 y 7, con números, fechas y texto escapado',()=>{
 const c=context([]),entries=Array.from({length:15},(_,i)=>({number:i+1,task:task(i,{title:'<Título>',body:'<script>indicaciones</script>'})}));
 const html=c.taskPrintDescriptions(entries);
 const columns=html.split('</ol>');
 assert.equal((columns[0].match(/<li /g)||[]).length,8);
 assert.equal((columns[1].match(/<li /g)||[]).length,7);
 assert.match(html,/<ol start="9">/);
 assert.match(html,/&lt;Título&gt;/);
 assert.match(html,/&lt;script&gt;indicaciones/);
 assert.match(html,/2026-09-01/);
});

test('tabla conserva ceros y distingue notas, entregas y datos sin registro',()=>{
 const c=context([]),entries=[{number:1,task:task(0,{grades:{s:0},deliveries:{s:'N'}})},{number:2,task:task(1,{deliveries:{s:'E'}})},{number:3,task:task(2)}];
 const html=c.taskPrintTable(entries,[{id:'s',name:'Ana <uno>',listNumber:1}]);
 assert.match(html,/<td>0<\/td><td>E<\/td><td>—<\/td>/);
 assert.match(html,/Ana &lt;uno&gt;/);
});

test('criterio automático respeta tipo, área, acentos y criterios específicos',()=>{
 const c=context([]),criteria=[{id:'attendance',name:'Asistencia y participación'},{id:'work',name:'Trabajo en clase y evidencias'},{id:'home',name:'Tareas'},{id:'exam',name:'Evaluación del periodo'}];
 c.assessment=()=>({areas:[{id:'a',criteria},{id:'b',criteria:[{id:'other-exam',name:'Exámenes'}]}]});
 for(const [kind,id] of [['Tarea','home'],['Examen','exam'],['Actividad en clase','work'],['Proyecto','work'],['Exposición','work'],['Participación','work'],['Otro','work']])assert.equal(c.automaticTaskCriterion('a',kind)?.id,id);
 criteria.push({id:'project',name:'Proyectos'});assert.equal(c.automaticTaskCriterion('a','Proyecto').id,'project');
 assert.equal(c.automaticTaskCriterion('b','Examen').id,'other-exam');assert.equal(c.automaticTaskCriterion('b','Tarea'),undefined);
 assert.equal(c.automaticTaskCriterion('missing','Tarea'),undefined);
});

test('entregas incompletas permiten editar calificación sin sobrescribir ni alterar maxScore',()=>{
 const c=context([]);
 Object.assign(c,{
  students:()=>[{id:'s1',name:'Ana',listNumber:1},{id:'s2',name:'Luis',listNumber:2},{id:'s3',name:'Luz',listNumber:3}],
  meanEvaluation:vals=>{const n=vals.filter(v=>v!==undefined&&v!==null);return n.length?n.reduce((a,b)=>a+b,0)/n.length:null},
  assessment:()=>({periods:[{id:'p',name:'Primer periodo'}],areas:[{id:'a',name:'Lenguajes',criteria:[{id:'c',name:'Tareas',weight:20}]}]})
 });
 const t={id:'t1',group:'g',kind:'Tarea',graded:true,maxScore:4,periodId:'p',areaId:'a',criterionId:'c',date:'2026-09-10',title:'Tarea 1',deliveries:{s1:'I',s2:'N'},grades:{s1:3.5},notes:{},done:{}};
 c.normalizeTasks({tasks:[t]});
 assert.equal(t.grades.s1,3.5);
 assert.equal(t.maxScore,4);
 assert.equal(t.grades.s2,0);

 c.applyDeliverySelection(t,'s3','I');
 assert.equal(t.deliveries.s3,'I');
 assert.equal(t.grades.s3,4);
 c.applyDeliverySelection(t,'s1','E');
 c.applyDeliverySelection(t,'s1','I');
 assert.equal(t.grades.s1,3.5);

 const html=c.taskDetails(t);
 assert.match(html,/data-task-student="s1"[^>]*aria-label="Calificación/);
 assert.doesNotMatch(html,/readonly[^>]*data-task-student="s1"/);
 assert.match(html,/readonly[^>]*data-task-student="s2"/);
});

test('concentrados admiten todos los tipos de actividad y el modo general all',()=>{
 const c=context([
  task(0,{kind:'Examen',areaId:'a',title:'Examen parcial'}),
  task(1,{kind:'Proyecto',areaId:'a',title:'Maqueta'}),
  task(2,{kind:'Tarea',areaId:'b',title:'Lectura'}),
  task(3,{kind:'Actividad en clase',areaId:'a',title:'Resumen'})
 ]);
 assert.deepEqual(Array.from(c.taskPrintBatches('Examen')[0].entries,e=>e.task.id),['t0']);
 assert.deepEqual(Array.from(c.taskPrintBatches('Proyecto')[0].entries,e=>e.task.id),['t1']);
 const allBatches=c.taskPrintBatches('all');
 assert.deepEqual(Array.from(allBatches,b=>b.entries.length),[3,1]);
 assert.equal(c.taskPrintTitle('all'),'Concentrado de tareas y actividades');
 assert.equal(c.taskPrintTitle('Examen'),'Concentrado de exámenes');
 assert.equal(c.taskPrintTitle('Proyecto'),'Concentrado de proyectos');
 assert.equal(c.taskPrintTitle('Exposición'),'Concentrado de exposiciones');
 const withKind=c.taskPrintDescriptions(allBatches[0].entries,true);
 assert.match(withKind,/Examen/);
 assert.match(withKind,/Proyecto/);
 const withoutKind=c.taskPrintDescriptions(allBatches[0].entries);
 assert.doesNotMatch(withoutKind,/· Examen/);
});

test('findAdjacentTaskInput navega entre alumnos saltando campos readonly o deshabilitados',()=>{
 const c=context([]);
 const inputs=[
  {id:'a0',readOnly:false,disabled:false},
  {id:'a1',readOnly:true,disabled:false},
  {id:'a2',readOnly:false,disabled:true},
  {id:'a3',readOnly:false,disabled:false}
 ];
 assert.equal(c.findAdjacentTaskInput(inputs,inputs[0],1),inputs[3]);
 assert.equal(c.findAdjacentTaskInput(inputs,inputs[3],-1),inputs[0]);
 assert.equal(c.findAdjacentTaskInput(inputs,inputs[3],1),null);
 assert.equal(c.findAdjacentTaskInput(inputs,inputs[0],-1),null);
});
