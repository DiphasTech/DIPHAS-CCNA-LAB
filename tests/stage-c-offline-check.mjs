import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const APP_DIR = path.join(ROOT, 'app');
const PORT = Number(process.env.STAGE_C_OFFLINE_PORT || 8100);
const BIDI_PORT = Number(process.env.STAGE_C_OFFLINE_BIDI_PORT || 9233);
const PROFILE = process.env.STAGE_C_OFFLINE_PROFILE || '/tmp/opencode/ff-stage-c-offline';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: APP_DIR, stdio: 'ignore' });
const firefox = spawn('firefox', [
  '--headless', '--disable-gpu', '--no-remote', '--profile', PROFILE,
  '--remote-debugging-port', String(BIDI_PORT), 'about:blank'
], { stdio: 'ignore' });

let socket = null;
let nextId = 0;
let context = null;
const pending = new Map();

async function connect() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const candidate = new WebSocket(`ws://127.0.0.1:${BIDI_PORT}/session`);
      await new Promise((resolve, reject) => {
        candidate.onopen = resolve;
        candidate.onerror = () => reject(new Error('connection refused'));
      });
      socket = candidate;
      socket.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
          pending.get(message.id)(message);
          pending.delete(message.id);
        }
      };
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error('Firefox BiDi endpoint unavailable');
}

function send(method, params = {}) {
  return new Promise(resolve => {
    const id = ++nextId;
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const response = await send('script.evaluate', {
    expression: `(async () => { ${expression} })().then(value => JSON.stringify(value === undefined ? null : value))`,
    target: { context },
    awaitPromise: true,
    returnByValue: true
  });
  if (response.type !== 'success') throw new Error(`${response.error}: ${response.message}`);
  return JSON.parse(response.result.result.value);
}

const results = [];
function check(condition, message) {
  if (!condition) throw new Error(message);
  results.push(message);
}

try {
  await connect();
  await send('session.new', { capabilities: { alwaysMatch: {} } });
  const tree = await send('browsingContext.getTree', {});
  context = tree.result.contexts[0].context;
  await send('browsingContext.navigate', { context, url: `${BASE}/index.html#dashboard`, wait: 'complete' });

  let ready = false;
  let swState = null;
  for (let i = 0; i < 120; i += 1) {
    swState = await evaluate(`
      const keys = await caches.keys();
      const registration = await navigator.serviceWorker.getRegistration();
      const cache = await caches.open('diphas-ccna-lab-v5');
      const statusResponse = await cache.match('./offline-image-status.json');
      const status = statusResponse ? await statusResponse.json() : null;
      return { keys, hasRegistration: !!registration, hasActive: !!registration?.active, status };
    `);
    if (swState.keys.includes('diphas-ccna-lab-v5') && swState.status && swState.status.failed === 0) {
      ready = true;
      break;
    }
    await sleep(500);
  }
  check(ready, `service worker cache installed (${JSON.stringify(swState)})`);
  check(swState.status.total === 990, 'all 990 mapped exhibit images cached');

  server.kill('SIGKILL');
  await sleep(500);
  await send('browsingContext.reload', { context, wait: 'complete' });

  let offlineReady = false;
  let offlineState = null;
  for (let i = 0; i < 60; i += 1) {
    offlineState = await evaluate(`
      return {
        cards: document.querySelectorAll('#overviewCards .metric-card').length,
        rows: document.querySelectorAll('#libraryList .question-row').length,
        online: navigator.onLine,
        data: (window.__diphasQuestions || []).length
      };
    `);
    if (offlineState.cards >= 12 && offlineState.rows >= 50) { offlineReady = true; break; }
    await sleep(250);
  }
  check(offlineReady, `app reloaded from cache with server stopped (${JSON.stringify(offlineState)})`);
  check(offlineState.data === 1795, 'cached question dataset loaded offline');

  const cachedImage = await evaluate(`
    const manifest = await (await fetch('./data/offline-image-manifest.json')).json();
    const response = await caches.match(manifest[0]);
    return { path: manifest[0], cached: !!response, ok: response ? response.ok : false };
  `);
  check(cachedImage.cached && cachedImage.ok, 'mapped exhibit image served from offline cache');

  console.log(JSON.stringify({ status: 'PASS', checks: results, swState, offlineState, cachedImage }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', error: error.message, completed: results }, null, 2));
  process.exitCode = 1;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  firefox.kill('SIGKILL');
  server.kill('SIGKILL');
}
