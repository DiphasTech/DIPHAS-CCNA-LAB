import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = Number(process.env.STAGE_E_PORT || 8103);
const BIDI_PORT = Number(process.env.STAGE_E_BIDI_PORT || 9237);
const PROFILE = process.env.STAGE_E_PROFILE || '/tmp/opencode/ff-stage-e-browser';
const BASE = `http://127.0.0.1:${PORT}`;
const APP_DIR = process.cwd() + '/app';
const sleep = ms => new Promise(r => setTimeout(r, ms));

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: APP_DIR, stdio: 'ignore' });
const firefox = spawn('firefox', ['--headless', '--disable-gpu', '--no-remote', '--profile', PROFILE, '--remote-debugging-port', String(BIDI_PORT), 'about:blank'], { stdio: 'ignore' });

let socket, nextId = 0, context = null;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${BIDI_PORT}/session`);
      await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('no ws')); });
      socket = ws;
      socket.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      return;
    } catch { await sleep(250); }
  }
  throw new Error('BiDi not ready');
}
function send(method, params = {}) { return new Promise(resolve => { const id = ++nextId; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) {
  const r = await send('script.evaluate', { expression: `(async()=>{ ${expression} })().then(v=>JSON.stringify(v===undefined?null:v))`, target: { context }, awaitPromise: true, returnByValue: true });
  if (r.type !== 'success') throw new Error(`${r.error}: ${r.message}`);
  return JSON.parse(r.result.result.value);
}
async function navigate(url) { await send('browsingContext.navigate', { context, url, wait: 'complete' }); }
async function waitFor(fnExpr, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await evaluate(`return (${fnExpr});`);
    if (ok) return ok;
    await sleep(250);
  }
  throw new Error('waitFor timeout: ' + fnExpr);
}
const results = [];
function check(cond, msg) { if (!cond) throw new Error(msg); results.push(msg); }

try {
  await connect();
  await send('session.new', { capabilities: { alwaysMatch: {} } });
  await send('script.addPreloadScript', { functionDeclaration: `() => { window.__stageEErrors=[]; window.addEventListener('error',e=>window.__stageEErrors.push(String(e.message))); window.addEventListener('unhandledrejection',e=>window.__stageEErrors.push(String(e.reason))); window.confirm=()=>true; window.prompt=()=>null; }` });
  const tree = await send('browsingContext.getTree', {});
  context = tree.result.contexts[0].context;
  await navigate(`${BASE}/index.html?no-sw=1#dashboard`);
  await waitFor(`document.querySelectorAll('#overviewCards .metric-card').length>=12 && !!document.getElementById('dashboardLevelGoal')`);

  // Dashboard integration
  const dash = await evaluate(`return { level: document.getElementById('dashboardLevelGoal').textContent, ach: document.getElementById('dashboardAchievements').textContent, next: document.getElementById('dashboardNextActivity').textContent };`);
  check(/Level 1/.test(dash.level) && /Total XP/.test(dash.level), 'dashboard shows level and XP');
  check(/No achievements/.test(dash.ach) || /UNLOCKED/.test(dash.ach), 'dashboard shows recent achievements');
  check(dash.next.length > 0, 'dashboard shows next learning activity');

  // Goal settings are profile-specific and persist locally
  const goalsUi = await evaluate(`
    document.querySelector('[data-page="settings"]').click();
    await new Promise(r=>setTimeout(r,200));
    const daily = document.getElementById('settingsDailyQuestions');
    const sessions = document.getElementById('settingsWeeklySessions');
    if (!daily || !sessions) return { missing:true };
    daily.value = '7'; sessions.value = '4';
    document.getElementById('settingsGoalsSave').click();
    await new Promise(r=>setTimeout(r,250));
    const d = window.__diphasDebug.getActiveData();
    return { daily: d.gamification.dailyGoals.questionsPerDay, sessions: d.gamification.weeklyGoals.sessionsPerWeek, feedback: document.getElementById('settingsGoalsFeedback').textContent };
  `);
  check(!goalsUi.missing && goalsUi.daily === 7 && goalsUi.sessions === 4 && /saved/i.test(goalsUi.feedback), 'goal settings save per-profile targets');

  // Genuine activity: configure and answer one real question in the browser
  const attempted = await evaluate(`
    const qs = window.__diphasQuestions || [];
    const q = qs.find(x => x.format === 'single-answer-mcq' && (x.options || []).length >= 2)
      || qs.find(x => (x.options || []).length >= 2);
    if (!q) return { noQuestion:true };
    document.querySelector('[data-page="practice"]').click();
    await new Promise(r=>setTimeout(r,250));
    const form = document.getElementById('prFilterForm');
    if (!form) return { noForm:true };
    document.getElementById('prCount').value = '1';
    const search = form.querySelector('[data-f="search"]');
    search.value = q.id;
    search.dispatchEvent(new Event('input',{bubbles:true}));
    document.getElementById('prStart').click();
    await new Promise(r=>setTimeout(r,500));
    const choice = document.querySelector('#sessionQuestion input[name="answerChoice"]');
    if (!choice) return { noChoice:true, active: !!document.querySelector('#sessionQuestion'), qid:q.id };
    choice.click();
    choice.dispatchEvent(new Event('change',{bubbles:true}));
    document.getElementById('sessionSubmit').click();
    await new Promise(r=>setTimeout(r,600));
    const data = window.__diphasDebug.getActiveData();
    return { attempts: data.attempts.length, xp: data.gamification.xpTotal, events: data.gamification.xpEvents.map(e=>e.key), active: !!document.querySelector('#sessionQuestion'), qid:q.id };
  `);
  check(!attempted.noQuestion && !attempted.noForm && !attempted.noChoice && attempted.attempts >= 1, `browser answer recorded as genuine attempt (${JSON.stringify(attempted)})`);
  check(attempted.events.some(k=>k.startsWith('attempt:')), 'attempt XP awarded in browser');

  // Duplicate XP prevention on reload
  const xpBeforeReload = attempted.xp;
  await send('browsingContext.reload', { context, wait: 'complete' });
  await waitFor(`!!document.getElementById('dashboardLevelGoal')`);
  const xpAfterReload = await evaluate(`return window.__diphasDebug.getActiveData().gamification.xpTotal;`);
  check(xpAfterReload === xpBeforeReload, 'duplicate XP prevented after refresh');

  // Session completion XP/achievement via debug-driven genuine session record
  const sessionXp = await evaluate(`
    const data = window.__diphasDebug.getActiveData();
    data.sessions.push({id:'stage-e-session-1', name:'Stage E Session', mode:'study', questionIds:['q1'], completedAt:new Date().toISOString(), status:'completed'});
    await window.__diphasDebug.saveActiveData();
    await window.__diphasRefreshGamification();
    const d2 = window.__diphasDebug.getActiveData();
    return { hasKey: d2.gamification.xpEvents.some(e=>e.key==='session:stage-e-session-1'), firstSession: d2.achievements.find(a=>a.id==='first-session')?.unlockedAt };
  `);
  check(sessionXp.hasKey && !!sessionXp.firstSession, `session completion XP and achievement persisted (${JSON.stringify(sessionXp)})`);

  // Exam completion XP
  const examXp = await evaluate(`
    const data = window.__diphasDebug.getActiveData();
    data.examinations.push({id:'stage-e-exam-1', name:'Stage E Exam', submittedAt:new Date().toISOString(), percentage:null, correct:0, incorrect:0, ungradable:1, gradable:0, total:1, elapsedMs:60000});
    await window.__diphasDebug.saveActiveData();
    await window.__diphasRefreshGamification();
    const d2 = window.__diphasDebug.getActiveData();
    return { hasKey: d2.gamification.xpEvents.some(e=>e.key==='exam:stage-e-exam-1'), firstExam: d2.achievements.find(a=>a.id==='first-exam')?.unlockedAt };
  `);
  check(examXp.hasKey && !!examXp.firstExam, 'exam completion XP and achievement persisted');

  // Achievements page
  await evaluate(`document.querySelector('[data-page="achievements"]').click(); await new Promise(r=>setTimeout(r,300)); return true;`);
  const achPage = await evaluate(`return { host: document.getElementById('achievementsHost').textContent, cards: document.querySelectorAll('#achievementsHost .metric-card').length };`);
  check(/Level \d+/.test(achPage.host) && /XP Rules/.test(achPage.host) && achPage.cards >= 10, 'achievements page renders XP, goals, badges and rules');

  // Analytics page + ungradable treatment + insufficient evidence
  await evaluate(`document.querySelector('[data-page="analytics"]').click(); await new Promise(r=>setTimeout(r,300)); return true;`);
  const analytics = await evaluate(`
    const data = window.__diphasDebug.getActiveData();
    const qs = window.__diphasQuestions;
    const q = qs.find(x=>x.verificationStatus==='UNVERIFIED');
    data.attempts.push({id:'stage-e-ungradable-1', questionId:q.id, grade:'UNGRADABLE', verificationStatusAtAttempt:'UNVERIFIED', timestamp:new Date().toISOString(), timeSpent:10});
    await window.__diphasDebug.saveActiveData();
    await window.__diphasRefreshGamification();
    document.querySelector('[data-page="analytics"]').click();
    await new Promise(r=>setTimeout(r,400));
    return { text: document.getElementById('analyticsHost').textContent, calendar: document.querySelectorAll('.activity-day').length, recos: document.querySelectorAll('[data-revision-start]').length };
  `);
  check(/Insufficient evidence/.test(analytics.text) && /Ungradable attempts are excluded/.test(analytics.text), 'analytics explains insufficient evidence and excludes ungradable');
  check(analytics.calendar === 28, '28-day Kampala activity calendar rendered');

  // Revision recommendation starts a real revision session
  const revision = await evaluate(`
    const data = window.__diphasDebug.getActiveData();
    const qs = window.__diphasQuestions;
    const q = qs.find(x=>x.verificationStatus==='UNVERIFIED');
    data.flags.push(q.id);
    await window.__diphasDebug.saveActiveData();
    await window.__diphasRefreshGamification();
    document.querySelector('[data-page="analytics"]').click();
    await new Promise(r=>setTimeout(r,300));
    const btn = document.querySelector('[data-revision-start]');
    if (!btn) return {noBtn:true};
    btn.click();
    await new Promise(r=>setTimeout(r,400));
    const started = { page: document.querySelector('.page:not(.hidden)')?.dataset.page, text: document.getElementById('sessionHost').textContent };
    if (!started.page || !document.getElementById('sessionFinish')) return { ...started, noFinish:true };
    document.getElementById('sessionFinish').click();
    await new Promise(r=>setTimeout(r,500));
    const d2 = window.__diphasDebug.getActiveData();
    const stored = JSON.parse(localStorage.getItem('diphas-ccna-lab:active-session') || 'null');
    return { ...started, summary: document.getElementById('sessionHost').textContent, firstRevision: d2.achievements.find(a=>a.id==='first-revision')?.unlockedAt || null, storedCompleted: stored?.completedAt || null, finishStillPresent: !!document.getElementById('sessionFinish'), errors: window.__stageEErrors };
  `);
  check(!revision.noBtn && !revision.noFinish && revision.page === 'practice' && /revision/i.test(revision.text), 'revision recommendation starts revision session');
  check(/Session complete/i.test(revision.summary || '') && !!revision.firstRevision, `revision session completion unlocks first-revision achievement (${JSON.stringify({ storedCompleted: revision.storedCompleted, finishStillPresent: revision.finishStillPresent, firstRevision: revision.firstRevision, errors: revision.errors })})`);

  // Profile isolation (new profile starts at level 1, no XP)
  const isolation = await evaluate(`
    document.querySelector('[data-page="profiles"]').click();
    await new Promise(r=>setTimeout(r,200));
    document.getElementById('newProfileName').value='Stage E Isolated';
    document.getElementById('createProfileBtn').click();
    await new Promise(r=>setTimeout(r,500));
    document.querySelector('[data-page="dashboard"]').click();
    await new Promise(r=>setTimeout(r,250));
    const d = window.__diphasDebug.getActiveData();
    return { xp: d.gamification.xpTotal, ach: d.achievements.filter(a=>a.unlockedAt).length, attempts: d.attempts.length };
  `);
  check(isolation.xp === 0 && isolation.ach === 0 && isolation.attempts === 0, 'XP/achievements isolated per profile');

  // Backup/restore compatibility: export data shape via localStorage persisted profile and reload
  await send('browsingContext.reload', { context, wait: 'complete' });
  await waitFor(`!!document.getElementById('dashboardLevelGoal')`);
  const noErrors = await evaluate(`return window.__stageEErrors;`);
  check(Array.isArray(noErrors) && noErrors.length === 0, `no runtime JS errors (${noErrors.length})`);

  console.log(JSON.stringify({ status: 'PASS', checks: results }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', error: error.message, completed: results }, null, 2));
  process.exitCode = 1;
} finally {
  try { if (socket && socket.readyState === WebSocket.OPEN) socket.close(); } catch {}
  try { firefox.kill('SIGKILL'); } catch {}
  try { server.kill('SIGKILL'); } catch {}
}
