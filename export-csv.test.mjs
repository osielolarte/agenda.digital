import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

test('csvCell y buildCsv escapan texto, protegen contra fórmulas y usan BOM UTF-8 + CRLF', () => {
  const c = vm.createContext({ Blob, URL, document: { createElement() {} }, toast() {} });
  vm.runInContext(source('export-csv.js'), c);
  assert.equal(c.csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(c.csvCell('+cmd'), `'+cmd`);
  assert.equal(c.csvCell('-1+2'), `'-1+2`);
  assert.equal(c.csvCell('@macro'), `'@macro`);
  assert.equal(c.csvCell('\t123'), `'\t123`);
  assert.equal(c.csvCell('Niño "4.º A", grupo'), '"Niño ""4.º A"", grupo"');
  assert.equal(c.csvCell('Línea 1\nLínea 2'), '"Línea 1\nLínea 2"');
  assert.equal(c.csvCell(null), '');
  assert.equal(c.csvCell(0), '0');

  const csv = c.buildCsv(['Alumno', 'Evaluación'], [['Ana, López', '=1+1']]);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv, '\uFEFFAlumno,Evaluación\r\n"Ana, López",\'=1+1\r\n');
  assert.equal(c.csvFilename(['Asistencia', '4.º A', '2026-12']), 'Asistencia-4-A-2026-12.csv');
});

test('attendanceCsvData exporta matriz mensual con totales y días suspendidos', () => {
  const state = {
    active: 'g1',
    groups: [{ id: 'g1', name: '4.º A', year: '2026-2027' }],
    students: [
      { id: 's1', group: 'g1', name: 'Ana López', listNumber: 1, active: true },
      { id: 's2', group: 'g1', name: 'Luis Pérez', listNumber: 2, active: true },
    ],
    attendance: [
      { group: 'g1', student: 's1', date: '2026-12-01', status: 'Presente' },
      { group: 'g1', student: 's2', date: '2026-12-01', status: 'Falta' },
    ],
    suspendedDays: [{ group: 'g1', date: '2026-12-02', description: 'CTE' }],
  };
  const c = vm.createContext({
    state,
    group: () => state.groups[0],
    students: (all = false) => state.students.filter(s => all || s.active !== false),
    today: () => '2026-12-01',
    document: { addEventListener() {} },
    window: { addEventListener() {} },
    Blob, URL, toast() {},
  });
  vm.runInContext([source('export-csv.js'), source('attendance.js')].join('\n'), c);
  vm.runInContext("attendanceMonth='2026-12'", c);
  const { filename, headers, rows } = c.attendanceCsvData();
  assert.equal(filename, 'Asistencia-4-A-2026-12.csv');
  assert.equal(headers[0], 'N.º');
  assert.equal(headers[1], 'Alumno');
  assert.deepEqual(Array.from(headers.slice(-6)), ['A', 'F', 'R', 'J', 'S', '%']);
  assert.equal(rows.length, 3);
  assert.equal(rows[0][1], 'Ana López');
  assert.equal(rows[0][2], 'A');
  assert.equal(rows[0][3], 'S');
  assert.equal(rows[0].at(-1), '100%');
  assert.equal(rows[1][2], 'F');
  assert.equal(rows[1].at(-1), '0%');
  assert.equal(rows[2][1], 'Presentes');
  assert.equal(rows[2][2], 1);
  assert.equal(rows[2][3], 'S');
});

test('evaluationCsvData exporta concentrado por periodo y general con celdas vacías limpias', () => {
  const g = {
    id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6,
    assessment: {
      version: 1,
      periods: [
        { id: 'p1', name: 'Primer periodo', start: '2026-08-31', end: '2026-11-30' },
        { id: 'p2', name: 'Segundo periodo', start: '2026-12-01', end: '2027-03-31' },
      ],
      areas: [
        { id: 'a1', name: 'Lenguajes', color: '#29624f', criteria: [{ id: 'c1', name: 'Tareas', weight: 100 }] },
        { id: 'a2', name: 'Saberes', color: '#2c5c9c', criteria: [{ id: 'c2', name: 'Tareas', weight: 100 }] },
      ],
      cells: [
        { student: 's1', period: 'p1', area: 'a1', criterion: 'c1', value: 9.5 },
        { student: 's1', period: 'p1', area: 'a2', criterion: 'c2', value: 8.4 },
      ],
      scales: {},
    },
  };
  const c = vm.createContext({
    state: { active: 'g1', groups: [g], tasks: [] },
    group: () => g,
    students: () => [{ id: 's1', name: 'Ana López', listNumber: 1 }, { id: 's2', name: 'Luis Pérez', listNumber: 2 }],
    today: () => '2026-12-06',
    linkedTasks: () => [],
    document: { addEventListener() {} },
    Blob, URL, toast() {}, structuredClone,
  });
  vm.runInContext([source('export-csv.js'), source('evaluations.js')].join('\n'), c);

  vm.runInContext("evaluationSummary='p1'", c);
  const periodCsv = c.evaluationCsvData();
  assert.equal(periodCsv.filename, 'Evaluaciones-4-A-Primer-periodo.csv');
  assert.deepEqual(Array.from(periodCsv.headers), ['N.º', 'Alumno', 'Lenguajes', 'Saberes', 'Promedio del periodo']);
  assert.deepEqual(Array.from(periodCsv.rows[0]), [1, 'Ana López', 10, 8, '8.9']);
  assert.deepEqual(Array.from(periodCsv.rows[1]), [2, 'Luis Pérez', '', '', '']);
  assert.deepEqual(Array.from(periodCsv.rows[2]), ['', 'Promedio del grupo', 10, 8, '8.9']);

  vm.runInContext("evaluationSummary='all'", c);
  const allCsv = c.evaluationCsvData();
  assert.equal(allCsv.filename, 'Evaluaciones-4-A-General.csv');
  assert.deepEqual(Array.from(allCsv.headers), ['N.º', 'Alumno', 'Primer periodo', 'Segundo periodo', 'Promedio general']);
  assert.deepEqual(Array.from(allCsv.rows[0]), [1, 'Ana López', '8.9', '', 9]);
  assert.deepEqual(Array.from(allCsv.rows[1]), [2, 'Luis Pérez', '', '', '']);
  assert.deepEqual(Array.from(allCsv.rows[2]), ['', 'Promedio del grupo', '8.9', '', 9]);
});

test('studentsCsvData y buildGuardiansPrintHtml exportan alumnos y generan lista de firmas para juntas', () => {
  const noopEl = { classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false' };
  const c = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    matchMedia: () => ({ matches: false }),
    window: { addEventListener() {} },
    document: { addEventListener() {}, querySelector: () => noopEl },
    structuredClone,
    FormData: class {},
    Blob, URL, toast() {},
  });
  vm.runInContext([source('export-csv.js'), source('app.js')].join('\n'), c);
  vm.runInContext(`
    state = {
      version: 1,
      active: 'g1',
      groups: [{ id: 'g1', name: '4.º A', year: '2026-2027', school: 'Esc. <Primaria>', teacher: 'Mtra. Luz', groupType: 'single', min: 5, max: 10, pass: 6 }],
      students: [
        { id: 's1', group: 'g1', listNumber: 1, name: 'Ana López', curp: 'CURP1', birthDate: '2016-05-01', sex: 'Femenino', guardian: '=Tutor <Uno>', phone: '5512345678', notes: 'Lentes', active: true },
        { id: 's2', group: 'g1', listNumber: 2, name: 'Carlos Ruiz', guardian: 'Tutor Dos', phone: '5599999999', active: false },
      ],
      attendance: [], evaluations: [], tasks: [], records: [],
    };
  `, c);

  const csv = c.studentsCsvData();
  assert.equal(csv.filename, 'Alumnos-4-A.csv');
  assert.deepEqual(Array.from(csv.headers), ['N.º', 'Alumno', 'Estado', 'CURP', 'Fecha de nacimiento', 'Sexo', 'Tutor', 'Teléfono', 'Notas']);
  assert.equal(csv.rows.length, 2);
  assert.equal(csv.rows[0][2], 'Activo');
  assert.equal(csv.rows[1][2], 'Baja');
  assert.match(c.buildCsv(csv.headers, csv.rows), /'=Tutor <Uno>/);

  const guardiansDefault = c.buildGuardiansPrintHtml();
  assert.match(guardiansDefault, /Lista de asistencia y firmas/);
  assert.match(guardiansDefault, /Esc\. &lt;Primaria&gt;/);
  assert.match(guardiansDefault, /Ana López/);
  assert.match(guardiansDefault, /5512345678/);
  assert.doesNotMatch(guardiansDefault, /Carlos Ruiz/);
  assert.match(guardiansDefault, /<th>Firma<\/th>/);

  const guardiansCustom = c.buildGuardiansPrintHtml({ includeInactive: true, includePhone: false });
  assert.match(guardiansCustom, /Carlos Ruiz/);
  assert.doesNotMatch(guardiansCustom, /5512345678/);
});

test('tasksCsvData exporta tareas filtradas con entregas, notas y seguridad CSV', () => {
  const state = {
    active: 'g1',
    groups: [{ id: 'g1', name: '4.º A', year: '2026-2027' }],
    students: [
      { id: 's1', group: 'g1', name: 'Ana López', listNumber: 1, active: true },
      { id: 's2', group: 'g1', name: 'Luis Pérez', listNumber: 2, active: true },
    ],
    tasks: [
      { id: 't1', group: 'g1', kind: 'Tarea', areaId: 'a1', periodId: 'p1', date: '2026-10-01', title: '=Resumen lectura', graded: true, deliveries: { s1: 'E', s2: 'N' }, grades: { s1: 9.5, s2: 0 }, done: { s1: true } },
      { id: 't2', group: 'g1', kind: 'Examen', areaId: 'a1', periodId: 'p1', date: '2026-10-05', title: 'Examen 1', graded: true, deliveries: { s1: 'E' }, grades: { s1: 8 }, done: { s1: true } },
    ],
  };
  const c = vm.createContext({
    state,
    group: () => state.groups[0],
    students: (all = false) => state.students.filter(s => all || s.active !== false),
    assessment: () => ({ periods: [{ id: 'p1', name: 'Primero' }], areas: [{ id: 'a1', name: 'Lenguajes' }] }),
    today: () => '2026-12-01',
    meanEvaluation: vals => { const n = vals.filter(v => v !== null && v !== undefined); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; },
    document: { addEventListener() {} },
    window: { addEventListener() {} },
    Blob, URL, toast() {},
  });
  vm.runInContext([source('export-csv.js'), source('tasks.js')].join('\n'), c);
  vm.runInContext("taskGroup='g1';taskKindFilter='Tarea';", c);
  const { filename, headers, rows } = c.tasksCsvData();
  assert.equal(filename, 'Tareas-4-A.csv');
  assert.equal(headers.length, 5);
  assert.equal(headers[2], '=Resumen lectura (2026-10-01)');
  assert.equal(rows[0][2], 9.5);
  assert.equal(rows[0][3], 1);
  assert.equal(rows[0][4], '9.5');
  assert.equal(rows[1][2], 0);
  assert.match(c.buildCsv(headers, rows), /'=Resumen lectura \(2026-10-01\)/);
});
