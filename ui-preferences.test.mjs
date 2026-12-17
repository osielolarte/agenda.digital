import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appSource = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const cssSource = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

function createPrefsContext({ systemDark = false, storedMode = null, theme = 'blue' } = {}) {
  const storage = new Map();
  if (storedMode !== null) storage.set('agenda-color-mode', storedMode);
  const docEl = { dataset: { theme } };
  const colorSelect = { value: 'auto', addEventListener() {} };
  const metaTheme = { attrs: new Map(), setAttribute(k, v) { this.attrs.set(k, v); }, getAttribute(k) { return this.attrs.get(k); } };
  const noop = { classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const map = new Map([
    ['#color-mode', colorSelect],
    ['meta[name="theme-color"]', metaTheme],
    ['#import', noop], ['#new-group', noop], ['#close', noop], ['#cancel', noop], ['#menu', noop], ['#sidebar', noop], ['#install', noop],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    localStorage: {
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    matchMedia: q => ({ matches: q.includes('prefers-color-scheme: dark') ? systemDark : false, addEventListener() {} }),
    window: { addEventListener() {} },
    document: { documentElement: docEl, addEventListener() {}, querySelector: s => map.get(s) || null },
    structuredClone,
    FormData: class {},
  });
  vm.runInContext(appSource, c);
  return { c, docEl, colorSelect, metaTheme, storage };
}

test('resolveColorScheme y applyColorMode soportan Automático, Claro y Oscuro y persisten en localStorage', () => {
  const { c, docEl, colorSelect, metaTheme, storage } = createPrefsContext({ systemDark: true, storedMode: 'auto' });

  assert.equal(c.resolveColorScheme('dark', false), 'dark');
  assert.equal(c.resolveColorScheme('light', true), 'light');
  assert.equal(c.resolveColorScheme('auto', true), 'dark');
  assert.equal(c.resolveColorScheme('auto', false), 'light');

  assert.equal(c.readColorMode(), 'auto');
  c.applyColorMode('dark');
  assert.equal(storage.get('agenda-color-mode'), 'dark');
  assert.equal(docEl.dataset.colorMode, 'dark');
  assert.equal(colorSelect.value, 'dark');
  assert.equal(metaTheme.getAttribute('content'), '#121C22');

  c.applyColorMode('light');
  assert.equal(storage.get('agenda-color-mode'), 'light');
  assert.equal(docEl.dataset.colorMode, 'light');
  assert.equal(colorSelect.value, 'light');
});

test('styles.css define modo oscuro únicamente dentro de @media screen sin alterar @media print', () => {
  assert.match(cssSource, /\[data-color-mode="dark"\]/);
  const printBlocks = cssSource.match(/@media\s+print\s*\{[^}]*\}/g) || [];
  for (const block of printBlocks) {
    assert.doesNotMatch(block, /data-color-mode="dark"/);
  }
});

test('confirmDialog usa #confirm-dialog y resuelve true/false según la acción', async () => {
  const listeners = new Map();
  const makeDialogNode = id => ({
    id,
    textContent: '',
    onclick: null,
    classList: {
      classes: new Set(),
      toggle(name, force) { if (force) this.classes.add(name); else this.classes.delete(name); },
      contains(name) { return this.classes.has(name); },
    },
    addEventListener(type, fn) { listeners.set(`${id}:${type}`, fn); },
    removeEventListener(type) { listeners.delete(`${id}:${type}`); },
  });
  const confirmDialogEl = {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
    addEventListener(type, fn) { listeners.set(`dialog:${type}`, fn); },
    removeEventListener(type) { listeners.delete(`dialog:${type}`); },
  };
  const titleEl = makeDialogNode('title');
  const msgEl = makeDialogNode('msg');
  const okEl = makeDialogNode('ok');
  const cancelEl = makeDialogNode('cancel');
  const closeEl = makeDialogNode('close');
  const noop = { value: 'auto', addEventListener() {}, classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const map = new Map([
    ['#confirm-dialog', confirmDialogEl],
    ['#confirm-title', titleEl],
    ['#confirm-message', msgEl],
    ['#confirm-ok', okEl],
    ['#confirm-cancel', cancelEl],
    ['#confirm-close', closeEl],
    ['#color-mode', noop],
    ['meta[name="theme-color"]', noop],
    ['#import', noop], ['#new-group', noop], ['#close', noop], ['#cancel', noop], ['#menu', noop], ['#sidebar', noop], ['#install', noop],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    window: { addEventListener() {} },
    document: { documentElement: { dataset: {} }, addEventListener() {}, querySelector: s => map.get(s) || null },
    structuredClone,
    FormData: class {},
  });
  vm.runInContext(appSource, c);

  const pYes = c.confirmDialog('¿Eliminar alumno?', { title: 'Eliminar alumno', confirmLabel: 'Eliminar', danger: true });
  assert.equal(confirmDialogEl.open, true);
  assert.equal(titleEl.textContent, 'Eliminar alumno');
  assert.equal(msgEl.textContent, '¿Eliminar alumno?');
  assert.equal(okEl.textContent, 'Eliminar');
  assert.equal(okEl.classList.contains('danger-primary'), true);
  okEl.onclick();
  assert.equal(await pYes, true);
  assert.equal(confirmDialogEl.open, false);

  const pNo = c.confirmDialog('¿Continuar?');
  assert.equal(confirmDialogEl.open, true);
  assert.equal(okEl.classList.contains('danger-primary'), false);
  cancelEl.onclick();
  assert.equal(await pNo, false);
  assert.equal(confirmDialogEl.open, false);

  const pEsc = c.confirmDialog('¿Cancelar con Escape?');
  listeners.get('dialog:cancel')?.({ preventDefault() {} });
  assert.equal(await pEsc, false);
});

test('ningún módulo usa window.confirm() directo sin pasar por confirmDialog', () => {
  for (const file of ['app.js', 'attendance.js', 'backup-crypto.js', 'dashboard.js', 'descriptive-sheets.js', 'diary.js', 'drive-sync.js', 'evaluations.js', 'incidents.js', 'tasks.js']) {
    const src = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /(?<![.\w])confirm\(/, `${file} no debe llamar confirm() directo`);
    assert.match(src, /\bconfirmDialog\b/, `${file} debe usar confirmDialog`);
  }
});

test('handleGlobalShortcut navega con Alt+1..7, enfoca buscador con / y muestra guía con ? ignorando inputs', () => {
  const navigated = [];
  let searchFocused = 0, modalData = null;
  const dialogEl = { open: false, showModal() { this.open = true; }, close() { this.open = false; }, classList: { remove() {}, add() {} } };
  const confirmEl = { open: false };
  const searchEl = { focus() { searchFocused++; } };
  const noop = { value: 'auto', addEventListener() {}, classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, getAttribute: () => 'false', focus() {} };
  const map = new Map([
    ['#dialog', dialogEl],
    ['#confirm-dialog', confirmEl],
    ['#search', searchEl],
    ['#color-mode', noop],
    ['meta[name="theme-color"]', noop],
    ['#import', noop], ['#new-group', noop], ['#close', noop], ['#cancel', noop], ['#menu', noop], ['#sidebar', noop], ['#install', noop],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'u1' },
    indexedDB: {},
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    window: { addEventListener() {} },
    document: { documentElement: { dataset: {} }, addEventListener() {}, querySelector: s => map.get(s) || null },
    structuredClone,
    FormData: class {},
  });
  vm.runInContext(appSource, c);
  vm.runInContext(`
    navigate = p => globalThis.__nav.push(p);
    modal = (title, fields) => { globalThis.__modal = { title, fields }; };
  `, Object.assign(c, { __nav: navigated }));

  let prevented = 0;
  const preventDefault = () => { prevented++; };

  c.handleGlobalShortcut({ key: '2', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault });
  c.handleGlobalShortcut({ key: '5', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault });
  assert.deepEqual(navigated, ['Alumnos', 'Tareas']);

  c.handleGlobalShortcut({ key: '/', altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault });
  assert.equal(searchFocused, 1);

  c.handleGlobalShortcut({ key: '?', altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault });
  assert.match(c.__modal?.title || '', /Atajos/i);
  assert.match(c.__modal?.fields || '', /Alt\+1/);

  // Ignored inside inputs or open dialogs
  c.handleGlobalShortcut({ key: '1', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'INPUT' }, preventDefault });
  dialogEl.open = true;
  c.handleGlobalShortcut({ key: '3', altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault });
  assert.deepEqual(navigated, ['Alumnos', 'Tareas']);
  assert.equal(prevented, 4);
});
