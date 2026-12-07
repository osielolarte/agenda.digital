'use strict';
const BACKUP_FORMAT='agenda-digital-encrypted',BACKUP_ITERATIONS=600000;
const BACKUP_AAD=new TextEncoder().encode('agenda-digital-encrypted:v1:PBKDF2-SHA256:AES-256-GCM:600000');
function backupBase64(bytes){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary)}
function backupBytes(value, max) {
 if (typeof value !== 'string' || value.length > max || value.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(value)) {
  throw Error('Formato del respaldo cifrado inválido');
 }
 const firstPadding = value.indexOf('=');
 if (firstPadding !== -1 && (firstPadding < value.length - 2 || (firstPadding === value.length - 2 && !value.endsWith('==')))) {
  throw Error('Formato del respaldo cifrado inválido');
 }
 const decoded = atob(value);
 const bytes = new Uint8Array(decoded.length);
 for (let index = 0; index < bytes.length; index++) bytes[index] = decoded.charCodeAt(index);
 return bytes;
}
async function backupKey(password,salt){if(!crypto.subtle)throw Error('El cifrado requiere un navegador compatible y una conexión HTTPS o localhost');const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:BACKUP_ITERATIONS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptBackup(data,password){
 if(typeof password!=='string'||password.length<12||password.length>1024)throw Error('Usa una contraseña de entre 12 y 1024 caracteres');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await backupKey(password,salt),plain=new TextEncoder().encode(JSON.stringify(data));
 if(plain.length>20*1024*1024)throw Error('El respaldo supera los 20 MB de datos');
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:BACKUP_AAD,tagLength:128},key,plain);
 return {format:BACKUP_FORMAT,version:1,kdf:'PBKDF2-SHA256',iterations:BACKUP_ITERATIONS,cipher:'AES-256-GCM',salt:backupBase64(salt),iv:backupBase64(iv),data:backupBase64(new Uint8Array(encrypted))};
}
async function decryptBackup(envelope,password){
 if(!envelope||envelope.format!==BACKUP_FORMAT||envelope.version!==1||envelope.kdf!=='PBKDF2-SHA256'||envelope.iterations!==BACKUP_ITERATIONS||envelope.cipher!=='AES-256-GCM')throw Error('Formato o versión de respaldo cifrado incompatible');
 if(typeof password!=='string'||!password.length||password.length>1024)throw Error('Escribe la contraseña del respaldo');
 const salt=backupBytes(envelope.salt,24),iv=backupBytes(envelope.iv,16),data=backupBytes(envelope.data,28*1024*1024);
 if(salt.length!==16||iv.length!==12||data.length<16||data.length>20*1024*1024+16)throw Error('Formato del respaldo cifrado inválido');
 const key=await backupKey(password,salt);let plain;
 try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:BACKUP_AAD,tagLength:128},key,data)}catch{throw Error('Contraseña incorrecta o respaldo dañado. Tus datos no se han modificado.')}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
}
async function exportEncryptedBackup(){
 flushTaskInputs();await saveQueue;
 modal('Crear respaldo cifrado','<p>Elige una contraseña y consérvala en un gestor de contraseñas. La Agenda no la guarda ni puede recuperarla.</p>'+field('Contraseña (mínimo 12 caracteres)','password','password','','required minlength="12" maxlength="1024" autocomplete="new-password"')+field('Confirmar contraseña','confirmation','password','','required minlength="12" maxlength="1024" autocomplete="new-password"'),async f=>{
  if(f.password!==f.confirmation)throw Error('Las contraseñas no coinciden');await saveQueue;
  const backupDate=today();
  const {lastBackupDate:_ignored,...payload}=state;
  const encrypted=await encryptBackup(payload,f.password),blob=new Blob([JSON.stringify(encrypted)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`Respaldo-agenda-${backupDate}.json`;try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}await change(s=>{s.lastBackupDate=backupDate});return true;
 },'Descarga solicitada. Verifica y conserva el respaldo cifrado.');$('#form button[type=submit]').textContent='Descargar cifrado';
}
async function restoreBackupData(data,legacy=false){
 const next=validateBackup(data);
 const msg=`${legacy?'Este respaldo anterior no está cifrado.\n':''}¿Restaurar ${next.groups.length} grupos y ${next.students.length} alumnos? Se reemplazarán los datos actuales.${driveLedger ? '\nLos cambios y las eliminaciones también se guardarán para sincronizar con Drive.' : ''}`;
 const ok=typeof confirmDialog==='function'?await confirmDialog(msg,{title:'Restaurar respaldo',confirmLabel:'Restaurar',danger:true}):await Promise.resolve(typeof globalThis.confirm==='function'?globalThis.confirm(msg):true);
 if(!ok)return false;
 const restored=await change(s=>{for(const key of Object.keys(s))delete s[key];Object.assign(s,next)});if(!restored)return false;navigate('Inicio');return true;
}
async function importBackupFile(file){
 if(file.size>28*1024*1024)throw Error('El archivo de respaldo supera los 28 MB');
 const parsed=JSON.parse(await file.text());
 if(parsed?.format===BACKUP_FORMAT){
  modal('Abrir respaldo cifrado','<p>Escribe la contraseña que elegiste al descargar este respaldo. No se reemplazarán los datos hasta validar el archivo y confirmar la restauración.</p>'+field('Contraseña del respaldo','password','password','','required maxlength="1024" autocomplete="off"'),async f=>restoreBackupData(await decryptBackup(parsed,f.password)),'Respaldo restaurado');
  $('#form button[type=submit]').textContent='Descifrar y restaurar';
 }else{if(file.size>20*1024*1024)throw Error('El respaldo supera los 20 MB');if(await restoreBackupData(parsed,true))toast('Respaldo restaurado')}
}
 function summarizeBackup(data){
 const valid=validateBackup(data);
 return {
  groups:valid.groups.length,
  students:valid.students.length,
  attendance:valid.attendance.length,
  tasks:valid.tasks.length,
  incidents:valid.records.filter(r=>r.type==='Incidencias').length,
 };
}
function formatBytes(bytes){
 if(!Number.isFinite(bytes)||bytes<1024)return `${Math.max(0,Math.round(bytes||0))} B`;
 if(bytes<1024*1024)return `${(bytes/1024).toFixed(1)} KB`;
 return `${(bytes/(1024*1024)).toFixed(1)} MB`;
}
async function updateStorageUsage(target=(typeof $==='function'?$('#storage-usage'):null)){
 if(!target)return;
 if(!navigator.storage?.estimate){target.textContent='';return;}
 try{
  const {usage,quota}=await navigator.storage.estimate();
  target.textContent=Number.isFinite(usage)?`Uso aproximado en este navegador: ${formatBytes(usage)}${Number.isFinite(quota)?` de ${formatBytes(quota)} disponibles`:''}.`:'';
 }catch{target.textContent='';}
}
function showBackupVerifyResult(summary,encrypted){
 const msg=`${encrypted?'Respaldo cifrado válido':'Respaldo JSON (sin cifrar) válido'}: ${summary.groups} grupo(s), ${summary.students} alumno(s), ${summary.attendance} asistencia(s), ${summary.tasks} tarea(s) y ${summary.incidents} incidencia(s). Tus datos actuales no se han modificado.`;
 const statusEl=typeof $==='function'?$('#backup-verify-status'):null;
 if(statusEl)statusEl.textContent=msg;
 toast('Respaldo válido e íntegro');
 return summary;
}
async function verifyBackupFile(file){
 if(!file)return;
 if(file.size>28*1024*1024)throw Error('El archivo de respaldo supera los 28 MB');
 const parsed=JSON.parse(await file.text());
 if(parsed?.format===BACKUP_FORMAT){
  modal('Verificar respaldo cifrado','<p>Escribe la contraseña del archivo para comprobar que descifra correctamente y no está dañado. No se reemplazarán tus datos actuales.</p>'+field('Contraseña del respaldo','password','password','','required maxlength="1024" autocomplete="off"'),async f=>{
   const summary=summarizeBackup(await decryptBackup(parsed,f.password));
   showBackupVerifyResult(summary,true);
   return true;
  },'Respaldo verificado');
  $('#form button[type=submit]').textContent='Verificar archivo';
  return;
 }
 if(file.size>20*1024*1024)throw Error('El respaldo supera los 20 MB');
 showBackupVerifyResult(summarizeBackup(parsed),false);
}
$('#dialog').addEventListener('close',()=>{for(const input of $('#form').querySelectorAll('input[type=password]'))input.value='';$('#form button[type=submit]').textContent='Guardar'});
