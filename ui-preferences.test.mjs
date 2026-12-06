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
