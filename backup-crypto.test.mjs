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
