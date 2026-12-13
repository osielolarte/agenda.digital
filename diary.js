'use strict';

const diaryCategories = ['Pendiente', 'Diario de clase', 'Acuerdo de junta', 'Comisión / rol', 'Materiales / recado'];
const diaryStatusFilters = [
  ['all', 'Todos'],
  ['open', 'Pendientes abiertos'],
  ['done', 'Completados'],
  ['notes', 'Solo notas'],
  ['pinned', 'Fijados'],
];

let diarySearch = '';
let diaryCategoryFilter = '';
let diaryStatusFilter = 'all';
let diaryGroup = '';

function groupDiaryEntries(gId = state.active) {
  return (state.records || []).filter(r => r.group === gId && r.type === 'Diario');
}

function diarySortRank(r) {
  if (r.pinned) return 0;
  if (r.isTask && !r.done) return 1;
  if (!r.isTask) return 2;
  return 3;
}

function filteredDiaryEntries() {
  if (diaryGroup !== state.active) {
    diaryGroup = state.active;
    diarySearch = '';
    diaryCategoryFilter = '';
    diaryStatusFilter = 'all';
  }
  const all = groupDiaryEntries();
  const activeGrade = typeof activeGradeFilter === 'function' ? activeGradeFilter() : '';
  const query = diarySearch.trim().toLowerCase();
  const list = all.filter(r => {
    if (activeGrade && r.grade && String(r.grade) !== activeGrade) return false;
    if (diaryCategoryFilter && r.category !== diaryCategoryFilter) return false;
    if (diaryStatusFilter === 'open' && (!r.isTask || r.done)) return false;
    if (diaryStatusFilter === 'done' && (!r.isTask || !r.done)) return false;
    if (diaryStatusFilter === 'notes' && r.isTask) return false;
    if (diaryStatusFilter === 'pinned' && !r.pinned) return false;
    if (query) {
      const hay = `${r.title || ''} ${r.body || ''} ${r.category || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }).sort((a, b) =>
    diarySortRank(a) - diarySortRank(b)
    || String(b.date || '').localeCompare(String(a.date || ''))
    || String(a.title || '').localeCompare(String(b.title || ''), 'es')
  );
  return { all, list };
}

function diaryResultsMarkup() {
  const g = typeof group === 'function' ? group() : null;
  const multi = g?.groupType === 'multi';
  const { all, list } = filteredDiaryEntries();
  if (!list.length) {
    return empty(
      all.length ? 'Sin coincidencias' : 'Tu diario está vacío',
      all.length
        ? 'Prueba con otra búsqueda, categoría o filtro de estado.'
        : 'Registra aquí tus pendientes del grupo, notas de clase, acuerdos de junta y comisiones.',
      all.length ? '' : '<button type="button" class="primary" data-new-diary>Nueva entrada</button>'
    );
  }
  return '<div class="diary-list">' + list.map(r => {
    const classes = ['panel', 'diary-card'];
    if (r.pinned) classes.push('is-pinned');
    if (r.isTask && r.done) classes.push('is-done');
    const gradeLabel = multi && r.grade ? `<span class="badge">${esc(r.grade)}.º grado</span>` : '';
    const pinBadge = r.pinned ? '<span class="badge badge-custom">Fijado</span>' : '';
    const check = r.isTask
      ? `<label class="diary-check"><input type="checkbox" data-diary-toggle-done="${esc(r.id)}" ${r.done ? 'checked' : ''} aria-label="Marcar pendiente ${esc(r.title)}"></label>`
      : '';
    return `<section class="${classes.join(' ')}">
      <div class="diary-main">
        ${check}
        <div class="diary-content">
          <div class="diary-meta">
            <span class="badge">${esc(r.category || 'Pendiente')}</span>
            <span>${esc(r.date || '')}</span>
            ${pinBadge}${gradeLabel}
          </div>
          <h2>${esc(r.title)}</h2>
          ${r.body ? `<p class="diary-body privacy-mask">${esc(r.body)}</p>` : ''}
        </div>
      </div>
      <div class="actions">
        <button type="button" data-pin-diary="${esc(r.id)}">${r.pinned ? 'Desfijar' : 'Fijar'}</button>
        <button type="button" data-edit-diary="${esc(r.id)}">Editar</button>
        <button type="button" class="danger" data-delete-diary="${esc(r.id)}">Eliminar</button>
      </div>
    </section>`;
  }).join('') + '</div>';
}

function diaryView() {
  const { all, list } = filteredDiaryEntries();
  const openCount = all.filter(r => r.isTask && !r.done).length;
  const heading = pageHeading(
    'Diario docente',
    `${all.length} entrada(s) · ${openCount} pendiente(s) abiertos`,
    '<button type="button" class="primary" data-new-diary>Nueva entrada</button>'
  );
  const quickForm = `<form id="diary-quick-form" class="panel diary-quick-form">
    <input type="text" id="diary-quick-title" name="title" maxlength="140" placeholder="Escribe un pendiente o nota rápida para hoy..." aria-label="Título de entrada rápida" required>
    <select id="diary-quick-category" name="category" aria-label="Categoría">${diaryCategories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
    <button type="submit" class="primary">Agregar</button>
  </form>`;
  const toolbar = `<div class="toolbar">
    <input type="search" id="diary-search" value="${esc(diarySearch)}" placeholder="Buscar en el diario..." aria-label="Buscar en el diario">
    <select id="diary-category-filter" aria-label="Filtrar por categoría">
      <option value="">Todas las categorías</option>
      ${diaryCategories.map(c => `<option value="${esc(c)}" ${diaryCategoryFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
    </select>
    <select id="diary-status-filter" aria-label="Filtrar por estado">
      ${diaryStatusFilters.map(([v, label]) => `<option value="${esc(v)}" ${diaryStatusFilter === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
    </select>
    <button type="button" data-print-diary ${list.length ? '' : 'disabled'}>Imprimir o guardar PDF</button>
    <button type="button" data-diary-csv ${list.length ? '' : 'disabled'}>Exportar CSV</button>
  </div>`;
  const gradeBar = typeof multiGradeFilterBar === 'function' ? multiGradeFilterBar() : '';
  return `${heading}${quickForm}${toolbar}${gradeBar}<div id="diary-results">${diaryResultsMarkup()}</div>`;
}

async function addQuickDiaryEntry(title, category = 'Pendiente') {
  const clean = String(title || '').trim();
  if (!clean) throw Error('Escribe el título de la entrada');
  if (clean.length > 140) throw Error('El título no puede superar 140 caracteres');
  if (!diaryCategories.includes(category)) throw Error('Selecciona una categoría válida');
  const g = typeof group === 'function' ? group() : null;
  const activeGrade = typeof activeGradeFilter === 'function' ? activeGradeFilter() : '';
  const validGrade = g?.groupType === 'multi' && Array.isArray(g.grades) && g.grades.map(String).includes(String(activeGrade))
    ? String(activeGrade)
    : '';
  return change(s => {
    s.records.push({
      id: uid(),
      group: s.active,
      type: 'Diario',
      date: today(),
      category,
      title: clean,
      body: '',
      isTask: category === 'Pendiente',
      done: false,
      pinned: false,
      grade: validGrade,
    });
  });
}

function editDiaryEntry(id) {
  const old = id ? groupDiaryEntries().find(r => r.id === id) : null;
  const g = typeof group === 'function' ? group() : null;
  const multi = g?.groupType === 'multi' && Array.isArray(g.grades) && g.grades.length > 1;
  const defaultGrade = old?.grade ?? (typeof activeGradeFilter === 'function' ? activeGradeFilter() : '');
  const gradeChoices = [['', 'Todo el grupo'], ...((g?.grades || []).map(n => [String(n), `${n}.º`]))];
  const isTaskChecked = old ? !!old.isTask : true;
  const fieldsHtml = `<div class="group-grid">
    ${field('Fecha', 'date', 'date', old?.date || today(), 'required')}
    ${selectField('Categoría', 'category', diaryCategories.map(c => [c, c]), old?.category || 'Pendiente')}
    <div class="full-width">${field('Título', 'title', 'text', old?.title || '', 'required maxlength="140" placeholder="Ej. Traer material, acuerdo de junta..."')}</div>
    ${multi ? `<div class="full-width">${selectField('Grado', 'grade', gradeChoices, String(defaultGrade || ''))}</div>` : ''}
    <div class="full-width">${area('Detalle o notas', 'body', old?.body || '', false)}</div>
    <label class="full-width check-label"><input type="checkbox" name="isTask" ${isTaskChecked ? 'checked' : ''}>Es un pendiente marcable (con casilla)</label>
    <label class="check-label"><input type="checkbox" name="done" ${old?.done ? 'checked' : ''}>Marcar como completado</label>
    <label class="check-label"><input type="checkbox" name="pinned" ${old?.pinned ? 'checked' : ''}>Fijar arriba</label>
  </div>`;
  modal(old ? 'Editar entrada de diario' : 'Nueva entrada de diario', fieldsHtml, f => {
    const entryDate = String(f.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) throw Error('Indica una fecha válida');
    const category = String(f.category || '');
    if (!diaryCategories.includes(category)) throw Error('Selecciona una categoría válida');
    const title = String(f.title || '').trim();
    if (!title) throw Error('Escribe el título de la entrada');
    if (title.length > 140) throw Error('El título no puede superar 140 caracteres');
    const body = String(f.body || '').trim();
    if (body.length > 2000) throw Error('El detalle no puede superar 2000 caracteres');
    const validGrades = multi ? g.grades.map(String) : [];
    const grade = validGrades.includes(String(f.grade || '')) ? String(f.grade) : '';
    const isTask = f.isTask === 'on';
    const done = isTask && f.done === 'on';
    const pinned = f.pinned === 'on';
    return change(s => {
      const target = old ? s.records.find(r => r.id === old.id && r.type === 'Diario') : null;
      const details = { date: entryDate, category, title, body, isTask, done, pinned, grade };
      if (target) Object.assign(target, details);
      else s.records.push({ id: uid(), group: s.active, type: 'Diario', ...details });
    });
  });
  $('#dialog')?.classList?.add('group-dialog');
}

async function toggleDiaryDone(id, force) {
  return change(s => {
    const r = s.records.find(item => item.id === id && item.type === 'Diario');
    if (!r) return;
    r.done = typeof force === 'boolean' ? force : !r.done;
  });
}

async function toggleDiaryPin(id) {
  return change(s => {
    const r = s.records.find(item => item.id === id && item.type === 'Diario');
    if (!r) return;
    r.pinned = !r.pinned;
  });
}

async function deleteDiaryEntry(id) {
  const ok = typeof confirmDialog === 'function'
    ? await confirmDialog('¿Eliminar esta entrada del diario?', { title: 'Eliminar entrada', confirmLabel: 'Eliminar', danger: true })
    : true;
  if (!ok) return false;
  return change(s => {
    s.records = s.records.filter(r => r.id !== id);
  });
}

function diaryCsvData() {
  const g = typeof group === 'function' ? group() : null;
  const { list } = filteredDiaryEntries();
  const headers = ['Fecha', 'Categoría', 'Tipo', 'Estado', 'Fijado', 'Grado', 'Título', 'Detalle'];
  const rows = list.map(r => [
    r.date || '',
    r.category || '',
    r.isTask ? 'Pendiente' : 'Nota',
    r.isTask ? (r.done ? 'Completado' : 'Abierto') : 'Nota',
    r.pinned ? 'Sí' : 'No',
    r.grade ? `${r.grade}.º` : 'Todo el grupo',
    r.title || '',
    r.body || '',
  ]);
  return { filename: csvFilename(['Diario', g?.name]), headers, rows };
}

async function exportDiaryCsv() {
  if (typeof saveQueue !== 'undefined') await saveQueue;
  const { filename, headers, rows } = diaryCsvData();
  downloadCsv(filename, headers, rows);
}

function buildDiaryPrintHtml() {
  const g = typeof group === 'function' ? group() || {} : {};
  const { list } = filteredDiaryEntries();
  const rows = list.map(r => {
    const status = r.isTask ? (r.done ? '☑ Completado' : '☐ Pendiente') : '— Nota';
    const pin = r.pinned ? '★ ' : '';
    const grade = r.grade ? ` (${esc(r.grade)}.º)` : '';
    return `<tr>
      <td>${esc(r.date || '')}</td>
      <td>${esc(r.category || '')}${grade}</td>
      <td>${status}</td>
      <td><strong>${pin}${esc(r.title || '')}</strong>${r.body ? `<div class="diary-print-body">${esc(r.body)}</div>` : ''}</td>
    </tr>`;
  }).join('');
  return `<article class="activity-print-page"><div class="activity-page-content">
    <div class="attendance-print-heading">
      <div><span class="print-kicker">AGENDA DIGITAL · DIARIO DOCENTE</span><h1>Diario docente y pendientes</h1><p>${list.length} entrada(s) visibles</p></div>
      <div><strong>${esc(g.school || 'Escuela: ____________________')}</strong><p>${esc(g.name || '')} · Ciclo ${esc(g.year || '')}</p><p>Docente: ${esc(g.teacher || '____________________')}</p></div>
    </div>
    <table class="guardians-table diary-print-table">
      <thead><tr><th>Fecha</th><th>Categoría</th><th>Estado</th><th>Entrada / detalle</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div></article>`;
}

async function printDiary() {
  if (typeof saveQueue !== 'undefined') await saveQueue;
  const { list } = filteredDiaryEntries();
  if (!list.length) {
    toast('No hay entradas de diario para imprimir.');
    return;
  }
  $('#attendance-print')?.remove();
  const print = document.createElement('section');
  print.id = 'attendance-print';
  print.className = 'activity-report-print student-report-print diary-print';
  print.innerHTML = `<style media="print">@page{size:letter portrait;margin:10mm}</style>${buildDiaryPrintHtml()}`;
  document.body.appendChild(print);
  await fitStudentReportPage(print, print.querySelector('.activity-page-content'));
  print.dataset.printReady = 'true';
  document.body.classList.add('attendance-printing');
  window.print();
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'diary-quick-form') return;
  e.preventDefault();
  const titleEl = $('#diary-quick-title');
  const catEl = $('#diary-quick-category');
  try {
    const saved = await addQuickDiaryEntry(titleEl?.value, catEl?.value || 'Pendiente');
    if (saved && titleEl) titleEl.value = '';
  } catch (err) {
    toast(err.message || 'No se pudo guardar');
  }
});

document.addEventListener('input', e => {
  if (e.target.id !== 'diary-search') return;
  diarySearch = e.target.value;
  diaryGroup = state.active;
  const box = $('#diary-results');
  if (box) box.innerHTML = diaryResultsMarkup();
  else if (typeof render === 'function') render();
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'diary-category-filter') {
    diaryCategoryFilter = el.value;
    diaryGroup = state.active;
    render();
  } else if (el.id === 'diary-status-filter') {
    diaryStatusFilter = el.value;
    diaryGroup = state.active;
    render();
  } else if (el.dataset?.diaryToggleDone) {
    await toggleDiaryDone(el.dataset.diaryToggleDone, el.checked);
  }
});

document.addEventListener('click', async e => {
  const el = e.target.closest?.('button');
  if (!el) return;
  if (el.hasAttribute('data-new-diary') || el.hasAttribute('data-dashboard-new-diary')) {
    await saveQueue;
    editDiaryEntry();
  } else if (el.dataset.editDiary) {
    await saveQueue;
    editDiaryEntry(el.dataset.editDiary);
  } else if (el.dataset.pinDiary) {
    await toggleDiaryPin(el.dataset.pinDiary);
  } else if (el.dataset.deleteDiary) {
    await deleteDiaryEntry(el.dataset.deleteDiary);
  } else if (el.hasAttribute('data-print-diary')) {
    await printDiary();
  } else if (el.hasAttribute('data-diary-csv')) {
    await exportDiaryCsv();
  }
});
