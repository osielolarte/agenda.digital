import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import handler from './api/drive-auth.js';

test('OAuth valida origen y estado, protege la sesión y renueva acceso sin exponer el token de renovación', async t => {
  const origin = 'https://agenda.ejemplo.test';
  const appData = 'https://www.googleapis.com/auth/drive.appdata';
  const config = { GOOGLE_CLIENT_ID: 'client-test', GOOGLE_CLIENT_SECRET: 'secret-test', DRIVE_ORIGIN: origin, DRIVE_SESSION_SECRET: 'ab'.repeat(32) };
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }

  let challenge;
  let exchanges = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    exchanges++;
    assert.equal(options.body.get('client_secret'), config.GOOGLE_CLIENT_SECRET);
    if (options.body.get('grant_type') === 'authorization_code') {
      assert.equal(options.body.get('redirect_uri'), origin + '/api/drive-auth');
      assert.equal(options.body.get('code'), 'google-code');
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge);
      return Response.json({ refresh_token: 'refresh-test', scope: appData });
    }
    assert.equal(options.body.get('grant_type'), 'refresh_token');
    assert.equal(options.body.get('refresh_token'), 'refresh-test');
    return Response.json({ access_token: 'access-test', expires_in: 3600 });
  });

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
  const sameOrigin = { origin, 'content-type': 'application/json' };
  const denied = await request('POST', '?action=start', { ...sameOrigin, origin: 'https://otro.test' });
  assert.equal(denied.statusCode, 403);

  const start = await request('POST', '?action=start', sameOrigin);
  assert.equal(start.statusCode, 200);
  const authorize = new URL(JSON.parse(start.body).url);
  assert.equal(authorize.host, 'accounts.google.com');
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
  assert.ok(disconnected.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')));
  assert.equal((await request('POST', '?action=token', sameOrigin)).statusCode, 401);
});
