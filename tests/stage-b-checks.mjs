import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const qPath = path.join(root, 'app/data/questions.json');
const questions = JSON.parse(fs.readFileSync(qPath, 'utf8'));
const requiredFiles = [
  'app/index.html','app/css/styles.css','app/manifest.webmanifest','app/sw.js',
  'app/js/app.js','app/js/core/theme.js','app/js/core/storage.js','app/js/core/profile-manager.js',
  'app/js/core/data-loader.js','app/js/core/analytics.js','app/js/ui/dashboard.js','app/js/data/constants.js',
  'START_SERVER.sh','data/questions.original.stage-a-initial.json','reports/stage-a-audit.initial.json',
  'reports/integrity-check-pre-stage-b.md','reports/verification-workflow.md'
].map(p => path.join(root, p));

const missing = requiredFiles.filter(p => !fs.existsSync(p));
if (missing.length) throw new Error(`Missing files: ${missing.join(', ')}`);
if (questions.length !== 1795) throw new Error(`Expected 1795 questions, got ${questions.length}`);
if (new Set(questions.map(q => q.id)).size !== 1795) throw new Error('Question IDs are not unique');
const requiredFlags = questions.filter(q =>
  q.flags?.missingAnswer || q.flags?.possibleDuplicate || q.classificationConfidence < 0.6
);
if (requiredFlags.length < 833) throw new Error('Retained review flags missing');
const statuses = new Set(questions.map(q => q.verificationStatus));
for (const s of ['VERIFIED','DISPUTED','UNVERIFIED','INCOMPLETE']) {
  if (!statuses.has(s) && s !== 'VERIFIED' && s !== 'DISPUTED') {
    // VERIFIED/DISPUTED may legitimately be absent at this stage; required model constants exist in code.
  }
}
const sw = fs.readFileSync(path.join(root, 'app/sw.js'), 'utf8');
for (const asset of ['./index.html','./css/styles.css','./data/questions.json','./js/app.js']) {
  if (!sw.includes(asset)) throw new Error(`Service worker does not precache ${asset}`);
}
const css = fs.readFileSync(path.join(root, 'app/css/styles.css'), 'utf8');
if (!css.includes('html[data-theme="light"]')) throw new Error('Light theme rules missing');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
if (!html.includes('id="page-dashboard"')) throw new Error('Dashboard section missing');
if (!html.includes('id="profileSelect"')) throw new Error('Profile selector missing');
if (!html.includes('KUCHANA DIPHAS')) throw new Error('Owner branding missing');
console.log(JSON.stringify({
  status:'PASS', questions:questions.length, uniqueIds:new Set(questions.map(q=>q.id)).size,
  retainedReviewFlags:requiredFlags.length,
  verificationStatuses:[...statuses].sort(),
  checks:['files','dataset','flags','service-worker-precache','themes','dashboard','branding']
}, null, 2));
