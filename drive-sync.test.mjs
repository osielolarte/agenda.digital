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
  driveBuildCompactedEntries, driveKey, driveEncrypt, driveDecrypt, driveUpload, driveDelete, driveAuth, validateBackup } = context;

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

test('compactación consolida múltiples revisiones y evita falsos conflictos en un equipo rezagado', () => {
  const base = notebook();
  const { home, school, initial } = devices(base);
  const files = [initial];
  let current = base;
  for (const label of ['v1', 'v2', 'v3']) {
    const next = structuredClone(current);
    next.students[0].notes = label;
    driveTrackChanges(home, current, next);
    files.push(home.pending.splice(0));
    current = next;
  }
  const compacted = driveBuildCompactedEntries(home, files);
  assert.equal(compacted.filter(e => e.key === JSON.stringify(['students', 'alumno-prueba'])).length, 1);

  driveApplyEntries(school, compacted);
  const schoolMerged = driveProjection(school, base);
  assert.equal(schoolMerged.conflicts.length, 0);
  assert.equal(schoolMerged.notebook.students[0].notes, 'v3');

  const fresh = driveNewLedger('cuenta', 'Nueva', null);
  driveApplyEntries(fresh, compacted);
  const freshMerged = driveProjection(fresh, { version: 1, active: '', groups: [], students: [], attendance: [], evaluations: [], tasks: [], records: [] });
  assert.equal(freshMerged.conflicts.length, 0);
  assert.equal(freshMerged.notebook.students[0].notes, 'v3');
});

test('compactación conserva detección de conflictos reales cuando un equipo editó sin conexión', () => {
  const base = notebook();
  const { home, school, initial } = devices(base);
  const files = [initial];
  let current = base;
  for (const label of ['v2', 'v3']) {
    const next = structuredClone(current);
    next.students[0].notes = label;
    driveTrackChanges(home, current, next);
    files.push(home.pending.splice(0));
    current = next;
  }
  const schoolEdit = structuredClone(base);
  schoolEdit.students[0].notes = 'vB-offline';
  driveTrackChanges(school, base, schoolEdit);

  const compacted = driveBuildCompactedEntries(home, files);
  driveApplyEntries(school, compacted);
  const projected = driveProjection(school, schoolEdit);
  assert.equal(projected.conflicts.length, 1);
  assert.deepEqual(new Set(projected.conflicts[0].versions.map(v => v.value.notes)), new Set(['v3', 'vB-offline']));
});

test('compactación conserva tombstones de registros eliminados para equipos rezagados', () => {
  const base = notebook();
  const { home, school, initial } = devices(base);
  const edited = structuredClone(base);
  edited.students[0].notes = 'Editado antes de borrar';
  driveTrackChanges(home, base, edited);
  const editEntries = home.pending.splice(0);
  const deleted = { ...edited, students: [] };
  driveTrackChanges(home, edited, deleted);
  const deleteEntries = home.pending.splice(0);

  const compacted = driveBuildCompactedEntries(home, [initial, editEntries, deleteEntries]);
  driveApplyEntries(school, compacted);
  const projected = driveProjection(school, base);
  assert.equal(projected.conflicts.length, 0);
  assert.equal(projected.notebook.students.length, 0);
});

test('driveDelete envía DELETE autorizado, tolera 404 y propaga errores', async t => {
  t.after(() => { context.fetch = fetch; });
  context.fetch = async (url, options) => {
    assert.equal(options.method, 'DELETE');
    assert.equal(options.headers.Authorization, 'Bearer tok');
    assert.equal(url.pathname, '/drive/v3/files/f1');
    return new Response(null, { status: 204 });
  };
  assert.equal(await driveDelete('tok', 'f1'), true);

  context.fetch = async () => new Response(null, { status: 404 });
  assert.equal(await driveDelete('tok', 'f1'), false);

  context.fetch = async () => new Response(null, { status: 401 });
  await assert.rejects(driveDelete('tok', 'f1'), error => error.status === 401);

  context.fetch = async () => new Response(null, { status: 500 });
  await assert.rejects(driveDelete('tok', 'f1'), error => error.status === 500);
});

test('driveCompact sube antes de borrar, tolera 404, respeta archivos concurrentes y omite si hay conflictos o pendientes', async () => {
  const base = notebook();
  const key = await driveKey('Una frase de prueba larga', 'cuenta');
  const ledger = driveNewLedger('cuenta', 'Casa', key);
  driveTrackChanges(ledger, {}, base);
  const initialEntries = ledger.pending.splice(0);

  const store = new Map();
  const oldIds = [];
  let current = base;
  for (let i = 1; i <= 25; i++) {
    const id = 'old-' + i;
    oldIds.push(id);
    ledger.seen.add(id);
    if (i === 1) {
      store.set(id, await driveEncrypt(key, id, initialEntries));
    } else {
      const next = structuredClone(current);
      next.students[0].notes = 'nota-' + i;
      driveTrackChanges(ledger, current, next);
      store.set(id, await driveEncrypt(key, id, ledger.pending.splice(0)));
      current = next;
    }
  }
  ledger.initialized = true;

  const events = [];
  let nextNewId = 1;
  const syncCtx = vm.createContext({
    crypto: webcrypto, structuredClone, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams,
    AbortSignal, navigator: { onLine: true },
    document: { activeElement: null, hidden: false, addEventListener() {} },
    $: selector => selector === '#drive-panel' ? null : ({ open: false, addEventListener() {}, querySelector() { return null; } }),
    state: current, saveQueue: Promise.resolve(), initialLedger: ledger, events,
    esc: v => String(v ?? ''), validateAssessment() {}, validateTaskDetails() {},
    normalizeTasks() {}, render() {}, toast() {}, navigate() {}, connection() {}, setTimeout, clearTimeout, setInterval,
    fetch: async (url, options = {}) => {
      if (url.pathname === '/drive/v3/files/generateIds') {
        const id = 'compact-' + (nextNewId++);
        events.push('gen:' + id);
        return Response.json({ ids: [id] });
      }
      if (url.pathname === '/upload/drive/v3/files') {
        const match = /"id":"([^"]+)"/.exec(options.body);
        const id = match[1];
        const parts = options.body.split('\r\n\r\n');
        const payload = parts[2].split('\r\n--agenda_')[0];
        store.set(id, payload);
        store.set('concurrent-new', await driveEncrypt(key, 'concurrent-new', []));
        events.push('upload:' + id);
        return Response.json({ id });
      }
      const id = url.pathname.split('/').pop();
      if (options.method === 'DELETE') {
        events.push('delete:' + id);
        if (id === 'old-1') return new Response(null, { status: 404 });
        store.delete(id);
        return new Response(null, { status: 204 });
      }
      events.push('download:' + id);
      return new Response(store.get(id));
    },
  });
  vm.runInContext([
    app.slice(app.indexOf('function validateBackupIds'), app.indexOf("$('#import').onchange")),
    backups.slice(0, backups.indexOf('async function exportEncryptedBackup')),
    source('drive-sync-model.js'), source('drive-sync-transport.js'), source('drive-sync.js'),
    `driveLedger = initialLedger;
    async function commitNotebook(nextNotebook, nextLedger) {
      events.push('commit:' + [...nextLedger.seen].filter(id => id.startsWith('compact-')).join(',') + '|seen:' + nextLedger.seen.size);
      state = nextNotebook;
      driveLedger = nextLedger;
    }`,
  ].join('\n'), syncCtx);

  const compacted = await syncCtx.driveCompact('tok', key, new Set(oldIds));
  assert.equal(compacted, true);
  const uploadIdx = events.findIndex(e => e.startsWith('upload:compact-1'));
  const firstCommitIdx = events.findIndex(e => e.startsWith('commit:compact-1'));
  const firstDeleteIdx = events.findIndex(e => e.startsWith('delete:'));
  assert.ok(uploadIdx >= 0 && firstCommitIdx > uploadIdx && firstDeleteIdx > firstCommitIdx);
  assert.equal(events.filter(e => e.startsWith('delete:')).length, 25);
  assert.equal(events.some(e => e === 'delete:concurrent-new'), false);
  assert.equal(store.has('compact-1'), true);
  assert.equal(store.has('concurrent-new'), true);
  const afterCompact = vm.runInContext('driveLedger', syncCtx);
  assert.equal(afterCompact.seen.has('compact-1'), true);
  assert.equal(afterCompact.seen.has('old-1'), false);

  vm.runInContext("driveLedger.pending.push({ id: 'p' })", syncCtx);
  assert.equal(await syncCtx.driveCompact('tok', key, new Set(oldIds)), false);
  vm.runInContext('driveLedger.pending.length = 0', syncCtx);

  syncCtx.conflictStudent = { ...current.students[0], notes: 'conflicto' };
  vm.runInContext(`driveLedger.heads.get(JSON.stringify(['students', 'alumno-prueba'])).set(crypto.randomUUID(), {
    id: crypto.randomUUID(), key: JSON.stringify(['students', 'alumno-prueba']),
    value: conflictStudent, parents: [], device: 'Otro', time: new Date().toISOString(),
  }); driveConflictCache = null;`, syncCtx);
  assert.equal(await syncCtx.driveCompact('tok', key, new Set(oldIds)), false);
});
