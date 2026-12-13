import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createDiaryContext({
  state,
  group,
  gradeFilter = '',
  confirmed = true,
  now = '2026-12-12',
} = {}) {
  let seq = 1;
  let lastModal = null;
  let printRoot = null;
  let fitCalled = 0;
  let printed = 0;
  const toasts = [];
  const docBody = {
    classList: { add() {}, remove() {} },
    appendChild(node) { printRoot = node; },
  };
  const elements = new Map([
    ['#diary-results', { innerHTML: '' }],
    ['#dialog', { open: false, showModal() {}, close() {}, classList: { remove() {}, add() {} } }],
  ]);
  const c = vm.createContext({
    state,
    saveQueue: Promise.resolve(),
    group: () => group,
    today: () => now,
    uid: () => `diary-${seq++}`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    pageHeading: (t, s, a = '') => `<h1>${t}</h1><p>${s}</p>${a}`,
    empty: (t, s, a = '') => `<div class="empty"><h2>${t}</h2><p>${s}</p>${a}</div>`,
    field: (label, name, type = 'text', value = '', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${value}" ${extra}></label>`,
    selectField: (label, name, choices, value = '') => `<label>${label}<select name="${name}">${choices.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
    area: (label, name, value = '', required = true) => `<label>${label}<textarea name="${name}" ${required ? 'required' : ''}>${value}</textarea></label>`,
    toast: msg => toasts.push(msg),
    modal: (title, fields, submit, successMessage) => { lastModal = { title, fields, submit, successMessage }; },
    confirmDialog: async () => confirmed,
    activeGradeFilter: () => gradeFilter,
    multiGradeFilterBar: () => (group?.groupType === 'multi' ? `<div class="grade-filter-bar">${gradeFilter || 'Todos'}</div>` : ''),
    change: async fn => { fn(state); return true; },
    fitStudentReportPage: async () => { fitCalled++; },
    window: { print() { printed++; } },
    Blob,
    URL,
    $: s => elements.get(s) || null,
    document: {
      addEventListener() {},
      body: docBody,
      createElement: tag => ({
        tagName: tag.toUpperCase(),
        dataset: {},
        className: '',
        innerHTML: '',
        id: '',
        querySelector: () => ({}),
        remove() {},
      }),
    },
  });
  vm.runInContext(source('export-csv.js'), c);
  assert.ok(fs.existsSync(new URL('./diary.js', import.meta.url)), 'diary.js debe existir');
  vm.runInContext(source('diary.js'), c);
  return {
    c,
    getLastModal: () => lastModal,
    getPrintRoot: () => printRoot,
    getFitCalled: () => fitCalled,
    getPrinted: () => printed,
    toasts,
  };
}

test('validateBackup acepta entradas válidas de Diario y rechaza campos inválidos', () => {
  const app = source('app.js');
  const start = app.indexOf('function validateBackupIds(');
  const end = app.indexOf("$('#import').onchange", start);
  const c = vm.createContext({ validateAssessment() {}, validateTaskDetails() {} });
  vm.runInContext(app.slice(start, end), c);

  const valid = {
    version: 1,
    active: 'g1',
    groups: [{ id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [],
    attendance: [],
    evaluations: [],
    tasks: [],
    records: [{
      id: 'd1', group: 'g1', type: 'Diario', date: '2026-12-12',
      category: 'Pendiente', title: 'Traer cartulina', body: 'Por equipos',
      isTask: true, done: false, pinned: true, grade: '4',
    }],
  };
  c.candidate = structuredClone(valid);
  assert.equal(vm.runInContext('validateBackup(candidate)', c).records.length, 1);

  for (const patch of [
    { date: '12/12/2026' },
    { category: 'Otra cosa' },
    { title: '   ' },
    { title: 'x'.repeat(141) },
    { body: 'x'.repeat(2001) },
    { isTask: 'sí' },
    { done: 1 },
    { pinned: 'false' },
    { grade: '7' },
  ]) {
    const broken = structuredClone(valid);
    Object.assign(broken.records[0], patch);
    c.candidate = broken;
    assert.throws(() => vm.runInContext('validateBackup(candidate)', c), /diario|fecha|título|categoría|grado|estado/i);
  }
});

test('addQuickDiaryEntry, toggleDiaryDone y toggleDiaryPin administran pendientes y notas', async () => {
  const g = { id: 'g1', name: 'Multigrado 3.º, 4.º', groupType: 'multi', grades: [3, 4], year: '2026-2027', teacher: 'Mtra. Luz' };
  const state = { active: 'g1', groups: [g], records: [] };
  const { c } = createDiaryContext({ state, group: g, gradeFilter: '3' });

  await assert.rejects(() => c.addQuickDiaryEntry('   ', 'Pendiente'), /título|escribe/i);

  assert.equal(await c.addQuickDiaryEntry('Revisar portafolios', 'Pendiente'), true);
  assert.equal(await c.addQuickDiaryEntry('Acuerdo de puntualidad', 'Acuerdo de junta'), true);
  assert.equal(state.records.length, 2);

  const [pendiente, acuerdo] = state.records;
  assert.equal(pendiente.type, 'Diario');
  assert.equal(pendiente.isTask, true);
  assert.equal(pendiente.done, false);
  assert.equal(pendiente.grade, '3');
  assert.equal(acuerdo.isTask, false);

  await c.toggleDiaryDone(pendiente.id);
  assert.equal(state.records[0].done, true);
  await c.toggleDiaryPin(acuerdo.id);
  assert.equal(state.records[1].pinned, true);
});

test('filteredDiaryEntries filtra por categoría, estado, búsqueda y grado multigrado y ordena por prioridad', () => {
  const g = { id: 'g1', name: 'Multigrado 3.º, 4.º', groupType: 'multi', grades: [3, 4], year: '2026-2027' };
  const state = {
    active: 'g1',
    groups: [g],
    records: [
      { id: 'd-done', group: 'g1', type: 'Diario', date: '2026-12-12', category: 'Pendiente', title: 'Pendiente listo', body: '', isTask: true, done: true, pinned: false, grade: '' },
      { id: 'd-note', group: 'g1', type: 'Diario', date: '2026-12-11', category: 'Diario de clase', title: 'Lectura grupal', body: 'Fábula', isTask: false, done: false, pinned: false, grade: '3' },
      { id: 'd-open', group: 'g1', type: 'Diario', date: '2026-12-10', category: 'Pendiente', title: 'Pedir copias', body: 'Examen diagnóstico', isTask: true, done: false, pinned: false, grade: '' },
      { id: 'd-pin', group: 'g1', type: 'Diario', date: '2026-12-09', category: 'Comisión / rol', title: 'Aseo semana 2', body: 'Equipo azul', isTask: false, done: false, pinned: true, grade: '3' },
      { id: 'd-4to', group: 'g1', type: 'Diario', date: '2026-12-12', category: 'Pendiente', title: 'Fracciones cuarto', body: '', isTask: true, done: false, pinned: false, grade: '4' },
      { id: 'd-other', group: 'g2', type: 'Diario', date: '2026-12-12', category: 'Pendiente', title: 'Otro grupo', body: '', isTask: true, done: false, pinned: false, grade: '' },
    ],
  };
  const { c } = createDiaryContext({ state, group: g, gradeFilter: '3' });

  const { list } = c.filteredDiaryEntries();
  assert.deepEqual(list.map(r => r.id), ['d-pin', 'd-open', 'd-note', 'd-done']);

  vm.runInContext("diaryStatusFilter = 'open';", c);
  assert.deepEqual(c.filteredDiaryEntries().list.map(r => r.id), ['d-open']);

  vm.runInContext("diaryStatusFilter = 'all'; diaryCategoryFilter = 'Comisión / rol';", c);
  assert.deepEqual(c.filteredDiaryEntries().list.map(r => r.id), ['d-pin']);

  vm.runInContext("diaryCategoryFilter = ''; diarySearch = 'examen';", c);
  assert.deepEqual(c.filteredDiaryEntries().list.map(r => r.id), ['d-open']);
});

test('diaryCsvData y buildDiaryPrintHtml exportan con seguridad CSV y HTML escapado', async () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', school: 'Primaria Benito Juárez', teacher: 'Prof. Omar' };
  const state = {
    active: 'g1',
    groups: [g],
    records: [
      { id: 'd1', group: 'g1', type: 'Diario', date: '2026-12-12', category: 'Pendiente', title: '=Traer <img src=x onerror=alert(1)>', body: 'Material', isTask: true, done: false, pinned: true, grade: '' },
      { id: 'd2', group: 'g1', type: 'Diario', date: '2026-12-11', category: 'Materiales / recado', title: 'Regla y compás', body: '', isTask: true, done: true, pinned: false, grade: '' },
    ],
  };
  const { c, getPrintRoot, getFitCalled, getPrinted } = createDiaryContext({ state, group: g });

  const csvData = c.diaryCsvData();
  assert.equal(csvData.filename, 'Diario-4-A.csv');
  assert.equal(csvData.rows.length, 2);
  const csv = c.buildCsv(csvData.headers, csvData.rows);
  assert.match(csv, /'=Traer /);

  const html = c.buildDiaryPrintHtml();
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('☐') && html.includes('☑'));

  await c.printDiary();
  assert.equal(getFitCalled(), 1);
  assert.equal(getPrinted(), 1);
  assert.ok(getPrintRoot());
});

test('dashboardAlertsView muestra Pendientes del grupo y botón rápido Nota en diario', () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 };
  const state = {
    active: 'g1',
    groups: [g],
    students: [],
    attendance: [],
    tasks: [],
    records: [
      { id: 'd1', group: 'g1', type: 'Diario', date: '2026-12-12', category: 'Pendiente', title: 'Imprimir examen <script>', body: '', isTask: true, done: false, pinned: true, grade: '' },
      { id: 'd2', group: 'g1', type: 'Diario', date: '2026-12-11', category: 'Pendiente', title: 'Ya terminado', body: '', isTask: true, done: true, pinned: false, grade: '' },
      { id: 'd3', group: 'g1', type: 'Diario', date: '2026-12-12', category: 'Diario de clase', title: 'Solo nota', body: '', isTask: false, done: false, pinned: false, grade: '' },
    ],
  };
  const c = vm.createContext({
    state,
    normalizeTasks() {},
    group: () => g,
    students: () => [],
    today: () => '2026-12-12',
    assessment: () => ({ periods: [], areas: [] }),
    dateObject: v => new Date(v + 'T12:00:00'),
    isoLocal: d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    attendanceCodes: [['A', 'Presente'], ['F', 'Falta'], ['R', 'Retardo'], ['J', 'Justificada'], ['S', 'Suspensión']],
    attendanceStatus: () => '',
    suspendedDay: () => false,
    weightedArea: () => null,
    evaluationScale: () => ({ min: 5, max: 10, pass: 6 }),
    periodAverage: () => null,
    studentName: () => 'Todo el grupo',
    pageHeading: (t, s, a = '') => `<h1>${t}</h1><p>${s}</p>${a}`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    multiGradeFilterBar: () => '',
    document: { addEventListener() {} },
  });
  vm.runInContext(source('sep-calendar.js') + '\n' + source('dashboard.js'), c);

  const dashHtml = c.groupDashboard();
  assert.match(dashHtml, /data-dashboard-new-diary/);
  assert.match(dashHtml, /Pendientes del grupo \(1\)/);
  assert.match(dashHtml, /data-diary-toggle-done="d1"/);
  assert.ok(!dashHtml.includes('<script>'));
  assert.ok(dashHtml.includes('&lt;script&gt;'));
  assert.ok(!dashHtml.includes('Ya terminado'));
  assert.ok(!dashHtml.includes('Solo nota'));
});

test('drive-sync rastrea entradas de Diario y driveConflictTitle muestra título y fecha', () => {
  const before = {
    version: 1, active: 'g1',
    groups: [{ id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [], attendance: [], evaluations: [], tasks: [], records: [],
  };
  const after = structuredClone(before);
  after.records.push({
    id: 'd1', group: 'g1', type: 'Diario', date: '2026-12-12',
    category: 'Pendiente', title: 'Traer tijeras', body: '', isTask: true, done: false, pinned: false, grade: '',
  });

  const c = vm.createContext({
    crypto: webcrypto,
    structuredClone,
    state: after,
    document: { addEventListener() {} },
  });
  vm.runInContext(source('drive-sync-model.js') + '\n' + source('drive-sync.js'), c);
  const ledger = c.driveNewLedger('acc', 'Laptop', 'key');
  c.driveTrackChanges(ledger, before, after);
  assert.equal(ledger.pending.length, 1);
  assert.deepEqual(JSON.parse(ledger.pending[0].key), ['records', 'd1']);

  const title = c.driveConflictTitle({ key: ledger.pending[0].key, versions: [ledger.pending[0]] });
  assert.equal(title, 'Diario · Traer tijeras · 2026-12-12');
  const fields = vm.runInContext('driveFieldNames', c);
  assert.equal(fields.category, 'Categoría');
  assert.equal(fields.pinned, 'Fijado');
});

test('sw.js precarga diary.js y los atajos Alt+7 y Alt+8 navegan a Diario y Cumpleaños', async () => {
  const stored = new Map();
  const handlers = {};
  const cache = { addAll: async urls => { for (const u of urls) stored.set(u, true); } };
  const self = {
    registration: { scope: 'https://ejemplo.test/' },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (n, h) => { handlers[n] = h; },
  };
  vm.runInNewContext(source('sw.js'), { self, caches: { open: async () => cache, keys: async () => [], delete: async () => {} }, fetch: async () => ({}), URL, Response });
  const promises = [];
  handlers.install({ waitUntil(p) { promises.push(p); } });
  await Promise.all(promises);
  assert.ok(stored.has('https://ejemplo.test/diary.js'), 'diary.js debe estar precargado en sw.js');

  const navigated = [];
  let diarySearchFocused = 0;
  const noop = { value: 'auto', addEventListener() {}, classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const map = new Map([
    ['#dialog', { open: false }],
    ['#confirm-dialog', { open: false }],
    ['#diary-search', { focus() { diarySearchFocused++; } }],
    ['#color-mode', noop], ['meta[name="theme-color"]', noop],
    ['#import', noop], ['#new-group', noop], ['#close', noop], ['#cancel', noop], ['#menu', noop], ['#sidebar', noop], ['#install', noop],
  ]);
  const appCtx = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    window: { addEventListener() {} },
    document: { documentElement: { dataset: {} }, addEventListener() {}, querySelector: s => map.get(s) || null },
    structuredClone,
    FormData: class {},
  });
  vm.runInContext(source('app.js'), appCtx);
  vm.runInContext('navigate = p => globalThis.__nav.push(p);', Object.assign(appCtx, { __nav: navigated }));
  appCtx.handleGlobalShortcut({ key: '7', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault() {} });
  appCtx.handleGlobalShortcut({ key: '8', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault() {} });
  appCtx.handleGlobalShortcut({ key: '/', altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault() {} });
  assert.deepEqual(navigated, ['Diario', 'Cumpleaños']);
  assert.equal(diarySearchFocused, 1);
});
