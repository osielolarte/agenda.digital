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
