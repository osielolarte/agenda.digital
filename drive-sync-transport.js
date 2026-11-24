'use strict';

const driveAPI = 'https://www.googleapis.com';
const driveFileName = 'agenda-digital-sync-v1';
const driveBatchLimit = 3_500_000;
const drivePlainLimit = 21 * 1024 * 1024;
const driveEnvelopeLimit = 29 * 1024 * 1024;
const driveEncoder = new TextEncoder();

class DriveRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function driveRequest(url, options = {}) {
  try {
    return await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(25000), ...options });
  } catch {
    throw new DriveRequestError('No se pudo contactar con Google Drive. La Agenda volverá a intentarlo.', 0);
  }
}

async function driveAuth(action) {
  const response = await driveRequest('/api/drive-auth?action=' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (response.status === 401) throw new DriveRequestError('Vuelve a conectar tu cuenta de Google para sincronizar.', 401);
  if ([404, 503].includes(response.status)) {
    throw new DriveRequestError('Google Drive todavía no está configurado para esta versión de la Agenda.', response.status);
  }
  if (!response.ok) throw new DriveRequestError('No se pudo iniciar la sesión de Google Drive. Intenta de nuevo.', response.status);
  return response.json();
}

async function driveFetch(token, path, parameters, options = {}) {
  const url = new URL(path, driveAPI);
  url.search = new URLSearchParams(parameters);
  const response = await driveRequest(url, { ...options, headers: {
    ...options.headers, Authorization: 'Bearer ' + token,
  } });
  if (response.status === 401) throw new DriveRequestError('La sesión de Google Drive venció.', 401);
  if (response.status === 403) throw new DriveRequestError('Google Drive rechazó la solicitud. Revisa el acceso y el espacio de tu cuenta.', 403);
  if (!response.ok) throw new DriveRequestError('Google Drive no pudo completar la sincronización. La Agenda volverá a intentarlo.', response.status);
  return response;
}

async function driveAccount(token) {
  const response = await driveFetch(token, '/drive/v3/about', { fields: 'user(permissionId)' });
  const data = await response.json();
  if (typeof data.user?.permissionId !== 'string' || !data.user.permissionId) throw Error('Google Drive no identificó tu cuenta.');
  return data.user.permissionId;
}

async function driveList(token) {
  const files = new Set();
  let pageToken;
  do {
    const parameters = {
      spaces: 'appDataFolder', q: "trashed = false and name = '" + driveFileName + "'",
      fields: 'nextPageToken,incompleteSearch,files(id)', pageSize: '1000',
    };
    if (pageToken) parameters.pageToken = pageToken;
    const response = await driveFetch(token, '/drive/v3/files', parameters);
    const data = await response.json();
    if (data.incompleteSearch) throw Error('Google Drive devolvió una lista incompleta. La Agenda volverá a intentarlo.');
    for (const file of data.files || []) files.add(file.id);
    pageToken = data.nextPageToken;
  } while (pageToken);
  return files;
}

async function driveKey(password, account) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024) {
    throw Error('Usa una contraseña de entre 12 y 1024 caracteres.');
  }
  if (!crypto.subtle) throw Error('La sincronización cifrada requiere HTTPS o localhost.');
  const digest = await crypto.subtle.digest('SHA-256', driveEncoder.encode(driveFileName + ':' + account));
  return backupKey(password, new Uint8Array(digest));
}

function driveCipherParameters(id, iv) {
  return { name: 'AES-GCM', iv, additionalData: driveEncoder.encode(driveFileName + ':' + id), tagLength: 128 };
}

async function driveEncrypt(key, id, entries) {
  const plain = driveEncoder.encode(JSON.stringify(entries));
  if (plain.length > drivePlainLimit) throw Error('Un registro es demasiado grande para sincronizar con Google Drive.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(driveCipherParameters(id, iv), key, plain);
  return JSON.stringify({ version: 1, iv: backupBase64(iv), data: backupBase64(new Uint8Array(encrypted)) });
}

async function driveDecrypt(key, id, payload) {
  try {
    const envelope = JSON.parse(payload);
    if (envelope?.version !== 1) throw Error();
    const iv = backupBytes(envelope.iv, 16);
    const data = backupBytes(envelope.data, driveEnvelopeLimit);
    if (iv.length !== 12 || data.length < 16 || data.length > drivePlainLimit + 16) throw Error();
    const text = await crypto.subtle.decrypt(driveCipherParameters(id, iv), key, data);
    const entries = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(text));
    validateBackupIds(entries);
    if (!Array.isArray(entries) || !entries.every(driveValidEntry)) throw Error();
    return entries;
  } catch {
    throw Error('No se pudieron abrir los cambios de Drive. Comprueba que usas la misma contraseña en ambas computadoras y que los archivos estén intactos.');
  }
}

async function driveDownload(token, key, id) {
  const response = await driveFetch(token, '/drive/v3/files/' + encodeURIComponent(id), { alt: 'media' });
  if (Number(response.headers.get('Content-Length')) > driveEnvelopeLimit) throw Error('Un archivo de sincronización supera el tamaño permitido.');
  const payload = await response.text();
  if (payload.length > driveEnvelopeLimit) throw Error('Un archivo de sincronización supera el tamaño permitido.');
  return driveDecrypt(key, id, payload);
}

function driveUploadCount(entries) {
  let bytes = 2;
  let count = 0;
  for (const entry of entries) {
    const length = driveEncoder.encode(JSON.stringify(entry)).length + (count ? 1 : 0);
    if (bytes + length > driveBatchLimit) {
      if (!count) {
        if (bytes + length > drivePlainLimit) throw Error('Un registro es demasiado grande para sincronizar con Google Drive.');
        return 1;
      }
      break;
    }
    bytes += length;
    count++;
  }
  return count;
}

async function driveGenerateId(token) {
  const response = await driveFetch(token, '/drive/v3/files/generateIds', { count: '1', space: 'appDataFolder' });
  const [id] = (await response.json()).ids || [];
  if (typeof id !== 'string' || !id) throw Error('Google Drive no asignó un identificador para guardar los cambios.');
  return id;
}

async function driveUpload(token, key, id, entries) {
  const payload = await driveEncrypt(key, id, entries);
  const metadata = { id, name: driveFileName, parents: ['appDataFolder'], mimeType: 'application/json' };
  const path = '/upload/drive/v3/files';
  try {
    if (payload.length >= 4_700_000) {
      const response = await driveFetch(token, path, { uploadType: 'resumable', fields: 'id' }, {
        method: 'POST', body: JSON.stringify(metadata),
        headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/json' },
      });
      const location = response.headers.get('Location');
      const session = location && new URL(location);
      if (!session || session.origin !== driveAPI || session.pathname !== path || !session.searchParams.has('upload_id')) {
        throw Error('Google Drive no devolvió una sesión válida para subir un registro grande.');
      }
      await driveFetch(token, path, session.searchParams, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: payload, signal: AbortSignal.timeout(60000),
      });
    } else {
      const boundary = 'agenda_' + crypto.randomUUID();
      const body = [
        '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
        '--' + boundary, 'Content-Type: application/json', '', payload, '--' + boundary + '--', '',
      ].join('\r\n');
      await driveFetch(token, path, { uploadType: 'multipart', fields: 'id' }, {
        method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body,
      });
    }
  } catch (error) {
    if (error.status !== 409) throw error;
    const stored = await driveDownload(token, key, id);
    if (driveCanonical(stored) !== driveCanonical(entries)) throw Error('Drive devolvió un archivo distinto del cambio pendiente.');
  }
}
