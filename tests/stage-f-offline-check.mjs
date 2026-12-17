import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const APP_DIR = path.join(ROOT, 'app');
const PORT = Number(process.env.STAGE_F_OFFLINE_PORT || 8103);
const BIDI_PORT = Number(process.env.STAGE_F_OFFLINE_BIDI_PORT || 9238);
const PROFILE = process.env.STAGE_F_OFFLINE_PROFILE || '/tmp/opencode/ff-stage-f-offline';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: APP_DIR, stdio: 'ignore' });
const firefox = spawn('firefox', ['--headless', '--disable-gpu', '--no-remote', '--profile', PROFILE, '--remote-debugging-port', String(BIDI_PORT), 'about:blank'], { stdio: 'ignore' });

let socket = null;
let nextId = 0;
let context = null;
const pending = new Map();

async function connect() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const candidate = new WebSocket(`ws://127.0.0.1:${BIDI_PORT}/session`);
      await new Promise((resolve, reject) => { candidate.onopen = resolve; candidate.onerror = () => reject(new Error('no ws')); });
      socket = candidate;
      socket.onmessage = event => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } };
      return;
    } catch { await sleep(250); }
  }
  throw new Error('Firefox BiDi unavailable');
}
function send(method, params = {}) {
  return new Promise(resolve => { const id = ++nextId; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const response = await send('script.evaluate', {
    expression: `(async () => { ${expression} })().then(value => JSON.stringify(value === undefined ? null : value)).catch(e => JSON.stringify({__error:e.message}))`,
    target: { context },
    awaitPromise: true,
    returnByValue: true
  });
  if (response.type !== 'success') throw new Error(`${response.error}: ${response.message}`);
  const value = JSON.parse(response.result.result.value);
  if (value && value.__error) throw new Error(value.__error);
  return value;
}
function check(condition, message) { if (!condition) throw new Error(message); results.push(message); }
const results = [];

try {
  await connect();
  await send('session.new', { capabilities: { alwaysMatch: {} } });
  const tree = await send('browsingContext.getTree', {});
  context = tree.result.contexts[0].context;
  await send('browsingContext.navigate', { context, url: `${BASE}/index.html#dashboard`, wait: 'complete' });

  let swState = null;
  let ready = false;
  for (let i = 0; i < 160; i += 1) {
    swState = await evaluate(`
      const keys = await caches.keys();
      const cache = await caches.open('diphas-ccna-lab-v5');
      const statusResponse = await cache.match('./offline-image-status.json');
      const status = statusResponse ? await statusResponse.json() : null;
      return { keys, status, exportUtils: !!(await cache.match('./js/core/export-utils.js')), exportCenter: !!(await cache.match('./js/ui/export-center.js')) };
    `);
    if (swState.keys.includes('diphas-ccna-lab-v5') && swState.status?.failed === 0 && swState.exportUtils && swState.exportCenter) { ready = true; break; }
    await sleep(500);
  }
  check(ready, `SW v5 cached app + Stage F modules (${JSON.stringify(swState)})`);
  check(swState.status.total === 990 && swState.status.cached === 990, 'all 990 exhibit images cached after SW update');

  server.kill('SIGKILL');
  await sleep(500);
  await send('browsingContext.reload', { context, wait: 'complete' });
  await send('browsingContext.navigate', { context, url: `${BASE}/index.html#exports`, wait: 'complete' });

  let offline = null;
  let offlineReady = false;
  for (let i = 0; i < 80; i += 1) {
    offline = await evaluate(`
      return {
        data: (window.__diphasQuestions || []).length,
        exportPage: !document.getElementById('page-exports')?.classList.contains('hidden'),
        buttons: ['exportProgressJsonBtn','exportProgressCsvBtn','exportProgressPrintBtn','exportExamJsonBtn','exportRevisionJsonBtn'].every(id => !!document.getElementById(id)),
        cards: document.querySelectorAll('#overviewCards .metric-card').length
      };
    `);
    if (offline.data === 1795 && offline.exportPage && offline.buttons && offline.cards >= 12) { offlineReady = true; break; }
    await sleep(250);
  }
  check(offlineReady, `Export Centre loaded offline with server stopped (${JSON.stringify(offline)})`);

  const exported = await evaluate(`
    window.__offlineExports = [];
    URL.createObjectURL = blob => { const id='offline-blob-'+window.__offlineExports.length; const rec={id, text:''}; window.__offlineExports.push(rec); blob.text().then(text=>{rec.text=text;}); return id; };
    HTMLAnchorElement.prototype.click = function(){ const rec = window.__offlineExports.find(x => x.id === (this.getAttribute('href') || this.href)); if(rec) rec.download = this.download; };
    window.print = () => {};
    const q = window.__diphasQuestions[0];
    const data = window.__diphasDebug.getActiveData();
    data.attempts.push({ id:'offline-attempt', questionId:q.id, grade:'UNGRADABLE', verificationStatusAtAttempt:q.verificationStatus, timestamp:new Date().toISOString(), timeSpent:5, mode:'study' });
    await window.__diphasDebug.saveActiveData();
    document.getElementById('exportProgressJsonBtn').click();
    document.getElementById('exportProgressCsvBtn').click();
    await new Promise(r=>setTimeout(r,500));
    const jsonItem = window.__offlineExports.find(x => (x.download||'').endsWith('.json'));
    const csvItem = window.__offlineExports.find(x => (x.download||'').endsWith('.csv'));
    const json = jsonItem ? JSON.parse(jsonItem.text) : null;
    return { json, csv: csvItem?.text || '', downloadNames: window.__offlineExports.map(x=>x.download).filter(Boolean) };
  `);
  check(exported.json?.totals?.available === 1795 && exported.json?.totals?.attempted >= 1, 'offline progress JSON contains real dataset/attempt records');
  check(exported.csv.includes('offline-attempt') || exported.csv.includes('total,available'), 'offline progress CSV generated from local records');
  check(exported.downloadNames.length >= 2, 'offline downloads created');

  const cachedModules = await evaluate(`
    const utils = await import('./js/core/export-utils.js');
    const center = await import('./js/ui/export-center.js');
    return { utils: typeof utils.toCsv === 'function' && typeof utils.renderReportHtml === 'function', center: typeof center.buildLearningProgressExport === 'function' };
  `);
  check(cachedModules.utils && cachedModules.center, 'Stage F export modules import from offline cache');

  console.log(JSON.stringify({ status: 'PASS', checks: results, swState, offline }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', error: error.message, completed: results }, null, 2));
  process.exitCode = 1;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  firefox.kill('SIGKILL');
  server.kill('SIGKILL');
}
