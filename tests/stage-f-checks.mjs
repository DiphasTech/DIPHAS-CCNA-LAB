import fs from 'node:fs';
import path from 'node:path';
import { validateBackup, backupSummary } from '../app/js/core/profile-manager.js';
import { buildFilename, toCsv } from '../app/js/core/export-utils.js';

const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const json = p => JSON.parse(read(p));
const fail = m => { throw new Error(m); };
const ok = [];

const questions = json('app/data/questions.json');
const status = { UNVERIFIED:0, INCOMPLETE:0, VERIFIED:0, DISPUTED:0 };
for (const q of questions) status[q.verificationStatus] = (status[q.verificationStatus]||0)+1;
if (questions.length !== 1795) fail(`dataset count changed: ${questions.length}`);
if (status.UNVERIFIED !== 1649 || status.INCOMPLETE !== 146 || status.VERIFIED !== 0 || status.DISPUTED !== 0) fail(`status counts changed: ${JSON.stringify(status)}`);
ok.push('dataset preserved (1795 / 1649 UNVERIFIED / 146 INCOMPLETE / 0 VERIFIED / 0 DISPUTED)');

const index = read('app/index.html');
for (const id of ['page-exports','exportProgressJsonBtn','exportProgressCsvBtn','exportProgressPrintBtn','exportExamSelect','exportExamJsonBtn','exportExamCsvBtn','exportExamPrintBtn','exportExamHistoryCsvBtn','exportRevisionJsonBtn','exportRevisionCsvBtn','exportRevisionPrintBtn','exportBackupFromCenterBtn','backupStatus','importBackupInput']) {
  if (!index.includes(id)) fail(`index missing ${id}`);
}
ok.push('export centre UI present');

const app = read('app/js/app.js');
for (const needle of ['wireExportCenter','renderExportCenter','validateBackup','buildFilename','downloadJson','Existing profiles were not overwritten','Restore backup as a NEW local profile']) {
  if (!app.toLowerCase().includes(needle.toLowerCase())) fail(`app missing ${needle}`);
}
ok.push('app wiring includes export centre + safe restore flow');

const pm = read('app/js/core/profile-manager.js');
for (const needle of ['validateBackup','backupSummary','SUPPORTED_BACKUP_VERSIONS','new-profile','rolled back','normalizeImportedData']) {
  if (!pm.includes(needle)) fail(`profile-manager missing ${needle}`);
}
ok.push('backup hardening helpers present');

const good = {
  format: 'diphas-ccna-lab-profile-backup',
  version: 1,
  exportedAt: '2026-12-16T00:00:00.000Z',
  profile: { id: 'p1', name: 'Test Profile' },
  data: {
    name: 'Test Profile', schemaVersion: 3, preferences:{}, seenQuestionIds:[], bookmarks:['Q1'], flags:[], revisionCollections:[], personalNotes:{Q1:'note'}, attempts:[{questionId:'Q1', grade:'UNGRADABLE', timestamp:'2026-12-16T00:00:00Z'}], examinations:[{id:'exam1'}], sessions:[], achievements:[], gamification:{xpTotal:10,xpEvents:[],awardedKeys:{},dailyGoals:{questionsPerDay:10,minutesPerDay:15},weeklyGoals:{questionsPerWeek:50,minutesPerWeek:90,sessionsPerWeek:3}}, streaks:{current:1,longest:1}, mastery:{}, dailyActivity:{}
  }
};
const v = validateBackup(good);
if (!v.ok || v.profileName !== 'Test Profile' || v.summary.attempts !== 1 || v.summary.examinations !== 1) fail('valid backup rejected/mis-summarized');
ok.push('valid backup accepted and summarized');

const badCases = [
  [{}, /not a JSON object|format/i],
  [{format:'nope',version:1,profile:{name:'x'},data:{}}, /Unsupported backup format/],
  [{format:'diphas-ccna-lab-profile-backup',version:99,profile:{name:'x'},data:{}}, /Unsupported backup version/],
  [{format:'diphas-ccna-lab-profile-backup',version:1,profile:{},data:{}}, /profile\.name/],
  [{format:'diphas-ccna-lab-profile-backup',version:1,profile:{name:'x'},data:{attempts:{}}}, /attempts must be an array/],
  [{format:'diphas-ccna-lab-profile-backup',version:1,profile:{name:'x'},data:{attempts:[{grade:'X'}]}}, /questionId/],
  [{format:'diphas-ccna-lab-profile-backup',version:1,profile:{name:'x'},data:{examinations:[{}]}}, /examinations\[0\]\.id/],
];
for (const [input, rx] of badCases) {
  let err = null;
  try { validateBackup(input); } catch (e) { err = e; }
  if (!err || !rx.test(err.message)) fail(`bad backup not rejected as expected: ${rx} got ${err?.message}`);
}
ok.push('invalid/incompatible/malformed backups rejected');

const csv = toCsv([{a:'x',b:'hello, "world"',c:'line\n2'}], ['a','b','c']);
if (!csv.includes('"hello, ""world"""') || !csv.includes('"line\n2"')) fail('CSV escaping failed');
ok.push('CSV escaping safe');

const fn = buildFilename({ type:'Learning Progress', profileName:'KUCHANA DIPHAS', ext:'json', date:new Date('2026-12-17T10:00:00Z') });
if (!fn.includes('learning-progress') || !fn.includes('kuchana-diphas') || !fn.endsWith('.json')) fail(`filename unexpected: ${fn}`);
ok.push('filename builder works');

const sw = read('app/sw.js');
for (const needle of ['diphas-ccna-lab-v5','./js/ui/export-center.js','./js/core/export-utils.js']) if (!sw.includes(needle)) fail(`sw missing ${needle}`);
ok.push('service worker precache updated for exports');

const remoteRefs = [];
function walk(dir){ for(const e of fs.readdirSync(dir,{withFileTypes:true})){ const p=path.join(dir,e.name); if(e.isDirectory()) walk(p); else if(p.endsWith('.js')||p.endsWith('.html')||p.endsWith('.css')){ const t=fs.readFileSync(p,'utf8'); if(/https?:\/\//.test(t)) remoteRefs.push(path.relative(root,p)); } } }
walk(path.join(root,'app'));
if (remoteRefs.length) fail(`remote URLs found in app: ${remoteRefs.join(', ')}`);
ok.push('no remote URLs in app files');

console.log(JSON.stringify({ status:'PASS', checks: ok }, null, 2));
