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

test('modo privacidad alterna data-privacy y marca CURP, teléfono e incidencias con privacy-mask',()=>{
 const privacyBtn={attributes:new Map(),setAttribute(k,v){this.attributes.set(k,String(v));},getAttribute(k){return this.attributes.get(k)||null;}};
 const docEl={dataset:{}};
 const noop={classList:{toggle(){},remove(){},add(){}},setAttribute(){},getAttribute:()=>'false',focus(){}};
 const map=new Map([['#privacy-toggle',privacyBtn],['#import',noop],['#new-group',noop],['#close',noop],['#cancel',noop],['#menu',noop],['#sidebar',noop],['#install',noop]]);
 const ctx=vm.createContext({
  crypto:{randomUUID:()=>'u1'},
  indexedDB:{},
  matchMedia:()=>({matches:false}),
  window:{addEventListener(){}},
  document:{documentElement:docEl,addEventListener(){},querySelector:s=>map.get(s)||null},
  structuredClone,
  FormData:class{},
  students:()=>[{id:'s1',listNumber:1,name:'Ana López',curp:'CURP123',guardian:'Tutor',phone:'551234',active:true}],
 });
 vm.runInContext(source,ctx);
 vm.runInContext(fs.readFileSync(new URL('./incidents.js',import.meta.url),'utf8'),ctx);
 vm.runInContext(`
  state={version:1,active:'g1',groups:[{id:'g1',name:'4.º A',year:'2026-2027',groupType:'single',min:5,max:10,pass:6}],students:[{id:'s1',group:'g1',listNumber:1,name:'Ana López',curp:'CURP123',guardian:'Tutor',phone:'551234',active:true}],attendance:[],evaluations:[],tasks:[],records:[{id:'r1',group:'g1',type:'Incidencias',student:'s1',folio:1,date:'2026-10-01',time:'09:00',status:'Abierta',body:'Detalle privado'}]};
 `,ctx);

 assert.equal(docEl.dataset.privacy,undefined);
 assert.equal(ctx.togglePrivacyMode(true),true);
 assert.equal(docEl.dataset.privacy,'true');
 assert.equal(privacyBtn.getAttribute('aria-pressed'),'true');

 const tableHtml=ctx.studentsResultsMarkup();
 assert.match(tableHtml,/<td class="privacy-mask">CURP123<\/td>/);
 assert.match(tableHtml,/<td class="privacy-mask">551234<\/td>/);
 const incHtml=ctx.incidentsView();
 assert.match(incHtml,/class="incident-text privacy-mask"/);

 assert.equal(ctx.togglePrivacyMode(false),false);
 assert.equal(docEl.dataset.privacy,undefined);
 assert.equal(privacyBtn.getAttribute('aria-pressed'),'false');
});
