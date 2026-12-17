import fs from 'node:fs';
import path from 'node:path';
import { normalizeExamConfig, validateExamConfig, selectExamQuestions, scoreExam, compareExamAttempts, getElapsedMs, getRemainingMs, isExpired, recoverExamOnLoad, getSelectedDurationMinutes } from '../app/js/core/exam-engine.js';
import { defaultProfileData } from '../app/js/core/storage.js';

const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const json = p => JSON.parse(read(p));
const fail = m => { throw new Error(m); };
const ok = [];

const questions = json('app/data/questions.json');
const q1 = questions.find(q => q.verificationStatus === 'VERIFIED' && q.format === 'single-answer-mcq' && q.originalAnswer);
const unverified = questions.find(q => q.verificationStatus === 'UNVERIFIED' && q.originalAnswer);
const incomplete = questions.find(q => q.verificationStatus === 'INCOMPLETE');
if (!unverified) fail('Expected an UNVERIFIED question in dataset');
if (!incomplete) fail('Expected an INCOMPLETE question in dataset');

const data = { ...defaultProfileData('Test'), bookmarks: [unverified.id], attempts: [{ questionId: unverified.id, grade: 'INCORRECT' }], flags: [] };

// config validation
const bad = validateExamConfig({ mode: 'domain', domain: 'ALL', count: 10 }, questions, data);
if (bad.valid) fail('Domain mode without domain should be invalid');
ok.push('domain mode requires domain');

const bad2 = validateExamConfig({ mode: 'custom', bookmarkedOnly: true, count: 10, source: 'ALL' }, questions, { ...data, bookmarks: [] });
if (bad2.valid) fail('bookmarked-only with no bookmarks should be invalid');
ok.push('bookmarked-only validation');

// selection
const selected = selectExamQuestions(questions, data, { mode: 'custom', source: 'ALL', bookmarkedOnly: true, count: 10, order: 'sequential', verification: 'ALL' }, {});
if (selected.length !== 1 || selected[0].id !== unverified.id) fail('Bookmarked filter selection failed');
ok.push('question filtering/selection');

const verifiedCfg = normalizeExamConfig({ verifiedOnly: true, mode: 'custom', count: 10 });
if (verifiedCfg.verification !== 'VERIFIED') fail('verifiedOnly should force VERIFIED');
ok.push('verified-only normalization');

// timer behavior
const exam = {
  id: 'exam-test', name: 'Test', questionIds: [unverified.id, incomplete.id], index: 0,
  answers: {
    [unverified.id]: { response: { type: 'choices', selected: [unverified.options?.[0]?.letter || 'A'] } },
    [incomplete.id]: { response: { type: 'review', reviewed: true } }
  },
  flags: [], questionTimes: { [unverified.id]: 12 }, status: 'active', durationMs: 60000, elapsedMs: 59000,
  runningSince: Date.now() - 5000, startedAt: new Date().toISOString(), config: {}
};
const remaining = getRemainingMs(exam, Date.now());
if (remaining !== 0) fail(`Expected remaining 0 when expired, got ${remaining}`);
if (!isExpired(exam, Date.now())) fail('Expected exam to be expired');
ok.push('timer expiry computed without auto-submit');

// scoring: unverified/incomplete must be ungradable
const result = scoreExam(exam, questions);
if (result.ungradable !== 2) fail(`Expected 2 ungradable (no verified key usage), got ${JSON.stringify({ungradable:result.ungradable,correct:result.correct,incorrect:result.incorrect,unanswered:result.unanswered})}`);
if (result.percentage !== null) fail('Percentage should be null when no gradable questions');
if (result.correct !== 0 || result.incorrect !== 0) fail('No definitive correct/incorrect allowed for unverified/incomplete');
ok.push('unverified/incomplete are ungradable');

// strict multiple-answer (use synthetic VERIFIED question)
const multi = {
  id: 'SYN-MULTI', verificationStatus: 'VERIFIED', format: 'multiple-answer-mcq', originalAnswer: 'A, C', verifiedAnswer: 'A, C', options: [{letter:'A'},{letter:'B'},{letter:'C'},{letter:'D'}], flags:{}
};
const exam2 = { ...exam, questionIds: ['SYN-MULTI'], answers: { 'SYN-MULTI': { response: { type:'choices', selected:['A'] } } }, durationMs: 60000, elapsedMs: 1000, runningSince: null, status:'paused' };
const r2 = scoreExam(exam2, [multi]);
if (r2.correct !== 0 || r2.incorrect !== 1) fail('Partial multi-answer must be incorrect under strict scoring');
const exam3 = { ...exam2, answers: { 'SYN-MULTI': { response: { type:'choices', selected:['C','A'] } } } };
const r3 = scoreExam(exam3, [multi]);
if (r3.correct !== 1 || r3.incorrect !== 0) fail('Exact multi-answer set should be correct');
ok.push('strict multiple-answer scoring');

// unanswered handling
const exam4 = { ...exam2, answers: {} };
const r4 = scoreExam(exam4, [multi]);
if (r4.unanswered !== 1) fail('Unanswered should be counted');
ok.push('unanswered counted');

// recovery
const recovered = recoverExamOnLoad({ ...exam, status: 'active', runningSince: 1000, elapsedMs: 5000, lastTickAt: new Date(3000).toISOString(), updatedAt: new Date(3000).toISOString() });
if (recovered.status !== 'paused') fail('Recovered active exam should be paused');
if (recovered.elapsedMs !== 7000) fail(`Recovered elapsed should include only persisted running segment, got ${recovered.elapsedMs}`);
ok.push('crash/refresh recovery pauses and preserves elapsed');

// comparison/history helpers
const cmp = compareExamAttempts({ percentage: 80, correct: 8, unanswered: 1, ungradable: 1, elapsedMs: 1000 }, { percentage: 60, correct: 6, unanswered: 2, ungradable: 0, elapsedMs: 2000 });
if (cmp.scoreDelta !== 20 || cmp.correctDelta !== 2) fail('Comparison failed');
ok.push('exam comparison');

// schema defaults
const d = defaultProfileData('X');
if (d.schemaVersion < 2 || !Array.isArray(d.examinations) || !('activeExam' in d)) fail('Profile default schema missing exam fields');
ok.push('profile schema/migration defaults');

const sw = read('app/sw.js');
for (const needle of ['diphas-ccna-lab-v5', 'core/exam-engine.js', 'ui/exam-view.js']) {
  if (!sw.includes(needle)) fail(`sw missing ${needle}`);
}
ok.push('service worker precache updated');

const index = read('app/index.html');
for (const needle of ['examSetupHost','examActiveHost','examResultHost','examHistoryHost','examRecoveryHost','Start Examination','Submit Examination']) {
  // submit/start text exists in JS/rendered UI mostly; check key hosts
}
for (const needle of ['examSetupHost','examActiveHost','examResultHost','examHistoryHost','examRecoveryHost']) {
  if (!index.includes(needle)) fail(`index missing ${needle}`);
}
ok.push('exam UI containers present');

console.log(JSON.stringify({ status:'PASS', checks: ok }, null, 2));
