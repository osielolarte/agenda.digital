import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createSheetsContext({
  studentsList,
  groupObj,
  periods,
  areas,
  scores = {},
  attendanceStats = [20, 19, 1, 0, 0, 0, '95%'],
  homeworkStats = [10, 9, 1, 0, 0, '90%'],
  records = [],
  confirmed = true,
  gradeFilter = '',
  nemBank = null,
} = {}) {
  let seq = 1;
  const g = groupObj || {
    id: 'g1',
    name: '2.º A',
    year: '2026-2027',
    school: 'Borcelle',
    cct: '30EPR0001A',
    level: 'Primaria',
    groupType: 'single',
    grades: [2],
    section: 'A',
    teacher: 'Prof. Martín',
    director: 'Dir. Elena',
    min: 5,
    max: 10,
    pass: 6,
  };
  const prds = periods || [
    { id: 'p1', name: 'Primer periodo', start: '2026-08-31', end: '2026-11-30' },
    { id: 'p2', name: 'Segundo periodo', start: '2026-12-01', end: '2027-03-31' },
  ];
  const ars = areas || [
    { id: 'a1', name: 'Lenguajes' },
    { id: 'a2', name: 'Saberes y pensamiento científico' },
    { id: 'a3', name: 'Ética, naturaleza y sociedades' },
    { id: 'a4', name: 'De lo humano y lo comunitario' },
  ];
  const sts = studentsList || [
    {
      id: 's1',
      group: 'g1',
      listNumber: 1,
      given: 'Sandra',
      paternal: 'Haro',
      maternal: '',
      name: 'Sandra Haro',
      guardian: 'Lucía Haro',
      studentGrade: 2,
      active: true,
      periodObservations: {
        p1: {
          a1: 'Expresa sus ideas con claridad. Sugerencia: Practicar lectura en voz alta y uso de la tilde.',
          a2: 'Requiere apoyo para plantear problemas de suma, resta y multiplicación. Sugerencia: Explicar cómo llegó al resultado.',
        },
      },
    },
  ];
  const state = {
    version: 1,
    active: g.id,
    groups: [g],
    students: sts,
    attendance: [],
    evaluations: [],
    tasks: [],
    records,
    suspendedDays: [],
  };
  let lastPrint = null;
  let fitSingleCalls = 0;
  let fitBatchCalls = 0;
  let printed = 0;
  const c = vm.createContext({
    state,
    saveQueue: Promise.resolve(),
    group: () => g,
    students: (all = false) => state.students.filter(s => s.group === state.active && (all || s.active !== false)),
    assessment: () => ({ periods: prds, areas: ars }),
    weightedArea: (stId, pId, aId) => {
      const val = scores[`${stId}|${pId}|${aId}`];
      return val === undefined ? null : { value: val, complete: true };
    },
    evaluationScale: () => ({ min: g.min ?? 5, max: g.max ?? 10, pass: g.pass ?? 6 }),
    periodAverage: (stId, pId) => {
      const vals = ars.map(a => scores[`${stId}|${pId}|${a.id}`]).filter(v => Number.isFinite(v));
      return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
    },
    generalAverage: stId => {
      const vals = ars.flatMap(a => prds.map(p => scores[`${stId}|${p.id}|${a.id}`])).filter(v => Number.isFinite(v));
      return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
    },
    reportAttendance: stId => typeof attendanceStats === 'function' ? attendanceStats(stId) : attendanceStats,
    reportTaskCounts: stId => typeof homeworkStats === 'function' ? homeworkStats(stId) : homeworkStats,
    activeGradeFilter: () => gradeFilter,
    filterStudentsByGrade: list => (gradeFilter ? list.filter(s => String(s.studentGrade) === String(gradeFilter)) : list),
    multiGradeFilterBar: () => '',
    today: () => '2026-12-17',
    uid: () => `ficha-${seq++}`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    pageHeading: (t, s, a = '') => `<h1>${t}</h1><p>${s}</p>${a}`,
    empty: (t, s, a = '') => `<div class="empty"><h2>${t}</h2><p>${s}</p>${a}</div>`,
    area: (label, name, value = '', req = true) => `<label>${label}<textarea name="${name}" ${req ? 'required' : ''}>${value}</textarea></label>`,
    confirmDialog: async () => confirmed,
    change: async fn => { fn(state); return true; },
    flushTaskInputs() {},
    render() {},
    toast() {},
    fitGeneralReportToPage: async () => { fitSingleCalls++; },
    fitGeneralReportsToPages: async () => { fitBatchCalls++; },
    loadNemObservationBank: async () => {
      if (!nemBank) throw Error('sin banco');
      return nemBank;
    },
    window: { print() { printed++; }, addEventListener() {} },
    Blob,
    URL,
    $: s => (s === '#attendance-print' ? lastPrint : null),
    document: {
      addEventListener() {},
      body: {
        classList: { add() {}, remove() {} },
        appendChild(node) { lastPrint = node; },
      },
      createElement: tag => ({
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        innerHTML: '',
        dataset: {},
        remove() { lastPrint = null; },
      }),
    },
  });
  vm.runInContext(source('export-csv.js') + '\n' + source('nem-observations.js'), c);
  assert.ok(fs.existsSync(new URL('./descriptive-sheets.js', import.meta.url)), 'descriptive-sheets.js debe existir');
  vm.runInContext(source('descriptive-sheets.js'), c);
  return {
    c,
    state,
    getPrint: () => lastPrint,
    getFitSingle: () => fitSingleCalls,
    getFitBatch: () => fitBatchCalls,
    getPrinted: () => printed,
  };
}

test('generateDescriptiveSheetData autocompleta fortalezas, áreas de oportunidad, campos y recomendaciones con base en notas, observaciones y NEM', () => {
  const bank2 = JSON.parse(source('data/nem-observations/grado2.json'));
  const { c, state } = createSheetsContext({
    nemBank: bank2,
    scores: {
      's1|p1|a1': 9.2,
      's1|p1|a2': 6.4,
      's1|p1|a3': 8.8,
      's1|p1|a4': 7.5,
    },
    attendanceStats: [20, 19, 1, 0, 0, 0, '95%'],
    homeworkStats: [10, 9, 1, 0, 0, '90%'],
  });
  const data = c.generateDescriptiveSheetData(state.students[0], { periodId: 'all', nemBank: bank2 });

  assert.match(data.strengths, /Sandra/);
  assert.match(data.strengths, /Lenguajes/);
  assert.match(data.strengths, /95%/);
  assert.match(data.areasOpportunity, /Saberes y pensamiento científico/);
  assert.match(data.areasOpportunity, /suma, resta y multiplicación/i);
  assert.ok(data.fieldFollowup.a1 && data.fieldFollowup.a2 && data.fieldFollowup.a3 && data.fieldFollowup.a4);
  assert.match(data.fieldFollowup.a1, /lectura en voz alta/i);
  assert.ok(data.recClassroom.length > 20);
  assert.ok(data.recHome.length > 20);
});

test('saveDescriptiveSheet y autoFillGroupDescriptiveSheets respetan fichas editadas y evitan duplicados', async () => {
  const bank2 = JSON.parse(source('data/nem-observations/grado2.json'));
  const studentsList = [
    { id: 's1', group: 'g1', listNumber: 1, name: 'Sandra Haro', given: 'Sandra', studentGrade: 2, active: true },
    { id: 's2', group: 'g1', listNumber: 2, name: 'Mateo Ruiz', given: 'Mateo', studentGrade: 2, active: true },
  ];
  const { c, state } = createSheetsContext({
    studentsList,
    nemBank: bank2,
    scores: {
      's1|p1|a1': 9.0, 's1|p1|a2': 8.8,
      's2|p1|a1': 6.0, 's2|p1|a2': 5.8,
    },
  });

  await c.saveDescriptiveSheet('s1', {
    strengths: 'Texto editado manualmente.',
    areasOpportunity: 'Área editada.',
    fieldFollowup: { a1: 'Seguir igual' },
    recClassroom: 'En aula manual.',
    recHome: 'En casa manual.',
  }, { edited: true });

  await c.saveDescriptiveSheet('s1', {
    strengths: 'Actualizado manual.',
    areasOpportunity: 'Área editada.',
    fieldFollowup: { a1: 'Seguir igual' },
    recClassroom: 'En aula manual.',
    recHome: 'En casa manual.',
  }, { edited: true });
  assert.equal(c.groupDescriptiveSheets().length, 1);

  const count = await c.autoFillGroupDescriptiveSheets({ overwriteEdited: false });
  assert.equal(count, 1);
  assert.equal(c.studentDescriptiveSheet('s1').strengths, 'Actualizado manual.');
  assert.equal(c.studentDescriptiveSheet('s2').edited, false);
  assert.match(c.studentDescriptiveSheet('s2').strengths, /Mateo/);

  const countAll = await c.autoFillGroupDescriptiveSheets({ overwriteEdited: true });
  assert.equal(countAll, 2);
  assert.equal(c.studentDescriptiveSheet('s1').edited, false);
});

test('buildDescriptiveSheetHtml genera el formato completo con escape HTML, temas y exportación CSV segura', async () => {
  const { c, state, getPrint, getFitSingle, getFitBatch, getPrinted } = createSheetsContext({
    studentsList: [{
      id: 's1', group: 'g1', listNumber: 1, name: '=Ana <img src=x onerror=alert(1)>', given: 'Ana',
      guardian: 'Rosa <Tutor>', studentGrade: 2, active: true,
    }],
    records: [{
      id: 'f1', group: 'g1', type: 'FichaDescriptiva', student: 's1', date: '2026-12-17',
      title: 'Ficha descriptiva', body: '',
      strengths: 'Fortaleza <script>bad()</script>',
      areasOpportunity: '=Oportunidad de mejora',
      fieldFollowup: { a1: 'Seguimiento Lenguajes', a2: 'Seguimiento Saberes', a3: 'Seguimiento Ética', a4: 'Seguimiento Humano' },
      recClassroom: 'Estrategia en aula',
      recHome: 'Apoyo en casa',
      edited: true,
    }],
  });

  const html = c.buildDescriptiveSheetHtml(state.students[0], c.studentDescriptiveSheet('s1'), { style: 'institutional' });
  assert.match(html, /Ficha descriptiva del estudiante/);
  assert.match(html, /descriptive-sheet-institutional/);
  assert.match(html, /Fortalezas/);
  assert.match(html, /Áreas de oportunidad/);
  assert.match(html, /Aprendizajes por fortalecer y seguimiento por campo formativo/);
  assert.match(html, /Recomendaciones generales/);
  assert.match(html, /En el aula/);
  assert.match(html, /En casa/);
  assert.match(html, /Nombre y firma del docente/);
  assert.match(html, /Nombre y firma del Director\(a\)/);
  assert.match(html, /Dir\. Elena/);
  assert.doesNotMatch(html, /madre, padre o tutor/);
  assert.ok(!html.includes('<img') && !html.includes('<script>'));
  assert.ok(html.includes('&lt;img') && html.includes('&lt;script&gt;'));

  const agendaHtml = c.buildDescriptiveSheetHtml(state.students[0], c.studentDescriptiveSheet('s1'), { style: 'agenda' });
  assert.match(agendaHtml, /descriptive-sheet-agenda/);

  const batchHtml = c.buildGroupDescriptiveSheetsHtml();
  assert.match(batchHtml, /general-report-page/);

  await c.printDescriptiveSheet('s1');
  assert.equal(getFitSingle(), 1);
  assert.equal(getPrinted(), 1);
  assert.match(getPrint().className, /descriptive-sheet-print/);

  await c.printGroupDescriptiveSheets();
  assert.equal(getFitBatch(), 1);
  assert.equal(getPrinted(), 2);

  const csvData = c.descriptiveSheetsCsvData();
  assert.equal(csvData.rows.length, 1);
  const csv = c.buildCsv(csvData.headers, csvData.rows);
  assert.match(csv, /'=Ana /);
  assert.match(csv, /'=Oportunidad de mejora/);

  assert.doesNotMatch(html, /<header\b/i);
  const viewHtml = c.descriptiveSheetsView();
  assert.doesNotMatch(viewHtml, /<aside\b/i);
  assert.doesNotMatch(viewHtml, /sheet-director/);
  const stylesSrc = source('styles.css');
  assert.match(stylesSrc, /\.ficha-meta-table tbody tr td/);
  assert.match(stylesSrc, /@media screen and \(max-width:900px\)/);
  assert.match(stylesSrc, /#attendance-print\.descriptive-sheet-print \.ficha-signatures\{[^}]*grid-template-columns:1fr 1fr/);
});

test('validateBackup acepta FichaDescriptiva válida y rechaza textos o campos inválidos', () => {
  const app = source('app.js');
  const start = app.indexOf('function validateBackupIds(');
  const end = app.indexOf("$('#import').onchange", start);
  const c = vm.createContext({ validateAssessment() {}, validateTaskDetails() {} });
  vm.runInContext(app.slice(start, end), c);

  const valid = {
    version: 1,
    active: 'g1',
    groups: [{ id: 'g1', name: '2.º A', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [{ id: 's1', group: 'g1', name: 'Sandra Haro' }],
    attendance: [],
    evaluations: [],
    tasks: [],
    records: [{
      id: 'f1', group: 'g1', type: 'FichaDescriptiva', student: 's1', date: '2026-12-17',
      title: 'Ficha descriptiva', body: '',
      strengths: 'Lee con claridad.',
      areasOpportunity: 'Practicar sumas.',
      fieldFollowup: { a1: 'Fortalecer lectura.' },
      recClassroom: 'Lectura guiada.',
      recHome: 'Leer 15 minutos al día.',
      edited: true,
    }],
  };
  c.candidate = structuredClone(valid);
  assert.equal(vm.runInContext('validateBackup(candidate)', c).records.length, 1);

  for (const patch of [
    { student: 'desconocido' },
    { date: '17/12/2026' },
    { strengths: 'x'.repeat(1501) },
    { areasOpportunity: 123 },
    { recClassroom: 'x'.repeat(1001) },
    { fieldFollowup: ['no'] },
    { fieldFollowup: { a1: 'x'.repeat(601) } },
    { edited: 'sí' },
  ]) {
    const broken = structuredClone(valid);
    Object.assign(broken.records[0], patch);
    c.candidate = broken;
    assert.throws(() => vm.runInContext('validateBackup(candidate)', c), /ficha descriptiva/i);
  }
});

test('drive-sync rastrea FichaDescriptiva, sw.js la precarga y Alt+9 navega a Fichas descriptivas', async () => {
  const before = {
    version: 1, active: 'g1',
    groups: [{ id: 'g1', name: '2.º A', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [{ id: 's1', group: 'g1', name: 'Sandra Haro' }],
    attendance: [], evaluations: [], tasks: [], records: [],
  };
  const after = structuredClone(before);
  after.records.push({
    id: 'f1', group: 'g1', type: 'FichaDescriptiva', student: 's1', date: '2026-12-17',
    title: 'Ficha descriptiva', body: '', strengths: 'Ok', areasOpportunity: 'Ok',
    fieldFollowup: {}, recClassroom: 'Ok', recHome: 'Ok', edited: false,
  });

  const driveCtx = vm.createContext({
    crypto: webcrypto,
    structuredClone,
    state: after,
    document: { addEventListener() {} },
  });
  vm.runInContext(source('drive-sync-model.js') + '\n' + source('drive-sync.js'), driveCtx);
  const ledger = driveCtx.driveNewLedger('acc', 'PC', 'key');
  driveCtx.driveTrackChanges(ledger, before, after);
  assert.equal(ledger.pending.length, 1);
  assert.equal(driveCtx.driveConflictTitle({ key: ledger.pending[0].key, versions: [ledger.pending[0]] }), 'FichaDescriptiva · Sandra Haro · 2026-12-17');
  assert.equal(vm.runInContext('driveFieldNames.strengths', driveCtx), 'Fortalezas');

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
  assert.ok(stored.has('https://ejemplo.test/descriptive-sheets.js'));

  const navigated = [];
  let sheetSearchFocused = 0;
  const noop = { value: 'auto', addEventListener() {}, classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const map = new Map([
    ['#dialog', { open: false }],
    ['#confirm-dialog', { open: false }],
    ['#sheet-search', { focus() { sheetSearchFocused++; } }],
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
  appCtx.handleGlobalShortcut({ key: '9', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault() {} });
  appCtx.handleGlobalShortcut({ key: '/', altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault() {} });
  assert.deepEqual(navigated, ['Fichas descriptivas']);
  assert.equal(sheetSearchFocused, 1);
});
