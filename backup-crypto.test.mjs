import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const context=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,btoa,atob,$:()=>({addEventListener(){}})});
vm.runInContext(fs.readFileSync(new URL('./backup-crypto.js',import.meta.url),'utf8'),context);
const secret='contraseña de prueba larga';
const data={version:1,groups:[{name:'Escuela privada'}],students:[{name:'Alumno de prueba'}]};
test('cifrado reversible sin datos personales en claro y aleatoriedad por archivo',async()=>{
 const first=await context.encryptBackup(data,secret),second=await context.encryptBackup(data,secret);
 assert.ok(!JSON.stringify(first).includes('Alumno de prueba'));
 assert.notEqual(first.salt,second.salt);assert.notEqual(first.iv,second.iv);assert.notEqual(first.data,second.data);
 assert.equal(JSON.stringify(await context.decryptBackup(first,secret)),JSON.stringify(data));
});
test('contraseña incorrecta y alteración del archivo fallan autenticación',async()=>{
 const encrypted=await context.encryptBackup(data,secret);
 await assert.rejects(context.decryptBackup(encrypted,'otra contraseña larga'),/incorrecta|dañado/);
 const bytes=Uint8Array.from(atob(encrypted.data),c=>c.charCodeAt(0));bytes[0]^=1;
 await assert.rejects(context.decryptBackup({...encrypted,data:context.backupBase64(bytes)},secret),/incorrecta|dañado/);
});
test('rechaza parámetros manipulados, formatos inválidos y contraseñas cortas',async()=>{
 await assert.rejects(context.encryptBackup(data,'corta'),/12/);
 const encrypted=await context.encryptBackup(data,secret);
 await assert.rejects(context.decryptBackup({...encrypted,iterations:999999999},secret),/incompatible/);
 await assert.rejects(context.decryptBackup({...encrypted,iv:'!!!!'},secret),/inválido/);
 await assert.rejects(context.decryptBackup({...encrypted,version:2},secret),/incompatible/);
});
test('exportEncryptedBackup guarda lastBackupDate localmente sin incluirlo en el archivo ni en Drive',async()=>{
 const state={version:1,active:'g1',groups:[{id:'g1',name:'Grupo 1',year:'2026-2027',min:5,max:10,pass:6}],students:[],attendance:[],evaluations:[],tasks:[],records:[]};
 let capturedSubmit=null,downloadedBlob=null,clicked=false;
 const submitButton={textContent:'Guardar'};
 const anchor={href:'',download:'',click(){clicked=true}};
 const ctx=vm.createContext({
  crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,btoa,atob,Blob,setTimeout,
  URL:{createObjectURL(blob){downloadedBlob=blob;return 'blob:test'},revokeObjectURL(){}},
  document:{createElement(tag){assert.equal(tag,'a');return anchor}},
  $:(sel)=>sel==='#form button[type=submit]'?submitButton:{addEventListener(){}},
  flushTaskInputs(){},saveQueue:Promise.resolve(),today:()=>'2026-12-06',
  field:(l,n,t)=>`<input name="${n}" type="${t}">`,
  modal:(title,fields,submit)=>{capturedSubmit=submit},
  change:async fn=>{fn(state);return true},
  state
 });
 vm.runInContext(fs.readFileSync(new URL('./backup-crypto.js',import.meta.url),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(new URL('./drive-sync-model.js',import.meta.url),'utf8'),ctx);
 const before=structuredClone(state);
 await ctx.exportEncryptedBackup();
 assert.equal(submitButton.textContent,'Descargar cifrado');
 assert.equal(await capturedSubmit({password:secret,confirmation:secret}),true);
 assert.equal(clicked,true);
 assert.equal(anchor.download,'Respaldo-agenda-2026-12-06.json');
 assert.equal(state.lastBackupDate,'2026-12-06');
 const decrypted=await ctx.decryptBackup(JSON.parse(await downloadedBlob.text()),secret);
 assert.equal(Object.hasOwn(decrypted,'lastBackupDate'),false);
 const ledger=ctx.driveNewLedger('acct','Casa',null);
 ctx.driveTrackChanges(ledger,before,state);
 assert.equal(ledger.pending.length,0);
});
test('groupDashboard muestra la última fecha de respaldo cuando es válida',()=>{
 const g={id:'g1',name:'1.º A',year:'2026-2027',level:'Primaria',school:'Benito Juárez',min:5,max:10,pass:6};
 const state={active:'g1',groups:[g],students:[],attendance:[],evaluations:[],tasks:[],records:[]};
 const ctx=vm.createContext({
  state,normalizeTasks(){},group:()=>g,students:()=>[],today:()=>'2026-12-06',
  assessment:()=>({periods:[]}),dateObject:v=>new Date(v+'T12:00:00'),
  isoLocal:d=>d.toISOString().slice(0,10),
  attendanceCodes:[['A','Presente'],['F','Falta'],['R','Retardo'],['J','Justificada'],['S','Suspensión']],
  attendanceStatus:()=>'',suspendedDay:()=>false,periodAverage:()=>null,
  pageHeading:(t,s)=>`<h1>${t}</h1><p>${s}</p>`,esc:v=>String(v??''),
  document:{addEventListener(){}}
 });
 vm.runInContext(fs.readFileSync(new URL('./dashboard.js',import.meta.url),'utf8'),ctx);
 assert.match(ctx.groupDashboard(),/Todavía no has descargado un respaldo desde este dispositivo\./);
 state.lastBackupDate='fecha-invalida';
 assert.match(ctx.groupDashboard(),/Todavía no has descargado un respaldo desde este dispositivo\./);
 state.lastBackupDate='2026-12-06';
 const html=ctx.groupDashboard();
 assert.match(html,/Última descarga de respaldo:/);
 assert.doesNotMatch(html,/Todavía no has descargado/);
});
