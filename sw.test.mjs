import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function worker({ online = true } = {}) {
  const handlers = {};
  const deleted = [];
  const stored = new Map();
  const cache = {
    addAll: async urls => { for (const url of urls) stored.set(url, { ok: true, type: 'basic', url }); },
    put: async (key, response) => { stored.set(typeof key === 'string' ? key : key.url, response); },
    match: async key => stored.get(typeof key === 'string' ? key : key.url),
  };
  const caches = {
    open: async () => cache,
    keys: async () => ['agenda-digital-v14', 'agenda-digital-v15', 'otra-app-v1'],
    delete: async key => { deleted.push(key); return true; },
  };
  const scope = 'https://ejemplo.test/';
  let skipWaitingCalls = 0;
  const self = { registration: { scope }, clients: { claim: async () => {} }, skipWaiting: async () => { skipWaitingCalls++; }, addEventListener: (name, handler) => { handlers[name] = handler; } };
  const fetch = async request => { if (!online) throw Error('Sin red'); return { ok: true, type: 'basic', url: request.url, clone() { return this; } }; };
  vm.runInNewContext(fs.readFileSync(new URL('./sw.js', import.meta.url), 'utf8'), { self, caches, fetch, URL, Response });
  return { handlers, deleted, stored, getSkipWaitingCalls: () => skipWaitingCalls };
}
function event(request) {
  const promises = [];
  return { request, waitUntil(p) { promises.push(p); }, respondWith(p) { this.response = p; }, async done() { await Promise.all(promises); } };
}

test('la activación respeta cachés de otras aplicaciones', async () => {
  const w = worker();
  const e = event(); w.handlers.activate(e); await e.done();
  assert.deepEqual(w.deleted, ['agenda-digital-v14', 'agenda-digital-v15']);
});
test('la instalación precarga recursos y la navegación funciona offline', async () => {
  const w = worker({ online: false });
  const install = event(); w.handlers.install(install); await install.done();
  const navigation = event({ url: 'https://ejemplo.test/', method: 'GET', mode: 'navigate' });
  w.handlers.fetch(navigation);
  assert.ok((await navigation.response).url.endsWith('/index.html'));
});
test('el worker no intercepta rutas ajenas ni consultas', () => {
  const w = worker();
  for (const url of ['https://ejemplo.test/api/alumnos', 'https://ejemplo.test/app.js?otro=1', 'https://otro.test/app.js']) {
    const e = event({ url, method: 'GET', mode: 'navigate' });
    w.handlers.fetch(e);
    assert.equal(e.response, undefined);
  }
});

test('la instalación espera confirmación y solo ejecuta skipWaiting al recibir SKIP_WAITING', async () => {
  const w = worker();
  const install = event(); w.handlers.install(install); await install.done();
  assert.equal(w.getSkipWaitingCalls(), 0);
  w.handlers.message?.({ data: { type: 'OTHER' } });
  assert.equal(w.getSkipWaitingCalls(), 0);
  w.handlers.message?.({ data: { type: 'SKIP_WAITING' } });
  assert.equal(w.getSkipWaitingCalls(), 1);
});

test('watchServiceWorkerRegistration avisa de actualización, guarda pendientes y solo recarga la pestaña que actualizó', async () => {
  const appSource = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  let flushed = 0, reloads = 0;
  const posted = [], swListeners = {};
  const banner = { id: 'update-banner', className: '', hidden: true, innerHTML: '', remove() { this.hidden = true; } };
  const workspace = { insertBefore(node) { elements.set('#update-banner', node); } };
  const header = { nextSibling: null };
  const elements = new Map([
    ['#dialog', { open: false, close() {}, showModal() {}, classList: { remove() {}, add() {} } }],
    ['#form', { elements: {}, onchange: null, onsubmit: null, querySelector: () => ({}), querySelectorAll: () => [] }],
    ['#new-group', {}], ['#close', {}], ['#cancel', {}],
    ['#menu', { setAttribute() {}, getAttribute() { return 'false'; } }],
    ['#sidebar', { classList: { toggle() {} }, inert: false }],
    ['#import', {}], ['#install', {}],
    ['.workspace', workspace], ['header', header],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'uuid-1' },
    indexedDB: {},
    matchMedia: () => ({ matches: false }),
    window: { addEventListener() {} },
    document: {
      addEventListener() {},
      querySelector: s => elements.get(s) || null,
      createElement: () => banner,
    },
    location: { reload() { reloads++; } },
    flushTaskInputs: () => { flushed++; },
    saveQueue: Promise.resolve(),
    structuredClone,
  });
  vm.runInContext(appSource, c);
  const waitingWorker = { state: 'installed', postMessage(msg) { posted.push(msg); }, addEventListener() {} };
  const registration = { waiting: waitingWorker, addEventListener() {} };
  const swContainer = { controller: {}, addEventListener(name, fn) { swListeners[name] = fn; } };

  c.watchServiceWorkerRegistration(registration, swContainer);
  assert.ok(elements.get('#update-banner'));
  assert.equal(banner.hidden, false);
  assert.match(banner.innerHTML, /Actualizar ahora/);

  swListeners.controllerchange();
  assert.equal(reloads, 0);

  await c.applyServiceWorkerUpdate();
  assert.equal(flushed, 1);
  assert.deepEqual(Array.from(posted, m => m.type), ['SKIP_WAITING']);
  swListeners.controllerchange();
  assert.equal(reloads, 1);
});

test('sw precarga sep-calendar.js y vercel.json incluye HSTS sin preload', async () => {
  const w = worker({ online: false });
  const install = event(); w.handlers.install(install); await install.done();
  assert.ok(w.stored.has('https://ejemplo.test/sep-calendar.js'), 'sep-calendar.js debe estar en ASSETS de sw.js');

  const vercel = JSON.parse(fs.readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));
  const globalRule = vercel.headers.find(rule => rule.source === '/(.*)');
  assert.ok(globalRule);
  const hsts = globalRule.headers.find(h => h.key.toLowerCase() === 'strict-transport-security');
  assert.ok(hsts, 'vercel.json debe declarar Strict-Transport-Security');
  assert.equal(hsts.value, 'max-age=63072000; includeSubDomains');
  assert.doesNotMatch(hsts.value, /preload/i);
});

test('manifest incluye íconos maskable, accesos directos y sw precarga los recursos móviles', async () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
  const maskables = manifest.icons.filter(icon => String(icon.purpose || '').includes('maskable'));
  assert.equal(maskables.length, 2);
  for (const icon of maskables) {
    const filePath = new URL('./' + icon.src.replace(/^\//, ''), import.meta.url);
    assert.ok(fs.existsSync(filePath), `${icon.src} debe existir`);
    const header = fs.readFileSync(filePath).subarray(0, 8);
    assert.deepEqual(Array.from(header), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 2);
  assert.ok(manifest.shortcuts.some(s => s.url === '/?section=Asistencia'));
  assert.ok(manifest.shortcuts.some(s => s.url === '/?section=Tareas'));

  const w = worker({ online: false });
  const install = event(); w.handlers.install(install); await install.done();
  assert.ok(w.stored.has('https://ejemplo.test/icon-maskable-192.png'));
  assert.ok(w.stored.has('https://ejemplo.test/icon-maskable-512.png'));

  const navShortcut = event({ url: 'https://ejemplo.test/?section=Asistencia', method: 'GET', mode: 'navigate' });
  w.handlers.fetch(navShortcut);
  assert.ok((await navShortcut.response).url.endsWith('/index.html'));
});

test('initialSectionFromSearch valida accesos directos ?section= de forma segura', () => {
  const appSource = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const noop = { value: 'auto', addEventListener() {}, classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const c = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    window: { addEventListener() {} },
    document: { documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => noop },
    structuredClone,
    FormData: class {},
    URLSearchParams,
  });
  vm.runInContext(appSource, c);
  assert.equal(c.initialSectionFromSearch('?section=Asistencia'), 'Asistencia');
  assert.equal(c.initialSectionFromSearch('?section=Tareas'), 'Tareas');
  assert.equal(c.initialSectionFromSearch('?section=<script>'), 'Inicio');
  assert.equal(c.initialSectionFromSearch(''), 'Inicio');
});
