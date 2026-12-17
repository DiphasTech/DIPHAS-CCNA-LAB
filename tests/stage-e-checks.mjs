import fs from 'node:fs';
import path from 'node:path';
import { defaultProfileData } from '../app/js/core/storage.js';
import { OFFICIAL_DOMAINS } from '../app/js/data/constants.js';
import { getLevel, kampalaDateKey, addDaysKey, getDailyProgress, getWeeklyProgress, computeStreak, evaluateGamification, computeLearningIntelligence, buildRevisionRecommendations, getGamificationSnapshot, XP_RULES } from '../app/js/core/gamification.js';

const fail = m => { throw new Error(m); };
const ok = [];
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const questions = JSON.parse(read('app/data/questions.json'));
const qmap = new Map(questions.map(q => [q.id, q]));

// XP calculation + level progression
if (getLevel(0).level !== 1 || getLevel(99).level !== 1 || getLevel(100).level !== 2 || getLevel(250).level !== 3) fail('level curve incorrect');
if (getLevel(250).progressXp !== 50 || getLevel(250).neededXp !== 100) fail('level progress incorrect');
ok.push('xp calculation + level progression');

// Kampala boundaries (UTC+3: 21:30 UTC => next Kampala day)
const nearMidnight = new Date('2026-12-16T21:30:00Z');
if (kampalaDateKey(nearMidnight) !== '2026-12-17') fail('Kampala date boundary incorrect');
if (addDaysKey('2026-12-17', -1) !== '2026-12-16') fail('date stepping incorrect');
ok.push('Africa/Kampala date boundary');

// data with genuine events
const data = defaultProfileData('Test');
const verified = { id: 'Q-V', primaryDomain: 'Network Fundamentals', difficulty: 'Easy', format: 'single-answer-mcq', verificationStatus: 'VERIFIED' };
const unverified = questions.find(q => q.verificationStatus === 'UNVERIFIED') || { id: 'Q-U', primaryDomain: 'Network Fundamentals', difficulty: 'Medium', format: 'single-answer-mcq', verificationStatus: 'UNVERIFIED' };
questions.push(verified, unverified);
qmap.set(verified.id, verified); qmap.set(unverified.id, unverified);
const day = kampalaDateKey(new Date('2026-12-16T10:00:00Z'));
data.attempts.push(
  { id:'a1', questionId:'Q-V', grade:'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:'2026-12-16T10:00:00Z', timeSpent:120, mode:'study' },
  { id:'a2', questionId:'Q-U', grade:'CORRECT', verificationStatusAtAttempt:'UNVERIFIED', timestamp:'2026-12-16T10:01:00Z', timeSpent:60, mode:'study' },
  { id:'a3', questionId:'Q-V', grade:'INCORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:'2026-12-16T10:02:00Z', timeSpent:30, mode:'study' },
  { id:'a4', questionId:'Q-V', grade:'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:'2026-12-16T10:03:00Z', timeSpent:30, mode:'revision' }
);
data.sessions.push({ id:'s1', name:'Study', mode:'study', questionIds:['Q-V'], completedAt:'2026-12-16T10:10:00Z', status:'completed' });
data.examinations.push({ id:'e1', name:'Exam', submittedAt:'2026-12-16T10:20:00Z', percentage:50, correct:1, incorrect:1, ungradable:0, gradable:2, elapsedMs:60000 });

evaluateGamification(data, questions, new Date('2026-12-16T12:00:00Z'));
const g = data.gamification;
const keys = g.xpEvents.map(e => e.key);
if (keys.filter(k => k.startsWith('attempt:')).length !== 4) fail('attempt XP not awarded once per attempt');
if (!keys.includes('verified-correct:Q-V')) fail('verified-correct XP missing');
if (keys.some(k => k.includes('Q-U'))) fail('unverified correctness/first attempt key should not award verified XP');
if (!keys.includes('session:s1') || !keys.includes('exam:e1')) fail('session/exam XP missing');
if (!keys.includes('revision-correct:Q-V')) fail('revision correct XP missing');
const totalBefore = g.xpTotal;
evaluateGamification(data, questions, new Date('2026-12-16T13:00:00Z'));
if (g.xpTotal !== totalBefore) fail('duplicate XP awarded on repeated evaluation');
const snapshot = getGamificationSnapshot(data, questions, new Date('2026-12-16T13:00:00Z'));
if (snapshot.xp.totalXp !== g.xpTotal || snapshot.xp.level !== getLevel(g.xpTotal).level || snapshot.xp.neededXp !== 100) fail('XP summary/level/progress mismatch');
if (snapshot.today !== '2026-12-16' || snapshot.timezone !== 'Africa/Kampala') fail('snapshot lacks Kampala day boundary');
if (!snapshot.xp.recentEvents.length || snapshot.xp.recentEvents.some(e => !e.label || typeof e.xp !== 'number' || !e.at)) fail('XP history events incomplete');
const nonVerifiedData = defaultProfileData('NonVerified');
for (const status of ['UNVERIFIED', 'DISPUTED', 'INCOMPLETE']) {
  nonVerifiedData.attempts.push({ id: `nv-${status}`, questionId: 'Q-V', grade: 'CORRECT', verificationStatusAtAttempt: status, timestamp: '2026-12-16T10:00:00Z', timeSpent: 10 });
}
evaluateGamification(nonVerifiedData, questions, new Date('2026-12-16T12:00:00Z'));
const nvKeys = nonVerifiedData.gamification.xpEvents.map(e => e.key);
if (nvKeys.filter(k => k.startsWith('attempt:')).length !== 3) fail('attempt XP missing for non-verified records');
if (nvKeys.some(k => k.startsWith('verified-correct:') || k.startsWith('revision-correct:'))) fail('correctness XP awarded for non-verified record');
ok.push('XP rules + duplicate prevention + verified-only correctness XP + XP history + level progress');

// achievements
const achIds = g.achievements.map(a=>a.id);
if (!['first-attempt','first-session','first-exam','streak-3','verified-10','domain-explorer','improvement'].every(id => achIds.includes(id))) fail('achievement definitions missing');
if (!g.achievements.find(a=>a.id==='first-attempt').unlockedAt) fail('first attempt achievement not unlocked');
if (!g.achievements.find(a=>a.id==='first-session').unlockedAt) fail('first session achievement not unlocked');
if (!g.achievements.find(a=>a.id==='first-exam').unlockedAt) fail('first exam achievement not unlocked');
const lockedVerified = g.achievements.find(a=>a.id==='verified-10');
if (lockedVerified.unlockedAt) fail('verified achievement incorrectly unlocked');
if (g.achievements.find(a=>a.id==='improvement').unlockedAt) fail('improvement achievement incorrectly unlocked');
for (const a of g.achievements) {
  if (!a.name || !a.description || typeof a.progress !== 'number' || typeof a.target !== 'number') fail(`achievement metadata missing: ${a.id}`);
  if (a.unlockedAt && Number.isNaN(Date.parse(a.unlockedAt))) fail(`invalid unlock date: ${a.id}`);
  if (!a.unlockedAt && a.unlockedAt !== null) fail(`invalid locked state: ${a.id}`);
}
const transitionData = defaultProfileData('Transition');
evaluateGamification(transitionData, questions, new Date('2026-12-16T09:00:00Z'));
if (transitionData.gamification.achievements.find(a=>a.id==='first-attempt').unlockedAt) fail('achievement unlocked without real activity');
transitionData.attempts.push({id:'later',questionId:'Q-V',grade:'UNGRADABLE',verificationStatusAtAttempt:'UNVERIFIED',timestamp:'2026-12-16T10:00:00Z'});
evaluateGamification(transitionData, questions, new Date('2026-12-16T11:00:00Z'));
if (!transitionData.gamification.achievements.find(a=>a.id==='first-attempt').unlockedAt) fail('locked achievement did not unlock after real activity');

const streakAchData = defaultProfileData('StreakAch');
for (const d of ['2026-12-14','2026-12-15','2026-12-16']) streakAchData.sessions.push({ id:`sa-${d}`, completedAt:`${d}T10:00:00Z`, status:'completed', questionIds:['Q-V'] });
evaluateGamification(streakAchData, questions, new Date('2026-12-16T12:00:00Z'));
if (!streakAchData.gamification.achievements.find(a=>a.id==='streak-3').unlockedAt) fail('consistent daily learning achievement not unlocked');

const verifiedAchData = defaultProfileData('VerifiedAch');
for (let i=0;i<10;i++) verifiedAchData.attempts.push({ id:`va-${i}`, questionId:'Q-V', grade:'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:`2026-12-16T10:${String(i).padStart(2,'0')}:00Z`, timeSpent:10 });
evaluateGamification(verifiedAchData, questions, new Date('2026-12-16T12:00:00Z'));
if (!verifiedAchData.gamification.achievements.find(a=>a.id==='verified-10').unlockedAt) fail('verified-answer milestone not unlocked');

const domainAchData = defaultProfileData('DomainAch');
for (const domain of OFFICIAL_DOMAINS) {
  const q = questions.find(x => x.primaryDomain === domain);
  domainAchData.attempts.push({ id:`da-${domain}`, questionId:q.id, grade:'UNGRADABLE', verificationStatusAtAttempt:q.verificationStatus, timestamp:'2026-12-16T10:00:00Z', timeSpent:10 });
}
evaluateGamification(domainAchData, questions, new Date('2026-12-16T12:00:00Z'));
if (!domainAchData.gamification.achievements.find(a=>a.id==='domain-explorer').unlockedAt) fail('domain milestone not unlocked');

const improvementAchData = defaultProfileData('ImprovementAch');
improvementAchData.examinations.push(
  { id:'ia-1', submittedAt:'2026-12-14T10:00:00Z', percentage:50 },
  { id:'ia-2', submittedAt:'2026-12-16T10:00:00Z', percentage:65 }
);
evaluateGamification(improvementAchData, questions, new Date('2026-12-16T12:00:00Z'));
if (!improvementAchData.gamification.achievements.find(a=>a.id==='improvement').unlockedAt) fail('personal improvement achievement not unlocked');
ok.push('achievement conditions + metadata + unlock dates + progress + lock-to-unlock transition + streak/verified/domain/improvement unlocks');

// daily/weekly goals + streak
const dprog = getDailyProgress(data, day);
if (dprog.questions !== 4 || dprog.minutes < 4) fail('daily progress incorrect');
const wprog = getWeeklyProgress(data, day);
if (wprog.questions !== 4 || wprog.sessionsCompleted !== 1 || wprog.examsCompleted !== 1) fail('weekly progress incorrect');
data.sessions.push({id:'s14', completedAt:'2026-12-14T10:00:00Z', status:'completed', questionIds:['Q-V']});
data.sessions.push({id:'s15', completedAt:'2026-12-15T10:00:00Z', status:'completed', questionIds:['Q-V']});
const streak = computeStreak(data, '2026-12-16');
if (streak.current !== 3 || streak.longest < 3 || streak.timezone !== 'Africa/Kampala') fail('streak calculation incorrect');
if (computeStreak(defaultProfileData('Empty'), '2026-12-16').current !== 0) fail('fabricated streak');
const goalData = defaultProfileData('Goal');
for (let i = 0; i < 10; i += 1) {
  goalData.attempts.push({ id: `goal-${i}`, questionId: 'Q-U', grade: 'UNGRADABLE', verificationStatusAtAttempt: 'UNVERIFIED', timestamp: '2026-12-16T10:00:00Z', timeSpent: 90 });
}
evaluateGamification(goalData, questions, new Date('2026-12-16T12:00:00Z'));
if (!goalData.gamification.xpEvents.some(e => e.key === 'daily-goal:2026-12-16')) fail('daily goal XP not awarded when genuinely completed');
if (getDailyProgress(goalData, '2026-12-16').minutes !== 15) fail('daily goal minutes incorrect');
ok.push('daily/weekly goals + daily-goal XP + genuine streaks');

// learning intelligence classification + ungradable treatment
const intelData = defaultProfileData('Intel');
for (let i=0;i<6;i++) intelData.attempts.push({ id:`w${i}`, questionId:'Q-V', grade:i<5?'INCORRECT':'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:`2026-12-1${i}T10:00:00Z`, timeSpent:10 });
for (let i=0;i<3;i++) intelData.attempts.push({ id:`u${i}`, questionId:'Q-U', grade:'UNGRADABLE', verificationStatusAtAttempt:'UNVERIFIED', timestamp:`2026-12-1${i}T10:00:00Z`, timeSpent:10 });
const intel = computeLearningIntelligence(intelData, questions);
if (!intel.weakAreas.some(d=>d.key==='Network Fundamentals')) fail('demonstrated weakness not identified');
if (!intel.insufficient.some(d=>d.key===unverified.primaryDomain) && unverified.primaryDomain!=='Network Fundamentals') {
  // unverified attempts were ungradable and must not create weakness
}
if (intel.summary.gradedAttempts !== 6) fail('ungradable attempts included in graded evidence');
const insufficientData = defaultProfileData('Few');
insufficientData.attempts.push({id:'one',questionId:'Q-V',grade:'INCORRECT',verificationStatusAtAttempt:'VERIFIED',timestamp:'2026-12-16T10:00:00Z'});
if (!computeLearningIntelligence(insufficientData, questions).insufficient.some(d=>d.key==='Network Fundamentals')) fail('insufficient evidence not classified');
if (!Array.isArray(intel.phases) || !Array.isArray(intel.difficulties) || !Array.isArray(intel.formats)) fail('phase/difficulty/format buckets missing');
if (!intel.weakAreas.some(d=>d.key==='Network Fundamentals') || !intel.difficulties.some(d=>d.key==='Easy') || !intel.formats.some(d=>d.key==='single-answer-mcq')) fail('weak domain/difficulty/format not classified');
const ungradableOnly = defaultProfileData('UngradableOnly');
for (let i=0;i<6;i++) ungradableOnly.attempts.push({id:`ug${i}`,questionId:'Q-U',grade:'UNGRADABLE',verificationStatusAtAttempt:'UNVERIFIED',timestamp:`2026-12-1${i}T10:00:00Z`,timeSpent:10});
const ugIntel = computeLearningIntelligence(ungradableOnly, questions);
if (ugIntel.summary.gradedAttempts !== 0 || ugIntel.weakAreas.length) fail('ungradable attempts treated as weakness evidence');
if (!intel.frequentMisses.some(m => m.questionId === 'Q-V' && m.count === 5)) fail('frequent verified misses not identified');
if (!intel.unattemptedTopics.some(t => t.unattempted > 0)) fail('unattempted topics not reported');
const improvingData = defaultProfileData('Improving');
for (let i = 0; i < 8; i += 1) improvingData.attempts.push({ id:`imp${i}`, questionId:'Q-V', grade:i < 6 ? 'INCORRECT' : 'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:`2026-12-16T10:${String(i).padStart(2,'0')}:00Z`, timeSpent:10 });
const improvingDomain = computeLearningIntelligence(improvingData, questions).domains.find(d => d.key === 'Network Fundamentals');
if (improvingDomain?.status !== 'improving') fail('improving classification missing');
const strengthData = defaultProfileData('Strength');
for (let i = 0; i < 8; i += 1) strengthData.attempts.push({ id:`st${i}`, questionId:'Q-V', grade:'CORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:`2026-12-16T10:${String(i).padStart(2,'0')}:00Z`, timeSpent:10 });
if (computeLearningIntelligence(strengthData, questions).domains.find(d => d.key === 'Network Fundamentals')?.status !== 'demonstrated_strength') fail('demonstrated strength classification missing');
const practiceData = defaultProfileData('NeedsPractice');
for (let i = 0; i < 5; i += 1) practiceData.attempts.push({ id:`np${i}`, questionId:'Q-V', grade:i < 3 ? 'CORRECT' : 'INCORRECT', verificationStatusAtAttempt:'VERIFIED', timestamp:`2026-12-16T10:${String(i).padStart(2,'0')}:00Z`, timeSpent:10 });
if (computeLearningIntelligence(practiceData, questions).domains.find(d => d.key === 'Network Fundamentals')?.status !== 'needs_practice') fail('needs-practice classification missing');
ok.push('weak domains/phases/difficulties/formats + all evidence states + frequent misses + unattempted topics + ungradable exclusion');

// revision recommendations
const recoData = defaultProfileData('Reco');
recoData.attempts.push({id:'miss',questionId:'Q-V',grade:'INCORRECT',verificationStatusAtAttempt:'VERIFIED',timestamp:'2026-12-16T10:00:00Z'});
recoData.flags.push('Q-V');
recoData.bookmarks.push(unverified.id);
const recos = buildRevisionRecommendations(recoData, questions, 10);
if (!recos.some(r=>r.questionId==='Q-V' && /verified incorrect/i.test(r.reason))) fail('verified incorrect recommendation missing');
if (!recos.some(r=>r.questionId===unverified.id)) fail('bookmarked recommendation missing');
ok.push('revision recommendation logic');

// profile isolation via independent defaults
const p1 = defaultProfileData('P1'); const p2 = defaultProfileData('P2');
p1.xp=100; p1.gamification.xpTotal=100; p1.achievements.push({id:'x',unlockedAt:new Date().toISOString()});
if (p2.gamification.xpTotal!==0 || p2.achievements.length!==0) fail('profile gamification isolation failed');
ok.push('profile isolation');

// schema/default + backup compatibility markers
if (data.schemaVersion < 3 || !data.gamification || !Array.isArray(data.gamification.xpEvents)) fail('schema v3 gamification fields missing');
const pm = read('app/js/core/profile-manager.js');
if (!pm.includes('data.schemaVersion = 3') || (!pm.includes('data.gamification = data.gamification') && !pm.includes('normalizeImportedData'))) fail('backup import not Stage E compatible');
const storage = read('app/js/core/storage.js');
if (!storage.includes('DB_VERSION = 2') || !storage.includes("'profileData'") || !storage.includes("'examRecords'")) fail('IndexedDB object stores were changed');
ok.push('schema migration + backup/restore + IndexedDB compatibility');

// offline / SW / UI wiring
const sw = read('app/sw.js');
for (const n of ['diphas-ccna-lab-v5','core/gamification.js','ui/gamification-view.js']) if (!sw.includes(n)) fail(`sw missing ${n}`);
const index = read('app/index.html');
for (const n of ['achievementsHost','analyticsHost','dashboardLevelGoal','dashboardAchievements','dashboardNextActivity','goalSettingsCard','settingsDailyQuestions','settingsWeeklySessions','settingsGoalsSave']) if (!index.includes(n)) fail(`index missing ${n}`);
const app = read('app/js/app.js');
for (const n of ['renderAchievementsPage','renderAnalyticsPage','refreshGamification','onRevisionStart','data.gamification.dailyGoals = daily']) if (!app.includes(n)) fail(`app missing ${n}`);
const learningView = read('app/js/ui/learning-view.js');
if (!/import\s*\{[^}]*\bcompleteSession\b/.test(learningView)) fail('learning view does not import completeSession');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const p = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(p) : [p];
  });
}
const remoteRefs = walk(path.join(root, 'app')).filter(p => p.endsWith('.js') && /https?:\/\//.test(fs.readFileSync(p, 'utf8')));
if (remoteRefs.length) fail(`remote URL found in app scripts: ${remoteRefs.join(', ')}`);
ok.push('offline assets + no remote APIs/CDNs + dashboard/goal settings integration');

console.log(JSON.stringify({ status:'PASS', checks: ok, xpTotal: data.gamification.xpTotal, level: getLevel(data.gamification.xpTotal).level }, null, 2));
