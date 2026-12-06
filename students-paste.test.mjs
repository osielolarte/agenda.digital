import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');

function createPasteContext() {
  const elements = new Map([
    ['#dialog', { open: false, close() {}, showModal() {}, classList: { remove() {}, add() {} } }],
    ['#form', { elements: {}, onchange: null, onsubmit: null, querySelector: () => ({}), querySelectorAll: () => [] }],
    ['#new-group', {}], ['#close', {}], ['#cancel', {}],
    ['#menu', { setAttribute() {}, getAttribute() { return 'false'; } }],
    ['#sidebar', { classList: { toggle() {} }, inert: false }],
    ['#import', {}], ['#install', {}],
  ]);
  const c = vm.createContext({
    crypto: { randomUUID: () => 'uuid-1' },
    indexedDB: {},
    matchMedia: () => ({ matches: false }),
    window: { addEventListener() {} },
    document: { addEventListener() {}, querySelector: s => elements.get(s) || null },
    structuredClone,
  });
  vm.runInContext(source, c);
  return c;
}

test('parsePastedStudents conserva el pegado simple por renglón y con coma', () => {
  const c = createPasteContext();
  const parsed = c.parsePastedStudents('1. García López Ana Sofía\nPérez Ruiz, Luis Ángel');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].paternal, 'García');
  assert.equal(parsed[0].maternal, 'López');
  assert.equal(parsed[0].given, 'Ana Sofía');
  assert.equal(parsed[0].name, 'García López Ana Sofía');
  assert.equal(parsed[0].curp, '');
  assert.equal(parsed[1].paternal, 'Pérez');
  assert.equal(parsed[1].maternal, 'Ruiz');
  assert.equal(parsed[1].given, 'Luis Ángel');
});

test('parsePastedStudents interpreta filas de Excel con encabezados, fechas DD/MM/AAAA, CURP, sexo, tutor y teléfono', () => {
  const c = createPasteContext();
  const input = [
    'N.º\tApellido paterno\tApellido materno\tNombre\tCURP\tFecha de nacimiento\tSexo\tTutor\tTeléfono',
    '1\tGarcía\tLópez\tAna Sofía\tgalo160315mvzrn001\t15/03/2016\tF\tSofía López\t2281112233',
    '2\tPérez\tRuiz\tLuis Ángel\tPERL161102HVZRN002\t2016-11-02\tH\tJuan Pérez\t228-444-5566',
  ].join('\n');
  const parsed = c.parsePastedStudents(input);
  assert.equal(parsed.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed[0])), {
    paternal: 'García', maternal: 'López', given: 'Ana Sofía', name: 'García López Ana Sofía',
    curp: 'GALO160315MVZRN001', birthDate: '2016-03-15', sex: 'Femenino',
    guardian: 'Sofía López', phone: '2281112233', notes: '',
  });
  assert.equal(parsed[1].birthDate, '2016-11-02');
  assert.equal(parsed[1].sex, 'Masculino');
  assert.equal(parsed[1].guardian, 'Juan Pérez');
  assert.equal(parsed[1].phone, '228-444-5566');
});

test('parsePastedStudents detecta columnas de Excel sin encabezados e ignora número inicial', () => {
  const c = createPasteContext();
  const input = [
    '1\tLópez\tDíaz\tMateo\tLODM160512HVZRN001\t12/05/2016\tM\tMaría Díaz\t2281234567',
    '2\tSoto Vega Camila\tSOVC160820MVZRN002\t20/08/2016\tLaura Vega\t228-555-1234',
  ].join('\n');
  const parsed = c.parsePastedStudents(input);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'López Díaz Mateo');
  assert.equal(parsed[0].curp, 'LODM160512HVZRN001');
  assert.equal(parsed[0].birthDate, '2016-05-12');
  assert.equal(parsed[0].sex, 'Masculino');
  assert.equal(parsed[0].guardian, 'María Díaz');
  assert.equal(parsed[0].phone, '2281234567');

  assert.equal(parsed[1].name, 'Soto Vega Camila');
  assert.equal(parsed[1].curp, 'SOVC160820MVZRN002');
  assert.equal(parsed[1].birthDate, '2016-08-20');
  assert.equal(parsed[1].guardian, 'Laura Vega');
  assert.equal(parsed[1].phone, '228-555-1234');
});

test('normalizeBirthDate rechaza fechas inválidas', () => {
  const c = createPasteContext();
  assert.equal(c.normalizeBirthDate('32/13/2020'), '');
  assert.equal(c.normalizeBirthDate('texto'), '');
  assert.equal(c.normalizeBirthDate('5/3/2016'), '2016-03-05');
});
