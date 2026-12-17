import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { determineGrade, compareWithSourceKey, compareWithDerivedBundle, hasUsableAnswerKey } from '../app/js/core/grading.js';
import { filterQuestions } from '../app/js/core/question-filters.js';

const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const json = p => JSON.parse(read(p));
const sha = p => crypto.createHash('sha256').update(read(p)).digest('hex');
const fail = message => { throw new Error(message); };

const requiredFiles = [
  'app/index.html', 'app/css/styles.css', 'app/js/app.js', 'app/sw.js',
  'app/js/core/grading.js', 'app/js/core/image-resolver.js', 'app/js/core/interaction-loader.js',
  'app/js/core/learning-session.js', 'app/js/core/question-filters.js',
  'app/js/ui/browse.js', 'app/js/ui/common.js', 'app/js/ui/exhibits.js',
  'app/js/ui/learning-view.js', 'app/js/ui/question-details.js', 'app/js/ui/question-renderer.js',
  'app/data/questions.json', 'app/data/image-corrections.json', 'app/data/interaction-bundles.json',
  'app/data/offline-image-manifest.json',
  'data/questions.stage-a-refined.json'
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(root, file))) fail(`Missing required file: ${file}`);
}

const questions = json('app/data/questions.json');
const refined = json('data/questions.stage-a-refined.json');
if (sha('app/data/questions.json') !== sha('data/questions.stage-a-refined.json')) {
  fail('Runtime dataset differs from accepted refined dataset');
}
if (questions.length !== 1795) fail(`Expected 1795 questions, got ${questions.length}`);
if (new Set(questions.map(q => q.id)).size !== 1795) fail('Question IDs are not unique');

const statuses = Object.fromEntries([...new Set(questions.map(q => q.verificationStatus))].map(s => [s, questions.filter(q => q.verificationStatus === s).length]));
if (statuses.UNVERIFIED !== 1649 || statuses.INCOMPLETE !== 146) fail(`Unexpected verification counts: ${JSON.stringify(statuses)}`);
const counts = {
  missingAnswer: questions.filter(q => q.flags?.missingAnswer).length,
  lowConfidence: questions.filter(q => q.classificationConfidence < 0.6).length,
  possibleDuplicate: questions.filter(q => q.flags?.possibleDuplicate).length,
  ambiguous: questions.filter(q => q.flags?.ambiguous).length
};
if (counts.missingAnswer !== 146 || counts.lowConfidence !== 833 || counts.possibleDuplicate !== 56 || counts.ambiguous !== 774) {
  fail(`Retained flags mismatch: ${JSON.stringify(counts)}`);
}
if (questions.some(q => q.source !== 'ORIGINAL_DUMP')) fail('Unexpected supplementary record in runtime dataset');

const corrections = json('app/data/image-corrections.json');
const imageManifest = json('app/data/offline-image-manifest.json');
const missingImages = [];
for (const q of questions) {
  for (const image of q.images || []) {
    const resolved = corrections[image.file] || image.file;
    if (!fs.existsSync(path.join(root, 'app/assets/images/questions', resolved))) missingImages.push([q.id, image.file, resolved]);
  }
}
if (missingImages.length) fail(`Missing resolved images: ${missingImages.slice(0, 3).map(x => x.join('->')).join(', ')}`);
if (imageManifest.length !== 990) fail(`Expected 990 offline image entries, got ${imageManifest.length}`);

const bundleFile = json('app/data/interaction-bundles.json');
const bundles = bundleFile.bundles || {};
for (const [id, bundle] of Object.entries(bundles)) {
  if (!questions.some(q => q.id === id)) fail(`Bundle references unknown question: ${id}`);
  if (!/UNVERIFIED/.test(bundle.derivedStatus || '')) fail(`Bundle ${id} is not labelled unverified`);
  if (!Array.isArray(bundle.items) || !bundle.items.length) fail(`Bundle ${id} has no items`);
  if (!bundle.type) fail(`Bundle ${id} has no type`);
}
if (!bundles['DUMP-Q0015'] || !bundles['DUMP-Q0470'] || !bundles['DUMP-Q0560']) fail('Required drag/order/matching bundles missing');

const verified = { verificationStatus: 'VERIFIED', flags: {}, originalAnswer: 'D', verifiedAnswer: 'D', format: 'single-answer-mcq', primaryDomain: 'Network Fundamentals', difficulty: 'Easy', options: [], images: [] };
const unverified = { ...verified, verificationStatus: 'UNVERIFIED' };
const incomplete = { ...verified, verificationStatus: 'INCOMPLETE', flags: { missingAnswer: true }, originalAnswer: '' };
const choiceD = { type: 'choices', selected: ['D'] };
const choiceA = { type: 'choices', selected: ['A'] };
if (determineGrade(verified, choiceD) !== 'CORRECT') fail('Verified correct answer grading failed');
if (determineGrade(verified, choiceA) !== 'INCORRECT') fail('Verified incorrect answer grading failed');
if (determineGrade(unverified, choiceA) !== 'UNGRADABLE') fail('Unverified answer was graded definitively');
if (determineGrade(incomplete, choiceD) !== 'UNGRADABLE') fail('Incomplete answer was graded definitively');
if (hasUsableAnswerKey(incomplete)) fail('Incomplete question treated as having a usable answer key');
if (compareWithSourceKey(unverified, choiceD) !== true) fail('Source-key comparison unavailable for unverified MCQ');
if (compareWithDerivedBundle(bundles['DUMP-Q0470'], { type: 'order', order: bundles['DUMP-Q0470'].correctOrder }) !== true) fail('Ordering bundle comparison failed');

const filtered = filterQuestions(questions, {
  attempts: [], bookmarks: [], flags: [], seenQuestionIds: [], revisionCollections: []
}, { domain: 'IP Connectivity', difficulty: 'Advanced', verification: 'UNVERIFIED' });
if (!filtered.length || filtered.some(q => q.primaryDomain !== 'IP Connectivity' || q.difficulty !== 'Advanced' || q.verificationStatus !== 'UNVERIFIED')) {
  fail('Library filter test failed');
}

const index = read('app/index.html');
for (const id of ['page-roadmap', 'page-domains', 'page-practice', 'page-difficulty', 'page-revision', 'page-mistakes', 'page-bookmarks', 'page-library', 'sessionHost', 'libFilterForm', 'libraryList', 'print-footer']) {
  if (!index.includes(id)) fail(`Index is missing Stage C element: ${id}`);
}
if (!index.includes('KUCHANA DIPHAS')) fail('Owner branding missing');

const renderer = read('app/js/ui/question-renderer.js');
for (const marker of ['renderAssignment', 'renderOrdering', 'renderChoices', 'renderReviewWorkspace', 'getResponse', 'renderFeedback']) {
  if (!renderer.includes(marker)) fail(`Question renderer missing ${marker}`);
}
if (/\bonclick\s*=\s*/.test(index)) fail('Inline event handlers found in app shell');

const css = read('app/css/styles.css');
for (const marker of ['.interactive-workspace', '.exhibit-overlay', '.cli-block', '.filter-grid', '@media (max-width: 760px)', '.print-footer']) {
  if (!css.includes(marker)) fail(`CSS missing ${marker}`);
}
const sw = read('app/sw.js');
for (const marker of ['diphas-ccna-lab-v5', 'offline-image-manifest.json', 'core/grading.js', 'ui/question-renderer.js', 'cacheImages']) {
  if (!sw.includes(marker)) fail(`Service worker missing ${marker}`);
}

const app = read('app/js/app.js');
if (!app.includes('window.__diphasRecordAnswer')) fail('Attempt recording bridge missing');
if (!app.includes('loadInteractionBundles')) fail('Interaction bundle loader not wired');

console.log(JSON.stringify({
  status: 'PASS',
  checks: [
    'required files', 'dataset byte-identical to refined', 'question/status/flag counts',
    'source separation', 'image resolution and offline manifest', 'interaction bundle validity',
    'ungradable grading rules', 'source-key comparison', 'filter engine', 'Stage C shell elements',
    'interactive renderers', 'responsive and print CSS', 'service worker precache', 'app wiring'
  ],
  questions: questions.length,
  statuses,
  retainedFlags: counts,
  resolvedImages: imageManifest.length,
  interactionBundles: Object.keys(bundles).length
}, null, 2));
