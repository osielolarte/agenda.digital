import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const start = source.indexOf('function validateBackupIds(');
const end = source.indexOf("$('#import').onchange", start);
assert.ok(start >= 0 && end > start, 'Debe existir el validador de respaldos');
const context = vm.createContext({
  validateAssessment() {},
  validateTaskDetails() {},
});
vm.runInContext(source.slice(start, end), context);
const backup = () => ({
  version: 1,
  groups: [{ id: 'grupo-1', name: 'Grupo', year: '2026-2027', min: 5, max: 10, pass: 6 }],
  students: [{ id: 'alumno-1', group: 'grupo-1', name: 'Alumno' }],
  attendance: [], evaluations: [], tasks: [], records: [], active: 'grupo-1',
});
function restore(candidate) {
  context.backup = candidate;
  return vm.runInContext('validateBackup(backup)', context);
}

test('acepta respaldo legítimo y conserva estudiantes', () => {
  assert.equal(restore(backup()).students.length, 1);
});
test('rechaza identificadores que puedan romper atributos HTML', () => {
  for (const payload of ['"><img src=x onerror=alert(1)>', "x' onmouseover='alert(1)", '<script>']) {
    const candidate = backup();
    candidate.students[0].id = payload;
    assert.throws(() => restore(candidate), /identificador/i);
  }
});
test('rechaza identificador de grupo malicioso y respaldos incompatibles', () => {
  const candidate = backup();
  candidate.groups[0].id = 'x" autofocus onfocus=alert(1)';
  candidate.students[0].group = candidate.groups[0].id;
  candidate.active = candidate.groups[0].id;
  assert.throws(() => restore(candidate), /identificador/i);
  assert.throws(() => restore({ ...backup(), version: 2 }), /compatible/i);
});
