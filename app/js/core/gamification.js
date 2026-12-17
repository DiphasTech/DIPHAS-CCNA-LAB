import { GRADE, questionMap, phasesForQuestion } from './analytics.js';
import { OFFICIAL_DOMAINS } from '../data/constants.js';

export const KAMPALA_TZ = 'Africa/Kampala';

export function kampalaDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  // en-CA yields YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: KAMPALA_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function kampalaYesterday(date = new Date()) {
  const key = kampalaDateKey(date);
  const [y, m, d] = key.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() - 1);
  return utc.toISOString().slice(0, 10);
}

export function addDaysKey(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + delta));
  return utc.toISOString().slice(0, 10);
}

export function getLevel(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  // Transparent curve: 100 XP per level, level 1 starts at 0.
  const level = Math.floor(total / 100) + 1;
  const currentLevelXp = (level - 1) * 100;
  const nextLevelXp = level * 100;
  const progressXp = total - currentLevelXp;
  const neededXp = nextLevelXp - currentLevelXp;
  return { level, totalXp: total, currentLevelXp, nextLevelXp, progressXp, neededXp, progressPct: Math.round((progressXp / neededXp) * 100) };
}

export const XP_RULES = [
  { key: 'attempt', label: 'Question attempt recorded', xp: 2 },
  { key: 'verified_correct', label: 'Verified correct answer (first time per question)', xp: 10 },
  { key: 'session_complete', label: 'Practice/study session completed', xp: 15 },
  { key: 'exam_complete', label: 'Examination submitted', xp: 30 },
  { key: 'revision_correct', label: 'Revision: verified correct on previously missed question', xp: 8 },
  { key: 'daily_goal', label: 'Daily goal completed', xp: 10 }
];

function ensureGamification(data) {
  data.gamification = data.gamification && typeof data.gamification === 'object' ? data.gamification : {};
  const g = data.gamification;
  g.xpTotal = Math.max(0, Math.floor(Number(g.xpTotal ?? data.xp ?? 0) || 0));
  g.xpEvents = Array.isArray(g.xpEvents) ? g.xpEvents : [];
  g.awardedKeys = g.awardedKeys && typeof g.awardedKeys === 'object' ? g.awardedKeys : {};
  g.dailyGoals = g.dailyGoals && typeof g.dailyGoals === 'object' ? g.dailyGoals : { questionsPerDay: 10, minutesPerDay: 15 };
  g.weeklyGoals = g.weeklyGoals && typeof g.weeklyGoals === 'object' ? g.weeklyGoals : { questionsPerWeek: 50, minutesPerWeek: 90, sessionsPerWeek: 3 };
  g.achievements = Array.isArray(g.achievements) ? g.achievements : (Array.isArray(data.achievements) ? data.achievements : []);
  g.lastEvaluatedAt = g.lastEvaluatedAt || null;
  // keep legacy field in sync
  data.xp = g.xpTotal;
  data.achievements = g.achievements;
  return g;
}

function hasAward(g, key) { return !!g.awardedKeys[key]; }

function awardXp(g, key, amount, meta = {}) {
  if (!key || hasAward(g, key)) return false;
  const xp = Math.max(0, Math.floor(Number(amount) || 0));
  g.awardedKeys[key] = true;
  g.xpEvents.push({
    id: `xp-${key}`,
    key,
    xp,
    type: meta.type || 'activity',
    label: meta.label || key,
    at: meta.at || new Date().toISOString(),
    context: meta.context || null
  });
  g.xpTotal += xp;
  return true;
}

export function syncDailyActivityFromAttempts(data) {
  data.dailyActivity = data.dailyActivity && typeof data.dailyActivity === 'object' ? data.dailyActivity : {};
  for (const a of (data.attempts || [])) {
    const day = kampalaDateKey(a.timestamp || a.at || new Date());
    const d = data.dailyActivity[day] || { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0, xpEarned: 0 };
    // attempts/seconds may already be present; only fill missing counts conservatively
    if (!d._countedAttempts) { d._countedAttempts = 0; }
  }
  // Recompute from attempts for consistency (safe: derived from real records)
  const recomputed = {};
  for (const a of (data.attempts || [])) {
    const day = kampalaDateKey(a.timestamp || new Date());
    const d = recomputed[day] || { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 };
    d.attempts += 1;
    d.seconds += Math.max(0, Math.round(Number(a.timeSpent) || 0));
    if (a.grade === GRADE.CORRECT) d.correct += 1;
    else if (a.grade === GRADE.INCORRECT) d.incorrect += 1;
    else if (a.grade === GRADE.UNGRADABLE) d.ungradable += 1;
    recomputed[day] = d;
  }
  // Add genuine time from completed study sessions and submitted exams
  // (deduplicated by session/exam id through their recorded timestamps).
  for (const s of (data.sessions || [])) {
    if (!s || (!s.completedAt && s.status !== 'completed')) continue;
    const seconds = Math.max(0, Math.round(Number(s.elapsedSeconds || s.durationSeconds || 0) || 0));
    if (!seconds) continue;
    const day = kampalaDateKey(s.completedAt || s.updatedAt || new Date());
    const d = recomputed[day] || (recomputed[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.seconds += seconds;
  }
  for (const e of (data.examinations || [])) {
    if (!e || !e.submittedAt) continue;
    const seconds = Math.max(0, Math.round((Number(e.elapsedMs) || 0) / 1000));
    if (!seconds) continue;
    const day = kampalaDateKey(e.submittedAt);
    const d = recomputed[day] || (recomputed[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.seconds += seconds;
  }
  // completion counts are derived from actual session/exam records (idempotent)
  for (const s of (data.sessions || [])) {
    if (!s || (!s.completedAt && s.status !== 'completed')) continue;
    const day = kampalaDateKey(s.completedAt || s.updatedAt || new Date());
    const d = recomputed[day] || (recomputed[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.sessionsCompleted = (Number(d.sessionsCompleted) || 0) + 1;
  }
  for (const e of (data.examinations || [])) {
    if (!e || !e.submittedAt) continue;
    const day = kampalaDateKey(e.submittedAt);
    const d = recomputed[day] || (recomputed[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.examsCompleted = (Number(d.examsCompleted) || 0) + 1;
  }
  data.dailyActivity = recomputed;
  return data.dailyActivity;
}

export function computeStreak(data, todayKey = kampalaDateKey()) {
  syncDailyActivityFromAttempts(data);
  const activeDates = Object.entries(data.dailyActivity)
    .filter(([, v]) => (Number(v.attempts) || 0) > 0 || (Number(v.seconds) || 0) >= 60 || (Number(v.sessionsCompleted) || 0) > 0 || (Number(v.examsCompleted) || 0) > 0)
    .map(([k]) => k)
    .sort();
  const set = new Set(activeDates);
  // current streak counts consecutive active days ending today or yesterday (so it doesn't drop until day ends with no activity)
  let anchor = null;
  if (set.has(todayKey)) anchor = todayKey;
  else if (set.has(addDaysKey(todayKey, -1))) anchor = addDaysKey(todayKey, -1);
  let current = 0;
  if (anchor) {
    let cursor = anchor;
    while (set.has(cursor)) { current += 1; cursor = addDaysKey(cursor, -1); }
  }
  // longest streak
  let longest = 0, run = 0, prev = null;
  for (const day of activeDates) {
    if (prev && day === addDaysKey(prev, 1)) run += 1;
    else run = 1;
    if (run > longest) longest = run;
    prev = day;
  }
  data.streaks = {
    ...(data.streaks || {}),
    current,
    longest: Math.max(longest, Number(data.streaks?.longest) || 0),
    lastStudyDate: activeDates.length ? activeDates[activeDates.length - 1] : null,
    activeDates,
    timezone: KAMPALA_TZ,
    today: todayKey
  };
  return data.streaks;
}

function dayActivity(data, key) {
  data.dailyActivity = data.dailyActivity && typeof data.dailyActivity === 'object' ? data.dailyActivity : {};
  return data.dailyActivity[key] || { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0, sessionsCompleted: 0, examsCompleted: 0 };
}

export function getGoalConfig(data) {
  const g = ensureGamification(data);
  const prefs = data.preferences || {};
  const daily = {
    questionsPerDay: Math.max(1, Number(g.dailyGoals?.questionsPerDay ?? prefs.dailyGoalQuestions ?? 10) || 10),
    minutesPerDay: Math.max(1, Number(g.dailyGoals?.minutesPerDay ?? prefs.dailyGoalMinutes ?? 15) || 15)
  };
  const weekly = {
    questionsPerWeek: Math.max(1, Number(g.weeklyGoals?.questionsPerWeek ?? prefs.weeklyGoalQuestions ?? 50) || 50),
    minutesPerWeek: Math.max(1, Number(g.weeklyGoals?.minutesPerWeek ?? prefs.weeklyGoalMinutes ?? 90) || 90),
    sessionsPerWeek: Math.max(1, Number(g.weeklyGoals?.sessionsPerWeek ?? prefs.weeklyGoalSessions ?? 3) || 3)
  };
  g.dailyGoals = daily;
  g.weeklyGoals = weekly;
  return { daily, weekly };
}

export function getDailyProgress(data, dayKey = kampalaDateKey()) {
  syncDailyActivityFromAttempts(data);
  const { daily } = getGoalConfig(data);
  const d = dayActivity(data, dayKey);
  const questions = Number(d.attempts) || 0;
  const minutes = Math.round((Number(d.seconds) || 0) / 60);
  return {
    dayKey,
    questions,
    minutes,
    goals: daily,
    questionsPct: Math.min(100, Math.round((questions / daily.questionsPerDay) * 100)),
    minutesPct: Math.min(100, Math.round((minutes / daily.minutesPerDay) * 100)),
    completed: questions >= daily.questionsPerDay || minutes >= daily.minutesPerDay,
    fullyCompleted: questions >= daily.questionsPerDay && minutes >= daily.minutesPerDay
  };
}

export function getWeeklyProgress(data, todayKey = kampalaDateKey()) {
  syncDailyActivityFromAttempts(data);
  const { weekly } = getGoalConfig(data);
  // week starts Monday in Kampala calendar
  const [y,m,d] = todayKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y,m-1,d));
  const day = utc.getUTCDay(); // 0 Sun
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const start = addDaysKey(todayKey, mondayOffset);
  const days = Array.from({length:7}, (_,i) => addDaysKey(start, i));
  let questions = 0, seconds = 0, sessionsCompleted = 0, examsCompleted = 0;
  for (const key of days) {
    const a = dayActivity(data, key);
    questions += Number(a.attempts) || 0;
    seconds += Number(a.seconds) || 0;
    sessionsCompleted += Number(a.sessionsCompleted) || 0;
    examsCompleted += Number(a.examsCompleted) || 0;
  }
  const minutes = Math.round(seconds / 60);
  return {
    start, end: days[6], days,
    questions, minutes, sessionsCompleted, examsCompleted,
    goals: weekly,
    questionsPct: Math.min(100, Math.round((questions / weekly.questionsPerWeek) * 100)),
    minutesPct: Math.min(100, Math.round((minutes / weekly.minutesPerWeek) * 100)),
    sessionsPct: Math.min(100, Math.round((sessionsCompleted / weekly.sessionsPerWeek) * 100)),
    completed: questions >= weekly.questionsPerWeek || minutes >= weekly.minutesPerWeek || sessionsCompleted >= weekly.sessionsPerWeek
  };
}

function last7Days(todayKey) { return Array.from({length:7}, (_,i) => addDaysKey(todayKey, i - 6)); }

export function getActivityCalendar(data, todayKey = kampalaDateKey(), days = 28) {
  syncDailyActivityFromAttempts(data);
  const keys = Array.from({length:days}, (_,i) => addDaysKey(todayKey, i - (days - 1)));
  return keys.map(key => {
    const d = dayActivity(data, key);
    const attempts = Number(d.attempts) || 0;
    const minutes = Math.round((Number(d.seconds) || 0) / 60);
    const active = attempts > 0 || minutes > 0 || (Number(d.sessionsCompleted)||0) > 0 || (Number(d.examsCompleted)||0) > 0;
    return { key, attempts, minutes, active, sessionsCompleted: Number(d.sessionsCompleted)||0, examsCompleted: Number(d.examsCompleted)||0 };
  });
}

function countBy(arr, fn) {
  const map = new Map();
  for (const item of arr) {
    const k = fn(item);
    if (k == null) continue;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return map;
}

export function evaluateGamification(data, questions = [], now = new Date()) {
  const g = ensureGamification(data);
  const today = kampalaDateKey(now);
  syncDailyActivityFromAttempts(data);
  computeStreak(data, today);
  const qmap = questionMap(questions);
  const attempts = Array.isArray(data.attempts) ? data.attempts : [];
  const exams = Array.isArray(data.examinations) ? data.examinations : [];
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];

  // XP from attempts (event-sourced by attempt id; no duplicates)
  for (const a of attempts) {
    if (!a || !a.id) continue;
    awardXp(g, `attempt:${a.id}`, 2, { type: 'attempt', label: 'Question attempt recorded', at: a.timestamp || now.toISOString(), context: { questionId: a.questionId, grade: a.grade } });
    if (a.grade === GRADE.CORRECT && a.verificationStatusAtAttempt === 'VERIFIED') {
      // first verified-correct per question only
      awardXp(g, `verified-correct:${a.questionId}`, 10, { type: 'verified_correct', label: 'First verified correct answer for question', at: a.timestamp || now.toISOString(), context: { questionId: a.questionId } });
      // revision bonus only when this attempt happened in a revision/mistake context and question had a prior incorrect verified attempt
      const prevIncorrect = attempts.some(x => x.questionId === a.questionId && x.id !== a.id && (x.timestamp || '') < (a.timestamp || '') && x.grade === GRADE.INCORRECT && x.verificationStatusAtAttempt === 'VERIFIED');
      const isRevision = a.mode === 'revision' || a.mode === 'mistakes' || a.mode === 'review' || a.context === 'revision';
      if (prevIncorrect && isRevision) {
        awardXp(g, `revision-correct:${a.questionId}`, 8, { type: 'revision_correct', label: 'Revision: verified correct after prior miss', at: a.timestamp || now.toISOString(), context: { questionId: a.questionId } });
      }
    }
    // no XP for correctness on UNVERIFIED/DISPUTED/INCOMPLETE
  }

  // Session completion XP (only completed sessions)
  for (const s of sessions) {
    if (!s || !s.id) continue;
    const completed = !!s.completedAt || s.status === 'completed' || (Array.isArray(s.questionIds) && Object.keys(s.answers||{}).length >= s.questionIds.length && s.questionIds.length > 0);
    if (completed) {
      awardXp(g, `session:${s.id}`, 15, { type: 'session_complete', label: 'Learning/practice session completed', at: s.completedAt || s.updatedAt || now.toISOString(), context: { sessionId: s.id } });
    }
  }
  // recompute sessionsCompleted from scratch
  for (const day of Object.keys(data.dailyActivity)) data.dailyActivity[day].sessionsCompleted = 0;
  for (const s of sessions) {
    const completed = !!s.completedAt || s.status === 'completed';
    if (!completed) continue;
    const day = kampalaDateKey(s.completedAt || s.updatedAt || now);
    const d = data.dailyActivity[day] || (data.dailyActivity[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.sessionsCompleted = (Number(d.sessionsCompleted) || 0) + 1;
  }

  // Exam completion XP (submitted exams only)
  for (const day of Object.keys(data.dailyActivity)) data.dailyActivity[day].examsCompleted = 0;
  for (const e of exams) {
    if (!e || !e.id) continue;
    awardXp(g, `exam:${e.id}`, 30, { type: 'exam_complete', label: 'Examination submitted', at: e.submittedAt || now.toISOString(), context: { examId: e.id } });
    const day = kampalaDateKey(e.submittedAt || now);
    const d = data.dailyActivity[day] || (data.dailyActivity[day] = { seconds: 0, attempts: 0, correct: 0, incorrect: 0, ungradable: 0 });
    d.examsCompleted = (Number(d.examsCompleted) || 0) + 1;
  }

  // Daily goal XP (once per Kampala day, only when actually completed)
  const dailyProgress = getDailyProgress(data, today);
  if (dailyProgress.completed) {
    awardXp(g, `daily-goal:${today}`, 10, { type: 'daily_goal', label: `Daily goal completed (${today} Africa/Kampala)`, at: now.toISOString(), context: { day: today } });
  }

  // Achievements
  const defs = getAchievementDefinitions();
  const unlocked = new Map((g.achievements || []).map(a => [a.id, a]));
  const evalCtx = { data, questions, qmap, attempts, exams, sessions, today, dailyProgress, weeklyProgress: getWeeklyProgress(data, today), streak: data.streaks || computeStreak(data, today) };
  for (const def of defs) {
    const state = def.evaluate(evalCtx);
    const existing = unlocked.get(def.id);
    if (state.unlocked) {
      if (!existing) {
        g.achievements.push({ id: def.id, name: def.name, description: def.description, unlockedAt: now.toISOString(), progress: state.progress, target: state.target });
      } else {
        // Achievements are first created in a locked state; unlock them when
        // their real conditions are later satisfied.
        if (!existing.unlockedAt) existing.unlockedAt = now.toISOString();
        existing.progress = state.progress; existing.target = state.target; existing.name = def.name; existing.description = def.description;
      }
    } else {
      if (existing) { existing.progress = state.progress; existing.target = state.target; }
      else g.achievements.push({ id: def.id, name: def.name, description: def.description, unlockedAt: null, progress: state.progress, target: state.target });
    }
  }
  // keep sorted: unlocked first then by name
  g.achievements.sort((a,b) => (Number(!!b.unlockedAt) - Number(!!a.unlockedAt)) || a.name.localeCompare(b.name));

  g.lastEvaluatedAt = now.toISOString();
  data.xp = g.xpTotal;
  data.achievements = g.achievements;
  return g;
}

export function getAchievementDefinitions() {
  return [
    { id: 'first-attempt', name: 'First Attempt', description: 'Attempt your first question.', evaluate: ({ attempts }) => ({ unlocked: attempts.length >= 1, progress: Math.min(1, attempts.length), target: 1 }) },
    { id: 'first-session', name: 'First Session Complete', description: 'Complete a learning/practice session.', evaluate: ({ sessions }) => { const n = sessions.filter(s => s.completedAt || s.status === 'completed').length; return { unlocked: n >= 1, progress: Math.min(1,n), target: 1 }; } },
    { id: 'first-exam', name: 'First Examination Complete', description: 'Submit your first examination.', evaluate: ({ exams }) => ({ unlocked: exams.length >= 1, progress: Math.min(1, exams.length), target: 1 }) },
    { id: 'first-revision', name: 'First Revision Session', description: 'Complete a revision/mistake-review session.', evaluate: ({ sessions }) => { const n = sessions.filter(s => (s.completedAt || s.status==='completed') && /revision|mistake|review/i.test(String(s.mode||s.name||''))).length; return { unlocked: n>=1, progress: Math.min(1,n), target: 1 }; } },
    { id: 'streak-3', name: '3-Day Streak', description: 'Study on 3 consecutive days (Africa/Kampala).', evaluate: ({ streak }) => ({ unlocked: (streak.current||0) >= 3, progress: Math.min(3, streak.current||0), target: 3 }) },
    { id: 'streak-7', name: '7-Day Streak', description: 'Study on 7 consecutive days (Africa/Kampala).', evaluate: ({ streak }) => ({ unlocked: (streak.current||0) >= 7, progress: Math.min(7, streak.current||0), target: 7 }) },
    { id: 'verified-10', name: 'Verified 10', description: 'Earn 10 verified correct answers (recorded).', evaluate: ({ attempts }) => { const n = attempts.filter(a => a.grade===GRADE.CORRECT && a.verificationStatusAtAttempt==='VERIFIED').length; return { unlocked:n>=10, progress:Math.min(10,n), target:10 }; } },
    { id: 'verified-50', name: 'Verified 50', description: 'Earn 50 verified correct answers (recorded).', evaluate: ({ attempts }) => { const n = attempts.filter(a => a.grade===GRADE.CORRECT && a.verificationStatusAtAttempt==='VERIFIED').length; return { unlocked:n>=50, progress:Math.min(50,n), target:50 }; } },
    { id: 'domain-explorer', name: 'Domain Explorer', description: 'Attempt questions in all 6 CCNA domains.', evaluate: ({ attempts, qmap }) => { const set=new Set(); for(const a of attempts){const q=qmap.get(a.questionId); if(q?.primaryDomain) set.add(q.primaryDomain);} const n=set.size; return { unlocked:n>=OFFICIAL_DOMAINS.length, progress:Math.min(OFFICIAL_DOMAINS.length,n), target:OFFICIAL_DOMAINS.length }; } },
    { id: 'improvement', name: 'Personal Improvement', description: 'Improve average exam score by 10+ points over previous exam (gradable exams only).', evaluate: ({ exams }) => { const g = exams.filter(e => typeof e.percentage==='number'); if (g.length < 2) return { unlocked:false, progress:g.length, target:2 }; const prev=g[g.length-2].percentage, last=g[g.length-1].percentage; const improved = last >= prev + 10; return { unlocked: improved, progress: improved ? 2 : 1, target: 2 }; } }
  ];
}

function pct(correct, total) { return total > 0 ? Math.round((correct/total)*100) : null; }

export function computeLearningIntelligence(data, questions = []) {
  const qmap = questionMap(questions);
  const attempts = Array.isArray(data.attempts) ? data.attempts : [];
  const graded = attempts.filter(a => a.grade === GRADE.CORRECT || a.grade === GRADE.INCORRECT);
  const MIN_EVIDENCE = 5;

  function bucketStats(items, keyFn, labelFn) {
    const map = new Map();
    for (const a of graded) {
      const q = qmap.get(a.questionId);
      if (!q) continue;
      const key = keyFn(q, a);
      if (!key) continue;
      const entry = map.get(key) || { key, label: labelFn(key, q), attempted: 0, correct: 0, incorrect: 0, recent: [] };
      entry.attempted += 1;
      if (a.grade === GRADE.CORRECT) entry.correct += 1;
      if (a.grade === GRADE.INCORRECT) entry.incorrect += 1;
      entry.recent.push({ grade: a.grade, ts: a.timestamp || '' });
      map.set(key, entry);
    }
    return [...map.values()].map(e => {
      e.accuracy = pct(e.correct, e.attempted);
      e.recent.sort((a,b)=>String(a.ts).localeCompare(String(b.ts)));
      const recent = e.recent.slice(-MIN_EVIDENCE);
      const recentAcc = pct(recent.filter(x=>x.grade===GRADE.CORRECT).length, recent.length);
      let status = 'insufficient_evidence';
      if (e.attempted < MIN_EVIDENCE) status = 'insufficient_evidence';
      else if (e.accuracy < 60) status = 'demonstrated_weakness';
      else if (e.accuracy < 80) status = 'needs_practice';
      else status = 'demonstrated_strength';
      // improving: last 5 better than overall by 15+ points and not weak
      if (e.attempted >= MIN_EVIDENCE && recent.length >= 3 && recentAcc !== null && e.accuracy !== null && recentAcc >= e.accuracy + 15 && e.accuracy < 85) status = 'improving';
      e.status = status;
      e.recentAccuracy = recentAcc;
      e.reason = reasonFor(status, e);
      return e;
    }).sort((a,b)=> (a.accuracy ?? 999) - (b.accuracy ?? 999) || b.attempted - a.attempted);
  }

  function reasonFor(status, e) {
    if (status === 'insufficient_evidence') return `Only ${e.attempted} gradable attempt(s); need at least ${MIN_EVIDENCE} before judging.`;
    if (status === 'demonstrated_weakness') return `${e.correct}/${e.attempted} correct (${e.accuracy}%) across graded attempts.`;
    if (status === 'needs_practice') return `${e.correct}/${e.attempted} correct (${e.accuracy}%); more practice recommended.`;
    if (status === 'improving') return `Recent accuracy ${e.recentAccuracy}% is above overall ${e.accuracy}% (${e.correct}/${e.attempted}).`;
    return `${e.correct}/${e.attempted} correct (${e.accuracy}%) with sufficient evidence.`;
  }

  const domains = bucketStats(graded, q => q.primaryDomain, k => k);
  const phases = bucketStats(graded, q => (phasesForQuestion(q)[0] || null), k => k);
  const difficulties = bucketStats(graded, q => q.difficulty, k => k);
  const formats = bucketStats(graded, q => q.format || q.questionType, k => k);

  const attemptedIds = new Set(attempts.map(a => a.questionId));
  const unattemptedTopics = OFFICIAL_DOMAINS.map(domain => {
    const total = questions.filter(q => q.primaryDomain === domain).length;
    const done = questions.filter(q => q.primaryDomain === domain && attemptedIds.has(q.id)).length;
    return { domain, total, attempted: done, unattempted: Math.max(0, total - done) };
  }).filter(x => x.unattempted > 0).sort((a,b)=>b.unattempted-a.unattempted);

  // frequently missed verified questions
  const missCounts = new Map();
  for (const a of attempts) {
    if (a.grade === GRADE.INCORRECT && a.verificationStatusAtAttempt === 'VERIFIED') {
      missCounts.set(a.questionId, (missCounts.get(a.questionId) || 0) + 1);
    }
  }
  const frequentMisses = [...missCounts.entries()].map(([questionId,count]) => ({ questionId, count, question: qmap.get(questionId) || null }))
    .sort((a,b)=>b.count-a.count).slice(0,10);

  const weakAreas = domains.filter(d => d.status === 'demonstrated_weakness');
  const insufficient = domains.filter(d => d.status === 'insufficient_evidence');
  const improving = [...domains, ...phases, ...difficulties].filter(d => d.status === 'improving');
  const strengths = domains.filter(d => d.status === 'demonstrated_strength');

  return { domains, phases, difficulties, formats, unattemptedTopics, frequentMisses, weakAreas, insufficient, improving, strengths,
    summary: { gradedAttempts: graded.length, totalAttempts: attempts.length, minEvidence: MIN_EVIDENCE } };
}

export function buildRevisionRecommendations(data, questions = [], limit = 8) {
  const intel = computeLearningIntelligence(data, questions);
  const qmap = questionMap(questions);
  const attempts = Array.isArray(data.attempts) ? data.attempts : [];
  const lastAttemptByQ = new Map();
  for (const a of attempts) {
    if (!a?.questionId) continue;
    const prev = lastAttemptByQ.get(a.questionId);
    if (!prev || String(a.timestamp||'') > String(prev.timestamp||'')) lastAttemptByQ.set(a.questionId, a);
  }
  const seen = new Set();
  const items = [];

  function add(questionId, reason, priority, action = { type: 'question', questionId }) {
    if (!questionId || seen.has(questionId)) return;
    const q = qmap.get(questionId);
    if (!q) return;
    seen.add(questionId);
    items.push({ questionId, reason, priority, action, question: q });
  }

  // 1) verified incorrect answers (latest attempt incorrect & verified)
  for (const a of [...attempts].reverse()) {
    if (a.grade === GRADE.INCORRECT && a.verificationStatusAtAttempt === 'VERIFIED') {
      add(a.questionId, 'Verified incorrect answer — revisit and correct it.', 100);
    }
  }
  // 2) previously flagged questions
  for (const qid of (data.flags || [])) add(qid, 'Flagged for review.', 90);
  // 3) mistake notebook entries (mastery incorrect or recent incorrect verified)
  for (const [qid, m] of Object.entries(data.mastery || {})) {
    if ((Number(m.correctStreak)||0) === 0 && (m.lastIncorrectAt || m.attempts)) {
      const last = lastAttemptByQ.get(qid);
      if (last?.grade === GRADE.INCORRECT && last?.verificationStatusAtAttempt === 'VERIFIED') add(qid, 'Mistake notebook: previously missed verified question.', 85);
    }
  }
  // 4) bookmarked needing review
  for (const qid of (data.bookmarks || [])) add(qid, 'Bookmarked for follow-up review.', 70);
  // 5) topics not recently studied / weak domains (pick unattempted or incorrect from weak domain)
  for (const d of intel.weakAreas) {
    const candidates = questions.filter(q => q.primaryDomain === d.key);
    for (const q of candidates) {
      const last = lastAttemptByQ.get(q.id);
      if (last?.grade === GRADE.INCORRECT) add(q.id, `Demonstrated weakness in ${d.label} (${d.accuracy}% over ${d.attempted} graded attempts).`, 80);
    }
  }
  // 6) not recently studied (no attempts)
  for (const domain of intel.unattemptedTopics) {
    const candidate = questions.find(q => q.primaryDomain === domain.domain && !attemptedIdsHas(data, q.id));
    if (candidate) add(candidate.id, `Not recently studied: ${domain.domain} has ${domain.unattempted} unattempted question(s).`, 60);
  }
  // 7) insufficient evidence domains
  for (const d of intel.insufficient) {
    const candidate = questions.find(q => q.primaryDomain === d.key && !attemptedIdsHas(data, q.id));
    if (candidate) add(candidate.id, `Insufficient evidence in ${d.label} (${d.attempted} graded attempt(s)); practice more before judging.`, 50);
  }

  // dedupe keep order
  return items.slice(0, limit).map(item => ({
    ...item,
    domain: item.question?.primaryDomain || null,
    verificationStatus: item.question?.verificationStatus || null
  }));
}

function attemptedIdsHas(data, id) {
  return (data.attempts || []).some(a => a.questionId === id);
}

export function getXpSummary(data) {
  const g = ensureGamification(data);
  const level = getLevel(g.xpTotal);
  const recent = [...(g.xpEvents || [])].slice(-10).reverse();
  return { ...level, recentEvents: recent, rules: XP_RULES, totalEvents: (g.xpEvents || []).length };
}

export function getGamificationSnapshot(data, questions = [], now = new Date()) {
  evaluateGamification(data, questions, now);
  const xp = getXpSummary(data);
  const today = kampalaDateKey(now);
  const daily = getDailyProgress(data, today);
  const weekly = getWeeklyProgress(data, today);
  const streak = computeStreak(data, today);
  const calendar = getActivityCalendar(data, today, 28);
  const intelligence = computeLearningIntelligence(data, questions);
  const recommendations = buildRevisionRecommendations(data, questions, 8);
  const achievements = (data.gamification?.achievements || []).map(a => ({ ...a }));
  return { xp, daily, weekly, streak, calendar, intelligence, recommendations, achievements, timezone: KAMPALA_TZ, today };
}
