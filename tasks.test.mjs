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
