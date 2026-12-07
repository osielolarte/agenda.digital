import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createDashboardContext({ state, group, list = [], now = '2026-12-06', config, scores = {}, loadCalendar = true, confirmed = true }) {
  let activeModal = null;
  let seq = 1;
  const c = vm.createContext({
    state,
    normalizeTasks() {},
    group: () => group,
    students: () => list,
    today: () => now,
    assessment: () => config,
    dateObject: v => new Date(v + 'T12:00:00'),
    isoLocal: d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    attendanceCodes: [['A', 'Presente'], ['F', 'Falta'], ['R', 'Retardo'], ['J', 'Justificada'], ['S', 'Suspensión']],
    attendanceStatus: (id, date) => state.attendance.find(a => a.group === group.id && a.student === id && a.date === date)?.status || '',
    suspendedDay: date => (state.suspendedDays || []).some(d => d.group === group.id && d.date === date),
    weightedArea: (student, period, area) => {
      const val = scores[`${student}|${period}|${area}`];
      return val === undefined ? null : { value: val, filled: 1, complete: true };
    },
    evaluationScale: () => ({ min: group.min ?? 5, max: group.max ?? 10, pass: group.pass ?? 6 }),
    periodAverage: () => null,
    studentName: id => list.find(s => s.id === id)?.name || 'Todo el grupo',
    pageHeading: (t, s, a = '') => `<h1>${t}</h1><p>${s}</p>${a}`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    field: (label, name, type = 'text', value = '', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${value}" ${extra}></label>`,
    selectField: (label, name, choices, value = '') => `<label>${label}<select name="${name}">${choices.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
    uid: () => `ev-${seq++}`,
    confirm: () => confirmed,
    change: async fn => { fn(state); return true; },
    modal: (title, fields, submit, successMessage) => { activeModal = { title, fields, submit, successMessage }; },
    getModal: () => activeModal,
    document: { addEventListener() {} },
  });
  if (loadCalendar) vm.runInContext(source('sep-calendar.js'), c);
  vm.runInContext(source('dashboard.js'), c);
  return c;
}

test('dashboardRiskStudents detecta riesgo académico y asistencia <80% solo con >=3 días evaluables', () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 };
  const list = [
    { id: 's1', name: 'Ana', listNumber: 1 },
    { id: 's2', name: 'Luis', listNumber: 2 },
    { id: 's3', name: 'Luz', listNumber: 3 },
  ];
  const config = {
    periods: [
      { id: 'p1', name: 'Primer periodo', start: '2026-08-31', end: '2026-11-30' },
      { id: 'p2', name: 'Segundo periodo', start: '2027-01-07', end: '2027-03-31' },
    ],
    areas: [{ id: 'a1', name: 'Lenguajes' }],
  };
  const state = {
    active: 'g1',
    groups: [g],
    students: list,
    attendance: [
      { group: 'g1', student: 's1', date: '2026-12-01', status: 'Presente' },
      { group: 'g1', student: 's1', date: '2026-12-02', status: 'Presente' },
      { group: 'g1', student: 's1', date: '2026-12-03', status: 'Falta' },
      { group: 'g1', student: 's2', date: '2026-12-01', status: 'Falta' },
      { group: 'g1', student: 's2', date: '2026-12-02', status: 'Falta' },
      { group: 'g1', student: 's3', date: '2026-12-01', status: 'Presente' },
      { group: 'g1', student: 's3', date: '2026-12-02', status: 'Presente' },
      { group: 'g1', student: 's3', date: '2026-12-03', status: 'Retardo' },
      { group: 'g1', student: 's3', date: '2026-12-04', status: 'Falta' },
    ],
    suspendedDays: [{ group: 'g1', date: '2026-12-04', description: 'CTE' }],
    tasks: [],
    records: [],
  };
  const c = createDashboardContext({
    state, group: g, list, now: '2026-12-25', config,
    scores: { 's1|p1|a1': 5.4, 's2|p1|a1': 8.5, 's3|p1|a1': 8.0 },
  });
  const risks = c.dashboardRiskStudents(g, list, '2026-12-25', config, null);
  assert.equal(risks.length, 1);
  assert.equal(risks[0].student.id, 's1');
  assert.equal(risks[0].reasons.length, 2);
  assert.match(risks[0].reasons[0], /Lenguajes \(5\.4\)/);
  assert.match(risks[0].reasons[1], /Asistencia 67% \(2\/3\)/);
});

test('dashboardUpcomingBirthdays detecta hoy, mañana y cruce de fin de año', () => {
  const list = [
    { id: 'b0', name: 'Sofía', birthDate: '2016-12-29' },
    { id: 'b1', name: 'Mateo', birthDate: '2016-12-30' },
    { id: 'b4', name: 'Camila', birthDate: '2017-01-02' },
    { id: 'b9', name: 'Diego', birthDate: '2016-01-10' },
    { id: 'bx', name: 'Sin fecha', birthDate: '' },
  ];
  const c = createDashboardContext({
    state: { active: 'g1', groups: [], attendance: [], tasks: [], records: [] },
    group: { id: 'g1', name: '4.º A', year: '2026-2027', pass: 6 },
    list, now: '2026-12-29', config: { periods: [], areas: [] },
  });
  const upcoming = c.dashboardUpcomingBirthdays(list, '2026-12-29', 7);
  assert.deepEqual(Array.from(upcoming, u => [u.student.id, u.diffDays, u.label]), [
    ['b0', 0, 'Hoy'],
    ['b1', 1, 'Mañana'],
    ['b4', 4, 'En 4 días'],
  ]);
});

test('dashboardPendingIncidents y groupDashboard renderizan alertas escapadas y aviso de archivado', () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6, archived: true };
  const list = [{ id: 's1', name: '<script>x</script>Ana', listNumber: 1, birthDate: '2016-12-06' }];
  const config = { periods: [{ id: 'p1', name: 'Primero', start: '2026-08-31', end: '2026-12-20' }], areas: [{ id: 'a1', name: 'Lenguajes' }] };
  const state = {
    active: 'g1',
    groups: [g],
    students: list,
    attendance: [],
    tasks: [],
    records: [
      { id: 'r1', group: 'g1', type: 'Incidencias', student: 's1', folio: 2, date: '2026-12-05', status: 'Abierta', body: 'Hecho' },
      { id: 'r2', group: 'g1', type: 'Incidencias', student: 's1', folio: 1, date: '2026-12-01', status: 'Cerrada', body: 'Resuelta' },
    ],
  };
  const c = createDashboardContext({
    state, group: g, list, now: '2026-12-06', config,
    scores: { 's1|p1|a1': 5.0 },
  });
  assert.equal(c.dashboardPendingIncidents(g).length, 1);
  const html = c.groupDashboard();
  assert.match(html, /Este grupo está archivado/);
  assert.match(html, /data-toggle-archive-group="g1"/);
  assert.match(html, /Atención oportuna/);
  assert.match(html, /data-student-report="s1"/);
  assert.match(html, /data-page="Cumpleaños"/);
  assert.match(html, /data-page="Incidencias"/);
  assert.doesNotMatch(html, /<script>x<\/script>/);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;Ana/);
});

test('sep-calendar desacoplado soporta normalización, ciclos distintos y funciona sin sep-calendar cargado', () => {
  const gFuture = {
    id: 'g1', name: '4.º A', year: '2027 – 2028', min: 5, max: 10, pass: 6,
    customEvents: [
      { id: 'c1', start: '2027-09-10', end: '2027-09-11', title: '<b>Junta inicial</b>', category: 'Junta' },
    ],
  };
  const c = createDashboardContext({
    state: { active: 'g1', groups: [gFuture], students: [], attendance: [], tasks: [], records: [] },
    group: gFuture, now: '2027-09-10', config: { periods: [], areas: [] },
  });
  assert.equal(c.normalizeSchoolCycle('2026 – 2027'), '2026-2027');
  assert.ok(c.sepCalendarEventsForCycle('2026-2027').length > 0);
  assert.equal(c.sepCalendarEventsForCycle('2027-2028').length, 0);

  const html = c.sepCalendarView('2027-09-10');
  assert.match(html, /No hay calendario SEP precargado para el ciclo 2027-2028/);
  assert.match(html, /data-add-calendar-event/);
  assert.match(html, /&lt;b&gt;Junta inicial&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Junta inicial<\/b>/);
  assert.match(html, /En curso/);
  assert.match(html, /data-delete-calendar-event="c1"/);

  const safeWithoutSep = createDashboardContext({
    state: { active: 'g1', groups: [gFuture], students: [], attendance: [], tasks: [], records: [] },
    group: gFuture, now: '2027-09-10', config: { periods: [], areas: [] }, loadCalendar: false,
  });
  assert.match(safeWithoutSep.sepCalendarView('2027-09-10'), /Junta inicial/);
});

test('addCalendarEvent y deleteCalendarEvent administran fechas del grupo y las mezclan con SEP', async () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 };
  const state = { active: 'g1', groups: [g], students: [], attendance: [], tasks: [], records: [] };
  const c = createDashboardContext({
    state, group: g, now: '2026-12-06', config: { periods: [], areas: [] },
  });

  c.addCalendarEvent();
  const m = c.getModal();
  assert.ok(m);
  assert.throws(() => m.submit({ title: '  ', start: '2026-12-15', endDate: '', category: 'Junta' }), /título/i);
  assert.throws(() => m.submit({ title: 'Festival', start: '2026-12-15', endDate: '2026-12-10', category: 'Festival' }), /fecha de fin/i);

  assert.equal(await m.submit({ title: 'Posada escolar', start: '2026-12-15', endDate: '', category: 'Festival' }), true);
  assert.equal(await m.submit({ title: 'Muestra pedagógica', start: '2026-12-10', endDate: '2026-12-12', category: 'Escolar' }), true);

  assert.equal(g.customEvents.length, 2);
  assert.equal(g.customEvents[0].end, '2026-12-16');
  assert.equal(g.customEvents[1].end, '2026-12-13');
  assert.match(c.calendarDateLabel(g.customEvents[0]), /15 de diciembre de 2026$/);
  assert.match(c.calendarDateLabel(g.customEvents[1]), /10 de diciembre de 2026 al 12 de diciembre de 2026/);

  const mixedHtml = c.sepCalendarView('2026-12-06');
  assert.match(mixedHtml, /Muestra pedagógica/);
  assert.match(mixedHtml, /Ver todas las fechas/);
  assert.match(mixedHtml, /VACACIONES DE INVIERNO/);

  await c.deleteCalendarEvent(g.customEvents[0].id);
  assert.equal(g.customEvents.length, 1);
  assert.equal(g.customEvents[0].title, 'Muestra pedagógica');
});

test('dashboardBackupStatus y groupDashboard alertan cuando el respaldo falta o supera 15 días', () => {
  const g = { id: 'g1', name: '4.º A', year: '2026-2027', min: 5, max: 10, pass: 6 };
  const config = { periods: [], areas: [] };

  const missingState = { active: 'g1', groups: [g], students: [], attendance: [], tasks: [], records: [] };
  const cMissing = createDashboardContext({ state: missingState, group: g, now: '2026-12-06', config });
  assert.deepEqual({ ...cMissing.dashboardBackupStatus(undefined, '2026-12-06', false) }, { overdue: true, days: null, driveConnected: false });
  assert.match(cMissing.groupDashboard(), /dashboard-backup backup-overdue/);
  assert.match(cMissing.groupDashboard(), /Recordatorio de respaldo/);

  const freshState = { active: 'g1', groups: [g], students: [], attendance: [], tasks: [], records: [], lastBackupDate: '2026-12-01' };
  const cFresh = createDashboardContext({ state: freshState, group: g, now: '2026-12-06', config });
  assert.deepEqual({ ...cFresh.dashboardBackupStatus('2026-12-01', '2026-12-06', false) }, { overdue: false, days: 5, driveConnected: false });
  assert.doesNotMatch(cFresh.groupDashboard(), /backup-overdue/);

  const oldState = { active: 'g1', groups: [g], students: [], attendance: [], tasks: [], records: [], lastBackupDate: '2026-11-10' };
  const cOld = createDashboardContext({ state: oldState, group: g, now: '2026-12-06', config });
  assert.deepEqual({ ...cOld.dashboardBackupStatus('2026-11-10', '2026-12-06', true) }, { overdue: true, days: 26, driveConnected: true });
  cOld.driveLedger = { key: 'active' };
  const oldHtml = cOld.groupDashboard();
  assert.match(oldHtml, /backup-overdue/);
  assert.match(oldHtml, /26 días/);
  assert.match(oldHtml, /Google Drive está conectado/);
});

test('dashboardGroupsOverview compara grupos activos, ignora archivados y escapa HTML', () => {
  const g1 = { id: 'g1', name: '4.º A', year: '2026-2027', shift: 'Matutino', min: 5, max: 10, pass: 6 };
  const g2 = { id: 'g2', name: '<b>5.º B</b>', year: '2026-2027', shift: 'Vespertino', min: 5, max: 10, pass: 6 };
  const gArch = { id: 'g3', name: 'Archivado', year: '2025-2026', archived: true, min: 5, max: 10, pass: 6 };
  const config = { periods: [], areas: [] };

  const singleCtx = createDashboardContext({
    state: { active: 'g1', groups: [g1, gArch], students: [], attendance: [], tasks: [], records: [] },
    group: g1, now: '2026-12-06', config,
  });
  assert.equal(singleCtx.dashboardGroupsOverview('2026-12-06'), '');

  const multiState = {
    active: 'g1',
    groups: [g1, g2, gArch],
    students: [
      { id: 's1', group: 'g1', name: 'Ana', active: true },
      { id: 's2', group: 'g2', name: 'Luis', active: true },
      { id: 's3', group: 'g2', name: 'Sofía', active: true },
    ],
    attendance: [
      { group: 'g2', student: 's2', date: '2026-12-06', status: 'Presente' },
      { group: 'g2', student: 's3', date: '2026-12-06', status: 'Falta' },
    ],
    tasks: [],
    records: [
      { id: 'r1', group: 'g2', type: 'Incidencias', status: 'Abierta' },
    ],
    suspendedDays: [],
  };
  const multiCtx = createDashboardContext({
    state: multiState, group: g1, list: [multiState.students[0]], now: '2026-12-06', config,
  });
  const html = multiCtx.dashboardGroupsOverview('2026-12-06');
  assert.match(html, /Mis grupos \(2\)/);
  assert.doesNotMatch(html, /Archivado/);
  assert.match(html, /&lt;b&gt;5\.º B&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>5\.º B<\/b>/);
  assert.match(html, /1\/2 presentes/);
  assert.match(html, /1 incidencia\(s\) pendiente\(s\)/);
  assert.match(html, /data-switch-group="g2"/);
  assert.doesNotMatch(html, /data-switch-group="g1"/);
});
