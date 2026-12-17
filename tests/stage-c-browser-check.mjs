import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = Number(process.env.STAGE_C_BIDI_PORT || 9231);
const PROFILE = process.env.STAGE_C_BIDI_PROFILE || '/tmp/opencode/ff-stage-c-browser';
const BASE = process.env.STAGE_C_BASE_URL || 'http://127.0.0.1:8099';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });

const firefox = spawn('firefox', [
  '--headless', '--disable-gpu', '--no-remote', '--profile', PROFILE,
  '--remote-debugging-port', String(PORT), 'about:blank'
], { stdio: 'ignore' });

let socket = null;
let nextId = 0;
const pending = new Map();

async function connect() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const candidate = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
      await new Promise((resolve, reject) => {
        candidate.onopen = resolve;
        candidate.onerror = () => reject(new Error('WebSocket connection refused'));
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
  throw new Error('Firefox WebDriver BiDi endpoint did not become ready');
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

function check(condition, message) {
  if (!condition) throw new Error(message);
  results.push(message);
}

const results = [];
let context = null;

try {
  await connect();
  await send('session.new', { capabilities: { alwaysMatch: {} } });
  await send('script.addPreloadScript', {
    functionDeclaration: `() => {
      window.__stageCErrors = [];
      window.addEventListener('error', e => window.__stageCErrors.push(String(e.message)));
      window.addEventListener('unhandledrejection', e => window.__stageCErrors.push(String(e.reason)));
    }`
  });
  const tree = await send('browsingContext.getTree', {});
  context = tree.result.contexts[0].context;
  await send('browsingContext.navigate', {
    context,
    url: `${BASE}/index.html?no-sw=1#library`,
    wait: 'complete'
  });

  let ready = false;
  for (let i = 0; i < 40; i += 1) {
    const state = await evaluate(`return { rows: document.querySelectorAll('#libraryList .question-row').length, cards: document.querySelectorAll('#overviewCards .metric-card').length };`);
    if (state.rows >= 50 && state.cards >= 12) { ready = true; break; }
    await sleep(250);
  }
  check(ready, 'app bootstrapped and rendered library/dashboard');

  const shell = await evaluate(`
    return {
      nav: document.querySelectorAll('.nav-item').length,
      phases: document.querySelectorAll('#roadmapGrid .phase-card').length,
      domains: document.querySelectorAll('#domainGrid .domain-card').length,
      difficulty: document.querySelectorAll('#difficultyGrid .difficulty-card').length,
      revision: document.querySelectorAll('#revisionSections .revision-section').length,
      badges: document.querySelectorAll('#libraryList .status-unverified, #libraryList .status-incomplete').length,
      owner: document.querySelector('.print-footer')?.textContent || ''
    };`);
  check(shell.nav === 15, 'all 15 navigation sections present');
  check(shell.phases === 12, '12 roadmap phases rendered');
  check(shell.domains === 6, 'six official domains rendered');
  check(shell.difficulty === 5, 'five difficulty levels rendered');
  check(shell.revision >= 8, 'revision queues rendered');
  check(shell.badges > 0, 'verification status badges visible');
  check(shell.owner.includes('KUCHANA DIPHAS'), 'print footer branding present');

  const filtered = await evaluate(`
    const input = document.querySelector('#libFilterForm [data-f="search"]');
    input.value = 'OSPF';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 450));
    return {
      rows: document.querySelectorAll('#libraryList .question-row').length,
      text: document.getElementById('libraryList').textContent,
      summary: document.getElementById('librarySummary').textContent
    };`);
  check(filtered.rows > 0 && filtered.text.includes('OSPF'), 'library search filters live');

  const statusFilter = await evaluate(`
    const select = document.querySelector('#libFilterForm [data-f="verification"]');
    select.value = 'INCOMPLETE';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 250));
    return {
      rows: document.querySelectorAll('#libraryList .question-row').length,
      incompleteOnly: [...document.querySelectorAll('#libraryList .question-row')].every(row => row.textContent.includes('Incomplete'))
    };`);
  check(statusFilter.rows > 0 && statusFilter.incompleteOnly, 'verification filter isolates incomplete records');

  const details = await evaluate(`
    document.querySelector('#libraryList [data-action="details"]').click();
    await new Promise(r => setTimeout(r, 100));
    const visible = !document.getElementById('questionDetailOverlay').classList.contains('hidden');
    const text = document.getElementById('detailBody').textContent;
    document.getElementById('detailClose').click();
    return { visible, text };`);
  check(details.visible && details.text.includes('Source answer record'), 'question details modal opens');

  async function startSession(id) {
    return evaluate(`
      document.querySelector('[data-page="practice"]').click();
      const form = document.getElementById('prFilterForm');
      const input = form.querySelector('[data-f="search"]');
      const selects = [...form.querySelectorAll('select[data-f]')];
      selects.forEach(s => { s.value = 'ALL'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      form.querySelectorAll('input[type="checkbox"]').forEach(c => { c.checked = false; });
      input.value = ${JSON.stringify(id)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('prCount').value = '1';
      await new Promise(r => setTimeout(r, 200));
      document.getElementById('prStart').click();
      await new Promise(r => setTimeout(r, 250));
      return document.getElementById('sessionQuestion').textContent;`);
  }

  const mcqText = await startSession('DUMP-Q0001');
  const mcq = await evaluate(`
    return {
      rows: document.querySelectorAll('#sessionQuestion .choice-row').length,
      id: document.getElementById('sessionQuestion').textContent.includes('DUMP-Q0001')
    };`);
  check(mcq.rows === 4 && mcq.id, 'MCQ renderer preserved original options');
  const mcqSubmit = await evaluate(`
    document.querySelector('#sessionQuestion input[value="D"]').click();
    document.getElementById('sessionSubmit').click();
    await new Promise(r => setTimeout(r, 700));
    return document.getElementById('sessionFeedback').textContent;`);
  check(mcqSubmit.includes('Ungradable'), 'unverified MCQ is recorded as ungradable, not definitively graded');

  await startSession('DUMP-Q0015');
  const drag = await evaluate(`
    const chips = [...document.querySelectorAll('#sessionQuestion .pool-chip')];
    chips[0].click();
    document.querySelector('#sessionQuestion .drop-target').click();
    return {
      pool: chips.length,
      placed: document.querySelectorAll('#sessionQuestion .placed-chip').length,
      derived: document.getElementById('sessionQuestion').textContent.includes('Derived interactive study aid')
    };`);
  check(drag.pool === 6 && drag.placed === 1 && drag.derived, 'drag-and-drop renderer works with derived source exhibit bundle');

  await startSession('DUMP-Q0470');
  const ordering = await evaluate(`
    const chip = document.querySelector('#sessionQuestion .order-workspace .pool-chip');
    chip.click();
    const before = document.querySelector('#sessionQuestion .order-item').textContent;
    document.querySelector('#sessionQuestion .order-item [data-order="down"]').click();
    return {
      pool: document.querySelectorAll('#sessionQuestion .order-workspace .pool-chip').length,
      placed: document.querySelectorAll('#sessionQuestion .order-item').length,
      before
    };`);
  check(ordering.pool === 3 && ordering.placed === 1, 'ordering renderer works with source-derived sequence');

  await startSession('DUMP-Q0560');
  const matching = await evaluate(`
    return {
      targets: document.querySelectorAll('#sessionQuestion .drop-target').length,
      items: document.querySelectorAll('#sessionQuestion .pool-chip').length
    };`);
  check(matching.targets === 2 && matching.items === 5, 'matching renderer works with preserved answer-key bundle');

  const exhibit = await evaluate(`
    document.querySelector('[data-page="library"]').click();
    const status = document.querySelector('#libFilterForm [data-f="verification"]');
    status.value = 'ALL';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    const input = document.querySelector('#libFilterForm [data-f="search"]');
    input.value = 'DUMP-Q0003';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    document.querySelector('#libraryList [data-action="details"]').click();
    await new Promise(r => setTimeout(r, 100));
    const thumb = document.querySelector('#detailBody [data-exhibit-index]');
    if (!thumb) return { thumb: false };
    thumb.click();
    const opened = !document.getElementById('exhibitOverlay').classList.contains('hidden');
    document.getElementById('exhibitZoomIn').click();
    const zoom = document.getElementById('exhibitZoomLabel').textContent;
    document.getElementById('exhibitClose').click();
    document.getElementById('detailClose').click();
    return { thumb: true, opened, zoom };`);
  check(exhibit.thumb && exhibit.opened && exhibit.zoom === '125%', 'exhibit viewer opens and zooms');

  const theme = await evaluate(`
    const before = document.documentElement.dataset.theme;
    document.getElementById('themeToggle').click();
    return { before, after: document.documentElement.dataset.theme, saved: localStorage.getItem('diphas-ccna-lab:theme') };`);
  check(theme.before !== theme.after && theme.saved === theme.after, 'theme toggle persists locally');

  const viewport = await send('browsingContext.setViewport', {
    context,
    viewport: { width: 390, height: 844 }
  });
  check(viewport.type === 'success', 'mobile viewport applied');
  await sleep(300);
  const mobile = await evaluate(`
    return {
      menuDisplay: getComputedStyle(document.getElementById('menuBtn')).display,
      sidebarPosition: getComputedStyle(document.getElementById('sidebar')).position,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    };`);
  check(mobile.menuDisplay !== 'none', 'mobile navigation button visible');
  check(mobile.sidebarPosition === 'fixed', 'sidebar collapses for mobile');
  check(mobile.scrollWidth <= mobile.innerWidth + 2, 'no horizontal overflow at 390px width');
  await send('browsingContext.setViewport', { context, viewport: { width: 1440, height: 1000 } });

  const errors = await evaluate(`return window.__stageCErrors || [];`);
  check(errors.length === 0, `no runtime JavaScript errors (${errors.length})`);

  const result = { status: 'PASS', checks: results, browser: 'headless Firefox WebDriver BiDi', base: BASE };
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', error: error.message, completed: results }, null, 2));
  process.exitCode = 1;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  firefox.kill('SIGKILL');
}
