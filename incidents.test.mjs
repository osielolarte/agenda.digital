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
