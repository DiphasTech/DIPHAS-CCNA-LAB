import { OFFICIAL_DOMAINS, DIFFICULTIES, LEARNING_PHASES, PHASE_KEYWORDS } from '../data/constants.js';

export const GRADE = {
  CORRECT: 'CORRECT',
  INCORRECT: 'INCORRECT',
  UNANSWERED: 'UNANSWERED',
  UNGRADABLE: 'UNGRADABLE'
};

export function questionMap(questions) {
  const map = new Map();
  for (const q of questions) map.set(q.id, q);
  return map;
}

export function phasesForQuestion(q) {
  const text = [q.originalWording, ...(q.options || []).map(o => o.text)].join(' ');
  const phases = [];
  for (const phase of LEARNING_PHASES) {
    if (PHASE_KEYWORDS[phase.id]?.test(text)) phases.push(phase.id);
  }
  return phases.length ? phases : ['phase-01'];
}

export function dashboardStats(questions, data) {
  const qmap = questionMap(questions);
  const attempts = Array.isArray(data.attempts) ? data.attempts : [];
  const exams = Array.isArray(data.examinations) ? data.examinations : [];
  const seen = new Set(data.seenQuestionIds || []);
  const attemptedIds = new Set(attempts.map(a => a.questionId));
  const correct = attempts.filter(a => a.grade === GRADE.CORRECT).length;
  const incorrect = attempts.filter(a => a.grade === GRADE.INCORRECT).length;
  const ungradable = attempts.filter(a => a.grade === GRADE.UNGRADABLE).length;
  const gradable = correct + incorrect;
  const accuracy = gradable ? Math.round((correct / gradable) * 100) : null;
  const mastered = Object.values(data.mastery || {}).filter(m => m.mastered).length;
  const base = {
    available: questions.length,
    original: questions.filter(q => q.source === 'ORIGINAL_DUMP').length,
    supplementary: questions.filter(q => q.source === 'SUPPLEMENTARY').length,
    viewed: seen.size,
    attempted: attemptedIds.size,
    unattempted: Math.max(0, questions.length - attemptedIds.size),
    correct, incorrect, ungradable, accuracy, mastered,
    examsCompleted: exams.length
  };

  const domainStats = {};
  for (const domain of OFFICIAL_DOMAINS) {
    domainStats[domain] = { available: 0, attempted: 0, correct: 0, incorrect: 0, ungradable: 0, mastered: 0, accuracy: null };
  }
  for (const q of questions) {
    if (domainStats[q.primaryDomain]) domainStats[q.primaryDomain].available += 1;
  }
  for (const a of attempts) {
    const q = qmap.get(a.questionId);
    if (!q || !domainStats[q.primaryDomain]) continue;
    const s = domainStats[q.primaryDomain];
    s.attempted += 1;
    if (a.grade === GRADE.CORRECT) s.correct += 1;
    else if (a.grade === GRADE.INCORRECT) s.incorrect += 1;
    else if (a.grade === GRADE.UNGRADABLE) s.ungradable += 1;
  }
  for (const q of questions) {
    const m = data.mastery?.[q.id];
    if (m?.mastered && domainStats[q.primaryDomain]) domainStats[q.primaryDomain].mastered += 1;
  }
  for (const s of Object.values(domainStats)) {
    const g = s.correct + s.incorrect;
    s.accuracy = g ? Math.round((s.correct / g) * 100) : null;
  }

  const difficultyStats = {};
  for (const d of DIFFICULTIES) difficultyStats[d] = { available: 0, attempted: 0, correct: 0, accuracy: null };
  for (const q of questions) if (difficultyStats[q.difficulty]) difficultyStats[q.difficulty].available += 1;
  for (const a of attempts) {
    const q = qmap.get(a.questionId);
    if (!q || !difficultyStats[q.difficulty]) continue;
    difficultyStats[q.difficulty].attempted += 1;
    if (a.grade === GRADE.CORRECT || a.grade === GRADE.INCORRECT) {
      difficultyStats[q.difficulty].correct += a.grade === GRADE.CORRECT ? 1 : 0;
    }
  }
  for (const s of Object.values(difficultyStats)) {
    const g = s.attempted;
    s.accuracy = g ? Math.round((s.correct / g) * 100) : null;
  }

  const phaseStats = LEARNING_PHASES.map(phase => ({ id: phase.id, name: phase.name, related: 0, attempted: 0, completed: false }));
  const phaseIndex = new Map(phaseStats.map(p => [p.id, p]));
  for (const q of questions) {
    for (const pid of phasesForQuestion(q)) {
      const p = phaseIndex.get(pid);
      if (p) p.related += 1;
    }
  }
  for (const a of attempts) {
    const q = qmap.get(a.questionId);
    if (!q) continue;
    for (const pid of phasesForQuestion(q)) {
      const p = phaseIndex.get(pid);
      if (p) p.attempted += 1;
    }
  }
  for (const p of phaseStats) p.completed = p.attempted >= Math.min(10, p.related) && p.related > 0;

  const examScores = exams.map(e => e.percentage).filter(n => typeof n === 'number');
  const examTimes = exams.map(e => (typeof e.elapsedMs === 'number' ? e.elapsedMs / 1000 : e.actualSeconds)).filter(n => typeof n === 'number');
  const examStats = {
    completed: exams.length,
    averageScore: examScores.length ? Math.round(examScores.reduce((a,b) => a+b, 0) / examScores.length) : null,
    highestScore: examScores.length ? Math.max(...examScores) : null,
    averageMinutes: examTimes.length ? Math.round(examTimes.reduce((a,b) => a+b, 0) / examTimes.length / 60) : null,
    totalMinutes: examTimes.length ? Math.round(examTimes.reduce((a,b) => a+b, 0) / 60) : null,
    recent: exams.slice(-5).reverse()
  };

  const activeDates = data.streaks?.activeDates || [];
  const dailyDates = Object.keys(data.dailyActivity || {}).sort().slice(-7);
  const studyActivity = {
    totalMinutes: Math.round(Object.values(data.dailyActivity || {}).reduce((sum, d) => sum + (d.seconds || 0), 0) / 60),
    daily: dailyDates.map(date => ({ date, seconds: data.dailyActivity[date].seconds || 0 })),
    currentStreak: data.streaks?.current || 0,
    longestStreak: data.streaks?.longest || 0,
    activeDays: activeDates.length
  };

  return { base, domainStats, difficultyStats, phaseStats, examStats, studyActivity, attempts, qmap };
}

export function recommendations(stats, questions, data) {
  const list = [];
  const qmap = questionMap(questions);
  const s = stats.base;

  if (s.attempted === 0) {
    list.push({ type: 'info', text: 'No local attempts recorded yet. Start a practice session to generate genuine performance data.' });
  }

  const weak = Object.entries(stats.domainStats)
    .filter(([, v]) => v.accuracy !== null && v.accuracy < 70 && v.attempted >= 3)
    .sort((a,b) => a[1].accuracy - b[1].accuracy);
  if (weak.length) {
    list.push({ type: 'warn', text: `${weak[0][0]} accuracy is ${weak[0][1].accuracy}%. Revise this domain before another full mock examination.` });
  }

  const strong = Object.entries(stats.domainStats)
    .filter(([, v]) => v.accuracy !== null && v.accuracy >= 85 && v.attempted >= 5)
    .sort((a,b) => b[1].accuracy - a[1].accuracy);
  if (strong.length) {
    list.push({ type: 'good', text: `${strong[0][0]} mastery is improving (${strong[0][1].accuracy}% across ${strong[0][1].attempted} attempts).` });
  }

  const misses = new Map();
  for (const a of stats.attempts) {
    if (a.grade !== GRADE.INCORRECT) continue;
    const q = qmap.get(a.questionId);
    if (!q) continue;
    const key = q.primaryDomain;
    misses.set(key, (misses.get(key) || 0) + 1);
  }
  if (misses.size) {
    const [domain, count] = [...misses.entries()].sort((a,b) => b[1]-a[1])[0];
    list.push({ type: 'warn', text: `You repeatedly miss ${domain} questions (${count} recorded incorrect attempts). Use the Revision Centre when it is available in Stage C.` });
  }

  const improved = Object.entries(data.mastery || {}).filter(([, m]) => m.mastered);
  if (improved.length) {
    list.push({ type: 'good', text: `${improved.length} question${improved.length === 1 ? '' : 's'} have demonstrated consistent mastery.` });
  }

  const unverifiedInExamPool = questions.filter(q => q.verificationStatus !== 'VERIFIED').length;
  if (unverifiedInExamPool) {
    list.push({ type: 'info', text: `${unverifiedInExamPool} question${unverifiedInExamPool === 1 ? '' : 's'} remain unverified/incomplete and will be treated as ungradable until evidence-based verification is complete.` });
  }

  if (!list.length) list.push({ type: 'info', text: 'Recommendations will appear once sufficient local activity has been recorded.' });
  return list;
}
