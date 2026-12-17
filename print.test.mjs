import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function createStyleObj() {
  const props = new Map();
  return {
    cssText: '',
    height: '',
    setProperty(k, v) { props.set(k, String(v)); },
    getPropertyValue(k) { return props.get(k) || ''; },
    _props: props,
  };
}

function createFakeNode(tagName, { classList = [], scrollHeight = 400, rectHeight = 400, dataset = {} } = {}) {
  const attrs = new Map();
  const children = [];
  const classSet = new Set(classList);
  const style = createStyleObj();
  const node = {
    tagName: tagName.toUpperCase(),
    style,
    dataset: { ...dataset },
    children,
    scrollHeight,
    textContent: '',
    innerHTML: '',
    classList: {
      contains: c => classSet.has(c),
      add: c => classSet.add(c),
      remove: c => classSet.delete(c),
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    appendChild(child) { children.push(child); return child; },
    remove() { node.removed = true; },
    get firstElementChild() { return children[0] || null; },
    getBoundingClientRect() {
      const h = typeof node._measureHeight === 'function' ? node._measureHeight() : rectHeight;
      return { height: h, width: 700 };
    },
    querySelector(sel) {
      for (const ch of children) {
        if (sel.split(',').some(s => ch.classList?.contains(s.trim().replace(/^\./, '')))) return ch;
        const nested = ch.querySelector?.(sel);
        if (nested) return nested;
      }
      return null;
    },
    querySelectorAll(sel) {
      const cls = sel.trim().replace(/^\./, '');
      const out = [];
      for (const ch of children) {
        if (ch.classList?.contains(cls)) out.push(ch);
        if (ch.querySelectorAll) out.push(...ch.querySelectorAll(sel));
      }
      return out;
    },
    cloneNode(deep = false) {
      const cloned = createFakeNode(tagName, { classList: Array.from(classSet), scrollHeight, rectHeight, dataset: node.dataset });
      cloned._measureHeight = node._measureHeight;
      if (deep) {
        for (const ch of children) cloned.appendChild(ch.cloneNode(true));
      }
      return cloned;
    },
  };
  return node;
}

function createPrintContext({ styleSheets = [], theme = 'plum' } = {}) {
  const appendedFrames = [];
  const body = {
    appendChild(node) { appendedFrames.push(node); return node; },
  };
  const CSSRule = { MEDIA_RULE: 4, STYLE_RULE: 1 };
  const document = {
    styleSheets,
    documentElement: { dataset: { theme } },
    body,
    createElement(tag) {
      if (tag === 'iframe') {
        const docHead = createFakeNode('head');
        const docBody = createFakeNode('body');
        const iframeDoc = {
          documentElement: { dataset: {} },
          head: docHead,
          body: docBody,
          fonts: { ready: Promise.resolve() },
          open() {},
          write() {},
          close() {},
          createElement(innerTag) { return createFakeNode(innerTag); },
        };
        const frame = createFakeNode('iframe');
        frame.contentDocument = iframeDoc;
        return frame;
      }
      return createFakeNode(tag);
    },
  };
  const c = vm.createContext({ CSSRule, document });
  vm.runInContext(source('print.js'), c);
  return { c, appendedFrames };
}

test('collectPrintCssRules recopila reglas, aplana @media print e ignora hojas inaccesibles', () => {
  const { c } = createPrintContext();
  const sheets = [
    {
      cssRules: [
        { type: 1, cssText: 'body { color: #111; }' },
        {
          type: 4,
          conditionText: 'print',
          cssRules: [{ cssText: '.box { display: block; }' }],
        },
      ],
    },
    {
      get cssRules() { throw new DOMException('Blocked'); },
    },
    {
      cssRules: [{ type: 1, cssText: '.ok { margin: 0; }' }],
    },
  ];
  const css = c.collectPrintCssRules(sheets);
  assert.match(css, /body \{ color: #111; \}/);
  assert.match(css, /\.box \{ display: block; \}/);
  assert.match(css, /\.ok \{ margin: 0; \}/);
});

test('withPrintFrame inyecta tema y CSS, espera fuentes y siempre elimina el iframe', async () => {
  const { c, appendedFrames } = createPrintContext({
    theme: 'plum',
    styleSheets: [{ cssRules: [{ type: 1, cssText: '.a { color: red; }' }] }],
  });

  const value = await c.withPrintFrame({ widthMm: 196, heightMm: 259, extraCss: '.extra{width:10px}' }, async doc => {
    assert.equal(doc.documentElement.dataset.theme, 'plum');
    const styleNode = doc.head.children[0];
    assert.match(styleNode.textContent, /\.a \{ color: red; \}/);
    assert.match(styleNode.textContent, /\.extra\{width:10px\}/);
    return 42;
  });
  assert.equal(value, 42);
  assert.equal(appendedFrames.length, 1);
  assert.equal(appendedFrames[0].getAttribute('aria-hidden'), 'true');
  assert.equal(appendedFrames[0].removed, true);

  await assert.rejects(
    c.withPrintFrame({ widthMm: 259, heightMm: 195 }, async () => { throw Error('fallo de prueba'); }),
    /fallo de prueba/
  );
  assert.equal(appendedFrames.length, 2);
  assert.equal(appendedFrames[1].removed, true);
});

test('fitStudentReportPage usa --student-report-scale y evita style.zoom', async () => {
  const { c } = createPrintContext();
  const print = createFakeNode('section');
  const page = createFakeNode('div', { classList: ['activity-page-content'], scrollHeight: 1600, rectHeight: 1600 });
  print.appendChild(page);

  await c.fitStudentReportPage(print, page);
  const scale = Number(page.style.getPropertyValue('--student-report-scale'));
  assert.ok(scale > 0 && scale < 1, `expected scale in (0,1), got ${scale}`);
  assert.equal(page.style.zoom, undefined);
  assert.equal(page.style.width, undefined);
});

test('fitAttendanceToPage y fitGeneralReportPages están centralizados y aplican escalado', async () => {
  const { c } = createPrintContext();

  const attPrint = createFakeNode('section');
  const table = createFakeNode('table', { classList: ['attendance-matrix'], scrollHeight: 900, rectHeight: 900 });
  attPrint.appendChild(table);
  attPrint._measureHeight = () => 1100;
  await c.fitAttendanceToPage(attPrint);
  assert.ok(Number(attPrint.style.getPropertyValue('--attendance-page-scale')) > 0);
  assert.match(attPrint.style.getPropertyValue('--attendance-page-width'), /mm$/);

  const reportPrint = createFakeNode('section', { classList: ['general-report-print', 'incident-report-print'] });
  const reportBox = createFakeNode('div', { classList: ['general-student-report'], scrollHeight: 1500, rectHeight: 1500 });
  reportBox._measureHeight = () => 1500 * Number(reportPrint.style.getPropertyValue('--general-report-scale') || '1');
  reportPrint.appendChild(reportBox);
  await c.fitGeneralReportToPage(reportPrint);
  const rScale = Number(reportPrint.style.getPropertyValue('--general-report-scale'));
  assert.ok(rScale > 0 && rScale < 1, `expected general scale in (0,1), got ${rScale}`);
  assert.match(reportPrint.style.getPropertyValue('--incident-font-size'), /px$/);
});

test('ningún módulo secundario duplica la creación de iframe para impresión', () => {
  for (const file of ['attendance.js', 'student-report.js', 'tasks.js', 'birthdays.js', 'diary.js', 'descriptive-sheets.js']) {
    const src = source(file);
    assert.doesNotMatch(src, /createElement\(['"]iframe['"]\)/, `${file} no debe crear iframes duplicados`);
  }
  assert.match(source('tasks.js'), /\bwithPrintFrame\(/);
});

test('printLetterPage centraliza impresión Carta y birthdays.js la utiliza sin duplicar montaje', async () => {
  const appendedFrames = [];
  const addedClasses = [];
  const printNodes = [];
  let printed = 0;
  const body = {
    classList: { add: c => addedClasses.push(c), remove() {} },
    appendChild(node) {
      if (node.tagName === 'IFRAME') appendedFrames.push(node);
      else printNodes.push(node);
      return node;
    },
  };
  const CSSRule = { MEDIA_RULE: 4, STYLE_RULE: 1 };
  const document = {
    styleSheets: [],
    documentElement: { dataset: { theme: 'blue' } },
    body,
    addEventListener() {},
    querySelector(sel) {
      return sel === '#attendance-print' ? printNodes.at(-1) || null : null;
    },
    createElement(tag) {
      if (tag === 'iframe') {
        const docHead = createFakeNode('head');
        const docBody = createFakeNode('body');
        const iframeDoc = {
          documentElement: { dataset: {} },
          head: docHead,
          body: docBody,
          fonts: { ready: Promise.resolve() },
          open() {},
          write() {},
          close() {},
          createElement(innerTag) { return createFakeNode(innerTag); },
        };
        const frame = createFakeNode('iframe');
        frame.contentDocument = iframeDoc;
        return frame;
      }
      const n = createFakeNode(tag, { scrollHeight: 1500, rectHeight: 1500 });
      n.setInner = v => { n.innerHTML = v; };
      Object.defineProperty(n, 'innerHTML', {
        get() { return this._html || ''; },
        set(v) {
          this._html = v;
          if (!this.children.some(ch => ch.classList?.contains('activity-page-content'))) {
            this.appendChild(createFakeNode('div', { classList: ['activity-page-content'], scrollHeight: 1500, rectHeight: 1500 }));
          }
        },
      });
      return n;
    },
  };
  const c = vm.createContext({
    CSSRule,
    document,
    $: sel => document.querySelector(sel),
    saveQueue: Promise.resolve(),
    window: { print() { printed++; } },
    group: () => ({ id: 'g1', name: 'Multigrado 3.º, 4.º', year: '2026-2027', teacher: 'Mtra. Luz', groupType: 'multi', grades: [3, 4] }),
    students: () => [
      { id: 's1', name: 'Ana 3ro', birthDate: '2017-05-10', studentGrade: 3 },
      { id: 's2', name: 'Luis 4to', birthDate: '2016-09-12', studentGrade: 4 },
    ],
    activeGradeFilter: () => '3',
    filterStudentsByGrade: list => list.filter(s => String(s.studentGrade) === '3'),
    multiGradeFilterBar: () => '<div class="grade-filter-bar">3.º</div>',
    pageHeading: (t, s, a = '') => `<h1>${t}</h1><p>${s}</p>${a}`,
    esc: v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
  });
  vm.runInContext(source('print.js') + '\n' + source('birthdays.js'), c);

  const viewHtml = c.birthdaysView();
  assert.match(viewHtml, /grade-filter-bar/);
  assert.ok(viewHtml.includes('Ana 3ro'));
  assert.ok(!viewHtml.includes('Luis 4to'));

  await c.printBirthdays();
  assert.equal(printed, 1);
  assert.equal(printNodes.length, 1);
  assert.equal(printNodes[0].id, 'attendance-print');
  assert.match(printNodes[0].className, /birthday-print/);
  assert.match(printNodes[0].innerHTML, /@page\{size:letter portrait;margin:10mm\}/);
  assert.equal(printNodes[0].dataset.printReady, 'true');
  assert.ok(addedClasses.includes('attendance-printing'));

  const bSrc = source('birthdays.js');
  assert.match(bSrc, /\bprintLetterPage\(/);
  assert.doesNotMatch(bSrc, /window\.print\(/);
  assert.doesNotMatch(bSrc, /#attendance-print/);
});
