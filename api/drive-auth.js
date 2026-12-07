'use strict';

const { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } = require('node:crypto');

const scope = 'https://www.googleapis.com/auth/drive.appdata';
const appDataScopes = new Set([scope, 'https://www.googleapis.com/auth/drive.appfolder']);
const authPath = '/api/drive-auth';
const tokenURL = 'https://oauth2.googleapis.com/token';
const revokeURL = 'https://oauth2.googleapis.com/revoke';
const sessionAge = 60 * 60 * 24 * 180;
const stateAge = 60 * 10;

function configuration() {
  const variables = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DRIVE_ORIGIN', 'DRIVE_SESSION_SECRET'];
  const values = Object.fromEntries(variables.map(name => [name, process.env[name]?.trim() || '']));
  const missing = variables.filter(name => !values[name]);
  const invalid = [];
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, DRIVE_ORIGIN: origin, DRIVE_SESSION_SECRET: sessionSecret } = values;
  let url;
  try { url = new URL(origin); } catch {}
  const local = url?.hostname === 'localhost' && url.protocol === 'http:';
  if (origin && (!url || url.origin !== origin.replace(/\/$/, '') || (!local && url.protocol !== 'https:'))) {
    invalid.push('DRIVE_ORIGIN');
  }
  if (sessionSecret && !/^[a-f\d]{64}$/i.test(sessionSecret)) invalid.push('DRIVE_SESSION_SECRET');
  if (missing.length || invalid.length) return { error: { missing, invalid } };
  const prefix = local ? 'agenda-drive-' : '__Host-agenda-drive-';
  return {
    id, secret, origin: url.origin, local, session: prefix + 'session', state: prefix + 'state',
    key: Buffer.from(sessionSecret, 'hex'), redirect: url.origin + authPath,
  };
}

function seal(config, name, value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.key, iv);
  cipher.setAAD(Buffer.from(config.origin + ':' + name));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function unseal(config, name, value) {
  if (!value || value.length > 3800) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', config.key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(config.origin + ':' + name));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const result = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
    return result.expires > Date.now() ? result : null;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  return (req.headers.cookie || '').split(/;\s*/).find(cookie => cookie.startsWith(name + '='))?.slice(name.length + 1);
}

function cookie(config, name, value = '', age = 0) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.local ? '' : '; Secure'}`;
}

function sessionCookie(config, token) {
  const session = seal(config, config.session, { token, expires: Date.now() + sessionAge * 1000 });
  return cookie(config, config.session, session, sessionAge);
}

function json(res, status, body = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function redirect(res, config, success) {
  res.statusCode = 303;
  res.setHeader('Location', config.origin + '/#' + (success ? 'drive-conectado' : 'drive-error'));
  res.end();
}

async function googleToken(config, parameters) {
  const response = await fetch(tokenURL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, ...parameters }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok && data.error !== 'invalid_grant') throw Error('Google OAuth');
  return data;
}

module.exports = async function driveAuth(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const config = configuration();
    if (config.error) return json(res, 503, config.error);
    const query = new URL(req.url, config.origin).searchParams;
    const action = query.get('action');
    if (req.method === 'GET' && !action) {
      const pending = unseal(config, config.state, readCookie(req, config.state));
      const state = query.get('state') || '';
      const code = query.get('code');
      const cookies = [cookie(config, config.state)];
      let ok = false;
      if (pending && code && state.length === pending.state.length
          && Buffer.byteLength(state) === Buffer.byteLength(pending.state)
          && timingSafeEqual(Buffer.from(state), Buffer.from(pending.state))) {
        try {
          const data = await googleToken(config, {
            grant_type: 'authorization_code', code, code_verifier: pending.verifier, redirect_uri: config.redirect,
          });
          const granted = typeof data.scope === 'string' ? data.scope.trim().split(/\s+/) : [];
          if (typeof data.refresh_token === 'string' && granted.length && granted.every(item => appDataScopes.has(item))) {
            cookies.push(sessionCookie(config, data.refresh_token));
            ok = true;
          }
        } catch {}
      }
      res.setHeader('Set-Cookie', cookies);
      return redirect(res, config, ok);
    }
    if (req.method !== 'POST') return json(res, 405);
    if (req.headers.origin !== config.origin) return json(res, 403, { reason: 'origin_mismatch' });
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return json(res, 403);
    if (action === 'start') {
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(48).toString('base64url');
      const encrypted = seal(config, config.state, { state, verifier, expires: Date.now() + stateAge * 1000 });
      res.setHeader('Set-Cookie', cookie(config, config.state, encrypted, stateAge));
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: config.id, redirect_uri: config.redirect, response_type: 'code', scope,
        state, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account',
      });
      return json(res, 200, { url: url.href });
    }
    if (action === 'disconnect') {
      const session = unseal(config, config.session, readCookie(req, config.session));
      if (session?.token) {
        try {
          await fetch(revokeURL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: session.token }),
            signal: AbortSignal.timeout(8000),
          });
        } catch {}
      }
      res.setHeader('Set-Cookie', [cookie(config, config.session), cookie(config, config.state)]);
      return json(res, 200);
    }
    if (action !== 'token') return json(res, 404);
    const session = unseal(config, config.session, readCookie(req, config.session));
    if (!session) return json(res, 401);
    const data = await googleToken(config, { grant_type: 'refresh_token', refresh_token: session.token });
    if (data.error === 'invalid_grant') {
      res.setHeader('Set-Cookie', cookie(config, config.session));
      return json(res, 401);
    }
    if (typeof data.access_token !== 'string' || !Number.isFinite(data.expires_in)) return json(res, 502);
    if (typeof data.refresh_token === 'string') res.setHeader('Set-Cookie', sessionCookie(config, data.refresh_token));
    return json(res, 200, { accessToken: data.access_token, expiresIn: data.expires_in });
  } catch {
    return json(res, 502);
  }
};
