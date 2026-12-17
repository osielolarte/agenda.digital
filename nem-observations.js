'use strict';

const nemBankCache = new Map();
const nemSkillCategoryLabels = {
  matematicas: 'Matemáticas',
  gramatica: 'Gramática',
  lexico: 'Léxico',
  ortografia: 'Ortografía',
};

function nemNormalizeText(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function nemFieldKey(name) {
  const norm = nemNormalizeText(name);
  if (norm.includes('lenguajes')) return 'lenguajes';
  if (norm.includes('saberes')) return 'saberes';
  if (norm.includes('etica')) return 'etica';
  if (norm.includes('humano')) return 'humano';
  return norm;
}

function nemResolveStudentGrade(student, g) {
  const raw = g?.groupType === 'multi'
    ? (student?.studentGrade ?? g?.grades?.[0] ?? 1)
    : (g?.grades?.[0] ?? student?.studentGrade ?? 1);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return 1;
  return n > 6 ? 6 : n;
}

function nemSuggestedLevel(score, scale = { min: 5, max: 10, pass: 6 }) {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return 'logrado';
  const val = Number(score);
  const pass = Number(scale?.pass ?? 6);
  const max = Number(scale?.max ?? 10);
  if (val < pass) return 'necesita-ayuda';
  const highThreshold = pass + (max - pass) * 0.6;
  return val >= highThreshold ? 'logrado' : 'en-proceso';
}

async function loadNemObservationBank(grade, fetcher = fetch) {
  const n = Number(grade);
  if (!Number.isInteger(n) || n < 1 || n > 6) throw Error('Grado NEM inválido');
  if (nemBankCache.has(n)) return nemBankCache.get(n);
  const pending = (async () => {
    const res = await fetcher(`data/nem-observations/grado${n}.json`);
    if (!res || !res.ok) throw Error('No se pudo cargar el banco de observaciones NEM');
    return res.json();
  })().catch(err => {
    nemBankCache.delete(n);
    throw err;
  });
  nemBankCache.set(n, pending);
  return pending;
}

function searchNemObservations(bank, { field = '', source = 'contents', query = '', level = 'logrado' } = {}) {
  if (!bank || typeof bank !== 'object') return [];
  const targetField = field ? nemFieldKey(field) : '';
  const q = nemNormalizeText(query);
  const lv = ['logrado', 'en-proceso', 'necesita-ayuda'].includes(level) ? level : 'logrado';

  if (source === 'skills') {
    return (bank.skills || [])
      .filter(sk => !targetField || nemFieldKey(sk.field) === targetField)
      .map(sk => {
        const categoryLabel = nemSkillCategoryLabels[sk.category] || sk.category || 'Habilidad';
        const levelObj = sk.levels?.[lv] || {};
        return {
          id: sk.id,
          kind: 'skill',
          field: sk.field,
          title: sk.title,
          category: sk.category,
          categoryLabel,
          projects: [],
          levels: sk.levels || {},
          observation: levelObj.o || '',
          suggestion: levelObj.s || '',
        };
      })
      .filter(item => {
        if (!q) return true;
        return nemNormalizeText(`${item.title} ${item.field} ${item.categoryLabel} ${item.observation} ${item.suggestion}`).includes(q);
      });
  }

  const projectsByContent = new Map();
  for (const p of bank.projects || []) {
    const label = p.scenario ? `${p.title} (${p.scenario})` : p.title;
    for (const cid of p.contentIds || []) {
      if (!projectsByContent.has(cid)) projectsByContent.set(cid, []);
      projectsByContent.get(cid).push(label);
    }
  }

  return (bank.contents || [])
    .filter(c => !targetField || nemFieldKey(c.field) === targetField)
    .map(c => {
      const projTitles = projectsByContent.get(c.id) || [];
      const levelObj = c.levels?.[lv] || {};
      return {
        id: c.id,
        kind: 'content',
        field: c.field,
        title: c.name,
        projects: projTitles,
        levels: c.levels || {},
        observation: levelObj.o || '',
        suggestion: levelObj.s || '',
      };
    })
    .filter(item => {
      if (!q) return true;
      return nemNormalizeText(`${item.title} ${item.field} ${item.projects.join(' ')} ${item.observation} ${item.suggestion}`).includes(q);
    });
}

function formatNemInsertion({ observation = '', suggestion = '', includeSuggestion = true } = {}) {
  const obs = String(observation || '').trim();
  const sug = includeSuggestion ? String(suggestion || '').trim() : '';
  if (obs && sug) return `${obs} Sugerencia: ${sug}`;
  return obs || (sug ? `Sugerencia: ${sug}` : '');
}
