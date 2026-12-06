'use strict';

const driveCollections = {
  groups: ['id'],
  students: ['id'],
  attendance: ['group', 'student', 'date'],
  evaluations: ['id'],
  tasks: ['id'],
  records: ['id'],
  suspendedDays: ['group', 'date'],
  addressed: ['group', 'content', 'pda', 'date'],
  levels: ['group', 'student', 'content'],
};
const driveLocalFields = new Set(['version', 'active', 'lastBackupDate']);

function driveCanonical(value) {
  if (Array.isArray(value)) return '[' + value.map(item => driveCanonical(item ?? null)).join(',') + ']';
  if (value && typeof value === 'object') {
    const fields = Object.keys(value).filter(key => value[key] !== undefined).sort();
    return '{' + fields.map(key => JSON.stringify(key) + ':' + driveCanonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function driveRecordIdentity(collection, value) {
  const parts = driveCollections[collection].map(field => value[field]);
  return parts.some(part => part === undefined) ? [collection, 'anterior', driveCanonical(value)] : [collection, ...parts];
}

function driveNotebookRecords(notebook) {
  const rows = new Map();
  for (const collection of Object.keys(driveCollections)) {
    const items = ['addressed', 'levels'].includes(collection) ? notebook.curriculumProgress?.[collection] : notebook[collection];
    const occurrences = new Map();
    for (const value of items || []) {
      const parts = driveRecordIdentity(collection, value);
      const base = JSON.stringify(parts);
      const count = occurrences.get(base) || 0;
      occurrences.set(base, count + 1);
      rows.set(count ? JSON.stringify([...parts, count]) : base, value);
    }
  }
  for (const [field, value] of Object.entries(notebook)) {
    if (!driveLocalFields.has(field) && !Object.hasOwn(driveCollections, field) && field !== 'curriculumProgress' && value !== undefined) {
      rows.set(JSON.stringify(['metadata', field]), { value });
    }
  }
  if (notebook.curriculumProgress) {
    const { addressed, levels, ...metadata } = notebook.curriculumProgress;
    if (Object.keys(metadata).length) rows.set(JSON.stringify(['metadata', 'curriculumProgress']), { value: metadata });
  }
  return rows;
}

function driveNewLedger(account, name, key) {
  return {
    account, name, key, heads: new Map(), retired: new Set(), seen: new Set(),
    pending: [], upload: null, initialized: false, lastSync: null,
  };
}

function driveApplyEntries(ledger, entries) {
  for (const entry of entries) {
    let heads = ledger.heads.get(entry.key);
    if (!heads) ledger.heads.set(entry.key, heads = new Map());
    for (const parent of entry.parents) {
      ledger.retired.add(parent);
      heads.delete(parent);
    }
    if (!ledger.retired.has(entry.id)) heads.set(entry.id, entry);
  }
}

function driveRecordChange(ledger, key, value, previous, parents) {
  const entry = {
    id: crypto.randomUUID(), key, value, parents: parents.map(parent => parent.id),
    device: ledger.name, time: new Date().toISOString(),
  };
  if (value === null && previous) entry.previous = previous;
  driveApplyEntries(ledger, [entry]);
  ledger.pending.push(entry);
}

function driveTrackChanges(ledger, before, after) {
  const previous = driveNotebookRecords(before);
  const current = driveNotebookRecords(after);
  for (const key of new Set([...previous.keys(), ...current.keys()])) {
    const oldValue = previous.get(key) ?? null;
    const newValue = current.get(key) ?? null;
    const oldJSON = driveCanonical(oldValue);
    if (oldJSON === driveCanonical(newValue)) continue;
    const heads = Array.from(ledger.heads.get(key)?.values() || []);
    // Editing the visible version does not discard versions awaiting a decision.
    const parents = heads.length < 2 ? heads : heads.filter(head => driveCanonical(head.value) === oldJSON);
    driveRecordChange(ledger, key, newValue, oldValue, parents);
  }
}

function driveOrderedHeads(heads) {
  return [...heads].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function driveParents(key, value) {
  const [collection] = JSON.parse(key);
  const parents = [];
  if (collection !== 'metadata' && collection !== 'groups' && value.group) parents.push(JSON.stringify(['groups', value.group]));
  if (['attendance', 'records', 'levels'].includes(collection) && value.student) parents.push(JSON.stringify(['students', value.student]));
  return parents;
}

function driveReconcileFolios(ledger, records) {
  const byGroup = new Map();
  for (const record of records) {
    if (record.type !== 'Incidencias' || !record.folio || !record.id) continue;
    if (!byGroup.has(record.group)) byGroup.set(record.group, []);
    byGroup.get(record.group).push(record);
  }
  for (const incidents of byGroup.values()) {
    const reserved = new Set(incidents.map(incident => incident.folio));
    const used = new Set();
    let available = 1;
    // Two offline devices may assign the same next folio. Retain both incidents.
    incidents.sort((a, b) => a.folio - b.folio || String(a.id || '').localeCompare(String(b.id || ''), 'en'));
    for (const incident of incidents) {
      if (used.has(incident.folio)) {
        while (reserved.has(available)) available++;
        const previous = { ...incident };
        incident.folio = available++;
        const key = JSON.stringify(driveRecordIdentity('records', previous));
        const heads = Array.from(ledger.heads.get(key)?.values() || []);
        const parents = heads.filter(head => driveCanonical(head.value) === driveCanonical(previous));
        if (parents.length) driveRecordChange(ledger, key, incident, previous, parents);
      }
      used.add(incident.folio);
    }
  }
}

function driveProjection(ledger, before) {
  const visible = driveNotebookRecords(before);
  const rows = new Map();
  const conflicts = [];
  const dependentOnDeletion = new Map();
  for (const key of new Set([...visible.keys(), ...ledger.heads.keys()])) {
    const heads = driveOrderedHeads(ledger.heads.get(key)?.values() || []);
    if (!heads.length) continue;
    const versions = Array.from(new Map(heads.map(head => [driveCanonical(head.value), head])).values());
    const oldJSON = driveCanonical(visible.get(key) ?? null);
    const choice = versions.find(head => driveCanonical(head.value) === oldJSON) || versions[0];
    if (choice.value !== null) rows.set(key, choice.value);
    if (versions.length > 1) conflicts.push({ key, versions });
  }

  // Keep a concurrent dependent edit available even when another computer deleted its parent.
  const missing = new Set();
  for (const [key, value] of rows) {
    for (const parent of driveParents(key, value)) {
      if (rows.has(parent)) continue;
      const heads = driveOrderedHeads(ledger.heads.get(parent)?.values() || []);
      const live = heads.find(head => head.value !== null);
      const deletion = heads.find(head => head.previous);
      if (live || deletion) {
        rows.set(parent, live?.value || deletion.previous);
        if (!live) dependentOnDeletion.set(parent, deletion);
      } else if (heads.length || JSON.parse(key)[0] !== 'records'
          || JSON.parse(parent)[0] !== 'students' || value.type === 'ICE e IDAI') {
        missing.add(key);
      }
    }
  }
  for (const key of missing) rows.delete(key);
  for (const [key, deletion] of dependentOnDeletion) {
    conflicts.push({ key, cascade: true, versions: [
      { ...deletion, id: 'restore', value: deletion.previous }, { ...deletion, id: 'delete' },
    ] });
  }

  const notebook = { version: 1, active: before.active, groups: [], students: [], attendance: [], evaluations: [], tasks: [], records: [] };
  if (before.lastBackupDate !== undefined) notebook.lastBackupDate = before.lastBackupDate;
  for (const [key, value] of rows) {
    const [collection, field] = JSON.parse(key);
    if (collection === 'metadata') {
      if (field === 'curriculumProgress') Object.assign(notebook.curriculumProgress ??= { addressed: [], levels: [] }, structuredClone(value.value));
      else notebook[field] = structuredClone(value.value);
    } else if (['addressed', 'levels'].includes(collection)) {
      (notebook.curriculumProgress ??= { addressed: [], levels: [] })[collection].push(structuredClone(value));
    } else {
      (notebook[collection] ??= []).push(structuredClone(value));
    }
  }
  return { notebook, conflicts };
}

function driveResolveConflict(ledger, conflict, version) {
  const heads = Array.from(ledger.heads.get(conflict.key).values());
  const previous = heads.find(head => head.value)?.value || heads.find(head => head.previous)?.previous;
  if (version.value === null) {
    const deleted = new Set([conflict.key]);
    for (const collection of ['students', 'related']) {
      for (const [key, versions] of ledger.heads) {
        const isStudent = JSON.parse(key)[0] === 'students';
        if (deleted.has(key) || isStudent !== (collection === 'students')) continue;
        const dependent = Array.from(versions.values()).find(head =>
          head.value && driveParents(key, head.value).some(parent => deleted.has(parent)));
        if (!dependent) continue;
        driveRecordChange(ledger, key, null, dependent.value, Array.from(versions.values()));
        deleted.add(key);
      }
    }
  }
  driveRecordChange(ledger, conflict.key, version.value, previous, heads);
}

function driveBuildCompactedEntries(ledger, fileEntriesList) {
  const ancestorsByKey = new Map();
  for (const entries of fileEntriesList) {
    for (const entry of entries || []) {
      let ids = ancestorsByKey.get(entry.key);
      if (!ids) ancestorsByKey.set(entry.key, ids = new Set());
      ids.add(entry.id);
      for (const parent of entry.parents || []) ids.add(parent);
    }
  }
  const compacted = [];
  for (const [key, headMap] of ledger.heads) {
    if (!headMap.size) continue;
    const liveIds = new Set(headMap.keys());
    const ancestors = ancestorsByKey.get(key) || new Set();
    for (const head of driveOrderedHeads(headMap.values())) {
      const parentSet = new Set(head.parents || []);
      for (const id of ancestors) {
        if (!liveIds.has(id) && id !== head.id) parentSet.add(id);
      }
      const entry = { ...structuredClone(head), parents: [...parentSet].sort() };
      if (!driveValidEntry(entry)) throw Error('Entrada compactada inválida.');
      compacted.push(entry);
    }
  }
  return compacted.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function driveValidEntry(entry) {
  const isRevision = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
  if (!entry || !isRevision(entry.id) || !Array.isArray(entry.parents)
      || entry.parents.some(parent => !isRevision(parent) || parent === entry.id)
      || typeof entry.device !== 'string' || !entry.device.trim() || entry.device.length > 60
      || typeof entry.time !== 'string' || !Number.isFinite(Date.parse(entry.time))
      || typeof entry.key !== 'string') return false;
  const parts = JSON.parse(entry.key);
  if (!Array.isArray(parts) || JSON.stringify(parts) !== entry.key) return false;
  const [collection, field] = parts;
  const values = [entry.value, ...(entry.previous === undefined ? [] : [entry.previous])];
  if (values.some(value => value !== null && (!value || typeof value !== 'object' || Array.isArray(value)))) return false;
  if (collection === 'metadata') {
    return parts.length === 2 && typeof field === 'string' && field && !driveLocalFields.has(field)
      && !Object.hasOwn(driveCollections, field) && !['__proto__', 'prototype', 'constructor'].includes(field)
      && values.every(value => value === null || Object.hasOwn(value, 'value'))
      && (field !== 'curriculumProgress' || values.every(value => value === null || (value.value && typeof value.value === 'object'
        && !Array.isArray(value.value) && !Object.hasOwn(value.value, 'addressed') && !Object.hasOwn(value.value, 'levels'))));
  }
  return Object.hasOwn(driveCollections, collection) && values.some(value => value !== null)
    && values.every(value => {
      if (value === null) return true;
      const identity = driveRecordIdentity(collection, value);
      const ordinal = parts.at(-1);
      return entry.key === JSON.stringify(identity) || (Number.isInteger(ordinal) && ordinal > 0
        && entry.key === JSON.stringify([...identity, ordinal]));
    });
}
