import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = Number(process.env.STAGE_F_PORT || 8102);
const BIDI_PORT = Number(process.env.STAGE_F_BIDI_PORT || 9237);
const PROFILE = process.env.STAGE_F_PROFILE || '/tmp/opencode/ff-stage-f-browser';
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
  throw new Error('Firefox BiDi unavailable');
}
function send(method, params = {}) {
  return new Promise(resolve => { const id = ++nextId; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const r = await send('script.evaluate', { expression: `(async () => { ${expression} })().then(v => JSON.stringify(v === undefined ? null : v)).catch(e => JSON.stringify({__error:e.message, stack:String(e.stack||'')}))`, target: { context }, awaitPromise: true, returnByValue: true });
  if (r.type !== 'success') throw new Error(`${r.error}: ${r.message}`);
  const v = JSON.parse(r.result.result.value);
  if (v && v.__error) throw new Error(v.__error + '\n' + (v.stack || ''));
  return v;
}
function check(cond, msg) { if (!cond) throw new Error(msg); results.push(msg); }
const results = [];

try {
  await connect();
  await send('session.new', { capabilities: { alwaysMatch: {} } });
  await send('script.addPreloadScript', {
    functionDeclaration: `() => {
      window.__stageFErrors = [];
      window.addEventListener('error', e => window.__stageFErrors.push(String(e.message)));
      window.addEventListener('unhandledrejection', e => window.__stageFErrors.push(String(e.reason)));
    }`
  });
  const tree = await send('browsingContext.getTree', {});
  context = tree.result.contexts[0].context;
  await send('browsingContext.navigate', { context, url: `${BASE}/index.html?no-sw=1#dashboard`, wait: 'complete' });

  // wait for app ready
  let ready = null;
  for (let i = 0; i < 120; i++) {
    ready = await evaluate(`return {cards: document.querySelectorAll('#overviewCards .metric-card').length, rows: document.querySelectorAll('#libraryList .question-row').length, q:(window.__diphasQuestions||[]).length, active: document.querySelector('#profileSelect')?.value || null};`);
    if (ready.cards >= 12 && ready.q === 1795) break;
    await sleep(250);
  }
  check(ready.q === 1795, 'dataset loaded (1795)');
  check(ready.cards >= 12, 'dashboard rendered');

  // Seed real records in active profile (KUCHANA DIPHAS) without touching any existing user browser profile.
  const seeded = await evaluate(`
    const q = (window.__diphasQuestions||[]).find(x => x.verificationStatus === 'UNVERIFIED' && x.format === 'single-answer-mcq' && (x.options||[]).length>=2);
    const q2 = (window.__diphasQuestions||[]).find(x => x.id !== q.id && x.verificationStatus === 'UNVERIFIED');
    const data = window.__diphasDebug.getActiveData();
    data.bookmarks = [q.id];
    data.flags = [q.id];
    data.personalNotes[q.id] = 'Stage F export note';
    data.attempts.push({ id:'a1', questionId:q.id, grade:'UNGRADABLE', verificationStatusAtAttempt:q.verificationStatus, sourceKeyMatch:false, timestamp:'2026-12-17T10:00:00Z', timeSpent:30, mode:'study' });
    data.sessions.push({ id:'s1', status:'completed', completedAt:'2026-12-17T10:05:00Z', updatedAt:'2026-12-17T10:05:00Z', questionIds:[q.id,q2.id], answers:{}, elapsedSeconds:120, mode:'study' });
    data.examinations.push({ id:'exam-seeded-1', name:'Seeded Exam', submittedAt:'2026-12-17T10:10:00Z', startedAt:'2026-12-17T09:40:00Z', config:{mode:'full'}, questionIds:[q.id,q2.id], total:2, answered:1, correct:0, incorrect:0, unanswered:1, ungradable:1, gradable:0, percentage:null, rawScoreDisplay:'0/2', gradableScoreDisplay:'N/A', durationMs:1800000, elapsedMs:120000, overtimeMs:0, flags:[q.id], questionTimes:{[q.id]:30}, results:[{questionId:q.id, grade:'UNGRADABLE', verificationStatus:q.verificationStatus, sourceKeyMatch:false, selected:{type:'choices',selected:[q.options[0].letter]}, definitive:false, ungradableReason:'Not graded: verification status is UNVERIFIED.', isUnanswered:false},{questionId:q2.id, grade:'UNANSWERED', verificationStatus:q2.verificationStatus, sourceKeyMatch:null, selected:null, definitive:false, ungradableReason:'Unanswered.', isUnanswered:true}], breakdown:{domain:[],difficulty:[],format:[],verification:[]} });
    await window.__diphasDebug.saveActiveData();
    await window.__diphasDebug.refreshAll();
    return {q:q.id,q2:q2.id,name:window.__diphasDebug.getActiveData().name,attempts:window.__diphasDebug.getActiveData().attempts.length,exams:window.__diphasDebug.getActiveData().examinations.length,bookmarks:window.__diphasDebug.getActiveData().bookmarks.length};
  `);
  check(seeded.attempts >= 1 && seeded.exams >= 1 && seeded.bookmarks === 1, 'seeded real records in active profile');

  // Capture downloads/printable reports
  const captured = await evaluate(`
    window.__exports = []; window.__printed = [];
    URL.createObjectURL = (blob) => {
      const id = 'blobtest-' + window.__exports.length;
      const rec = {id, url:id, text:'', size:blob.size, type:blob.type, download:'', opened:false};
      window.__exports.push(rec);
      blob.text().then(text => { rec.text = text; rec.size = blob.size; rec.type = blob.type; }).catch(()=>{});
      return id;
    };
    HTMLAnchorElement.prototype.click = function(){
      const href = this.getAttribute('href') || this.href;
      const rec = window.__exports.find(x => x.url === href || x.id === href);
      if (rec) { rec.download = this.download || rec.download; rec.clicked = true; }
      else { window.__exports.push({id:'a-'+window.__exports.length, url:href, download:this.download||'', clicked:true, text:'', type:'', size:0}); }
    };
    window.open = (url) => {
      const rec = window.__exports.find(x => x.url === url || x.id === url);
      if (rec) rec.opened = true;
      else window.__exports.push({id:'o-'+window.__exports.length, url, opened:true, text:'', download:'', type:'text/html'});
      return { closed:false, document:{}, location:{} };
    };
    window.print = () => { window.__printed.push(true); };
    return true;
  `);
  check(captured === true, 'export capture hooks installed');

  // Export progress JSON/CSV/print
  await evaluate(`location.hash='#exports'; window.dispatchEvent(new HashChangeEvent('hashchange')); await new Promise(r=>setTimeout(r,200)); return true;`);
  const exportsUi = await evaluate(`return {meta:document.getElementById('exportCenterMeta')?.textContent||'', hasExamOption: !!document.querySelector('#exportExamSelect option')?.value, btns:['exportProgressJsonBtn','exportProgressCsvBtn','exportProgressPrintBtn','exportExamJsonBtn','exportExamCsvBtn','exportExamPrintBtn','exportExamHistoryCsvBtn','exportRevisionJsonBtn','exportRevisionCsvBtn','exportRevisionPrintBtn'].map(id=>!!document.getElementById(id))};`);
  check(exportsUi.hasExamOption, 'export centre shows exam record');
  check(exportsUi.btns.every(Boolean), 'export centre buttons present');

  await evaluate(`document.getElementById('exportProgressJsonBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportProgressCsvBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportProgressPrintBtn').click(); await new Promise(r=>setTimeout(r,300)); return window.__exports.length;`);
  await evaluate(`document.getElementById('exportExamJsonBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportExamCsvBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportExamPrintBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportExamHistoryCsvBtn').click(); await new Promise(r=>setTimeout(r,300)); return window.__exports.length;`);
  await evaluate(`document.getElementById('exportRevisionJsonBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportRevisionCsvBtn').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('exportRevisionPrintBtn').click(); await new Promise(r=>setTimeout(r,300)); return window.__exports.length;`);

  const exported = await evaluate(`
    await new Promise(r=>setTimeout(r,500));
    const items = window.__exports;
    const byDownload = name => items.find(x => (x.download||'').includes(name) && x.text);
    const progressJson = byDownload('learning-progress') && byDownload('learning-progress.json') ? byDownload('learning-progress.json') : items.find(x => (x.download||'').includes('learning-progress') && (x.download||'').endsWith('.json'));
    const progressCsv = items.find(x => (x.download||'').includes('learning-progress') && (x.download||'').endsWith('.csv'));
    const examJson = items.find(x => (x.download||'').includes('exam-report-exam-seeded-1') && (x.download||'').endsWith('.json'));
    const examCsv = items.find(x => (x.download||'').includes('exam-report-exam-seeded-1') && (x.download||'').endsWith('.csv'));
    const historyCsv = items.find(x => (x.download||'').includes('exam-history') && (x.download||'').endsWith('.csv'));
    const revJson = items.find(x => (x.download||'').includes('revision-mistakes') && (x.download||'').endsWith('.json'));
    const revCsv = items.find(x => (x.download||'').includes('revision-mistakes') && (x.download||'').endsWith('.csv'));
    const printable = items.filter(x => String(x.download||'').endsWith('.html') || x.opened === true || String(x.url||'').startsWith('blob'));
    function parseJson(item){ try { return JSON.parse(item?.text||'null'); } catch { return null; } }
    return {
      progressJson: parseJson(progressJson),
      progressCsv: progressCsv?.text || '',
      examJson: parseJson(examJson),
      examCsv: examCsv?.text || '',
      historyCsv: historyCsv?.text || '',
      revJson: parseJson(revJson),
      revCsv: revCsv?.text || '',
      printableCount: printable.length,
      downloads: items.filter(x=>x.download).map(x=>x.download)
    };
  `);
  check(exported.progressJson?.totals?.available === 1795, 'progress JSON contains real total (1795)');
  check(exported.progressJson?.profile?.name === 'KUCHANA DIPHAS', 'progress JSON contains active profile name');
  check(exported.progressJson?.totals?.attempted >= 1, 'progress JSON contains real attempt count');
  check(exported.progressCsv.includes('KUCHANA DIPHAS') || exported.progressCsv.includes('total'), 'progress CSV generated');
  check(exported.examJson?.exam?.id === 'exam-seeded-1', 'exam JSON contains correct exam record');
  check(Array.isArray(exported.examJson?.rows) && exported.examJson.rows.length === 2, 'exam JSON contains per-question rows');
  check(exported.examCsv.includes('exam-seeded-1') && exported.examCsv.includes('UNGRADABLE'), 'exam CSV contains correct underlying records');
  check(exported.historyCsv.includes('exam-seeded-1'), 'exam history CSV contains seeded exam');
  check(exported.revJson?.counts?.bookmarked === 1, 'revision JSON contains bookmark count');
  check(exported.revJson?.notes?.[0]?.note === 'Stage F export note', 'revision JSON contains note record');
  check(exported.revCsv.includes('Stage F export note') || exported.revCsv.includes('definitive_mistake') || exported.revCsv.includes('bookmarked'), 'revision CSV contains records');
  check(exported.printableCount >= 3, 'printable report HTML generated for progress/exam/revision');

  // Backup export + restore into a separate test profile (safe, non-overwriting)
  const backup = await evaluate(`
    document.getElementById('exportBackupFromCenterBtn').click();
    await new Promise(r=>setTimeout(r,400));
    const item = window.__exports.find(x => (x.download||'').includes('profile-backup') && (x.download||'').endsWith('.json'));
    return JSON.parse(item.text);
  `);
  check(backup.format === 'diphas-ccna-lab-profile-backup', 'backup export has correct format');
  check(backup.profile.name === 'KUCHANA DIPHAS', 'backup export contains active profile');
  check(backup.summary.attempts >= 1 && backup.summary.examinations >= 1, 'backup export summary contains real counts');
  check(Array.isArray(backup.data.attempts) && backup.data.attempts.some(a=>a.id==='a1'), 'backup contains real attempt record');
  check(Array.isArray(backup.data.examinations) && backup.data.examinations.some(e=>e.id==='exam-seeded-1'), 'backup contains real exam record');
  check(Object.values(backup.data.personalNotes || {}).includes('Stage F export note'), 'backup contains notes');

  // Create separate test profile before restore test (required)
  const separate = await evaluate(`
    location.hash='#profiles'; window.dispatchEvent(new HashChangeEvent('hashchange')); await new Promise(r=>setTimeout(r,200));
    document.getElementById('newProfileName').value = 'STAGE F RESTORE TEST';
    document.getElementById('createProfileBtn').click();
    await new Promise(r=>setTimeout(r,500));
    return { active: window.__diphasDebug.getActiveProfile().name, count: document.querySelectorAll('#profileList .profile-card').length, attempts: window.__diphasDebug.getActiveData().attempts.length };
  `);
  check(separate.active === 'STAGE F RESTORE TEST' && separate.attempts === 0, 'separate test profile created with isolated empty data');

  // Restore backup while on separate test profile; must create NEW profile, not overwrite existing.
  const restored = await evaluate(`
    const backup = ${JSON.stringify(backup)};
    window.confirm = () => true; // test harness: explicit confirmation accepted
    // build file and dispatch to real input flow
    const file = new File([JSON.stringify(backup)], 'backup.json', {type:'application/json'});
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.getElementById('importBackupInput');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
    await new Promise(r=>setTimeout(r,800));
    const profiles = Array.from(document.querySelectorAll('#profileList .profile-card')).map(n=>n.textContent.trim());
    const active = window.__diphasDebug.getActiveProfile().name;
    const data = window.__diphasDebug.getActiveData();
    return {profiles, active, attempts:data.attempts.length, exams:data.examinations.length, bookmarks:data.bookmarks.length, note:Object.values(data.personalNotes||{}).includes('Stage F export note'), status:document.getElementById('backupStatus')?.textContent||''};
  `);
  check(restored.active.startsWith('KUCHANA DIPHAS'), 'restore created/switched to restored profile as new profile');
  check(restored.attempts >= 1 && restored.exams >= 1 && restored.bookmarks === 1 && restored.note === true, 'restored profile contains correct underlying records');
  check(restored.profiles.some(p => p.includes('STAGE F RESTORE TEST')), 'separate test profile still exists (not overwritten)');
  check(restored.profiles.some(p => p.includes('KUCHANA DIPHAS')), 'original profile still exists');
  check(restored.status.includes('not overwritten') || restored.status.includes('restored as new profile'), 'restore status reports safe non-overwrite');

  // Switch back to original KUCHANA DIPHAS and confirm data intact
  const original = await evaluate(`
    const select = document.getElementById('profileSelect');
    const opt = Array.from(select.options).find(o => o.textContent === 'KUCHANA DIPHAS');
    select.value = opt.value;
    select.dispatchEvent(new Event('change', {bubbles:true}));
    await new Promise(r=>setTimeout(r,600));
    const d = window.__diphasDebug.getActiveData();
    return {name:window.__diphasDebug.getActiveProfile().name, attempts:d.attempts.length, exams:d.examinations.length, bookmarks:d.bookmarks.length, note:Object.values(d.personalNotes||{}).includes('Stage F export note')};
  `);
  check(original.name === 'KUCHANA DIPHAS' && original.attempts >= 1 && original.exams >= 1 && original.note === true, 'original profile data intact after restore');

  // Invalid backup import must fail clearly and leave profiles/data unchanged
  const invalid = await evaluate(`
    const beforeProfiles = Array.from(document.querySelectorAll('#profileList .profile-card')).map(n=>n.textContent.trim());
    const beforeName = window.__diphasDebug.getActiveProfile().name;
    const beforeAttempts = window.__diphasDebug.getActiveData().attempts.length;
    window.confirm = () => { window.__confirmCalled = (window.__confirmCalled||0)+1; return true; };
    window.__confirmCalled = 0;
    const bad = {format:'diphas-ccna-lab-profile-backup', version:99, profile:{name:'Bad'}, data:{}};
    const file = new File([JSON.stringify(bad)], 'bad.json', {type:'application/json'});
    const dt = new DataTransfer(); dt.items.add(file);
    const input = document.getElementById('importBackupInput');
    input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles:true}));
    await new Promise(r=>setTimeout(r,600));
    const afterProfiles = Array.from(document.querySelectorAll('#profileList .profile-card')).map(n=>n.textContent.trim());
    return {beforeProfiles, afterProfiles, beforeName, afterName:window.__diphasDebug.getActiveProfile().name, beforeAttempts, afterAttempts:window.__diphasDebug.getActiveData().attempts.length, status:document.getElementById('backupStatus')?.textContent||'', confirmCalled:window.__confirmCalled};
  `);
  check(invalid.beforeAttempts === invalid.afterAttempts, 'invalid import did not change active profile data');
  check(invalid.beforeProfiles.length === invalid.afterProfiles.length, 'invalid import did not create profile');
  check(/failed|unsupported/i.test(invalid.status), 'invalid import shows clear failure status');
  check(invalid.confirmCalled === 0, 'invalid import rejected before confirmation');

  // Malformed JSON import
  const malformed = await evaluate(`
    const before = document.querySelectorAll('#profileList .profile-card').length;
    const file = new File(['{not json'], 'bad.json', {type:'application/json'});
    const dt = new DataTransfer(); dt.items.add(file);
    const input = document.getElementById('importBackupInput');
    input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles:true}));
    await new Promise(r=>setTimeout(r,600));
    return {before, after:document.querySelectorAll('#profileList .profile-card').length, status:document.getElementById('backupStatus')?.textContent||''};
  `);
  check(malformed.before === malformed.after, 'malformed JSON import did not create profile');
  check(/failed|valid json/i.test(malformed.status), 'malformed JSON shows clear error');

  // Simulated interrupted import: failure while switching active profile must roll back.
  const rollback = await evaluate(`
    const backup = ${JSON.stringify(backup)};
    const beforeProfiles = document.querySelectorAll('#profileList .profile-card').length;
    const beforeName = window.__diphasDebug.getActiveProfile().name;
    const beforeAttempts = window.__diphasDebug.getActiveData().attempts.length;
    const originalPut = IDBObjectStore.prototype.put;
    let thrown = false;
    IDBObjectStore.prototype.put = function(value, key) {
      if (!thrown && key === 'activeProfileId' && typeof value === 'string' && value.startsWith('profile-')) {
        thrown = true;
        throw new Error('simulated interrupted import');
      }
      return originalPut.call(this, value, key);
    };
    window.confirm = () => true;
    try {
      const file = new File([JSON.stringify(backup)], 'backup-rollback.json', {type:'application/json'});
      const dt = new DataTransfer(); dt.items.add(file);
      const input = document.getElementById('importBackupInput');
      input.files = dt.files; input.dispatchEvent(new Event('change', {bubbles:true}));
      await new Promise(r=>setTimeout(r,800));
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    return { thrown, beforeProfiles, afterProfiles:document.querySelectorAll('#profileList .profile-card').length, beforeName, afterName:window.__diphasDebug.getActiveProfile().name, beforeAttempts, afterAttempts:window.__diphasDebug.getActiveData().attempts.length, status:document.getElementById('backupStatus')?.textContent||'' };
  `);
  check(rollback.thrown, 'interrupted import failure simulated');
  check(rollback.beforeProfiles === rollback.afterProfiles, 'interrupted import rolled back profile list');
  check(rollback.beforeName === rollback.afterName && rollback.beforeAttempts === rollback.afterAttempts, 'interrupted import left active profile data unchanged');
  check(/rolled back|failed/i.test(rollback.status), 'interrupted import reports rollback failure');

  // Responsive smoke — four plan viewports with no horizontal overflow.
  for (const [w, h, label] of [[1920,1080,'1920x1080'],[1366,768,'1366x768'],[820,1180,'tablet 820x1180'],[390,844,'mobile 390x844']]) {
    await send('browsingContext.setViewport', { context, viewport: { width: w, height: h } });
    await sleep(200);
    const layout = await evaluate(`location.hash='#exports'; window.dispatchEvent(new HashChangeEvent('hashchange')); await new Promise(r=>setTimeout(r,200)); const off=[]; for(const el of document.querySelectorAll('body *')){ if(el.offsetParent===null) continue; const b=el.getBoundingClientRect(); if(b.right>window.innerWidth+1) off.push((el.tagName||'')+'#'+(el.id||'')+'.'+String(el.className||'').slice(0,40)+'@'+Math.round(b.right)); } return {w:window.innerWidth, hasExport:!!document.getElementById('page-exports'), btn:!!document.getElementById('exportProgressJsonBtn'), overflow:document.documentElement.scrollWidth > window.innerWidth + 1, sw:document.documentElement.scrollWidth, offenders:off.slice(0,6)};`);
    check(layout.w === w && layout.hasExport && layout.btn && !layout.overflow, `export centre renders without overflow at ${label} (scrollW=${layout.sw}, offenders=${JSON.stringify(layout.offenders)})`);
  }
  await send('browsingContext.setViewport', { context, viewport: { width: 1366, height: 768 } });
  await sleep(200);

  // Exam timeout no-auto-submit regression smoke (quick)
  const exam = await evaluate(`
    location.hash='#examinations'; window.dispatchEvent(new HashChangeEvent('hashchange')); await new Promise(r=>setTimeout(r,300));
    const profileId = window.__diphasDebug.getActiveProfile().id;
    const q = (window.__diphasQuestions||[]).find(x => x.verificationStatus === 'UNVERIFIED');
    const examObj = {
      id:'exam-timeout-smoke', profileId, name:'Stage F Timeout Smoke',
      config:{mode:'full',count:1,durationMinutesSelected:1,name:'Stage F Timeout Smoke'},
      questionIds:[q.id], index:0, answers:{}, flags:[], questionTimes:{},
      startedAt:new Date(Date.now()-70000).toISOString(), updatedAt:new Date().toISOString(),
      submittedAt:null, abandonedAt:null, status:'active', durationMs:60000,
      elapsedMs:70000, runningSince:Date.now()-70000, pausedAt:null, lastTickAt:new Date().toISOString(),
      expiredAcknowledged:false, version:1
    };
    localStorage.setItem(window.__diphasDebug.examStorageKey(profileId), JSON.stringify(examObj));
    location.hash='#dashboard'; window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise(r=>setTimeout(r,100));
    location.hash='#examinations'; window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise(r=>setTimeout(r,1200));
    return {expired: !!document.querySelector('.exam-timer-wrap.expired'), banner: !!document.querySelector('.exam-expired-banner'), submit: !!document.getElementById('examSubmit'), status:(window.__diphasDebug.loadActiveExam(window.__diphasDebug.getActiveProfile().id)||{}).status};
  `);
  check(exam.expired && exam.banner && exam.submit, 'exam expiry shows TIME EXPIRED and keeps submit available');
  check(exam.status !== 'submitted', 'exam was not auto-submitted at expiry');

  const errors = await evaluate(`return Array.isArray(window.__stageFErrors) ? window.__stageFErrors : [];`);
  check(errors.length === 0, `no runtime JavaScript errors (${errors.length})`);

  console.log(JSON.stringify({ status: 'PASS', checks: results }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', error: error.message, completed: results }, null, 2));
  process.exitCode = 1;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  firefox.kill('SIGKILL');
  server.kill('SIGKILL');
}
