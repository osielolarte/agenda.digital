import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createNemContext() {
  assert.ok(fs.existsSync(new URL('./nem-observations.js', import.meta.url)), 'nem-observations.js debe existir');
  const c = vm.createContext({ fetch: async () => { throw Error('fetch inesperado'); } });
  vm.runInContext(source('nem-observations.js'), c);
  return c;
}

test('datasets locales grado1..6 cubren los 4 campos formativos, proyectos y habilidades', () => {
  for (let grade = 1; grade <= 6; grade++) {
    const raw = source(`data/nem-observations/grado${grade}.json`);
    const data = JSON.parse(raw);
    assert.equal(data.grade, grade);
    assert.ok(Array.isArray(data.contents) && data.contents.length > 50);
    assert.ok(Array.isArray(data.projects) && data.projects.length > 40);
    assert.ok(Array.isArray(data.skills) && data.skills.length >= 10);
    const fields = new Set(data.contents.map(c => c.field));
    assert.equal(fields.size, 4, `grado${grade}.json debe incluir los 4 Campos Formativos`);
    const sample = data.contents[0];
    assert.ok(sample.levels?.logrado?.o && sample.levels?.['en-proceso']?.o && sample.levels?.['necesita-ayuda']?.o);
  }
});

test('nemFieldKey, nemSuggestedLevel y nemResolveStudentGrade normalizan campos y sugieren nivel y grado', () => {
  const c = createNemContext();

  assert.equal(c.nemFieldKey('Lenguajes'), c.nemFieldKey('LENGUAJES'));
  assert.equal(c.nemFieldKey('Saberes y pensamiento científico'), c.nemFieldKey('Saberes y Pensamiento Científico'));
  assert.equal(c.nemFieldKey('Ética, naturaleza y sociedades'), c.nemFieldKey('Ética, Naturaleza y Sociedades'));
  assert.equal(c.nemFieldKey('De lo humano y lo comunitario'), c.nemFieldKey('De lo Humano y lo Comunitario'));

  const scale = { min: 5, max: 10, pass: 6 };
  assert.equal(c.nemSuggestedLevel(9.0, scale), 'logrado');
  assert.equal(c.nemSuggestedLevel(7.2, scale), 'en-proceso');
  assert.equal(c.nemSuggestedLevel(5.5, scale), 'necesita-ayuda');
  assert.equal(c.nemSuggestedLevel(null, scale), 'logrado');

  assert.equal(c.nemResolveStudentGrade({ studentGrade: 3 }, { groupType: 'multi', grades: [3, 4] }), 3);
  assert.equal(c.nemResolveStudentGrade({ studentGrade: 2 }, { groupType: 'single', grades: [5] }), 5);
});

test('loadNemObservationBank carga por grado con caché y searchNemObservations filtra contenidos, proyectos y habilidades', async () => {
  const c = createNemContext();
  const grade4 = JSON.parse(source('data/nem-observations/grado4.json'));
  let fetchCount = 0;
  const mockFetch = async url => {
    fetchCount++;
    assert.equal(url, 'data/nem-observations/grado4.json');
    return { ok: true, async json() { return grade4; } };
  };

  const b1 = await c.loadNemObservationBank(4, mockFetch);
  const b2 = await c.loadNemObservationBank(4, mockFetch);
  assert.equal(fetchCount, 1);
  assert.equal(b1.grade, 4);
  assert.equal(b2.grade, 4);

  const byField = c.searchNemObservations(b1, { field: 'Saberes y pensamiento científico', source: 'contents', query: '', level: 'logrado' });
  assert.ok(byField.length > 0);
  assert.ok(byField.every(item => c.nemFieldKey(item.field) === 'saberes'));

  const firstProject = grade4.projects[0];
  const byProject = c.searchNemObservations(b1, { field: '', source: 'contents', query: firstProject.title, level: 'en-proceso' });
  assert.ok(byProject.some(item => item.projects.some(t => t.includes(firstProject.title))));
  assert.equal(byProject[0].observation, byProject[0].levels['en-proceso'].o);

  const skills = c.searchNemObservations(b1, { field: 'Lenguajes', source: 'skills', query: '', level: 'necesita-ayuda' });
  assert.ok(skills.length > 0);
  assert.ok(skills.every(item => item.categoryLabel));

  assert.equal(
    c.formatNemInsertion({ observation: 'Narra sucesos.', suggestion: 'Practicar en voz alta.', includeSuggestion: true }),
    'Narra sucesos. Sugerencia: Practicar en voz alta.'
  );
  assert.equal(
    c.formatNemInsertion({ observation: 'Narra sucesos.', suggestion: 'Practicar en voz alta.', includeSuggestion: false }),
    'Narra sucesos.'
  );
});

test('informe general renderiza observaciones estructuradas en tabla formato boleta SEV/SEP y editor las guarda por campo', async () => {
  assert.ok(fs.existsSync(new URL('./nem-observations.js', import.meta.url)), 'nem-observations.js debe existir');
  const student = {
    id: 's1',
    group: 'g1',
    name: 'Ana López',
    guardian: 'María López',
    studentGrade: 4,
    periodObservations: {
      p1: {
        a1: 'Narra <script>alert(1)</script> sucesos.',
        a2: 'Resuelve problemas de suma.',
      },
      p2: 'Observación general heredada.',
    },
  };
  const areas = [
    { id: 'a1', name: 'Lenguajes' },
    { id: 'a2', name: 'Saberes y pensamiento científico' },
  ];
  const periods = [
    { id: 'p1', name: 'Primer periodo' },
    { id: 'p2', name: 'Segundo periodo' },
    { id: 'p3', name: 'Tercer periodo' },
  ];
  let modalCapture = null;
  const state = { active: 'g1', attendance: [], suspendedDays: [], tasks: [], records: [], students: [student] };
  const c = vm.createContext({
    state,
    group: () => ({ id: 'g1', name: '4.º A', year: '2026-2027', grades: [4], groupType: 'single', teacher: 'Mtro. Juan', director: 'Dir. Luz', min: 5, max: 10, pass: 6 }),
    assessment: () => ({ periods, areas }),
    weightedArea: (_st, _p, a) => ({ value: a === 'a1' ? 9.1 : 6.8, complete: true }),
    evaluationScale: () => ({ min: 5, max: 10, pass: 6 }),
    periodAverage: () => 8.0,
    generalAverage: () => 8.0,
    students: () => [student],
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
    area: (label, name, value = '') => `<label>${label}<textarea name="${name}">${value}</textarea></label>`,
    modal: (title, fields, submit, successMessage) => { modalCapture = { title, fields, submit, successMessage }; },
    change: async fn => { fn(state); return true; },
    toast() {},
    $: () => null,
    fetch: async () => ({ ok: false }),
    today: () => '2026-12-17',
    document: { addEventListener() {} },
    window: { addEventListener() {} },
  });
  vm.runInContext(source('attendance.js') + '\n' + source('nem-observations.js') + '\n' + source('student-report.js'), c);

  const html = c.generalStudentReport(student, { includeObservations: true, includeTutorSignature: false });
  assert.match(html, /boleta-observations-table/);
  assert.match(html, /Campo formativo/);
  assert.match(html, /Narra &lt;script&gt;alert\(1\)&lt;\/script&gt; sucesos\./);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /Observación general heredada\./);

  c.editPeriodObservationsModal('s1');
  assert.ok(modalCapture);
  assert.match(modalCapture.fields, /data-obs-period-tab/);
  assert.match(modalCapture.fields, /data-obs-area-tab/);
  assert.match(modalCapture.fields, /nem-bank-panel/);

  await modalCapture.submit({
    'obs-p1__a1': '  Logra redactar textos narrativos.  ',
    'obs-p1__a2': '   ',
    'obs-p2__a1': '',
    'obs-p2__a2': 'Aplica multiplicación básica.',
    'obs-p3__a1': '',
    'obs-p3__a2': '',
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(student.periodObservations)),
    {
      p1: { a1: 'Logra redactar textos narrativos.' },
      p2: { a2: 'Aplica multiplicación básica.' },
    }
  );
});

test('sw.js precarga nem-observations.js y cachea bajo demanda los JSON por grado sin precargar los 6', async () => {
  const handlers = {};
  const stored = new Map();
  const cache = {
    addAll: async urls => { for (const u of urls) stored.set(u, { url: u }); },
    put: async (req, res) => { stored.set(typeof req === 'string' ? req : req.url, res); },
    match: async req => stored.get(typeof req === 'string' ? req : req.url),
  };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const self = { registration: { scope: 'https://ejemplo.test/' }, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (n, h) => { handlers[n] = h; } };
  const fetchMock = async req => ({ ok: true, type: 'basic', url: req.url, clone() { return this; } });
  vm.runInNewContext(source('sw.js'), { self, caches, fetch: fetchMock, URL, Response });

  const installPromises = [];
  handlers.install({ waitUntil(p) { installPromises.push(p); } });
  await Promise.all(installPromises);

  assert.ok(stored.has('https://ejemplo.test/nem-observations.js'));
  assert.ok(!stored.has('https://ejemplo.test/data/nem-observations/grado4.json'));

  const lazyReq = { url: 'https://ejemplo.test/data/nem-observations/grado4.json', method: 'GET', mode: 'cors' };
  const fetchPromises = [];
  let responsePromise = null;
  handlers.fetch({ request: lazyReq, waitUntil(p) { fetchPromises.push(p); }, respondWith(p) { responsePromise = p; } });
  assert.ok(responsePromise, 'sw.js debe interceptar fetch de data/nem-observations/grado4.json');
  await responsePromise;
  await Promise.all(fetchPromises);
  assert.ok(stored.has('https://ejemplo.test/data/nem-observations/grado4.json'));

  let foreignResponded = false;
  handlers.fetch({
    request: { url: 'https://ejemplo.test/api/drive-auth?action=session', method: 'GET', mode: 'cors' },
    waitUntil() {},
    respondWith() { foreignResponded = true; },
  });
  assert.equal(foreignResponded, false);
});
