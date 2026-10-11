import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./app.js',import.meta.url),'utf8');
const c=vm.createContext({group:()=>({name:'<img src=x onerror=alert(1)>'})});
vm.runInContext(source.split('\n').filter(line=>line.startsWith('const $=')||line.startsWith('function pageHeading')||line.startsWith('function empty')).join('\n'),c);
test('encabezados y mensajes muestran texto hostil sin crear etiquetas HTML',()=>{
 const payload='<img src=x onerror=alert(1)>';
 for(const html of [c.pageHeading(payload,payload),c.empty(payload,payload)]){
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
 }
});
