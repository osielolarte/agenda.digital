import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const app = source('app.js');
const backups = source('backup-crypto.js');
const context = vm.createContext({
  crypto: webcrypto, structuredClone, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams,
  AbortSignal, fetch, location: { origin: 'https://agenda.ejemplo.test' },
  validateAssessment() {}, validateTaskDetails() {},
});
vm.runInContext([
  app.slice(app.indexOf('function validateBackupIds'), app.indexOf("$('#import').onchange")),
  backups.slice(0, backups.indexOf('async function exportEncryptedBackup')),
  source('drive-sync-model.js'), source('drive-sync-transport.js'),
].join('\n'), context);
const { driveNewLedger, driveTrackChanges, driveApplyEntries, driveProjection, driveResolveConflict, driveReconcileFolios,
  driveKey, driveEncrypt, driveDecrypt, driveUpload, driveAuth, validateBackup } = context;

test('la pantalla distingue variables de OAuth, una URL distinta y una función ausente', async t => {
  t.after(() => { context.fetch = fetch; });
  context.fetch = async () => Response.json({
    missing: ['GOOGLE_CLIENT_ID', 'no-es-una-variable-de-la-agenda'],
    invalid: ['DRIVE_ORIGIN', 'DRIVE_SESSION_SECRET'],
  }, { status: 503 });
  await assert.rejects(driveAuth('start'), error => error.status === 503
    && /GOOGLE_CLIENT_ID/.test(error.message)
    && /https:\/\/agenda\.ejemplo\.test/.test(error.message)
    && /64 caracteres/.test(error.message)
    && !error.message.includes('no-es-una-variable-de-la-agenda'));
  context.fetch = async () => Response.json({ reason: 'origin_mismatch' }, { status: 403 });
  await assert.rejects(driveAuth('start'), /https:\/\/agenda\.ejemplo\.test\/api\/drive-auth/);
  context.fetch = async () => new Response('<h1>Vercel</h1>', { status: 404 });
  await assert.rejects(driveAuth('start'), /despliegue de Vercel/);
});

function notebook() {
  return {
    version: 1, active: 'grupo-prueba',
    groups: [{ id: 'grupo-prueba', name: 'Grupo de prueba', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [{ id: 'alumno-prueba', group: 'grupo-prueba', name: 'Alumno ficticio', listNumber: 1, active: true }],
    attendance: [], evaluations: [], tasks: [], records: [],
  };
}

function devices(base) {
  const home = driveNewLedger('cuenta', 'Casa', null);
  const school = driveNewLedger('cuenta', 'Escuela', null);
  driveTrackChanges(home, {}, base);
  const initial = home.pending.splice(0);
  driveApplyEntries(school, initial);
  return { home, school, initial };
}

test('dos ediciones del mismo registro se conservan y la elección se propaga en cualquier orden', () => {
  const base = notebook();
  const { home, school, initial } = devices(base);
  const atHome = structuredClone(base);
  const atSchool = structuredClone(base);
  atHome.students[0].notes = 'Versión de casa';
  atSchool.students[0].notes = 'Versión de la escuela';
  driveTrackChanges(home, base, atHome);
  driveTrackChanges(school, base, atSchool);
  driveApplyEntries(home, school.pending);
  driveApplyEntries(school, home.pending);
  const homeProjection = driveProjection(home, atHome);
  const schoolProjection = driveProjection(school, atSchool);
  assert.equal(homeProjection.notebook.students[0].notes, 'Versión de casa');
  assert.equal(schoolProjection.notebook.students[0].notes, 'Versión de la escuela');
  assert.equal(homeProjection.conflicts.length, 1);
  assert.deepEqual(new Set(homeProjection.conflicts[0].versions.map(row => row.device)), new Set(['Casa', 'Escuela']));
  const conflict = homeProjection.conflicts[0];
  driveResolveConflict(home, conflict, conflict.versions.find(row => row.device === 'Escuela'));
  driveApplyEntries(school, home.pending);
  const reopened = driveNewLedger('cuenta', 'Reabierta', null);
  driveApplyEntries(reopened, [...home.pending].reverse());
  driveApplyEntries(reopened, [...initial, ...school.pending, ...home.pending]);
  for (const ledger of [home, school, reopened]) {
    const merged = driveProjection(ledger, base);
    assert.equal(merged.notebook.students[0].notes, 'Versión de la escuela');
    assert.equal(merged.conflicts.length, 0);
  }
});

test('asistencias independientes se combinan y una edición posterior no reabre conflictos', () => {
  const base = notebook();
  const { home, school } = devices(base);
  const student = { group: 'grupo-prueba', student: 'alumno-prueba', status: 'Presente' };
  const atHome = { ...base, attendance: [{ ...student, date: '2026-11-23' }] };
  const atSchool = { ...base, attendance: [{ ...student, date: '2026-11-24' }] };
  driveTrackChanges(home, base, atHome);
  driveTrackChanges(school, base, atSchool);
  driveApplyEntries(home, school.pending);
  const merged = driveProjection(home, atHome);
  assert.equal(merged.conflicts.length, 0);
  assert.equal(merged.notebook.attendance.length, 2);
  const corrected = structuredClone(merged.notebook);
  corrected.attendance[1].status = 'Retardo';
  driveTrackChanges(home, merged.notebook, corrected);
  driveApplyEntries(school, [...home.pending].reverse());
  const updated = driveProjection(school, atSchool);
  assert.equal(updated.conflicts.length, 0);
  assert.equal(updated.notebook.attendance.find(row => row.date === '2026-11-24').status, 'Retardo');
});

test('editar la versión visible de un conflicto mantiene disponible la otra versión', () => {
  const base = notebook();
  const { home, school } = devices(base);
  const homeEdit = structuredClone(base);
  const schoolEdit = structuredClone(base);
  homeEdit.students[0].notes = 'Casa';
  schoolEdit.students[0].notes = 'Escuela';
  driveTrackChanges(home, base, homeEdit);
  driveTrackChanges(school, base, schoolEdit);
  driveApplyEntries(home, school.pending);
  const next = structuredClone(homeEdit);
  next.students[0].notes = 'Casa, nueva revisión';
  driveTrackChanges(home, homeEdit, next);
  const [conflict] = driveProjection(home, next).conflicts;
  assert.deepEqual(new Set(conflict.versions.map(version => version.value.notes)), new Set(['Casa, nueva revisión', 'Escuela']));
});

test('eliminar un alumno con asistencia concurrente permite conservar ambos registros o confirmar la eliminación', () => {
  const base = notebook();
  const { home, school } = devices(base);
  const empty = { ...base, students: [] };
  const edited = { ...base, attendance: [{ group: 'grupo-prueba', student: 'alumno-prueba', date: '2026-11-23', status: 'Retardo' }] };
  driveTrackChanges(home, base, empty);
  driveTrackChanges(school, base, edited);
  driveApplyEntries(home, school.pending);
  const projected = driveProjection(home, empty);
  assert.equal(projected.notebook.students.length, 1);
  assert.equal(projected.notebook.attendance.length, 1);
  assert.ok(validateBackup(projected.notebook));
  assert.equal(projected.conflicts.length, 1);
  const [conflict] = projected.conflicts;
  assert.ok(conflict.cascade);
  const keep = structuredClone(home);
  driveResolveConflict(keep, conflict, conflict.versions.find(version => version.value));
  assert.equal(driveProjection(keep, empty).notebook.attendance.length, 1);
  assert.equal(driveProjection(keep, empty).conflicts.length, 0);
  driveResolveConflict(home, conflict, conflict.versions.find(version => version.value === null));
  const deleted = driveProjection(home, empty);
  assert.equal(deleted.notebook.students.length, 0);
  assert.equal(deleted.notebook.attendance.length, 0);
  assert.equal(deleted.conflicts.length, 0);
});

test('dos incidencias nuevas con el mismo folio sobreviven con folios distintos', () => {
  const base = notebook();
  const { home, school } = devices(base);
  const incident = { group: 'grupo-prueba', type: 'Incidencias', folio: 1, body: 'Datos ficticios', title: 'Incidencia' };
  driveTrackChanges(home, base, { ...base, records: [{ ...incident, id: 'casa' }] });
  driveTrackChanges(school, base, { ...base, records: [{ ...incident, id: 'escuela' }] });
  driveApplyEntries(home, school.pending);
  driveApplyEntries(school, home.pending);
  for (const ledger of [home, school]) {
    const projected = driveProjection(ledger, base);
    assert.equal(projected.conflicts.length, 0);
    driveReconcileFolios(ledger, projected.notebook.records);
    const folios = Object.fromEntries(projected.notebook.records.map(row => [row.id, row.folio]));
    assert.deepEqual(folios, { casa: 1, escuela: 2 });
    assert.equal(driveProjection(ledger, base).notebook.records.find(row => row.id === 'escuela').folio, 2);
  }
});

test('el contenido se cifra y queda autenticado con la contraseña y el archivo correspondientes', async () => {
  const { initial } = devices(notebook());
  const key = await driveKey('Una frase de prueba larga', 'cuenta');
  const same = await driveKey('Una frase de prueba larga', 'cuenta');
  const other = await driveKey('Otra frase de prueba larga', 'cuenta');
  assert.equal(key.extractable, false);
  const payload = await driveEncrypt(key, 'archivo1', initial);
  assert.equal(payload.includes('Alumno ficticio'), false);
  assert.notEqual(await driveEncrypt(key, 'archivo1', initial), payload);
  assert.equal(JSON.stringify(await driveDecrypt(same, 'archivo1', payload)), JSON.stringify(initial));
  await assert.rejects(driveDecrypt(key, 'archivo2', payload), /No se pudieron abrir/);
  await assert.rejects(driveDecrypt(other, 'archivo1', payload), /No se pudieron abrir/);
});

test('un reintento de subida comprueba el archivo ya creado antes de confirmar la entrega', async () => {
  const { initial } = devices(notebook());
  const key = await driveKey('Una frase de prueba larga', 'cuenta');
  const fileId = 'archivo-previo';
  let seen = 0;
  context.fetch = async (url, options) => {
    seen++;
    assert.equal(options.headers.Authorization, 'Bearer token-ficticio');
    if (options.method === 'POST') {
      assert.equal(url.pathname, '/upload/drive/v3/files');
      assert.match(options.body, /"parents":\["appDataFolder"\]/);
      assert.doesNotMatch(options.body, /Alumno ficticio/);
      return new Response('', { status: 409 });
    }
    assert.equal(url.pathname, '/drive/v3/files/' + fileId);
    return new Response(await driveEncrypt(key, fileId, initial));
  };
  try {
    await driveUpload('token-ficticio', key, fileId, initial);
    assert.equal(seen, 2);
    await assert.rejects(driveUpload('token-ficticio', key, fileId, []), /archivo distinto/);
  } finally {
    context.fetch = fetch;
  }
});

test('un registro grande usa una sesión de subida y se puede descifrar', async () => {
  const base = notebook();
  base.students[0].notes = 'a'.repeat(4_000_000);
  const { initial } = devices(base);
  const key = await driveKey('Una frase de prueba larga', 'cuenta');
  const id = 'archivo-grande';
  const location = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=sesion-ficticia';
  const calls = [];
  let payload;
  context.fetch = async (url, options) => {
    calls.push(options.method);
    if (options.method === 'POST') {
      assert.equal(url.searchParams.get('uploadType'), 'resumable');
      assert.equal(JSON.parse(options.body).id, id);
      return new Response(null, { headers: { Location: location } });
    }
    assert.equal(url.href, location);
    payload = options.body;
    return Response.json({ id });
  };
  try {
    await driveUpload('token-ficticio', key, id, initial);
    assert.deepEqual(calls, ['POST', 'PUT']);
    const entries = await driveDecrypt(key, id, payload);
    assert.equal(entries.find(entry => entry.value?.notes).value.notes.length, base.students[0].notes.length);
  } finally {
    context.fetch = fetch;
  }
});
