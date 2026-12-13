'use strict';
const sepSchoolCalendars = {
  '2026-2027': [
    {"start":"2026-08-01","end":"2026-08-31","title":"🟢 RECESO DE CLASES","category":"SEP,Receso"},
    {"start":"2026-08-24","end":"2026-08-29","title":"🟣 CTE · FASE INTENSIVA","category":"SEP,CTE"},
    {"start":"2026-08-31","end":"2026-09-01","title":"🏫 INICIO DE CLASES · CICLO 2026-2027","category":"SEP,Inicio"},
    {"start":"2026-09-07","end":"2026-09-08","title":"⚪ JORNADA DE CONCIENTIZACIÓN","category":"SEP,Jornada"},
    {"start":"2026-09-15","end":"2026-09-16","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2026-09-16","end":"2026-09-17","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2026-09-25","end":"2026-09-26","title":"🟣 PRIMERA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2026-10-30","end":"2026-10-31","title":"🟣 SEGUNDA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2026-11-02","end":"2026-11-03","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2026-11-13","end":"2026-11-14","title":"🔵 REGISTRO DE CALIFICACIONES","category":"SEP,Calificaciones"},
    {"start":"2026-11-16","end":"2026-11-17","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2026-11-20","end":"2026-11-21","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2026-11-23","end":"2026-11-27","title":"📋 REGISTRO Y COMUNICACIÓN DE RESULTADOS DE EVALUACIÓN","category":"SEP,Evaluación"},
    {"start":"2026-11-27","end":"2026-11-28","title":"🟣 TERCERA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2026-12-21","end":"2027-01-06","title":"🏖️ VACACIONES DE INVIERNO","category":"SEP,Vacaciones"},
    {"start":"2026-12-25","end":"2026-12-26","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-01-01","end":"2027-01-02","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-01-06","end":"2027-01-07","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-01-29","end":"2027-01-30","title":"🟣 CUARTA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2027-02-01","end":"2027-02-02","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-02-02","end":"2027-02-06","title":"📝 PREINSCRIPCIONES 2027-2028","category":"SEP,Preinscripciones"},
    {"start":"2027-02-08","end":"2027-02-13","title":"📝 PREINSCRIPCIONES 2027-2028","category":"SEP,Preinscripciones"},
    {"start":"2027-02-24","end":"2027-02-25","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-02-26","end":"2027-02-27","title":"🟣 QUINTA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2027-03-05","end":"2027-03-06","title":"🔵 REGISTRO DE CALIFICACIONES","category":"SEP,Calificaciones"},
    {"start":"2027-03-15","end":"2027-03-16","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-03-16","end":"2027-03-20","title":"📋 REGISTRO Y COMUNICACIÓN DE RESULTADOS DE EVALUACIÓN","category":"SEP,Evaluación"},
    {"start":"2027-03-21","end":"2027-03-22","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-03-22","end":"2027-04-03","title":"🏖️ VACACIONES DE SEMANA SANTA","category":"SEP,Vacaciones"},
    {"start":"2027-04-29","end":"2027-04-30","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-04-30","end":"2027-05-01","title":"🟣 SEXTA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2027-05-01","end":"2027-05-02","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-05-04","end":"2027-05-05","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-05-05","end":"2027-05-06","title":"🔴 SUSPENSIÓN DE LABORES DOCENTES","category":"SEP,Suspensión"},
    {"start":"2027-05-15","end":"2027-05-16","title":"📌 DÍA CONMEMORATIVO O DE REFLEXIÓN · SEP","category":"SEP,Conmemoración"},
    {"start":"2027-05-28","end":"2027-05-29","title":"🟣 SÉPTIMA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2027-06-25","end":"2027-06-26","title":"🟣 OCTAVA SESIÓN ORDINARIA DEL CONSEJO TÉCNICO ESCOLAR","category":"SEP,CTE"},
    {"start":"2027-07-02","end":"2027-07-03","title":"🔵 REGISTRO DE CALIFICACIONES","category":"SEP,Calificaciones"},
    {"start":"2027-07-08","end":"2027-07-10","title":"📋 REGISTRO Y COMUNICACIÓN DE RESULTADOS DE EVALUACIÓN","category":"SEP,Evaluación"},
    {"start":"2027-07-09","end":"2027-07-10","title":"🏁 FIN DE CLASES · CICLO 2026-2027","category":"SEP,Fin"},
    {"start":"2027-07-10","end":"2027-08-01","title":"🟢 RECESO DE CLASES","category":"SEP,Receso"}
  ]
};
function normalizeSchoolCycle(year) {
  return String(year || '').replace(/[–—]/g, '-').replace(/\s+/g, '');
}
function sepCalendarEventsForCycle(year) {
  const cycle = normalizeSchoolCycle(year);
  return (sepSchoolCalendars[cycle] || []).map(event => ({ ...event, source: 'sep' }));
}
function formatCalendarSuspensionTitle(title, source = 'sep') {
  const clean = String(title || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  if (!clean || source !== 'sep') return clean;
  const lowered = clean.toLowerCase();
  const formatted = lowered.charAt(0).toUpperCase() + lowered.slice(1);
  return formatted
    .replace(/\bcte\b/g, 'CTE')
    .replace(/\bsep\b/g, 'SEP')
    .replace(/\bconsejo técnico escolar\b/g, 'Consejo Técnico Escolar')
    .replace(/\bsemana santa\b/g, 'Semana Santa');
}
function sepSuspensionPriority(event) {
  if (!event) return 0;
  if (event.source === 'custom') return event.category === 'Suspensión' ? 1 : 0;
  const category = String(event.category || '');
  if (category === 'SEP,Vacaciones') return 2;
  if (category === 'SEP,CTE') return 3;
  if (category === 'SEP,Suspensión') return 4;
  if (category === 'SEP,Calificaciones') return 5;
  if (category === 'SEP,Receso') return 6;
  return 0;
}
function calendarSuspensionForDate(isoDate, targetGroup) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) return null;
  const day = new Date(isoDate + 'T12:00:00').getDay();
  if (day === 0 || day === 6) return null;
  const sep = sepCalendarEventsForCycle(targetGroup?.year);
  const custom = Array.isArray(targetGroup?.customEvents)
    ? targetGroup.customEvents.map(ev => ({ ...ev, source: 'custom' }))
    : [];
  const matches = [...sep, ...custom]
    .filter(ev => sepSuspensionPriority(ev) > 0 && isoDate >= ev.start && isoDate < ev.end)
    .sort((a, b) => sepSuspensionPriority(a) - sepSuspensionPriority(b));
  if (!matches.length) return null;
  const best = matches[0];
  return {
    date: isoDate,
    description: formatCalendarSuspensionTitle(best.title, best.source),
    source: best.source,
    start: best.start,
    end: best.end,
  };
}
function calendarSuspendedDatesInRange(startIso, endIso, targetGroup) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endIso || '') || startIso > endIso) {
    return [];
  }
  const list = [];
  const cur = new Date(startIso + 'T12:00:00');
  while (true) {
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    if (iso > endIso) break;
    const info = calendarSuspensionForDate(iso, targetGroup);
    if (info) list.push(info);
    cur.setDate(cur.getDate() + 1);
  }
  return list;
}
