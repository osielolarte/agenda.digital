import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const c=vm.createContext({document:{addEventListener(){}},state:{active:'g',records:[{group:'g',type:'Incidencias',folio:1},{group:'g',type:'Incidencias',folio:3},{group:'otro',type:'Incidencias',folio:2}]}});
vm.runInContext(fs.readFileSync(new URL('./incidents.js',import.meta.url),'utf8'),c);
test('folios consecutivos por grupo y reutilización de folios liberados',()=>{
 assert.equal(c.nextIncidentFolio(),2);
 assert.equal(c.nextIncidentFolio([{folio:1},{folio:2}]),3);
 assert.equal(c.nextIncidentFolio([]),1);
 assert.equal(c.incidentFolio({folio:12}),'0012');
});

test('impresión toma firmantes de la Agenda y muestra las situaciones sin tipo ni gravedad',()=>{
 c.group=()=>({year:'2026-2027',school:'Escuela',name:'4 A',teacher:'Docente prueba',director:'Directora prueba'});
 c.students=()=>[{id:'s',name:'Alumno prueba',guardian:'Tutor prueba'}];
 c.esc=value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const html=c.incidentPrintContent({student:'s',folio:1,date:'2026-10-11',time:'10:00',status:'Abierta',situations:['Agresión física'],body:'Hechos',actions:'Acciones',agreements:'Acuerdos',signers:'Testigo <uno>'});
 for(const name of ['Tutor prueba','Docente prueba','Directora prueba','Testigo &lt;uno&gt;'])assert.ok(html.includes(name));
 assert.ok(html.includes('Datos generales')&&html.includes('☑')&&html.includes('☐'));
 assert.ok(!html.includes('Gravedad:')&&!html.includes('Tipo:'));
});
