'use strict';

const driveCompactThreshold = 25;

let driveLedger = null;
let driveChannel;
let driveTimer;
let driveRunning = false;
let driveCompacting = false;
let driveWorking = false;
let driveDeferred = false;
let driveLoginNeeded = false;
let driveCanSetUp = false;
let driveMessage = '';
let driveSessionCache;
let driveConflictCache;

function driveConflicts() {
  if (!driveLedger) return [];
  if (driveConflictCache?.ledger !== driveLedger || driveConflictCache.notebook !== state) {
    driveConflictCache = { ledger: driveLedger, notebook: state, conflicts: driveProjection(driveLedger, state).conflicts };
  }
  return driveConflictCache.conflicts;
}

function driveInSaveQueue(fn, flush = false) {
  if (flush) flushTaskInputs();
  const operation = saveQueue.then(fn);
  saveQueue = operation.catch(() => {});
  return operation;
}

async function driveSession() {
  if (driveSessionCache?.until > Date.now()) return driveSessionCache;
  const { accessToken: token, expiresIn } = await driveAuth('token');
  const account = await driveAccount(token);
  driveSessionCache = { token, account, until: Date.now() + Math.max(0, expiresIn - 60) * 1000 };
  return driveSessionCache;
}

async function driveIncoming(token, key, files, seen) {
  const ids = [...files].filter(id => !seen.has(id));
  const incoming = [];
  for (let start = 0; start < ids.length; start += 6) {
    const batch = await Promise.all(ids.slice(start, start + 6).map(async id => [id, await driveDownload(token, key, id)]));
    incoming.push(...batch);
  }
  return incoming;
}

function driveMerge(ledger, incoming) {
  for (const [id, entries] of incoming) {
    driveApplyEntries(ledger, entries);
    ledger.seen.add(id);
  }
  if (incoming.length) ledger.initialized = true;
}

function driveProjectNotebook(ledger, before) {
  const { notebook } = driveProjection(ledger, before);
  driveReconcileFolios(ledger, notebook.records);
  normalizeTasks(notebook);
  return validateBackup(notebook);
}

function driveEditing() {
  return $('#dialog').open || Boolean(document.activeElement?.matches('#main input, #main textarea, #main select, #main [contenteditable=true]'));
}

async function drivePass() {
  const { token, account } = await driveSession();
  if (!driveLedger?.key || driveLedger.account !== account) {
    throw new DriveRequestError('Vuelve a conectar la misma cuenta de Google que vinculaste a esta Agenda.', 401);
  }
  const { key, seen } = driveLedger;
  const files = await driveList(token);
  if (seen.size && !files.size) throw Error('Drive no devolvió los archivos de esta Agenda. La sincronización se reintentará sin modificar los datos.');
  const incoming = await driveIncoming(token, key, files, seen);
  if (incoming.length) {
    const applied = await driveInSaveQueue(async () => {
      if (driveEditing() || !driveLedger?.key) return false;
      const ledger = structuredClone(driveLedger);
      driveMerge(ledger, incoming);
      ledger.lastSync = new Date().toISOString();
      const next = driveProjectNotebook(ledger, state);
      const changed = driveCanonical(next) !== driveCanonical(state);
      await commitNotebook(next, ledger);
      if (changed || page === 'Sincronización') render();
      return true;
    }, !driveEditing());
    if (!applied) {
      driveDeferred = true;
      return;
    }
  }
  driveDeferred = false;
  const currentFiles = new Set(files);

  for (let batch = 0; batch < 4 && driveLedger?.key && (driveLedger.pending.length || !driveLedger.initialized); batch++) {
    const possibleId = driveLedger.upload ? null : await driveGenerateId(token);
    const upload = await driveInSaveQueue(async () => {
      if (!driveLedger?.key) return null;
      if (!driveLedger.upload && (driveLedger.pending.length || !driveLedger.initialized)) {
        const ledger = structuredClone(driveLedger);
        ledger.upload = { id: possibleId, count: driveUploadCount(ledger.pending) };
        await commitNotebook(state, ledger);
      }
      if (!driveLedger.upload) return null;
      const { id, count } = driveLedger.upload;
      return { id, entries: driveLedger.pending.slice(0, count) };
    });
    if (!upload) break;
    await driveUpload(token, key, upload.id, upload.entries);
    currentFiles.add(upload.id);
    await driveInSaveQueue(async () => {
      if (driveLedger?.upload?.id !== upload.id) return;
      const ledger = structuredClone(driveLedger);
      ledger.pending.splice(0, ledger.upload.count);
      ledger.upload = null;
      ledger.initialized = true;
      ledger.seen.add(upload.id);
      ledger.lastSync = new Date().toISOString();
      await commitNotebook(state, ledger);
    });
  }

  if (!incoming.length && !driveDeferred && driveLedger?.key && !driveLedger.pending.length
      && !driveLedger.upload && !driveConflicts().length && currentFiles.size >= driveCompactThreshold) {
    await driveCompact(token, key, currentFiles);
  }
}

function driveCompactBatches(entries) {
  if (!entries.length) return [[]];
  const batches = [];
  for (let offset = 0; offset < entries.length;) {
    const count = driveUploadCount(entries.slice(offset));
    batches.push(entries.slice(offset, offset + count));
    offset += count;
  }
  return batches;
}

async function driveCompact(token, key, files) {
  if (files.size < driveCompactThreshold || !driveLedger?.key || driveLedger.pending.length
      || driveLedger.upload || driveConflicts().length) return false;
  const oldIds = [...files];
  if (oldIds.some(id => !driveLedger.seen.has(id))) return false;

  driveCompacting = true;
  driveRefreshUI();
  try {
    const downloaded = [];
    for (let start = 0; start < oldIds.length; start += 6) {
      try {
        const batch = await Promise.all(oldIds.slice(start, start + 6).map(async id => [id, await driveDownload(token, key, id)]));
        downloaded.push(...batch);
      } catch (error) {
        if (error.status === 404) return false;
        throw error;
      }
    }

    const batches = await driveInSaveQueue(async () => {
      if (!driveLedger?.key || driveLedger.pending.length || driveLedger.upload
          || driveConflicts().length || oldIds.some(id => !driveLedger.seen.has(id))) return null;
      const checkLedger = structuredClone(driveLedger);
      driveMerge(checkLedger, downloaded);
      if (driveProjection(checkLedger, state).conflicts.length) return null;
      const compacted = driveBuildCompactedEntries(checkLedger, downloaded.map(([, entries]) => entries));
      return driveCompactBatches(compacted);
    });
    if (!batches) return false;

    const newIds = [];
    for (const entries of batches) {
      const id = await driveGenerateId(token);
      await driveUpload(token, key, id, entries);
      newIds.push(id);
    }

    const committed = await driveInSaveQueue(async () => {
      if (!driveLedger?.key) return false;
      const ledger = structuredClone(driveLedger);
      for (const id of newIds) ledger.seen.add(id);
      ledger.initialized = true;
      ledger.lastSync = new Date().toISOString();
      await commitNotebook(state, ledger);
      return true;
    });
    if (!committed) return false;

    const removed = [];
    let authError = null;
    for (let start = 0; start < oldIds.length; start += 6) {
      const slice = oldIds.slice(start, start + 6);
      const results = await Promise.allSettled(slice.map(id => driveDelete(token, id)));
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') removed.push(slice[index]);
        else if (result.reason?.status === 401 && !authError) authError = result.reason;
      });
      if (authError) break;
    }
    if (removed.length) {
      await driveInSaveQueue(async () => {
        if (!driveLedger?.key) return;
        const ledger = structuredClone(driveLedger);
        for (const id of removed) ledger.seen.delete(id);
        await commitNotebook(state, ledger);
      });
    }
    if (authError) throw authError;
    return true;
  } finally {
    driveCompacting = false;
  }
}

async function driveSynchronize(manual = false) {
  if (!driveLedger?.key || driveRunning || driveWorking || !navigator.onLine || (driveLoginNeeded && !manual)) return;
  driveRunning = true;
  driveMessage = '';
  driveRefreshUI();
  let completed = false;
  try {
    if (navigator.locks) {
      await navigator.locks.request('agenda-drive-sync', { ifAvailable: true }, async lock => {
        if (lock) {
          await drivePass();
          completed = true;
        }
      });
    } else {
      await drivePass();
      completed = true;
    }
    if (completed) driveLoginNeeded = false;
  } catch (error) {
    if (error.status === 401) {
      driveSessionCache = null;
      driveLoginNeeded = true;
    }
    if (!error.staleNotebook) driveMessage = error.message || 'No se pudo sincronizar con Google Drive.';
  } finally {
    driveRunning = false;
    driveRefreshUI();
    if (completed && driveLedger?.pending.length && !driveEditing()) driveSchedule(2500);
  }
}

function driveSchedule(delay = 5000) {
  clearTimeout(driveTimer);
  if (navigator.onLine && driveLedger?.key && !driveLoginNeeded) {
    driveTimer = setTimeout(() => driveSynchronize(), delay);
  }
}

async function driveLink(password, name) {
  const { token, account } = await driveSession();
  if (driveLedger && account !== driveLedger.account) {
    throw Error('Conecta la misma cuenta de Google que usaste para esta Agenda.');
  }
  const key = await driveKey(password, account);
  const files = await driveList(token);
  if (driveLedger?.seen.size && !files.size) throw Error('Drive no devolvió los archivos de esta Agenda. Intenta de nuevo.');
  const incoming = await driveIncoming(token, key, files, new Set());
  await driveInSaveQueue(async () => {
    const before = structuredClone(state);
    for (const group of before.groups) ensureAssessment(group, before);
    const ledger = driveLedger ? structuredClone(driveLedger) : driveNewLedger(account, name, key);
    if (!driveLedger) driveTrackChanges(ledger, {}, before);
    ledger.key = key;
    ledger.name = name;
    driveMerge(ledger, incoming);
    if (incoming.length) ledger.lastSync = new Date().toISOString();
    await commitNotebook(driveProjectNotebook(ledger, before), ledger);
    driveCanSetUp = false;
    driveLoginNeeded = false;
    driveMessage = '';
    render();
  }, true);
  driveSchedule();
  return true;
}

function driveHeader() {
  const conflicts = driveConflicts().length;
  if (conflicts) return conflicts === 1 ? 'Drive · 1 conflicto' : 'Drive · ' + conflicts + ' conflictos';
  if (!driveLedger?.key) return navigator.onLine ? 'Modo local · Con conexión' : 'Modo local · Sin conexión';
  if (!navigator.onLine) return 'Drive · Sin conexión';
  if (driveRunning) return 'Drive · Sincronizando';
  if (driveLoginNeeded || driveMessage) return 'Drive · Revisar';
  if (driveLedger.pending.length || !driveLedger.initialized) return 'Drive · Cambios pendientes';
  return 'Drive · Al día';
}

function driveConflictTitle(conflict) {
  const [collection] = JSON.parse(conflict.key);
  const labels = {
    groups: 'Grupo', students: 'Alumno', attendance: 'Asistencia', evaluations: 'Evaluación',
    tasks: 'Tarea o actividad', records: 'Registro', suspendedDays: 'Suspensión',
    addressed: 'Contenido abordado', levels: 'Avance curricular', metadata: 'Configuración',
  };
  const value = conflict.versions.find(version => version.value)?.value || conflict.versions[0].previous || {};
  const student = state.students.find(row => row.id === value.student);
  const group = state.groups.find(row => row.id === value.group);
  const type = collection === 'records' && value.type ? value.type : labels[collection];
  return [type, value.name || student?.name || value.title || group?.name, value.date].filter(Boolean).join(' · ');
}

const driveFieldNames = {
  id: 'Identificador', group: 'Grupo', student: 'Alumno', name: 'Nombre', title: 'Título',
  description: 'Descripción', date: 'Fecha', time: 'Hora', status: 'Estado', body: 'Contenido',
  notes: 'Notas', given: 'Nombre(s)', paternal: 'Apellido paterno', maternal: 'Apellido materno',
  listNumber: 'Número de lista', active: 'Activo', curp: 'CURP', guardian: 'Tutor', phone: 'Teléfono',
  birthDate: 'Fecha de nacimiento', kind: 'Tipo de actividad', school: 'Escuela', teacher: 'Docente',
  grades: 'Calificaciones', deliveries: 'Entregas', value: 'Valor', actions: 'Acciones',
  agreements: 'Acuerdos', followup: 'Seguimiento', assessment: 'Configuración de evaluaciones',
  category: 'Categoría', isTask: 'Es pendiente', done: 'Completado', pinned: 'Fijado', grade: 'Grado',
  strengths: 'Fortalezas', areasOpportunity: 'Áreas de oportunidad', fieldFollowup: 'Seguimiento por campo', recClassroom: 'Recomendaciones en el aula', recHome: 'Recomendaciones en casa', edited: 'Editada manualmente',
};

function driveFieldValue(field, value) {
  if (value === undefined || value === null || value === '') return '—';
  if (field === 'student') return esc(state.students.find(row => row.id === value)?.name || value);
  if (field === 'group') return esc(state.groups.find(row => row.id === value)?.name || value);
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'object') return '<pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>';
  return esc(value);
}

function driveFields(value, fields) {
  return '<dl>' + fields.map(field => '<dt>' + esc(driveFieldNames[field] || field) + '</dt><dd>'
    + driveFieldValue(field, value[field]) + '</dd>').join('') + '</dl>';
}

function driveConflictCard(conflict, index) {
  const values = conflict.versions.filter(version => version.value).map(version => version.value);
  const fields = [...new Set(values.flatMap(value => Object.keys(value)))];
  const differences = fields.filter(field => valueDiffers(field));
  function valueDiffers(field) {
    return values.length === 1 || new Set(values.map(value => driveCanonical(value[field]))).size > 1;
  }
  const versions = conflict.versions.map(version => {
    const title = version.id === 'restore' ? 'Conservar el registro' : version.id === 'delete' ? 'Confirmar la eliminación' : version.device;
    const displayTime = new Date(version.time).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
    return `<div class="drive-version"><h4>${esc(title)}</h4><p>${esc(displayTime)}</p>${
      version.value ? driveFields(version.value, differences) + (differences.length < fields.length
        ? '<details><summary>Ver registro completo</summary>' + driveFields(version.value, Object.keys(version.value)) + '</details>' : '')
        : '<p><strong>Registro eliminado</strong></p>'
    }<button class="${version.value ? '' : 'danger'}" data-drive-choice="${esc(version.id)}" data-drive-conflict="${index}">${version.value ? 'Conservar esta versión' : 'Confirmar eliminación'}</button></div>`;
  }).join('');
  return `<article class="drive-conflict"><h3>${esc(driveConflictTitle(conflict))}</h3>${conflict.cascade
    ? '<p>Este registro se eliminó en una computadora mientras la otra guardaba cambios relacionados. Puedes recuperarlo o confirmar la eliminación junto con esos cambios.</p>' : ''}
    <div class="drive-versions">${versions}</div></article>`;
}

function driveSyncPanel() {
  const button = (action, label, disabled, primary = false) => `<button data-drive-action="${action}" ${disabled ? 'disabled' : ''} ${primary ? 'class="primary"' : ''}>${label}</button>`;
  const unavailable = driveRunning || driveWorking || !navigator.onLine;
  const hasKey = Boolean(driveLedger?.key);
  const controls = hasKey
    ? (driveLoginNeeded ? button('connect', 'Volver a conectar Google Drive', unavailable, true) : button('sync', 'Sincronizar ahora', unavailable, true))
      + button('disconnect', 'Desconectar esta computadora', unavailable)
    : driveCanSetUp
      ? button('password', 'Configurar contraseña', unavailable, true) + button('connect', 'Cambiar cuenta de Google', unavailable)
      : button('connect', 'Conectar con Google Drive', unavailable, true);
  const summary = !navigator.onLine ? 'Sin conexión. Puedes seguir trabajando y los cambios se guardarán en esta computadora.'
    : driveMessage || (driveWorking ? 'Un momento…'
    : driveCompacting ? 'Compactando historial en Google Drive…'
    : driveRunning ? 'Sincronizando con Google Drive…'
    : driveLoginNeeded ? 'Vuelve a conectar tu cuenta para enviar y recibir cambios.'
    : hasKey ? driveLedger.pending.length || !driveLedger.initialized
      ? 'Hay cambios guardados en esta computadora pendientes de enviar.'
      : 'La Agenda está al día con Google Drive.'
    : driveCanSetUp ? 'Cuenta de Google conectada. Escribe la contraseña de sincronización para continuar.'
    : 'Conecta primero una computadora y después la otra. Usa la misma cuenta de Google y contraseña de sincronización en ambas.');
  const lastSync = hasKey && driveLedger.lastSync ? '<p>Último intercambio: '
    + esc(new Date(driveLedger.lastSync).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })) + '</p>' : '';
  return `<h2>Google Drive${hasKey ? ' · ' + esc(driveLedger.name) : ''}</h2>
    <p role="status">${esc(summary)}</p>${lastSync}<div class="actions">${controls}</div>`;
}

function driveSyncView() {
  const conflicts = driveConflicts();
  return pageHeading('Sincronización', 'Mantén al día tu Agenda de casa y de la escuela.')
    + '<section id="drive-panel" class="panel">' + driveSyncPanel() + '</section>'
    + (conflicts.length ? '<section class="panel"><h2>Cambios por revisar</h2><p>Elige la versión que se conservará en ambas computadoras.</p>'
      + conflicts.map(driveConflictCard).join('') + '</section>' : '')
    + '<p class="info">La Agenda cifra los cambios antes de enviarlos a Google Drive. El navegador recuerda la clave de cifrado para sincronizar al abrir la Agenda con conexión. Guarda la contraseña para vincular otra computadora.</p>';
}

function driveRefreshUI() {
  connection();
  const panel = $('#drive-panel');
  if (!panel) return;
  const focusedAction = panel.contains(document.activeElement) ? document.activeElement.dataset.driveAction : '';
  panel.innerHTML = driveSyncPanel();
  if (focusedAction) panel.querySelector('[data-drive-action="' + focusedAction + '"]')?.focus({ preventScroll: true });
}

async function driveResolve(button) {
  const conflict = driveConflicts()[Number(button.dataset.driveConflict)];
  if (!conflict) return;
  const choice = conflict.versions.find(version => version.id === button.dataset.driveChoice);
  if (!choice) return;
  const [collection] = JSON.parse(conflict.key);
  if (choice.value === null && ['groups', 'students'].includes(collection)) {
    const msg = '¿Confirmar la eliminación del registro y sus datos relacionados en ambas computadoras?';
    const ok = typeof confirmDialog === 'function' ? await confirmDialog(msg, { title: 'Confirmar eliminación', confirmLabel: 'Eliminar', danger: true }) : await Promise.resolve(typeof globalThis.confirm === 'function' ? globalThis.confirm(msg) : true);
    if (!ok) return;
  }
  const signature = conflict.versions.map(version => version.id + ':' + driveCanonical(version.value)).join('|');
  await driveInSaveQueue(async () => {
    const current = driveConflicts().find(item => item.key === conflict.key);
    if (current?.versions.map(version => version.id + ':' + driveCanonical(version.value)).join('|') !== signature) {
      toast('Las versiones cambiaron. Revísalas de nuevo.');
      return;
    }
    const ledger = structuredClone(driveLedger);
    driveResolveConflict(ledger, current, choice);
    await commitNotebook(driveProjectNotebook(ledger, state), ledger);
    render();
    ($('#main [data-drive-choice]') || $('#main [data-drive-action]'))?.focus({ preventScroll: true });
    toast('Versión elegida y guardada en esta computadora.');
    driveSchedule();
  }, true);
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-drive-action], button[data-drive-choice]');
  if (!button) return;
  const action = button.dataset.driveAction;
  try {
    if (button.dataset.driveChoice) return await driveResolve(button);
    if (action === 'sync') {
      flushTaskInputs();
      await saveQueue;
      return await driveSynchronize(true);
    }
    if (action === 'password') {
      modal('Contraseña de sincronización',
        '<p>Si esta es la primera computadora, crea una contraseña. En la segunda, escribe la misma.</p>'
        + field('Nombre de esta computadora', 'name', 'text', driveLedger?.name || '', 'required maxlength="60" placeholder="Casa o escuela"')
        + field('Contraseña (mínimo 12 caracteres)', 'password', 'password', '', 'required minlength="12" maxlength="1024" autocomplete="off"')
        + field('Confirmar contraseña', 'confirmation', 'password', '', 'required minlength="12" maxlength="1024" autocomplete="off"'),
        form => {
          if (!form.name.trim()) throw Error('Escribe un nombre para esta computadora.');
          if (form.password !== form.confirmation) throw Error('Las contraseñas no coinciden.');
          return driveLink(form.password, form.name.trim());
        }, 'Sincronización de Google Drive activada.');
      return;
    }
    if (action === 'connect') {
      driveWorking = true;
      driveMessage = '';
      driveRefreshUI();
      const { url } = await driveAuth('start');
      location.assign(url);
      return;
    }
    if (action === 'disconnect') {
      const msg = '¿Desconectar Google Drive de esta computadora? Podrás volver a vincularla para enviar los cambios pendientes.';
      const ok = typeof confirmDialog === 'function' ? await confirmDialog(msg, { title: 'Desconectar Google Drive', confirmLabel: 'Desconectar', danger: true }) : await Promise.resolve(typeof globalThis.confirm === 'function' ? globalThis.confirm(msg) : true);
      if (!ok) return;
      driveWorking = true;
      driveRefreshUI();
      await driveAuth('disconnect');
      await driveInSaveQueue(async () => {
        const ledger = structuredClone(driveLedger);
        ledger.key = null;
        await commitNotebook(state, ledger);
      }, true);
      driveSessionCache = null;
      driveLoginNeeded = false;
      driveCanSetUp = false;
      driveMessage = '';
    }
  } catch (error) {
    driveMessage = error.message || 'No se pudo completar la acción de Google Drive.';
    toast(driveMessage);
  } finally {
    driveWorking = false;
    if (action !== 'password') driveRefreshUI();
  }
});

function driveRefreshFromTab() {
  if (driveEditing()) return;
  driveInSaveQueue(async () => {
    if (driveEditing()) return;
    const saved = await readNotebook();
    if (saved.revision === notebookRevision) return;
    loadNotebook(saved);
    render();
  }).catch(() => {});
}

function driveStart() {
  if ('BroadcastChannel' in window) {
    driveChannel = new BroadcastChannel('agenda-digital-notebook');
    driveChannel.onmessage = driveRefreshFromTab;
  }
  const resume = () => { driveRefreshFromTab(); driveSchedule(300); };
  window.addEventListener('online', () => { driveRefreshUI(); resume(); });
  window.addEventListener('offline', () => driveRefreshUI());
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  $('#dialog').addEventListener('close', resume);
  $('#main').addEventListener('focusout', () => setTimeout(() => {
    driveRefreshFromTab();
    if (driveDeferred && !driveEditing()) driveSchedule(300);
  }, 0));
  setInterval(() => { if (!document.hidden && !driveRunning) driveSchedule(0); }, 60000);

  if (['#drive-conectado', '#drive-error'].includes(location.hash)) {
    const connected = location.hash === '#drive-conectado';
    history.replaceState(null, '', location.pathname + location.search);
    driveSessionCache = null;
    driveCanSetUp = connected && !driveLedger?.key;
    if (!connected) driveMessage = 'No se pudo conectar con Google Drive. Vuelve a intentarlo.';
    navigate('Sincronización');
  }
  driveSchedule(300);
}
