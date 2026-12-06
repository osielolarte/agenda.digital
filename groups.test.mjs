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
