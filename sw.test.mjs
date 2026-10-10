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
  const self = { registration: { scope }, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (name, handler) => { handlers[name] = handler; } };
  const fetch = async request => { if (!online) throw Error('Sin red'); return { ok: true, type: 'basic', url: request.url, clone() { return this; } }; };
  vm.runInNewContext(fs.readFileSync(new URL('./sw.js', import.meta.url), 'utf8'), { self, caches, fetch, URL, Response });
  return { handlers, deleted, stored };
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
