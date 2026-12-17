import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const start = source.indexOf('function validateBackupIds(');
const end = source.indexOf("$('#import').onchange", start);
assert.ok(start >= 0 && end > start, 'Debe existir el validador de respaldos');
const context = vm.createContext({
  validateAssessment() {},
  validateTaskDetails() {},
});
vm.runInContext(source.slice(start, end), context);
const backup = () => ({
  version: 1,
  groups: [{ id: 'grupo-1', name: 'Grupo', year: '2026-2027', min: 5, max: 10, pass: 6 }],
  students: [{ id: 'alumno-1', group: 'grupo-1', name: 'Alumno' }],
  attendance: [], evaluations: [], tasks: [], records: [], active: 'grupo-1',
});
function restore(candidate) {
  context.backup = candidate;
  return vm.runInContext('validateBackup(backup)', context);
}

test('acepta respaldo legítimo y conserva estudiantes', () => {
  assert.equal(restore(backup()).students.length, 1);
});
test('rechaza identificadores que puedan romper atributos HTML', () => {
  for (const payload of ['"><img src=x onerror=alert(1)>', "x' onmouseover='alert(1)", '<script>']) {
    const candidate = backup();
    candidate.students[0].id = payload;
    assert.throws(() => restore(candidate), /identificador/i);
  }
});
test('rechaza identificador de grupo malicioso y respaldos incompatibles', () => {
  const candidate = backup();
  candidate.groups[0].id = 'x" autofocus onfocus=alert(1)';
  candidate.students[0].group = candidate.groups[0].id;
  candidate.active = candidate.groups[0].id;
  assert.throws(() => restore(candidate), /identificador/i);
  assert.throws(() => restore({ ...backup(), version: 2 }), /compatible/i);
});

test('rechaza claves reservadas y nombres heredados como identificadores',()=>{
 for(const key of ['__proto__','constructor','prototype']){
  const candidate=backup();candidate.students[0].id=key;
  assert.throws(()=>restore(candidate),/identificador/i);
  const nested=backup();nested.students[0].extra=JSON.parse(`{"${key}":{}}`);
  assert.throws(()=>restore(nested),/reservada/i);
 }
 const candidate=backup();candidate.students[0].id='alumno\\';
 assert.throws(()=>restore(candidate),/identificador/i);
});
test('rechaza metadatos malformados antes de restaurar',()=>{
 const candidate=backup();candidate.tasks=[{id:'t',group:'grupo-1',title:'Tarea',done:{},date:{}}];
 assert.throws(()=>restore(candidate),/tarea/i);
 const student=backup();student.students[0].birthDate={};
 assert.throws(()=>restore(student),/alumno/i);
});
test('limita la profundidad de respaldos sin impedir texto HTML escapable',()=>{
 const candidate=backup();let nested=candidate;
 for(let i=0;i<70;i++){nested.extra={};nested=nested.extra}
 assert.throws(()=>restore(candidate),/anidado/i);
 const safe=backup();safe.students[0].name='<img src=x onerror=alert(1)>';
 assert.equal(restore(safe).students[0].name,safe.students[0].name);
});
test('acepta archived booleano en grupos, rechaza tipo inválido y prefiere grupo activo por defecto',()=>{
 const valid=backup();
 valid.groups[0].archived=true;
 valid.groups.push({id:'grupo-2',name:'Activo',year:'2026-2027',min:5,max:10,pass:6});
 valid.active='inexistente';
 const restored=restore(valid);
 assert.equal(restored.groups[0].archived,true);
 assert.equal(restored.active,'grupo-2');

 const invalid=backup();
 invalid.groups[0].archived='si';
 assert.throws(()=>restore(invalid),/Grupos/i);
});

test('acepta y valida customEvents en grupos del respaldo',()=>{
 const valid=backup();
 valid.groups[0].customEvents=[
  {id:'ev-1',start:'2027-03-10',end:'2027-03-11',title:'Junta de padres',category:'Junta'},
  {id:'ev-2',start:'2027-03-15',end:'2027-03-15',title:'Acto cívico'},
 ];
 const restored=restore(valid);
 assert.equal(restored.groups[0].customEvents.length,2);

 for(const bad of [
  'no-arreglo',
  [{id:'ev-1',start:'2027-03-10',end:'2027-03-11',title:''}],
  [{id:'ev-1',start:'10-03-2027',end:'2027-03-11',title:'Fecha mal'}],
  [{id:'ev-1',start:'2027-03-12',end:'2027-03-10',title:'Invertida'}],
  [{id:'ev-1',start:'2027-03-10',end:'2027-03-11',title:'Ok',category:123}],
 ]){
  const broken=backup();
  broken.groups[0].customEvents=bad;
  assert.throws(()=>restore(broken),/Fechas personalizadas inválidas/);
 }
});

test('acepta y valida periodObservations en alumnos del respaldo',()=>{
 const valid=backup();
 valid.students[0].periodObservations={p1:'Buen desempeño en lectura.'};
 const restored=restore(valid);
 assert.equal(restored.students[0].periodObservations.p1,'Buen desempeño en lectura.');

 const structured=backup();
 structured.students[0].periodObservations={
  p1:{'area-inicial-1':'Narra con claridad.','area-inicial-2':'Resuelve sumas y restas.'},
  p2:{_general:'Asistencia constante.'},
 };
 const restoredStructured=restore(structured);
 assert.equal(restoredStructured.students[0].periodObservations.p1['area-inicial-1'],'Narra con claridad.');

 for(const bad of [
  ['texto'],
  {p1:123},
  {p1:'x'.repeat(1001)},
  {p1:{a1:123}},
  {p1:{a1:'x'.repeat(1001)}},
 ]){
  const broken=backup();
  broken.students[0].periodObservations=bad;
  assert.throws(()=>restore(broken),/Observaciones por periodo inválidas/);
 }
});

test('acepta y valida note en registros de asistencia del respaldo',()=>{
 const valid=backup();
 valid.attendance.push({group:valid.groups[0].id,student:valid.students[0].id,date:'2026-10-01',status:'Justificada',note:'Constancia médica'});
 assert.equal(restore(valid).attendance[0].note,'Constancia médica');

 for(const bad of [123,'x'.repeat(241)]){
  const broken=backup();
  broken.attendance.push({group:broken.groups[0].id,student:broken.students[0].id,date:'2026-10-01',status:'Justificada',note:bad});
  assert.throws(()=>restore(broken),/Asistencia inválida/);
 }
});

test('acepta y valida campo booleano active en suspendedDays del respaldo',()=>{
 const valid=backup();
 valid.suspendedDays=[{group:valid.groups[0].id,date:'2026-09-16',description:'',active:false}];
 const restored=restore(valid);
 assert.equal(restored.suspendedDays[0].active,false);

 const broken=backup();
 broken.suspendedDays=[{group:broken.groups[0].id,date:'2026-09-16',description:'',active:'no'}];
 assert.throws(()=>restore(broken),/Suspensiones inválidas/);
});
