import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const exportCsvSource=fs.readFileSync(new URL('./export-csv.js',import.meta.url),'utf8');
const c=vm.createContext({document:{addEventListener(){}},Blob,URL,toast(){},state:{active:'g',records:[{group:'g',type:'Incidencias',student:'s',folio:1,date:'2026-10-01',time:'09:00',status:'Abierta',situations:['Agresión verbal'],body:'Empujón en patio',actions:'Diálogo',agreements:'=Revisar',followup:[{date:'2026-10-02',text:'Llamada'}]},{group:'g',type:'Incidencias',student:'s2',folio:3,date:'2026-10-05',time:'10:00',status:'Cerrada',situations:[],otherSituation:'Retardo reiterado',body:'Llegó tarde',actions:'',agreements:'',followup:[]},{group:'otro',type:'Incidencias',student:'s',folio:2}]}});
vm.runInContext(exportCsvSource+'\n'+fs.readFileSync(new URL('./incidents.js',import.meta.url),'utf8'),c);
c.group=()=>({id:'g',year:'2026-2027',school:'Escuela',name:'4 A',teacher:'Docente prueba',director:'Directora prueba'});
c.studentName=id=>id==='s'?'Ana López':'Luis Pérez';
c.esc=value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('folios consecutivos por grupo y reutilización de folios liberados',()=>{
 assert.equal(c.nextIncidentFolio(),2);
 assert.equal(c.nextIncidentFolio([{folio:1},{folio:2}]),3);
 assert.equal(c.nextIncidentFolio([]),1);
 assert.equal(c.incidentFolio({folio:12}),'0012');
});

test('impresión toma firmantes de la Agenda y muestra las situaciones sin tipo ni gravedad',()=>{
 c.students=()=>[{id:'s',name:'Alumno prueba',guardian:'Tutor prueba'}];
 const html=c.incidentPrintContent({student:'s',folio:1,date:'2026-10-11',time:'10:00',status:'Abierta',situations:['Agresión física'],body:'Hechos',actions:'Acciones',agreements:'Acuerdos',signers:'Testigo <uno>'});
 for(const name of ['Tutor prueba','Docente prueba','Directora prueba','Testigo &lt;uno&gt;'])assert.ok(html.includes(name));
 assert.ok(html.includes('Datos generales')&&html.includes('☑')&&html.includes('☐'));
 assert.ok(!html.includes('Gravedad:')&&!html.includes('Tipo:'));
});

test('incidentsCsvData respeta filtros activos y exporta incidencias con seguridad CSV',()=>{
 vm.runInContext("incidentGroup='g';incidentStudentFilter='';incidentStateFilter='';",c);
 const all=c.incidentsCsvData();
 assert.equal(all.filename,'Incidencias-4-A.csv');
 assert.equal(all.rows.length,2);
 assert.equal(all.rows[0][0],'0003');
 assert.equal(all.rows[1][0],'0001');
 assert.match(c.buildCsv(all.headers,all.rows),/'=Revisar/);

 vm.runInContext("incidentStudentFilter='s';incidentStateFilter='Abierta';",c);
 const filtered=c.incidentsCsvData();
 assert.equal(filtered.rows.length,1);
 assert.equal(filtered.rows[0][3],'Ana López');
 assert.match(filtered.rows[0][9],/2026-10-02: Llamada/);
});
