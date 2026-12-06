import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function findBrowserExecutable() {
  const candidates = [
    process.env.E2E_BROWSER,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw Error('No se encontró un navegador Chromium/Edge compatible (define E2E_BROWSER)');
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!relPath) relPath = 'index.html';
      const filePath = path.resolve(ROOT_DIR, relPath);
      if (!filePath.startsWith(ROOT_DIR + path.sep) && filePath !== path.join(ROOT_DIR, 'index.html')) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404).end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

function launchBrowser(executable, userDataDir) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-sandbox',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ];
    const proc = spawn(executable, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(Error(`Tiempo agotado esperando DevTools.\nStderr: ${stderr}`));
      }
    }, 15000);

    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8');
      const match = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, port: Number(match[2]), browserWs: match[1] });
      }
    });
    proc.on('exit', code => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(Error(`El navegador salió antes de iniciar DevTools (código ${code}).\nStderr: ${stderr}`));
      }
    });
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(Error(msg.error.message || JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.events.get(msg.method) || []) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw Error(`Error en navegador: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async navigateAndWait(url) {
    const loaded = new Promise(resolve => {
      const handler = () => {
        const list = this.events.get('Page.loadEventFired') || [];
        const idx = list.indexOf(handler);
        if (idx >= 0) list.splice(idx, 1);
        resolve();
      };
      this.on('Page.loadEventFired', handler);
    });
    await this.send('Page.navigate', { url });
    await loaded;
  }
  async reloadAndWait() {
    const loaded = new Promise(resolve => {
      const handler = () => {
        const list = this.events.get('Page.loadEventFired') || [];
        const idx = list.indexOf(handler);
        if (idx >= 0) list.splice(idx, 1);
        resolve();
      };
      this.on('Page.loadEventFired', handler);
    });
    await this.send('Page.reload', { ignoreCache: false });
    await loaded;
  }
  async waitFor(expression, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const value = await this.eval(expression);
      if (value) return value;
      await new Promise(r => setTimeout(r, 50));
    }
    throw Error(`Tiempo agotado esperando condición: ${expression}`);
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function runSmokeTests() {
  const browserPath = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-e2e-'));
  const { server, url } = await startStaticServer();
  let browserProc = null;
  let client = null;

  try {
    const launched = await launchBrowser(browserPath, userDataDir);
    browserProc = launched.proc;
    const targetsRes = await fetch(`http://127.0.0.1:${launched.port}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget?.webSocketDebuggerUrl, 'No se encontró una pestaña CDP');

    client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.connect();

    const pageErrors = [];
    client.on('Runtime.exceptionThrown', p => pageErrors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));
    client.on('Runtime.consoleAPICalled', p => {
      if (p.type === 'error') pageErrors.push(p.args.map(a => a.value ?? a.description ?? '').join(' '));
    });

    await client.send('Page.enable');
    await client.send('Runtime.enable');

    // 1. Load app and verify Service Worker registration + clean console
    await client.navigateAndWait(url);
    await client.waitFor(`Boolean(document.querySelector('#nav button') && document.querySelector('#main h1'))`);
    await client.waitFor(`navigator.serviceWorker.getRegistration().then(r => Boolean(r))`);
    assert.deepEqual(pageErrors, [], `Errores inesperados al cargar: ${pageErrors.join(' | ')}`);
    console.log('✓ E2E 1: carga inicial limpia y registro de Service Worker');

    // 2. Create a group and a student via UI modals, reload, verify IndexedDB persistence
    await client.eval(`document.querySelector('#new-group').click();`);
    await client.waitFor(`document.querySelector('#dialog')?.open`);
    await client.eval(`(() => {
      const f = document.querySelector('#form');
      f.elements.grade.value = '3';
      f.elements.section.value = 'B';
      f.elements.school.value = 'Escuela Hidalgo';
      f.elements.teacher.value = 'Mtra. Sofía';
      f.querySelector('button[type="submit"]').click();
    })()`);
    await client.waitFor(`!document.querySelector('#dialog')?.open && document.querySelector('#group option[value]')`);

    await client.eval(`document.querySelector('#nav button[data-page="Alumnos"]').click();`);
    await client.waitFor(`document.querySelector('[data-action="add-student"]')`);
    await client.eval(`document.querySelector('[data-action="add-student"]').click();`);
    await client.waitFor(`document.querySelector('#dialog')?.open`);
    await client.eval(`(() => {
      const f = document.querySelector('#form');
      f.elements.paternal.value = 'Morales';
      f.elements.given.value = 'Valentina';
      f.elements.guardian.value = 'Rosa Morales';
      f.elements.phone.value = '5511223344';
      f.querySelector('button[type="submit"]').click();
    })()`);
    await client.waitFor(`!document.querySelector('#dialog')?.open && document.body.innerText.includes('Morales Valentina')`);

    await client.reloadAndWait();
    await client.waitFor(`Boolean(document.querySelector('#nav button[data-page="Alumnos"]') && document.querySelector('#group')?.options?.length > 0 && document.body.innerText.includes('3.º B'))`);
    await client.eval(`document.querySelector('#nav button[data-page="Alumnos"]').click();`);
    await client.waitFor(`document.body.innerText.includes('Morales Valentina')`);
    console.log('✓ E2E 2: creación de grupo y alumno con persistencia en IndexedDB tras recargar');

    // 3. Toggle projection privacy mode and dark mode
    const uiState = await client.eval(`(() => {
      document.querySelector('#privacy-toggle').click();
      const select = document.querySelector('#color-mode');
      select.value = 'dark';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        privacy: document.documentElement.dataset.privacy,
        pressed: document.querySelector('#privacy-toggle').getAttribute('aria-pressed'),
        colorMode: document.documentElement.dataset.colorMode,
        storedMode: localStorage.getItem('agenda-color-mode'),
      };
    })()`);
    assert.equal(uiState.privacy, 'true');
    assert.equal(uiState.pressed, 'true');
    assert.equal(uiState.colorMode, 'dark');
    assert.equal(uiState.storedMode, 'dark');
    console.log('✓ E2E 3: modo privacidad y modo oscuro activos en DOM y localStorage');

    // 4. Unified print engine: printable guardians sign-in sheet
    await client.eval(`(() => {
      window.__e2ePrinted = false;
      window.print = () => { window.__e2ePrinted = true; };
      document.querySelector('[data-print-guardians]').click();
    })()`);
    await client.waitFor(`document.querySelector('#dialog')?.open`);
    await client.eval(`document.querySelector('#form button[type="submit"]').click();`);
    await client.waitFor(`window.__e2ePrinted === true && Boolean(document.querySelector('#attendance-print'))`);
    const printText = await client.eval(`document.querySelector('#attendance-print').innerText`);
    assert.match(printText, /Lista de asistencia y firmas/);
    assert.match(printText, /Morales Valentina/);
    assert.match(printText, /Rosa Morales/);
    await client.eval(`window.dispatchEvent(new Event('afterprint'));`);
    console.log('✓ E2E 4: motor único de impresión genera lista de firmas con print.js');

    // 5. Accessible confirmDialog opens and cancels cleanly without blocking alerts
    await client.eval(`document.querySelector('[data-edit]').click();`);
    await client.waitFor(`document.querySelector('#dialog')?.open && Boolean(document.querySelector('[data-delete-student]'))`);
    await client.eval(`document.querySelector('[data-delete-student]').click();`);
    await client.waitFor(`document.querySelector('#confirm-dialog')?.open`);
    await client.eval(`document.querySelector('#confirm-cancel').click();`);
    await client.waitFor(`!document.querySelector('#confirm-dialog')?.open`);
    await client.eval(`document.querySelector('#close').click();`);
    const stillExists = await client.eval(`document.body.innerText.includes('Morales Valentina')`);
    assert.equal(stillExists, true);
    assert.deepEqual(pageErrors, [], `Errores inesperados durante el recorrido E2E: ${pageErrors.join(' | ')}`);
    console.log('✓ E2E 5: confirmDialog accesible abre y cancela sin diálogos nativos bloqueantes');
  } finally {
    client?.close();
    if (browserProc && !browserProc.killed) {
      browserProc.kill();
    }
    server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    } catch {}
  }
}

runSmokeTests().catch(err => {
  console.error(err);
  process.exit(1);
});
