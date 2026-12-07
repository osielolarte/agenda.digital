import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import handler from './api/drive-auth.js';

function useEnvironment(t, variables) {
  for (const [key, value] of Object.entries(variables)) {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
}

async function request(method, path, headers = {}) {
  const response = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = body; },
  };
  await handler({ method, url: '/api/drive-auth' + path, headers }, response);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  return response;
}

test('OAuth identifica la configuración incompleta sin revelar valores', async t => {
  useEnvironment(t, {
    GOOGLE_CLIENT_ID: ' ',
    GOOGLE_CLIENT_SECRET: undefined,
    DRIVE_ORIGIN: 'https://agenda.ejemplo.test/api/drive-auth',
    DRIVE_SESSION_SECRET: 'secreto-de-prueba-invalido',
  });
  const response = await request('GET', '');
  assert.equal(response.statusCode, 503);
  assert.deepEqual(JSON.parse(response.body), {
    missing: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    invalid: ['DRIVE_ORIGIN', 'DRIVE_SESSION_SECRET'],
  });
  assert.doesNotMatch(response.body, /ejemplo\.test|secreto-de-prueba-invalido/);
  assert.equal(response.headers['Set-Cookie'], undefined);
});

test('OAuth valida origen y estado, protege la sesión y renueva acceso sin exponer el token de renovación', async t => {
  const origin = 'https://agenda.ejemplo.test';
  const appData = 'https://www.googleapis.com/auth/drive.appdata';
  const config = { GOOGLE_CLIENT_ID: 'client-test', GOOGLE_CLIENT_SECRET: 'secret-test', DRIVE_ORIGIN: origin, DRIVE_SESSION_SECRET: 'ab'.repeat(32) };
  useEnvironment(t, { ...config, DRIVE_ORIGIN: ' ' + origin + '/\n', DRIVE_SESSION_SECRET: config.DRIVE_SESSION_SECRET + '\n' });

  let challenge;
  let exchanges = 0;
  let revokedToken = null;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/revoke') {
      revokedToken = options.body.get('token');
      return new Response(null, { status: 200 });
    }
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    exchanges++;
    assert.equal(options.body.get('client_secret'), config.GOOGLE_CLIENT_SECRET);
    if (options.body.get('grant_type') === 'authorization_code') {
      assert.equal(options.body.get('redirect_uri'), origin + '/api/drive-auth');
      assert.equal(options.body.get('code'), 'google-code');
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge);
      return Response.json({ refresh_token: 'refresh-test', scope: appData });
    }
    assert.equal(options.body.get('grant_type') === 'refresh_token', true);
    assert.equal(options.body.get('refresh_token'), 'refresh-test');
    return Response.json({ access_token: 'access-test', expires_in: 3600 });
  });

  const sameOrigin = { origin, 'content-type': 'application/json' };
  const denied = await request('POST', '?action=start', { ...sameOrigin, origin: 'https://otro.test' });
  assert.equal(denied.statusCode, 403);
  assert.deepEqual(JSON.parse(denied.body), { reason: 'origin_mismatch' });

  const start = await request('POST', '?action=start', sameOrigin);
  assert.equal(start.statusCode, 200);
  const authorize = new URL(JSON.parse(start.body).url);
  assert.equal(authorize.host, 'accounts.google.com');
  assert.equal(authorize.searchParams.get('redirect_uri'), origin + '/api/drive-auth');
  assert.equal(authorize.searchParams.get('scope'), appData);
  assert.equal(authorize.searchParams.get('access_type'), 'offline');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  challenge = authorize.searchParams.get('code_challenge');
  const state = authorize.searchParams.get('state');
  assert.match(start.headers['Set-Cookie'], /^__Host-agenda-drive-state=.*; HttpOnly; SameSite=Lax; .*; Secure$/);
  const pending = { cookie: start.headers['Set-Cookie'].split(';')[0] };

  const invalid = await request('GET', '?code=google-code&state=invalid', pending);
  assert.equal(invalid.headers.Location, origin + '/#drive-error');
  assert.equal(exchanges, 0);
  const callback = await request('GET', '?code=google-code&state=' + state, pending);
  assert.equal(callback.headers.Location, origin + '/#drive-conectado');
  const [cleared, session] = callback.headers['Set-Cookie'];
  assert.match(cleared, /Max-Age=0/);
  assert.match(session, /^__Host-agenda-drive-session=.*; HttpOnly; SameSite=Lax; .*; Secure$/);
  assert.doesNotMatch(session, /refresh-test/);

  const withSession = { ...sameOrigin, cookie: session.split(';')[0] };
  const access = await request('POST', '?action=token', withSession);
  assert.deepEqual(JSON.parse(access.body), { accessToken: 'access-test', expiresIn: 3600 });
  assert.equal(exchanges, 2);
  const tampered = await request('POST', '?action=token', { ...withSession, cookie: withSession.cookie.replace(/=(.)./, '=$1!') });
  assert.equal(tampered.statusCode, 401);
  const disconnected = await request('POST', '?action=disconnect', withSession);
  assert.equal(disconnected.statusCode, 200);
  assert.equal(revokedToken, 'refresh-test');
  assert.ok(disconnected.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')));
  assert.equal((await request('POST', '?action=token', sameOrigin)).statusCode, 401);
});

test('disconnect limpia cookies locales incluso si la revocación remota en Google falla', async t => {
  const origin = 'https://agenda.ejemplo.test';
  useEnvironment(t, {
    GOOGLE_CLIENT_ID: 'client-test',
    GOOGLE_CLIENT_SECRET: 'secret-test',
    DRIVE_ORIGIN: origin,
    DRIVE_SESSION_SECRET: 'ab'.repeat(32),
  });
  let challenge;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/revoke') {
      throw Error('Fallo de red simulado');
    }
    assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge);
    return Response.json({ refresh_token: 'refresh-offline', scope: 'https://www.googleapis.com/auth/drive.appdata' });
  });
  const sameOrigin = { origin, 'content-type': 'application/json' };
  const start = await request('POST', '?action=start', sameOrigin);
  const authorize = new URL(JSON.parse(start.body).url);
  challenge = authorize.searchParams.get('code_challenge');
  const pending = { cookie: start.headers['Set-Cookie'].split(';')[0] };
  const callback = await request('GET', '?code=c&state=' + authorize.searchParams.get('state'), pending);
  const sessionCookie = callback.headers['Set-Cookie'][1].split(';')[0];

  const disconnected = await request('POST', '?action=disconnect', { ...sameOrigin, cookie: sessionCookie });
  assert.equal(disconnected.statusCode, 200);
  assert.ok(disconnected.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')));
});
