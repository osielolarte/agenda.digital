import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'nem-observations');
const BASE_URL = 'https://observacionesnem.vercel.app';

function decodeJsStringLiteral(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === 'x') {
      out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (next === 'u') {
      if (raw[i + 1] === '{') {
        const end = raw.indexOf('}', i + 2);
        out += String.fromCodePoint(parseInt(raw.slice(i + 2, end), 16));
        i = end;
      } else {
        out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
        i += 4;
      }
    } else {
      out += next;
    }
  }
  return out;
}

function extractJsonParseArrays(jsSource) {
  const blocks = [];
  const token = 'JSON.parse(';
  let pos = 0;
  while (true) {
    const start = jsSource.indexOf(token, pos);
    if (start < 0) break;
    const quoteIdx = start + token.length;
    const quote = jsSource[quoteIdx];
    if (quote !== "'" && quote !== '"') {
      pos = quoteIdx;
      continue;
    }
    let i = quoteIdx + 1;
    let escaped = false;
    for (; i < jsSource.length; i++) {
      const ch = jsSource[i];
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        break;
      }
    }
    const literal = jsSource.slice(quoteIdx + 1, i);
    const decoded = decodeJsStringLiteral(literal);
    blocks.push(JSON.parse(decoded));
    pos = i + 1;
  }
  return blocks;
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw Error(`HTTP ${res.status} al consultar ${url}`);
  return res.text();
}

async function syncAllGrades() {
  const html = await fetchText(`${BASE_URL}/`);
  const entryMatch = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
  if (!entryMatch) throw Error('No se encontró el bundle principal en observacionesnem');
  const indexJs = await fetchText(`${BASE_URL}${entryMatch[1]}`);

  const chunkMatches = [...new Set(indexJs.match(/\.\/grado[1-6]-[A-Za-z0-9_-]+\.js/g) || [])];
  if (chunkMatches.length < 12) {
    throw Error(`Se esperaban al menos 12 archivos por grado; se encontraron ${chunkMatches.length}`);
  }

  const byGrade = new Map();
  for (let g = 1; g <= 6; g++) byGrade.set(g, { contents: null, projects: null, skills: null });

  for (const rel of chunkMatches) {
    const gradeNum = Number(rel.match(/grado([1-6])/)?.[1]);
    const source = await fetchText(`${BASE_URL}/assets/${rel.slice(2)}`);
    const arrays = extractJsonParseArrays(source);
    const bucket = byGrade.get(gradeNum);
    for (const arr of arrays) {
      if (!Array.isArray(arr) || !arr.length) continue;
      if (arr[0].officialName && arr[0].reports) bucket.contents = arr;
      else if (arr[0].scenario && arr[0].links) bucket.projects = arr;
      else if (arr[0].category && arr[0].levels) bucket.skills = arr;
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (let grade = 1; grade <= 6; grade++) {
    const raw = byGrade.get(grade);
    if (!raw.contents || !raw.projects || !raw.skills) {
      throw Error(`Datos incompletos para grado ${grade}: contents=${!!raw.contents}, projects=${!!raw.projects}, skills=${!!raw.skills}`);
    }
    const dataset = {
      grade,
      phase: Math.ceil(grade / 2) + 2,
      contents: raw.contents.map(c => {
        const rep = (c.reports || []).find(r => r.grade === grade) || c.reports?.[0];
        const levels = {};
        for (const lv of rep?.levels || []) {
          if (lv?.level) levels[lv.level] = { o: lv.observation || '', s: lv.suggestion || '' };
        }
        return { id: c.id, field: c.field, name: c.officialName, levels };
      }),
      projects: raw.projects.map(p => ({
        id: p.id,
        title: p.title,
        scenario: p.scenario || '',
        contentIds: (p.links || []).map(l => l.contentId).filter(Boolean),
      })),
      skills: raw.skills.map(sk => {
        const levels = {};
        for (const lv of sk.levels || []) {
          if (lv?.level) levels[lv.level] = { o: lv.observation || '', s: lv.suggestion || '' };
        }
        return {
          id: sk.id,
          field: sk.field,
          category: sk.category || '',
          title: sk.title,
          levels,
        };
      }),
    };
    const filePath = path.join(OUT_DIR, `grado${grade}.json`);
    fs.writeFileSync(filePath, JSON.stringify(dataset));
    const fields = [...new Set(dataset.contents.map(c => c.field))];
    console.log(`grado${grade}.json: ${dataset.contents.length} contenidos, ${dataset.projects.length} proyectos, ${dataset.skills.length} habilidades · campos=${fields.length} (${(fs.statSync(filePath).size / 1024).toFixed(1)} KB)`);
  }
}

await syncAllGrades();
