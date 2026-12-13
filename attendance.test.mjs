import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createAttendanceContext({ activeDate = '2026-12-06', studentList = [], attendance = [], suspendedDays = [] } = {}) {
  const state = {
    active: 'g1',
    groups: [{ id: 'g1', name: '4.º A', year: '2026-2027' }],
    students: studentList,
    attendance,
    suspendedDays,
  };
  let activeModal = null;
  const c = vm.createContext({
    state,
    date: activeDate,
    today: () => activeDate,
    group: () => state.groups[0],
    students: (all = false) => state.students.filter(s => all || s.active !== false),
    pageHeading: (t, s) => `<h1>${t}</h1><p>${s}</p>`,
    empty: (t, s) => `<p>${t}: ${s}</p>`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    area: (label, name, value = '') => `<label>${label}<textarea name="${name}">${value}</textarea></label>`,
    modal: (title, fields, submit) => { activeModal = { title, fields, submit }; },
    getModal: () => activeModal,
    change: async fn => { fn(state); return true; },
    toast() {},
    document: { addEventListener() {} },
    window: { addEventListener() {} },
  });
  vm.runInContext(source('attendance.js'), c);
  return { c, state };
}

test('saveAttendance administra motivos en Justificada, Retardo y Falta y los limpia en Presente', async () => {
  const { c, state } = createAttendanceContext({
    studentList: [{ id: 's1', group: 'g1', name: 'Ana López', listNumber: 1, active: true }],
  });

  await c.saveAttendance('s1', '2026-12-06', 'Justificada', '  Receta médica  ');
  assert.equal(c.attendanceNote('s1', '2026-12-06'), 'Receta médica');

  // Changing between Falta / Retardo / Justificada without overriding note preserves existing note.
  await c.saveAttendance('s1', '2026-12-06', 'Retardo');
  assert.equal(c.attendanceNote('s1', '2026-12-06'), 'Receta médica');

  // Switching to Presente clears the note automatically.
  await c.saveAttendance('s1', '2026-12-06', 'Presente');
  assert.equal(c.attendanceNote('s1', '2026-12-06'), '');
  assert.equal(state.attendance[0].note, undefined);

  // Removing attendance entry clears everything.
  await c.saveAttendance('s1', '2026-12-06', '');
  assert.equal(state.attendance.length, 0);
});

test('attendanceView y monthTable muestran botón de motivo, title escapado y editAttendanceNote guarda', async () => {
  const { c } = createAttendanceContext({
    activeDate: '2026-12-04',
    studentList: [
      { id: 's1', group: 'g1', name: 'Ana López', listNumber: 1, active: true },
      { id: 's2', group: 'g1', name: 'Luis Pérez', listNumber: 2, active: true },
    ],
    attendance: [
      { group: 'g1', student: 's1', date: '2026-12-04', status: 'Justificada', note: '<script>x</script>IMSS' },
      { group: 'g1', student: 's2', date: '2026-12-04', status: 'Presente' },
    ],
  });

  const dayHtml = c.attendanceView();
  assert.match(dayHtml, /data-attendance-note="s1"/);
  assert.match(dayHtml, /&lt;script&gt;x&lt;\/script&gt;IMSS/);
  assert.doesNotMatch(dayHtml, /<script>x<\/script>/);
  assert.doesNotMatch(dayHtml, /data-attendance-note="s2"/);

  const monthHtml = c.monthTable();
  assert.match(monthHtml, /has-attendance-note/);
  assert.match(monthHtml, /title="&lt;script&gt;x&lt;\/script&gt;IMSS"/);

  c.editAttendanceNote('s1', '2026-12-04');
  const m = c.getModal();
  assert.ok(m);
  await m.submit({ note: 'Cita odontológica' });
  assert.equal(c.attendanceNote('s1', '2026-12-04'), 'Cita odontológica');
});

function createSepAttendanceContext({ activeDate = '2026-12-21', customEvents = [], suspendedDays = [], attendance = [], confirmed = true } = {}) {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', customEvents };
  const state = {
    active: 'g1',
    groups: [g],
    students: [{ id: 's1', group: 'g1', name: 'Ana López', listNumber: 1, active: true }],
    attendance,
    suspendedDays,
  };
  let activeModal = null;
  const c = vm.createContext({
    state,
    date: activeDate,
    today: () => activeDate,
    group: () => g,
    students: (all = false) => state.students.filter(s => all || s.active !== false),
    pageHeading: (t, s) => `<h1>${t}</h1><p>${s}</p>`,
    empty: (t, s) => `<p>${t}: ${s}</p>`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    area: (label, name, value = '') => `<label>${label}<textarea name="${name}">${value}</textarea></label>`,
    modal: (title, fields, submit) => { activeModal = { title, fields, submit }; },
    getModal: () => activeModal,
    confirmDialog: async () => confirmed,
    change: async fn => { fn(state); return true; },
    toast() {},
    document: { addEventListener() {} },
    window: { addEventListener() {} },
  });
  vm.runInContext(source('sep-calendar.js') + '\n' + source('attendance.js'), c);
  return { c, state, g };
}

test('suspensiones automáticas del calendario SEP aplican solo en días hábiles y excluyen conmemoraciones', () => {
  const { c } = createSepAttendanceContext({ activeDate: '2026-12-21' });

  for (const iso of ['2026-09-16', '2026-09-25', '2026-11-13', '2026-12-21', '2026-12-25', '2026-12-31']) {
    assert.equal(c.suspendedDay(iso), true, `${iso} debe marcarse suspendido automáticamente`);
    assert.equal(c.attendanceStatus('s1', iso), 'Suspensión');
  }
  for (const iso of ['2026-09-15', '2026-11-20', '2026-12-26', '2026-12-27']) {
    assert.equal(c.suspendedDay(iso), false, `${iso} no debe suspenderse automáticamente`);
  }

  vm.runInContext("attendanceMonth = '2026-12';", c);
  const days = c.monthDays().map(d => d.value);
  assert.ok(!days.includes('2026-12-26'));
  assert.ok(!days.includes('2026-12-27'));
  assert.ok(days.includes('2026-12-25'));
});

test('suspensionNotes agrupa periodos vacacionales y días consecutivos en notas con rango', () => {
  const { c } = createSepAttendanceContext({ activeDate: '2026-12-21' });

  vm.runInContext("attendanceMonth = '2026-12';", c);
  const decNotes = c.suspensionNotes(true);
  assert.match(decNotes, /21 al 31 de diciembre de 2026/);
  assert.match(decNotes, /Vacaciones de invierno/i);
  assert.equal((decNotes.match(/<li>/g) || []).length, 1);

  vm.runInContext("attendanceMonth = '2027-01';", c);
  const janNotes = c.suspensionNotes(true);
  assert.match(janNotes, /1 al 5 de enero de 2027/);
  assert.match(janNotes, /Vacaciones de invierno/i);
  assert.match(janNotes, /6 de enero de 2027/);
  assert.match(janNotes, /29 de enero de 2027/);
  assert.equal((janNotes.match(/<li>/g) || []).length, 3);

  const manual = createSepAttendanceContext({
    activeDate: '2026-10-02',
    suspendedDays: [
      { group: 'g1', date: '2026-10-02', description: 'Jornada escolar' },
      { group: 'g1', date: '2026-10-05', description: 'Jornada escolar' },
    ],
  });
  vm.runInContext("attendanceMonth = '2026-10';", manual.c);
  const manualNotes = manual.c.suspensionNotes(true);
  assert.match(manualNotes, /2 al 5 de octubre de 2026/);
  assert.match(manualNotes, /Jornada escolar/);
  assert.match(manualNotes, /30 de octubre de 2026/);
  assert.equal((manualNotes.match(/<li>/g) || []).length, 2);
});

test('toggleSuspension reactiva días SEP y editSuspensionRange / customEvents actualizan notas', async () => {
  const { c, state } = createSepAttendanceContext({
    activeDate: '2026-09-16',
    customEvents: [{ id: 'c1', title: 'Fumigación escolar', start: '2026-10-12', end: '2026-10-15', category: 'Suspensión' }],
  });

  await c.toggleSuspension('2026-09-16');
  assert.equal(c.suspendedDay('2026-09-16'), false);
  assert.equal(state.suspendedDays.find(d => d.date === '2026-09-16')?.active, false);

  vm.runInContext("attendanceMonth = '2026-09';", c);
  const sepNotes = c.suspensionNotes(true);
  assert.ok(!sepNotes.includes('16 de septiembre'));
  assert.match(sepNotes, /25 de septiembre de 2026/);

  vm.runInContext("attendanceMonth = '2026-10';", c);
  const octNotes = c.suspensionNotes(true);
  assert.match(octNotes, /12 al 14 de octubre de 2026/);
  assert.match(octNotes, /Fumigación escolar/);

  c.editSuspensionRange('2026-10-12', '2026-10-14');
  const m = c.getModal();
  assert.ok(m);
  await m.submit({ description: 'Sanitización del plantel' });
  const updatedOct = c.suspensionNotes(true);
  assert.match(updatedOct, /12 al 14 de octubre de 2026/);
  assert.match(updatedOct, /Sanitización del plantel/);
});
