import { getActiveData, saveActiveData } from './profile-manager.js';
import { phasesForQuestion } from './question-filters.js';

const STORAGE_KEY = 'diphas-ccna-lab:active-session';
let current = null;

export function getSession() { return current; }

export function createSession({ questions, filters = {}, mode = 'study', name = 'Practice Session' }) {
  const session = {
    id: `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name, mode, filters,
    questionIds: questions.map(q => q.id),
    index: 0,
    answers: {},
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: null,
    perQuestionSeconds: {}
  };
  current = session;
  persistSession();
  return session;
}

export function persistSession() {
  if (current) localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
}

export function restoreSession(questions) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || !Array.isArray(saved.questionIds)) return null;
    const ids = new Set(questions.map(q => q.id));
    if (!saved.questionIds.every(id => ids.has(id))) return null;
    current = saved;
    return current;
  } catch { return null; }
}

export function clearSession() {
  current = null;
  localStorage.removeItem(STORAGE_KEY);
}

export async function completeSession() {
  const session = getSession();
  if (!session) return null;
  if (session.completedAt) return session;
  session.completedAt = new Date().toISOString();
  session.updatedAt = session.completedAt;
  session.status = 'completed';
  persistSession();
  const data = getActiveData();
  data.sessions = Array.isArray(data.sessions) ? data.sessions : [];
  if (!data.sessions.some(s => s.id === session.id)) {
    data.sessions.push({
      id: session.id,
      name: session.name,
      mode: session.mode,
      questionIds: [...session.questionIds],
      filters: session.filters || {},
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      updatedAt: session.updatedAt,
      status: 'completed',
      answeredCount: Object.keys(session.answers || {}).length
    });
  } else {
    const s = data.sessions.find(s => s.id === session.id);
    Object.assign(s, { completedAt: session.completedAt, updatedAt: session.updatedAt, status: 'completed', answeredCount: Object.keys(session.answers || {}).length });
  }
  await saveActiveData();
  return session;
}

export async function markViewed(questionId) {
  const data = getActiveData();
  if (!data.seenQuestionIds.includes(questionId)) {
    data.seenQuestionIds.push(questionId);
    await saveActiveData();
  }
}

export async function toggleBookmark(questionId) {
  const data = getActiveData();
  const i = data.bookmarks.indexOf(questionId);
  if (i >= 0) data.bookmarks.splice(i, 1);
  else data.bookmarks.push(questionId);
  await saveActiveData();
  return i < 0;
}

export async function toggleFlag(questionId) {
  const data = getActiveData();
  const i = data.flags.indexOf(questionId);
  if (i >= 0) data.flags.splice(i, 1);
  else data.flags.push(questionId);
  await saveActiveData();
  return i < 0;
}

export async function setNote(questionId, note) {
  const data = getActiveData();
  data.personalNotes[questionId] = String(note || '').slice(0, 2000);
  await saveActiveData();
}

export async function recordAnswer(question, selected, grade, meta = {}) {
  const data = getActiveData();
  const now = new Date().toISOString();
  const attempt = {
    id: `attempt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    questionId: question.id,
    originalNumber: question.originalNumber,
    selectedAnswer: selected,
    grade,
    verificationStatusAtAttempt: question.verificationStatus,
    source: question.source,
    mode: meta.mode || current?.mode || 'study',
    sessionId: meta.sessionId || current?.id || null,
    timestamp: now,
    timeSpent: meta.timeSpent || 0,
    sourceKeyMatch: meta.sourceKeyMatch ?? null,
    originalAnswer: question.originalAnswer || '',
    phases: phasesForQuestion(question)
  };
  data.attempts.push(attempt);
  if (grade === 'UNGRADABLE') {
    // Not counted as correct or incorrect anywhere.
  } else if (grade === 'CORRECT') {
    const m = data.mastery[question.id] || { correctStreak: 0, attempts: 0, mastered: false };
    m.correctStreak += 1;
    m.attempts += 1;
    m.lastCorrectAt = now;
    if (m.correctStreak >= (data.preferences?.masteryCorrectAttempts || 3)) m.mastered = true;
    data.mastery[question.id] = m;
  } else {
    const m = data.mastery[question.id] || { correctStreak: 0, attempts: 0, mastered: false };
    m.correctStreak = 0;
    m.attempts += 1;
    m.lastIncorrectAt = now;
    data.mastery[question.id] = m;
  }
  const day = now.slice(0, 10);
  const d = data.dailyActivity[day] || { seconds: 0, attempts: 0 };
  d.attempts += 1;
  d.seconds += Math.round(meta.timeSpent || 0);
  data.dailyActivity[day] = d;
  if (!data.streaks.activeDates.includes(day)) data.streaks.activeDates.push(day);
  data.streaks.activeDates.sort();
  updateStreak(data);
  await saveActiveData();
  return attempt;
}

function updateStreak(data) {
  const dates = data.streaks.activeDates || [];
  if (!dates.length) return;
  let currentStreak = 0;
  let cursor = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
  const set = new Set(dates);
  while (set.has(cursor.toISOString().slice(0, 10))) {
    currentStreak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  data.streaks.current = currentStreak;
  data.streaks.longest = Math.max(data.streaks.longest || 0, currentStreak);
  data.streaks.lastStudyDate = dates[dates.length - 1];
}

export function currentQuestion(session, questions) {
  if (!session || !questions.length) return null;
  const q = questions.find(x => x.id === session.questionIds[session.index]);
  if (!q) return null;
  return { question: q, index: session.index, total: session.questionIds.length, answer: session.answers[q.id] || null };
}

export function setSessionAnswer(questionId, payload) {
  if (!current) return;
  current.answers[questionId] = { ...payload, answeredAt: new Date().toISOString() };
  current.updatedAt = new Date().toISOString();
  persistSession();
}
