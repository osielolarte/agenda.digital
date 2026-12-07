import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');

function createGroupContext(initialState) {
  let capturedModal = null;
  const toasts = [];
  const submitButton = { textContent: 'Guardar' };
  const dialog = { open: true, close() { this.open = false; }, showModal() { this.open = true; }, classList: { remove() {}, add() {} } };
  const form = { elements: {}, onchange: null, onsubmit: null, querySelector: s => s === '[type=submit]' ? submitButton : null, querySelectorAll: () => [] };
  const elements = new Map([
    ['#dialog', dialog], ['#form', form], ['#form button[type=submit]', submitButton],
    ['#toast', { style: {}, textContent: '' }], ['#new-group', {}], ['#close', {}], ['#cancel', {}],
    ['#menu', { setAttribute() {}, getAttribute() { return 'false'; } }],
    ['#sidebar', { classList: { toggle() {} }, inert: false }],
    ['#import', {}], ['#install', {}],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(16).slice(2) },
    indexedDB: {},
    matchMedia: () => ({ matches: false }),
    window: { addEventListener() {} },
    document: { addEventListener() {}, querySelector: s => elements.get(s) || null },
    confirm: () => true,
    structuredClone,
    FormData: class {},
    validateAssessment() {},
    validateTaskDetails() {},
    normalizeTasks() {},
    protectClosedTasks() {},
    render() {},
  });
  vm.runInContext(source, c);
  vm.runInContext(`
    state = globalThis.__initialState;
    toast = msg => globalThis.__toasts.push(msg);
    change = async fn => { fn(state); return true; };
    modal = (title, fields, submit, successMessage) => { globalThis.__modal = { title, fields, submit, successMessage }; };
  `, Object.assign(c, { __initialState: initialState, __toasts: toasts }));
  return {
    c,
    toasts,
    dialog,
    submitButton,
    getModal: () => c.__modal,
  };
}

test('groupSelectorOptions mantiene lista plana sin archivados y usa optgroup cuando hay archivados', () => {
  const { c } = createGroupContext({ version: 1, groups: [], students: [], attendance: [], evaluations: [], tasks: [], records: [], active: '' });
  const activeOnly = c.groupSelectorOptions([{ id: 'g1', name: '1.º A' }, { id: 'g2', name: '2.º B' }], 'g2');
  assert.doesNotMatch(activeOnly, /<optgroup/);
  assert.match(activeOnly, /<option value="g2" selected>2\.º B<\/option>/);

  const mixed = c.groupSelectorOptions([{ id: 'g1', name: '1.º A', archived: true }, { id: 'g2', name: '2.º B' }], 'g2');
  assert.match(mixed, /<optgroup label="Grupos activos">/);
  assert.match(mixed, /<optgroup label="Archivados">/);
  assert.match(mixed, /1\.º A \(archivado\)/);
});

test('toggleArchiveGroup archiva/reactiva y cambia a otro grupo activo cuando corresponde', async () => {
  const state = {
    version: 1,
    active: 'g1',
    groups: [
      { id: 'g1', name: '1.º A', year: '2025-2026', min: 5, max: 10, pass: 6 },
      { id: 'g2', name: '2.º A', year: '2026-2027', min: 5, max: 10, pass: 6 },
    ],
    students: [], attendance: [], evaluations: [], tasks: [], records: [],
  };
  const { c, toasts, dialog } = createGroupContext(state);
  await c.toggleArchiveGroup('g1');
  assert.equal(state.groups[0].archived, true);
  assert.equal(state.active, 'g2');
  assert.equal(dialog.open, false);
  assert.equal(toasts.at(-1), 'Grupo archivado');

  await c.toggleArchiveGroup('g1');
  assert.equal(state.groups[0].archived, false);
  assert.equal(toasts.at(-1), 'Grupo reactivado');
});

test('deleteGroupData elimina el grupo y todos sus registros relacionados sin dejar huérfanos', () => {
  const state = {
    version: 1,
    active: 'g1',
    groups: [
      { id: 'g1', name: '1.º A', year: '2025-2026', min: 5, max: 10, pass: 6 },
      { id: 'g2', name: '2.º A', year: '2026-2027', min: 5, max: 10, pass: 6 },
    ],
    students: [{ id: 's1', group: 'g1', name: 'Ana' }, { id: 's2', group: 'g2', name: 'Luis' }],
    attendance: [{ group: 'g1', student: 's1', date: '2026-09-01', status: 'Presente' }, { group: 'g2', student: 's2', date: '2026-09-01', status: 'Presente' }],
    evaluations: [{ id: 'e1', group: 'g1', title: 'Ev', min: 5, max: 10, grades: {} }],
    tasks: [{ id: 't1', group: 'g1', title: 'T1', done: {} }, { id: 't2', group: 'g2', title: 'T2', done: {} }],
    records: [{ id: 'r1', group: 'g1', title: 'Inc', body: 'X', type: 'Incidencias' }],
    suspendedDays: [{ group: 'g1', date: '2026-09-16', description: 'Feriado' }, { group: 'g2', date: '2026-09-16', description: 'Feriado' }],
    curriculumProgress: {
      addressed: [{ group: 'g1', content: 'C1', pda: 0, date: '2026-09-01' }, { group: 'g2', content: 'C2', pda: 0, date: '2026-09-01' }],
      levels: [{ group: 'g1', student: 's1', content: 'C1', level: 'L' }, { group: 'g2', student: 's2', content: 'C2', level: 'P' }],
    },
  };
  const { c } = createGroupContext(state);
  c.deleteGroupData(state, 'g1');
  assert.deepEqual(Array.from(state.groups, g => g.id), ['g2']);
  assert.deepEqual(Array.from(state.students, s => s.id), ['s2']);
  assert.equal(state.attendance.length, 1);
  assert.equal(state.evaluations.length, 0);
  assert.equal(state.tasks.length, 1);
  assert.equal(state.records.length, 0);
  assert.equal(state.suspendedDays.length, 1);
  assert.equal(state.curriculumProgress.addressed.length, 1);
  assert.equal(state.curriculumProgress.levels.length, 1);
  assert.equal(state.active, 'g2');
  assert.ok(c.validateBackup(state));
});

test('deleteGroupModal exige escribir ELIMINAR antes de borrar el grupo', async () => {
  const state = {
    version: 1,
    active: 'g1',
    groups: [{ id: 'g1', name: '1.º A', year: '2026-2027', min: 5, max: 10, pass: 6 }],
    students: [{ id: 's1', group: 'g1', name: 'Ana' }],
    attendance: [], evaluations: [], tasks: [], records: [],
  };
  const { c, getModal, submitButton } = createGroupContext(state);
  c.deleteGroupModal('g1');
  const m = getModal();
  assert.ok(m);
  assert.equal(submitButton.textContent, 'Eliminar grupo');
  assert.match(m.fields, /ELIMINAR/);
  for (const wrong of ['', 'admin', 'borrar']) {
    assert.throws(() => m.submit({ confirmation: wrong }), /ELIMINAR/);
    assert.equal(state.groups.length, 1);
  }
  assert.equal(await m.submit({ confirmation: '  eliminar  ' }), true);
  assert.equal(state.groups.length, 0);
  assert.equal(state.students.length, 0);
  assert.equal(state.active, '');
});

test('addGroup estándar no genera evaluaciones vacías y código muerto/CSS huérfano han sido retirados', () => {
  const state = {
    version: 1,
    active: '',
    groups: [],
    students: [], attendance: [], evaluations: [], tasks: [], records: [],
  };
  const { c, getModal } = createGroupContext(state);
  c.addGroup();
  const m = getModal();
  m.submit({
    groupType: 'single',
    grade: '4',
    section: 'A',
    name: '',
    year: '2026-2027',
    shift: 'Matutino',
    school: 'Escuela Benito Juárez',
    cct: '',
    teacher: 'Prof. Prueba',
    teacherGender: '',
    teacherTheme: 'auto',
    director: '',
    configuration: 'standard',
  });
  assert.equal(state.groups.length, 1);
  assert.equal(state.evaluations.length, 0);

  assert.doesNotMatch(source, /\baddEvaluation\b|case\s*['"]add-evaluation['"]|['"]instrument-dialog['"]/);
  const navSlice = source.slice(source.indexOf('function navigationIcon'), source.indexOf('function renderTeacher'));
  for (const retired of ['Contenidos y PDA', 'ICE e IDAI', 'Reportes', 'Informe por alumno', 'Escalas de evaluación']) {
    assert.ok(!navSlice.includes(`'${retired}'`), `navigationIcon no debe incluir ${retired}`);
  }
  const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.(curriculum-print-|instrument-dialog|ice-rubric-grid|idai-group-table|pda-list)/);
});

test('suggestNextSchoolCycle y cloneGroupData promueven grupo y alumnos activos al siguiente ciclo', async () => {
  const state = {
    version: 1,
    active: 'g1',
    groups: [
      {
        id: 'g1', name: '4.º A', year: '2026-2027', school: 'Esc. Juárez', cct: '15EPR0001A',
        teacher: 'Prof. Luis', teacherGender: 'male', teacherTheme: 'blue', director: 'Dir. Ana',
        level: 'Primaria', groupType: 'single', grades: [4], section: 'A', shift: 'Matutino',
        configuration: 'standard', min: 5, max: 10, pass: 6, archived: true,
        customEvents: [{ id: 'ev1', start: '2026-10-10', end: '2026-10-11', title: 'Junta' }],
        assessment: {
          version: 1,
          periods: [{ id: 'p1', name: 'Primero', start: '2026-08-31', end: '2026-11-30', closure: { date: '2026-11-30', criteria: [], areas: [] } }],
          areas: [{ id: 'a1', name: 'Lenguajes', color: '#29624f', criteria: [{ id: 'c1', name: 'Tareas', weight: 100 }] }],
          scales: { 'p1|a1': { min: 5, max: 10, pass: 6 } },
          cells: [{ student: 's1', period: 'p1', area: 'a1', criterion: 'c1', value: 9 }],
        },
      },
    ],
    students: [
      { id: 's1', group: 'g1', listNumber: 1, name: 'Ana López', curp: 'CURP1', birthDate: '2016-05-01', sex: 'Femenino', guardian: 'Tutor 1', phone: '55111', notes: 'Ok', studentGrade: 4, active: true },
      { id: 's2', group: 'g1', listNumber: 2, name: 'Beto Baja', studentGrade: 4, active: false },
    ],
    attendance: [{ group: 'g1', student: 's1', date: '2026-09-01', status: 'Presente' }],
    evaluations: [], tasks: [{ id: 't1', group: 'g1', title: 'Tarea', done: {} }],
    records: [{ id: 'r1', group: 'g1', title: 'Inc', body: 'X', type: 'Incidencias' }],
  };
  const { c, getModal } = createGroupContext(state);

  assert.equal(c.suggestNextSchoolCycle('2026-2027'), '2027-2028');
  assert.equal(c.suggestNextSchoolCycle('2026 – 2027'), '2027-2028');
  assert.equal(c.shiftIsoYear('2026-08-31'), '2027-08-31');

  const cloned = c.cloneGroupData(state, 'g1', { year: '2027-2028', grades: [5], name: '5.º A', copyStudents: true });
  assert.equal(state.groups.length, 2);
  assert.equal(state.active, cloned.id);
  assert.equal(cloned.name, '5.º A');
  assert.equal(cloned.year, '2027-2028');
  assert.equal(cloned.archived, undefined);
  assert.equal(cloned.customEvents, undefined);
  assert.deepEqual(Array.from(cloned.grades), [5]);
  assert.equal(cloned.assessment.periods[0].start, '2027-08-31');
  assert.equal(cloned.assessment.periods[0].closure, undefined);
  assert.equal(cloned.assessment.cells.length, 0);
  assert.deepEqual(Object.keys(cloned.assessment.scales), []);

  const newStudents = state.students.filter(s => s.group === cloned.id);
  assert.equal(newStudents.length, 1);
  assert.notEqual(newStudents[0].id, 's1');
  assert.equal(newStudents[0].name, 'Ana López');
  assert.equal(newStudents[0].studentGrade, 5);
  assert.ok(c.validateBackup(state));

  c.cloneGroupModal('g1');
  const m = getModal();
  assert.ok(m);
  assert.match(m.fields, /2027-2028/);
  assert.match(m.fields, /5\.º A/);
  assert.equal(await m.submit({ year: '2028-2029', name: '6.º A', gradesText: '6', copyStudents: 'on' }), true);
  assert.equal(state.groups.length, 3);
  assert.equal(state.students.filter(s => s.group === state.active)[0].studentGrade, 6);
});

test('multiGradeFilterBar y filterStudentsByGrade filtran por grado en multigrado y se reinician al cambiar de grupo', () => {
  const state = {
    version: 1,
    active: 'gMulti',
    groups: [
      { id: 'gMulti', name: 'Multigrado 1.º, 2.º', year: '2026-2027', groupType: 'multi', grades: [1, 2], min: 5, max: 10, pass: 6 },
      { id: 'gSingle', name: '4.º A', year: '2026-2027', groupType: 'single', grades: [4], min: 5, max: 10, pass: 6 },
    ],
    students: [
      { id: 's1', group: 'gMulti', listNumber: 1, name: 'Ana 1.º', studentGrade: 1, active: true },
      { id: 's2', group: 'gMulti', listNumber: 2, name: 'Luis 2.º', studentGrade: 2, active: true },
      { id: 's3', group: 'gSingle', listNumber: 1, name: 'Sofía 4.º', studentGrade: 4, active: true },
    ],
    attendance: [], evaluations: [], tasks: [], records: [],
  };
  const { c } = createGroupContext(state);

  const barAll = c.multiGradeFilterBar();
  assert.match(barAll, /data-grade-filter=""[^>]*aria-pressed="true"/);
  assert.match(barAll, /data-grade-filter="1"/);
  assert.match(barAll, /data-grade-filter="2"/);
  assert.equal(c.filterStudentsByGrade(vm.runInContext('students()', c)).length, 2);

  vm.runInContext("gradeFilter='2';gradeFilterGroup='gMulti';", c);
  assert.equal(c.activeGradeFilter(), '2');
  const filtered = c.filterStudentsByGrade(vm.runInContext('students()', c));
  assert.deepEqual(Array.from(filtered, s => s.id), ['s2']);
  assert.match(c.studentsResultsMarkup(), /Luis 2\.º/);
  assert.doesNotMatch(c.studentsResultsMarkup(), /Ana 1\.º/);

  // Switching group resets filter and hides bar for single-grade groups.
  state.active = 'gSingle';
  assert.equal(c.activeGradeFilter(), '');
  assert.equal(c.multiGradeFilterBar(), '');
  assert.deepEqual(Array.from(c.filterStudentsByGrade(vm.runInContext('students()', c)), s => s.id), ['s3']);
});
