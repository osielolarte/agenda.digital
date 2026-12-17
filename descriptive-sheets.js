'use strict';

let sheetStudentId = '';
let sheetPeriodId = 'all';
let sheetSearch = '';
let sheetStyle = 'institutional';
let sheetIncludeDirector = false;
let sheetEditing = false;
let sheetGroup = '';

function groupDescriptiveSheets(gId = state.active) {
  return (state.records || []).filter(r => r.group === gId && r.type === 'FichaDescriptiva');
}

function studentDescriptiveSheet(studentId, gId = state.active) {
  return groupDescriptiveSheets(gId).find(r => r.student === studentId) || null;
}

function studentFirstName(student) {
  const given = String(student?.given || '').trim();
  if (given) return given;
  const full = String(student?.name || '').trim();
  if (!full) return 'El estudiante';
  return full.split(/\s+/)[0];
}

function splitObservationParts(text) {
  const clean = String(text || '').trim();
  if (!clean) return { obs: '', sug: '' };
  const idx = clean.search(/Sugerencia:\s*/i);
  if (idx < 0) return { obs: clean, sug: '' };
  const obs = clean.slice(0, idx).trim();
  const sug = clean.slice(idx).replace(/^Sugerencia:\s*/i, '').trim();
  return { obs, sug };
}

function parsePercentMetric(label) {
  const m = String(label || '').match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function collectStudentMetricsForSheet(student, periodId = 'all') {
  const config = typeof assessment === 'function' ? assessment() : { periods: [], areas: [] };
  const periods = config.periods || [];
  const areas = config.areas || [];
  const g = typeof group === 'function' ? group() : null;
  const scale = typeof evaluationScale === 'function'
    ? evaluationScale(periodId === 'all' ? periods[0]?.id : periodId, areas[0]?.id)
    : { min: g?.min ?? 5, max: g?.max ?? 10, pass: g?.pass ?? 6 };
  const targetPeriod = periodId === 'all' ? null : periods.find(p => p.id === periodId) || null;
  const relevantPeriods = targetPeriod ? [targetPeriod] : periods;

  const areaStats = areas.map(area => {
    const scores = relevantPeriods
      .map(p => (typeof weightedArea === 'function' ? weightedArea(student.id, p.id, area.id)?.value : null))
      .filter(v => v !== null && v !== undefined && Number.isFinite(Number(v)))
      .map(Number);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const level = typeof nemSuggestedLevel === 'function' ? nemSuggestedLevel(avg, scale) : 'logrado';
    const observations = [];
    const suggestions = [];
    for (const p of relevantPeriods) {
      const entry = student.periodObservations?.[p.id];
      const raw = entry && typeof entry === 'object' && !Array.isArray(entry) ? String(entry[area.id] || '').trim() : '';
      if (!raw) continue;
      const { obs, sug } = splitObservationParts(raw);
      if (obs) observations.push(obs);
      if (sug) suggestions.push(sug);
    }
    return { area, avg, level, observations, suggestions };
  });

  const att = typeof reportAttendance === 'function' ? reportAttendance(student.id, targetPeriod) : [0, 0, 0, 0, 0, 0, '—'];
  const hw = typeof reportTaskCounts === 'function' ? reportTaskCounts(student.id, targetPeriod, true) : [0, 0, 0, 0, 0, '—'];
  const generalAvg = targetPeriod
    ? (typeof periodAverage === 'function' ? periodAverage(student.id, targetPeriod.id) : null)
    : (typeof generalAverage === 'function' ? generalAverage(student.id) : null);

  return {
    scale,
    areaStats,
    generalAvg,
    attendanceDays: att[0] || 0,
    attendancePct: parsePercentMetric(att[6]),
    attendanceLabel: att[6] || '—',
    homeworkTotal: hw[0] || 0,
    homeworkPct: parsePercentMetric(hw[5]),
    homeworkLabel: hw[5] || '—',
  };
}

function defaultFieldFollowupText(areaName, level, firstName) {
  const key = typeof nemFieldKey === 'function' ? nemFieldKey(areaName) : String(areaName || '').toLowerCase();
  if (key === 'lenguajes') {
    if (level === 'necesita-ayuda') return `Fortalecer con ${firstName} la lectura guiada diaria, comprensión literal y revisión de ortografía básica en producciones breves.`;
    if (level === 'en-proceso') return `Consolidar la comprensión de ideas principales, fluidez lectora y coherencia al redactar textos propios.`;
    return `Ampliar la argumentación oral y escrita mediante lecturas diversas y revisión autónoma de redacción y puntuación.`;
  }
  if (key === 'saberes') {
    if (level === 'necesita-ayuda') return `Reforzar la identificación de datos en problemas cotidianos, el valor posicional y el dominio de operaciones básicas con apoyo concreto.`;
    if (level === 'en-proceso') return `Practicar la resolución de problemas explicando paso a paso el procedimiento elegido para sumar, restar o multiplicar.`;
    return `Plantear retos matemáticos y experimentales que inviten a comparar distintas estrategias y justificar resultados.`;
  }
  if (key === 'etica') {
    if (level === 'necesita-ayuda') return `Acompañar a ${firstName} en la construcción de acuerdos de convivencia y el reconocimiento de sus derechos y responsabilidades.`;
    if (level === 'en-proceso') return `Promover su participación reflexiva en acuerdos del aula y el análisis de situaciones de su comunidad.`;
    return `Fomentar iniciativas de cuidado del entorno, diálogo respetuoso y participación activa en la vida escolar.`;
  }
  if (key === 'humano') {
    if (level === 'necesita-ayuda') return `Favorecer la autorregulación emocional, la escucha activa y el trabajo colaborativo con roles claros en equipo.`;
    if (level === 'en-proceso') return `Impulsar el intercambio respetuoso de ideas para proponer soluciones conjuntas y cuidar hábitos saludables.`;
    return `Seguir fortaleciendo el liderazgo solidario, la empatía y la organización de metas personales y grupales.`;
  }
  return `Dar seguimiento continuo al desarrollo de los aprendizajes de ${areaName} mediante actividades prácticas y retroalimentación oportuna.`;
}

function generateDescriptiveSheetData(student, { periodId = sheetPeriodId, nemBank = null } = {}) {
  const firstName = studentFirstName(student);
  const metrics = collectStudentMetricsForSheet(student, periodId);
  const strongAreas = metrics.areaStats.filter(s => s.avg !== null && s.level === 'logrado');
  const supportAreas = metrics.areaStats.filter(s => s.avg !== null && (s.level === 'en-proceso' || s.level === 'necesita-ayuda'));

  const strengthParts = [];
  if (strongAreas.length) {
    const names = strongAreas.map(s => `${s.area.name} (${s.avg.toFixed(1)})`).join(', ');
    strengthParts.push(`${firstName} muestra un desempeño destacado en ${names}.`);
  } else {
    strengthParts.push(`${firstName} mantiene disposición para participar en las actividades escolares cotidianas con acompañamiento.`);
  }
  const strongObs = metrics.areaStats.filter(s => (s.avg === null || s.level === 'logrado') && s.observations.length).map(s => s.observations[0]);
  if (strongObs.length) strengthParts.push(strongObs.slice(0, 2).join(' '));
  if (metrics.attendancePct !== null && metrics.attendancePct >= 90) {
    strengthParts.push(`Presenta asistencia regular (${metrics.attendanceLabel}), lo que favorece su continuidad en clase.`);
  }
  if (metrics.homeworkPct !== null && metrics.homeworkPct >= 80) {
    strengthParts.push(`Cumple de forma constante con las tareas asignadas (${metrics.homeworkLabel}).`);
  }

  const oppParts = [];
  if (supportAreas.length) {
    const names = supportAreas.map(s => `${s.area.name} (${s.avg.toFixed(1)})`).join(', ');
    oppParts.push(`${firstName} requiere consolidar aprendizajes clave en ${names}.`);
  }
  const supportObs = metrics.areaStats.filter(s => s.avg !== null && s.level !== 'logrado' && s.observations.length).map(s => s.observations[0]);
  if (supportObs.length) oppParts.push(supportObs.slice(0, 2).join(' '));
  const collectedSuggestions = metrics.areaStats.flatMap(s => s.suggestions);
  if (collectedSuggestions.length) {
    oppParts.push(collectedSuggestions.slice(0, 3).join(' '));
  } else if (!supportAreas.length && !supportObs.length) {
    oppParts.push(`Conviene proponer retos de mayor profundidad para sostener el hábito lector, la redacción cuidada y la argumentación matemática.`);
  }
  if (metrics.attendancePct !== null && metrics.attendancePct < 85 && metrics.attendanceDays >= 3) {
    oppParts.push(`Es importante mejorar la puntualidad y asistencia regular (${metrics.attendanceLabel}) para evitar rezagos.`);
  }
  if (metrics.homeworkPct !== null && metrics.homeworkPct < 70 && metrics.homeworkTotal >= 3) {
    oppParts.push(`Requiere apoyo para organizar y entregar oportunamente las tareas escolares (${metrics.homeworkLabel}).`);
  }

  const fieldFollowup = {};
  const variantOffset = Math.max(0, Number(student?.listNumber || 1) - 1);
  for (const stat of metrics.areaStats) {
    if (stat.suggestions.length) {
      fieldFollowup[stat.area.id] = stat.suggestions.join(' ').slice(0, 600);
    } else if (stat.observations.length && stat.level !== 'logrado') {
      fieldFollowup[stat.area.id] = stat.observations.join(' ').slice(0, 600);
    } else if (nemBank && typeof searchNemObservations === 'function') {
      const items = searchNemObservations(nemBank, { field: stat.area.name, source: 'contents', level: stat.level })
        .filter(item => item.suggestion || item.observation);
      if (items.length) {
        const picked = items[variantOffset % items.length];
        fieldFollowup[stat.area.id] = String(picked.suggestion || picked.observation).slice(0, 600);
      } else {
        fieldFollowup[stat.area.id] = defaultFieldFollowupText(stat.area.name, stat.level, firstName).slice(0, 600);
      }
    } else {
      fieldFollowup[stat.area.id] = defaultFieldFollowupText(stat.area.name, stat.level, firstName).slice(0, 600);
    }
  }

  const classroomParts = [];
  if (supportAreas.some(s => (typeof nemFieldKey === 'function' ? nemFieldKey(s.area.name) : '') === 'saberes')) {
    classroomParts.push(`Proponer problemas contextualizados que admitan distintas estrategias y pedir a ${firstName} que explique cómo comprobó su resultado.`);
  }
  if (supportAreas.some(s => (typeof nemFieldKey === 'function' ? nemFieldKey(s.area.name) : '') === 'lenguajes')) {
    classroomParts.push(`Incluir momentos breves de lectura en voz alta y modelar la revisión ortográfica y de puntuación en sus producciones.`);
  }
  if (!classroomParts.length) {
    classroomParts.push(`Brindar consignas desafiantes en trabajo por proyectos y promover que ${firstName} comparta sus estrategias con sus compañeros.`);
  }
  classroomParts.push(`Mantener retroalimentación formativa breve y acompañamiento cercano durante el trabajo en equipo.`);

  const homeParts = [
    `Dedicar 15 a 20 minutos diarios a leer en familia un texto de interés para ${firstName} y comentar sus ideas principales.`,
  ];
  if (supportAreas.some(s => (typeof nemFieldKey === 'function' ? nemFieldKey(s.area.name) : '') === 'saberes')) {
    homeParts.push(`Practicar cálculo mental y problemas cotidianos (compras, medidas, reparto) reforzando la verificación de resultados.`);
  }
  if (metrics.homeworkPct !== null && metrics.homeworkPct < 80) {
    homeParts.push(`Establecer un horario fijo de estudio y revisar diariamente la agenda escolar para asegurar la entrega puntual de tareas.`);
  } else {
    homeParts.push(`Mantener comunicación constante con el docente sobre los avances y necesidades de aprendizaje en cada periodo.`);
  }

  return {
    strengths: strengthParts.join(' ').trim().slice(0, 1500),
    areasOpportunity: oppParts.join(' ').trim().slice(0, 1500),
    fieldFollowup,
    recClassroom: classroomParts.join(' ').trim().slice(0, 1000),
    recHome: homeParts.join(' ').trim().slice(0, 1000),
  };
}

function buildNormalizedFieldFollowup(rawMap = {}) {
  const config = typeof assessment === 'function' ? assessment() : { areas: [] };
  const clean = {};
  for (const a of config.areas || []) {
    const val = String(rawMap[a.id] || '').trim().slice(0, 600);
    if (val) clean[a.id] = val;
  }
  return clean;
}

async function saveDescriptiveSheet(studentId, data, { edited = false } = {}) {
  const payload = {
    student: studentId,
    date: typeof today === 'function' ? today() : '',
    title: 'Ficha descriptiva',
    body: '',
    strengths: String(data?.strengths || '').trim().slice(0, 1500),
    areasOpportunity: String(data?.areasOpportunity || '').trim().slice(0, 1500),
    fieldFollowup: buildNormalizedFieldFollowup(data?.fieldFollowup || {}),
    recClassroom: String(data?.recClassroom || '').trim().slice(0, 1000),
    recHome: String(data?.recHome || '').trim().slice(0, 1000),
    edited: Boolean(edited),
  };
  return change(s => {
    const existing = s.records.find(r => r.group === s.active && r.type === 'FichaDescriptiva' && r.student === studentId);
    if (existing) Object.assign(existing, payload);
    else s.records.push({ id: uid(), group: s.active, type: 'FichaDescriptiva', ...payload });
  });
}

async function loadBankSafe(grade) {
  if (typeof loadNemObservationBank !== 'function') return null;
  try {
    return await loadNemObservationBank(grade);
  } catch {
    return null;
  }
}

async function autoFillStudentDescriptiveSheet(studentId, { periodId = sheetPeriodId } = {}) {
  const student = students(true).find(s => s.id === studentId);
  if (!student) return false;
  const g = typeof group === 'function' ? group() : null;
  const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(student, g) : 1;
  const nemBank = await loadBankSafe(grade);
  const generated = generateDescriptiveSheetData(student, { periodId, nemBank });
  return saveDescriptiveSheet(studentId, generated, { edited: false });
}

async function autoFillGroupDescriptiveSheets({ overwriteEdited = false, periodId = sheetPeriodId } = {}) {
  const g = typeof group === 'function' ? group() : null;
  if (!g) return 0;
  const rawList = students();
  const targetList = typeof filterStudentsByGrade === 'function' ? filterStudentsByGrade(rawList) : rawList;
  const banks = new Map();
  for (const st of targetList) {
    const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(st, g) : 1;
    if (!banks.has(grade)) banks.set(grade, await loadBankSafe(grade));
  }
  const updates = [];
  for (const st of targetList) {
    const existing = studentDescriptiveSheet(st.id);
    if (existing?.edited && !overwriteEdited) continue;
    const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(st, g) : 1;
    const generated = generateDescriptiveSheetData(st, { periodId, nemBank: banks.get(grade) || null });
    updates.push({
      student: st.id,
      date: typeof today === 'function' ? today() : '',
      title: 'Ficha descriptiva',
      body: '',
      ...generated,
      fieldFollowup: buildNormalizedFieldFollowup(generated.fieldFollowup),
      edited: false,
    });
  }
  if (!updates.length) return 0;
  const ok = await change(s => {
    for (const payload of updates) {
      const existing = s.records.find(r => r.group === s.active && r.type === 'FichaDescriptiva' && r.student === payload.student);
      if (existing) Object.assign(existing, payload);
      else s.records.push({ id: uid(), group: s.active, type: 'FichaDescriptiva', ...payload });
    }
  });
  return ok ? updates.length : 0;
}

async function deleteDescriptiveSheet(studentId) {
  const ok = typeof confirmDialog === 'function'
    ? await confirmDialog('¿Eliminar esta ficha descriptiva guardada? Podrás regenerarla automáticamente cuando la necesites.', { title: 'Eliminar ficha', confirmLabel: 'Eliminar', danger: true })
    : true;
  if (!ok) return false;
  sheetEditing = false;
  return change(s => {
    s.records = s.records.filter(r => !(r.group === s.active && r.type === 'FichaDescriptiva' && r.student === studentId));
  });
}

function buildDescriptiveSheetHtml(student, sheetData, { style = sheetStyle, includeDirector = sheetIncludeDirector } = {}) {
  const g = typeof group === 'function' ? group() || {} : {};
  const config = typeof assessment === 'function' ? assessment() : { areas: [] };
  const areas = config.areas || [];
  const gradeVal = typeof nemResolveStudentGrade === 'function'
    ? nemResolveStudentGrade(student, g)
    : (student?.studentGrade || g.grades?.[0] || '—');
  const groupVal = String(g.section || '').trim() || g.name || '—';
  const themeClass = style === 'agenda' ? 'descriptive-sheet-agenda' : 'descriptive-sheet-institutional';

  const followupItems = areas.map(a => {
    const text = String(sheetData?.fieldFollowup?.[a.id] || '').trim() || '—';
    return `<div class="ficha-field-item"><strong>${esc(a.name)}</strong><p>${esc(text)}</p></div>`;
  }).join('');

  const signers = [
    [g.teacher || 'Nombre del docente', 'Nombre y firma del docente'],
    [student?.guardian || 'Nombre de la madre, padre o tutor', 'Nombre y firma de la madre, padre o tutor'],
  ];
  if (includeDirector) {
    signers.push([g.director || 'Nombre del Director(a)', 'Vo. Bo. Dirección escolar']);
  }

  return `<article class="general-student-report descriptive-sheet ${themeClass}">
    <div class="ficha-header">
      <h1>Ficha descriptiva del estudiante</h1>
      <div class="ficha-divider"></div>
    </div>
    <table class="ficha-meta-table">
      <tbody>
        <tr>
          <td colspan="2"><strong>Escuela:</strong> ${esc(g.school || '____________________')}</td>
          <td><strong>CCT:</strong> ${esc(g.cct || '____________________')}</td>
        </tr>
        <tr>
          <td colspan="3"><strong>Estudiante:</strong> ${esc(student?.name || '____________________')}</td>
        </tr>
        <tr>
          <td><strong>Grado:</strong> ${esc(gradeVal)}.º</td>
          <td><strong>Grupo:</strong> ${esc(groupVal)}</td>
          <td><strong>Ciclo escolar:</strong> ${esc(g.year || '____________________')}</td>
        </tr>
      </tbody>
    </table>
    <section class="ficha-duo">
      <div class="ficha-col">
        <div class="ficha-col-head">Fortalezas</div>
        <div class="ficha-col-body"><p>${esc(sheetData?.strengths || '—')}</p></div>
      </div>
      <div class="ficha-col">
        <div class="ficha-col-head">Áreas de oportunidad</div>
        <div class="ficha-col-body"><p>${esc(sheetData?.areasOpportunity || '—')}</p></div>
      </div>
    </section>
    <section class="ficha-block">
      <div class="ficha-block-head">Aprendizajes por fortalecer y seguimiento por campo formativo</div>
      <div class="ficha-block-body">${followupItems}</div>
    </section>
    <section class="ficha-block">
      <div class="ficha-block-head">Recomendaciones generales</div>
      <div class="ficha-block-body">
        <div class="ficha-field-item"><strong>En el aula</strong><p>${esc(sheetData?.recClassroom || '—')}</p></div>
        <div class="ficha-field-item"><strong>En casa</strong><p>${esc(sheetData?.recHome || '—')}</p></div>
      </div>
    </section>
    <div class="ficha-signatures${includeDirector ? ' is-three' : ''}">
      ${signers.map(([name, role]) => `<div><div class="signature-line"></div><strong>${esc(name)}</strong><p>${esc(role)}</p></div>`).join('')}
    </div>
  </article>`;
}

function buildGroupDescriptiveSheetsHtml({ style = sheetStyle, includeDirector = sheetIncludeDirector, periodId = sheetPeriodId } = {}) {
  const rawList = students();
  const list = typeof filterStudentsByGrade === 'function' ? filterStudentsByGrade(rawList) : rawList;
  return list.map(st => {
    const data = studentDescriptiveSheet(st.id) || generateDescriptiveSheetData(st, { periodId });
    return `<div class="general-report-page">${buildDescriptiveSheetHtml(st, data, { style, includeDirector })}</div>`;
  }).join('');
}

async function printDescriptiveSheet(studentId = sheetStudentId) {
  if (typeof flushTaskInputs === 'function') flushTaskInputs();
  if (typeof saveQueue !== 'undefined') await saveQueue;
  const student = students(true).find(s => s.id === studentId);
  if (!student) return;
  const g = typeof group === 'function' ? group() : null;
  const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(student, g) : 1;
  const saved = studentDescriptiveSheet(student.id);
  const data = saved || generateDescriptiveSheetData(student, { periodId: sheetPeriodId, nemBank: await loadBankSafe(grade) });
  $('#attendance-print')?.remove();
  const print = document.createElement('section');
  print.id = 'attendance-print';
  print.className = 'general-report-print descriptive-sheet-print';
  print.innerHTML = '<style media="print">@page{size:letter portrait;margin:10mm}</style>' + buildDescriptiveSheetHtml(student, data);
  document.body.appendChild(print);
  await fitGeneralReportToPage(print);
  print.dataset.printReady = 'true';
  document.body.classList.add('attendance-printing');
  window.print();
}

async function printGroupDescriptiveSheets() {
  if (typeof flushTaskInputs === 'function') flushTaskInputs();
  if (typeof saveQueue !== 'undefined') await saveQueue;
  const rawList = students();
  const list = typeof filterStudentsByGrade === 'function' ? filterStudentsByGrade(rawList) : rawList;
  if (!list.length) {
    toast('Agrega alumnos primero para imprimir fichas descriptivas.');
    return;
  }
  const g = typeof group === 'function' ? group() : null;
  const banks = new Map();
  for (const st of list) {
    const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(st, g) : 1;
    if (!banks.has(grade)) banks.set(grade, await loadBankSafe(grade));
  }
  const html = list.map(st => {
    const grade = typeof nemResolveStudentGrade === 'function' ? nemResolveStudentGrade(st, g) : 1;
    const data = studentDescriptiveSheet(st.id) || generateDescriptiveSheetData(st, { periodId: sheetPeriodId, nemBank: banks.get(grade) || null });
    return `<div class="general-report-page">${buildDescriptiveSheetHtml(st, data)}</div>`;
  }).join('');
  $('#attendance-print')?.remove();
  const print = document.createElement('section');
  print.id = 'attendance-print';
  print.className = 'general-report-print general-report-batch descriptive-sheet-print';
  print.innerHTML = '<style media="print">@page{size:letter portrait;margin:10mm}</style>' + html;
  document.body.appendChild(print);
  await fitGeneralReportsToPages(print);
  print.dataset.printReady = 'true';
  document.body.classList.add('attendance-printing');
  window.print();
}

function descriptiveSheetsCsvData() {
  const g = typeof group === 'function' ? group() : null;
  const config = typeof assessment === 'function' ? assessment() : { areas: [] };
  const areas = config.areas || [];
  const rawList = students();
  const list = typeof filterStudentsByGrade === 'function' ? filterStudentsByGrade(rawList) : rawList;
  const headers = ['N.º', 'Alumno', 'Grado', 'Estado', 'Fortalezas', 'Áreas de oportunidad', ...areas.map(a => a.name), 'Recomendaciones en el aula', 'Recomendaciones en casa'];
  const rows = list.map(st => {
    const saved = studentDescriptiveSheet(st.id);
    const data = saved || generateDescriptiveSheetData(st, { periodId: sheetPeriodId });
    const statusLabel = saved ? (saved.edited ? 'Editada' : 'Automática') : 'Vista previa';
    const grade = typeof nemResolveStudentGrade === 'function' ? `${nemResolveStudentGrade(st, g)}.º` : '';
    return [
      st.listNumber || '',
      st.name || '',
      grade,
      statusLabel,
      data.strengths || '',
      data.areasOpportunity || '',
      ...areas.map(a => data.fieldFollowup?.[a.id] || ''),
      data.recClassroom || '',
      data.recHome || '',
    ];
  });
  return { filename: csvFilename(['Fichas-descriptivas', g?.name]), headers, rows };
}

async function exportDescriptiveSheetsCsv() {
  if (typeof saveQueue !== 'undefined') await saveQueue;
  if (!students().length) {
    toast('Agrega alumnos primero para exportar.');
    return;
  }
  const { filename, headers, rows } = descriptiveSheetsCsvData();
  downloadCsv(filename, headers, rows);
}

function descriptiveSheetsView() {
  if (sheetGroup !== state.active) {
    sheetGroup = state.active;
    sheetStudentId = '';
    sheetPeriodId = 'all';
    sheetSearch = '';
    sheetEditing = false;
  }
  const g = typeof group === 'function' ? group() : null;
  const config = typeof assessment === 'function' ? assessment() : { periods: [], areas: [] };
  const periods = config.periods || [];
  const areas = config.areas || [];
  const rawList = students();
  const gradeFiltered = typeof filterStudentsByGrade === 'function' ? filterStudentsByGrade(rawList) : rawList;
  const savedSet = new Set(groupDescriptiveSheets().map(r => r.student));
  const savedCount = gradeFiltered.filter(s => savedSet.has(s.id)).length;

  const heading = pageHeading(
    'Fichas descriptivas',
    `${savedCount} de ${gradeFiltered.length} ficha(s) guardada(s) · Se completan automáticamente con calificaciones y observaciones`,
    `<div class="actions"><button type="button" class="primary" data-sheets-autofill ${gradeFiltered.length ? '' : 'disabled'}>Autocompletar grupo</button><button type="button" data-sheets-print-all ${gradeFiltered.length ? '' : 'disabled'}>Imprimir todas (PDF)</button><button type="button" data-sheets-csv ${gradeFiltered.length ? '' : 'disabled'}>Exportar CSV</button></div>`
  );
  const gradeBar = typeof multiGradeFilterBar === 'function' ? multiGradeFilterBar() : '';
  if (!rawList.length) {
    return heading + gradeBar + empty('Agrega alumnos primero', 'Las fichas descriptivas se generan automáticamente con los datos y evaluaciones de tus alumnos.', '<button type="button" class="primary" data-page="Alumnos">Ir a Alumnos</button>');
  }

  const query = sheetSearch.trim().toLowerCase();
  const list = gradeFiltered.filter(s => !query || `${s.name || ''} ${s.curp || ''}`.toLowerCase().includes(query));
  if (!list.some(s => s.id === sheetStudentId)) {
    sheetStudentId = list[0]?.id || '';
  }

  const toolbar = `<div class="toolbar">
    <input type="search" id="sheet-search" value="${esc(sheetSearch)}" placeholder="Buscar alumno..." aria-label="Buscar alumno para ficha">
    <select id="sheet-period" aria-label="Base de cálculo">
      <option value="all" ${sheetPeriodId === 'all' ? 'selected' : ''}>Ciclo completo</option>
      ${periods.map(p => `<option value="${esc(p.id)}" ${sheetPeriodId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
    </select>
    <select id="sheet-style" aria-label="Estilo de la ficha">
      <option value="institutional" ${sheetStyle === 'institutional' ? 'selected' : ''}>Guinda institucional</option>
      <option value="agenda" ${sheetStyle === 'agenda' ? 'selected' : ''}>Color de mi Agenda</option>
    </select>
    <label class="check-label report-option"><input type="checkbox" id="sheet-director" ${sheetIncludeDirector ? 'checked' : ''}>Incluir Vo. Bo. Dirección</label>
  </div>`;

  const selected = list.find(s => s.id === sheetStudentId) || null;
  const studentCards = list.length
    ? list.map(s => {
        const rec = studentDescriptiveSheet(s.id);
        const avg = sheetPeriodId === 'all'
          ? (typeof generalAverage === 'function' ? generalAverage(s.id) : null)
          : (typeof periodAverage === 'function' ? periodAverage(s.id, sheetPeriodId) : null);
        const badgeText = rec ? (rec.edited ? 'Editada' : 'Automática') : 'Vista previa';
        return `<button type="button" class="ficha-student-btn${s.id === sheetStudentId ? ' is-active' : ''}" data-select-sheet="${esc(s.id)}">
          <div><strong>${esc(s.listNumber || '—')}. ${esc(s.name)}</strong><small>Promedio: ${avg !== null && avg !== undefined ? Number(avg).toFixed(1) : '—'}</small></div>
          <span class="badge">${badgeText}</span>
        </button>`;
      }).join('')
    : '<p class="muted">Sin alumnos que coincidan con la búsqueda.</p>';

  let rightMarkup = empty('Selecciona un alumno', 'Elige un alumno de la lista para consultar, editar o imprimir su ficha descriptiva.');
  if (selected) {
    const saved = studentDescriptiveSheet(selected.id);
    const data = saved || generateDescriptiveSheetData(selected, { periodId: sheetPeriodId });
    const actionsBar = `<div class="toolbar ficha-preview-actions">
      <button type="button" class="primary" data-sheet-autofill="${esc(selected.id)}">${saved ? 'Regenerar automática' : 'Guardar automática'}</button>
      <button type="button" data-sheet-toggle-edit>${sheetEditing ? 'Ver vista previa' : 'Editar ficha'}</button>
      <button type="button" data-sheet-print="${esc(selected.id)}">Imprimir ficha (PDF)</button>
      ${saved ? `<button type="button" class="danger" data-sheet-delete="${esc(selected.id)}">Eliminar guardada</button>` : ''}
    </div>`;

    if (sheetEditing) {
      const editorForm = `<form id="descriptive-sheet-form" class="panel ficha-editor-form">
        <div class="ficha-editor-grid">
          ${area('Fortalezas (máx. 1500 caracteres)', 'strengths', data.strengths || '', true)}
          ${area('Áreas de oportunidad (máx. 1500 caracteres)', 'areasOpportunity', data.areasOpportunity || '', true)}
        </div>
        <h3>Aprendizajes por fortalecer y seguimiento por campo formativo</h3>
        <div class="ficha-editor-fields">
          ${areas.map(a => area(a.name, `field-${a.id}`, data.fieldFollowup?.[a.id] || '', false)).join('')}
        </div>
        <h3>Recomendaciones generales</h3>
        <div class="ficha-editor-grid">
          ${area('En el aula (máx. 1000 caracteres)', 'recClassroom', data.recClassroom || '', false)}
          ${area('En casa (máx. 1000 caracteres)', 'recHome', data.recHome || '', false)}
        </div>
        <div class="actions">
          <button type="button" data-sheet-cancel-edit>Cancelar</button>
          <button type="submit" class="primary">Guardar ficha</button>
        </div>
      </form>`;
      rightMarkup = actionsBar + editorForm;
    } else {
      const notice = !saved
        ? '<div class="info">Vista previa automática generada con las calificaciones, observaciones, asistencia y banco NEM del alumno. Puedes guardarla o editarla manualmente.</div>'
        : '';
      rightMarkup = actionsBar + notice + `<div class="ficha-sheet-frame">${buildDescriptiveSheetHtml(selected, data)}</div>`;
    }
  }

  return `${heading}${gradeBar}${toolbar}<div class="ficha-workspace"><div class="panel ficha-student-list" role="region" aria-label="Lista de alumnos">${studentCards}</div><section class="ficha-preview-panel">${rightMarkup}</section></div>`;
}

document.addEventListener('input', e => {
  if (e.target.id === 'sheet-search') {
    sheetSearch = e.target.value;
    render();
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'sheet-period') {
    sheetPeriodId = el.value;
    render();
  } else if (el.id === 'sheet-style') {
    sheetStyle = el.value;
    render();
  } else if (el.id === 'sheet-director') {
    sheetIncludeDirector = el.checked;
    render();
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'descriptive-sheet-form') return;
  e.preventDefault();
  if (!sheetStudentId) return;
  const f = Object.fromEntries(new FormData(e.target));
  const config = typeof assessment === 'function' ? assessment() : { areas: [] };
  const fieldFollowup = {};
  for (const a of config.areas || []) {
    const val = String(f[`field-${a.id}`] || '').trim();
    if (val) fieldFollowup[a.id] = val;
  }
  const ok = await saveDescriptiveSheet(sheetStudentId, {
    strengths: f.strengths,
    areasOpportunity: f.areasOpportunity,
    fieldFollowup,
    recClassroom: f.recClassroom,
    recHome: f.recHome,
  }, { edited: true });
  if (ok) {
    sheetEditing = false;
    toast('Ficha descriptiva guardada');
  }
});

document.addEventListener('click', async e => {
  const el = e.target.closest?.('button');
  if (!el) return;
  if (el.dataset.selectSheet) {
    sheetStudentId = el.dataset.selectSheet;
    sheetEditing = false;
    render();
  } else if (el.dataset.sheetAutofill) {
    if (await autoFillStudentDescriptiveSheet(el.dataset.sheetAutofill)) {
      sheetEditing = false;
      toast('Ficha descriptiva generada y guardada');
    }
  } else if (el.hasAttribute('data-sheets-autofill')) {
    const hasEdited = groupDescriptiveSheets().some(r => r.edited);
    let overwriteEdited = false;
    if (hasEdited && typeof confirmDialog === 'function') {
      overwriteEdited = await confirmDialog('Hay fichas editadas manualmente. ¿Deseas sobrescribirlas también o conservarlas y llenar únicamente las pendientes?', {
        title: 'Autocompletar fichas del grupo',
        confirmLabel: 'Sobrescribir todas',
        cancelLabel: 'Conservar editadas',
      });
    }
    const count = await autoFillGroupDescriptiveSheets({ overwriteEdited });
    toast(count ? `${count} ficha(s) descriptiva(s) generadas.` : 'Todas las fichas editadas se conservaron sin cambios.');
  } else if (el.hasAttribute('data-sheet-toggle-edit')) {
    sheetEditing = !sheetEditing;
    render();
  } else if (el.hasAttribute('data-sheet-cancel-edit')) {
    sheetEditing = false;
    render();
  } else if (el.dataset.sheetPrint) {
    await printDescriptiveSheet(el.dataset.sheetPrint);
  } else if (el.hasAttribute('data-sheets-print-all')) {
    await printGroupDescriptiveSheets();
  } else if (el.hasAttribute('data-sheets-csv')) {
    await exportDescriptiveSheetsCsv();
  } else if (el.dataset.sheetDelete) {
    if (await deleteDescriptiveSheet(el.dataset.sheetDelete)) toast('Ficha eliminada');
  }
});
