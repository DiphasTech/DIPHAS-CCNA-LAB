import { DIFFICULTIES, FORMATS, LEARNING_PHASES, OFFICIAL_DOMAINS, VERIFICATION_STATUSES } from '../data/constants.js';
import { GRADE } from './analytics.js';
import { determineGrade, compareWithSourceKey, hasUsableAnswerKey } from './grading.js';
import { filterQuestions, normalizeFilters } from './question-filters.js';
import { getActiveData, getActiveProfile, saveActiveData } from './profile-manager.js';
import { getInteractionBundle } from './interaction-loader.js';

const EXAM_KEY_PREFIX = 'diphas-ccna-lab:active-exam:';
const DURATION_PRESETS = [30, 60, 90, 100, 120, 150];

export function examStorageKey(profileId = getActiveProfile()?.id) {
  return `${EXAM_KEY_PREFIX}${profileId || 'unknown'}`;
}

export function defaultExamConfig() {
  return {
    mode: 'full',
    source: 'ALL',
    domain: 'ALL',
    phase: 'ALL',
    difficulty: 'ALL',
    format: 'ALL',
    verification: 'ALL',
    count: 20,
    order: 'random',
    durationMinutes: 90,
    customDurationMinutes: 90,
    verifiedOnly: false,
    bookmarkedOnly: false,
    incorrectOnly: false,
    unattemptedOnly: false,
    flaggedOnly: false,
    name: 'CCNA Examination'
  };
}

export function normalizeExamConfig(input = {}) {
  const cfg = { ...defaultExamConfig(), ...(input || {}) };
  cfg.mode = ['full', 'domain', 'phase', 'custom'].includes(cfg.mode) ? cfg.mode : 'full';
  cfg.source = ['ALL', 'ORIGINAL_DUMP', 'SUPPLEMENTARY'].includes(cfg.source) ? cfg.source : 'ALL';
  cfg.domain = OFFICIAL_DOMAINS.includes(cfg.domain) ? cfg.domain : 'ALL';
  cfg.phase = LEARNING_PHASES.some(p => p.id === cfg.phase) ? cfg.phase : 'ALL';
  cfg.difficulty = DIFFICULTIES.includes(cfg.difficulty) ? cfg.difficulty : 'ALL';
  cfg.format = FORMATS.includes(cfg.format) ? cfg.format : 'ALL';
  cfg.verification = VERIFICATION_STATUSES.includes(cfg.verification) ? cfg.verification : 'ALL';
  cfg.order = cfg.order === 'sequential' ? 'sequential' : 'random';
  cfg.count = Math.max(1, Math.min(200, Math.floor(Number(cfg.count) || 20)));
  cfg.durationMinutes = [30, 60, 90, 100, 120, 150, 'custom'].includes(cfg.durationMinutes) || [30,60,90,100,120,150].includes(Number(cfg.durationMinutes))
    ? cfg.durationMinutes
    : 90;
  if (cfg.durationMinutes === 'custom') {
    cfg.customDurationMinutes = clampInt(cfg.customDurationMinutes, 1, 600, 90);
  } else {
    cfg.durationMinutes = clampInt(cfg.durationMinutes, 1, 600, 90);
    cfg.customDurationMinutes = clampInt(cfg.customDurationMinutes, 1, 600, cfg.durationMinutes);
  }
  cfg.verifiedOnly = !!cfg.verifiedOnly;
  cfg.bookmarkedOnly = !!cfg.bookmarkedOnly;
  cfg.incorrectOnly = !!cfg.incorrectOnly;
  cfg.unattemptedOnly = !!cfg.unattemptedOnly;
  cfg.flaggedOnly = !!cfg.flaggedOnly;
  cfg.name = String(cfg.name || 'CCNA Examination').trim().slice(0, 80) || 'CCNA Examination';

  if (cfg.mode === 'full') {
    cfg.domain = 'ALL'; cfg.phase = 'ALL'; cfg.difficulty = 'ALL'; cfg.format = 'ALL';
  } else if (cfg.mode === 'domain') {
    cfg.phase = 'ALL';
  } else if (cfg.mode === 'phase') {
    cfg.domain = 'ALL';
  }
  if (cfg.verifiedOnly) cfg.verification = 'VERIFIED';
  return cfg;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function getSelectedDurationMinutes(config) {
  const cfg = normalizeExamConfig(config);
  return cfg.durationMinutes === 'custom' ? cfg.customDurationMinutes : Number(cfg.durationMinutes);
}

export function configToFilters(config) {
  const cfg = normalizeExamConfig(config);
  const filters = normalizeFilters({
    source: cfg.source,
    domain: cfg.mode === 'domain' || cfg.mode === 'custom' ? cfg.domain : 'ALL',
    phase: cfg.mode === 'phase' || cfg.mode === 'custom' ? cfg.phase : 'ALL',
    difficulty: cfg.mode === 'custom' ? cfg.difficulty : 'ALL',
    format: cfg.mode === 'custom' ? cfg.format : 'ALL',
    verification: cfg.verifiedOnly ? 'VERIFIED' : (cfg.mode === 'custom' ? cfg.verification : 'ALL'),
    bookmarked: cfg.bookmarkedOnly,
    incorrect: cfg.incorrectOnly,
    unattempted: cfg.unattemptedOnly,
    flagged: cfg.flaggedOnly
  });
  // mode-specific constraints
  if (cfg.mode === 'domain' && cfg.domain === 'ALL') filters.domain = 'ALL';
  if (cfg.mode === 'phase' && cfg.phase === 'ALL') filters.phase = 'ALL';
  return filters;
}

export function validateExamConfig(config, questions, data) {
  const cfg = normalizeExamConfig(config);
  const errors = [];
  const warnings = [];
  if (cfg.mode === 'domain' && cfg.domain === 'ALL') errors.push('Select a CCNA domain for a domain-based examination.');
  if (cfg.mode === 'phase' && cfg.phase === 'ALL') errors.push('Select a learning phase for a phase-based examination.');
  if (cfg.bookmarkedOnly && (data.bookmarks || []).length === 0) errors.push('Bookmarked-only is selected but this profile has no bookmarks.');
  if (cfg.incorrectOnly) {
    const incorrectCount = (data.attempts || []).filter(a => a.grade === GRADE.INCORRECT).length;
    if (!incorrectCount) errors.push('Previously-incorrect-only is selected but this profile has no definitive incorrect attempts.');
  }
  if (cfg.verifiedOnly && cfg.verification !== 'VERIFIED') errors.push('Verified-only mode requires VERIFIED status.');

  const pool = selectExamQuestions(questions, data, cfg, { preview: true });
  if (!pool.length) errors.push('No questions match the selected configuration.');
  if (pool.length < cfg.count) warnings.push(`Only ${pool.length} question(s) match; the exam will use ${pool.length}.`);
  const unverified = pool.filter(q => q.verificationStatus !== 'VERIFIED').length;
  if (unverified && !cfg.verifiedOnly) warnings.push(`${unverified} selected question(s) are not evidence-verified and will be ungradable unless verified later.`);
  if (!errors.length && pool.length === 0) errors.push('No questions available.');
  return { valid: errors.length === 0, errors, warnings, poolSize: pool.length, config: cfg };
}

function shuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function selectExamQuestions(questions, data, config, { preview = false } = {}) {
  const cfg = normalizeExamConfig(config);
  let pool = filterQuestions(questions, data, configToFilters(cfg));
  if (cfg.mode === 'domain' && cfg.domain !== 'ALL') pool = pool.filter(q => q.primaryDomain === cfg.domain);
  if (cfg.mode === 'phase' && cfg.phase !== 'ALL') {
    // filterQuestions already applied phase
  }
  if (cfg.verifiedOnly) pool = pool.filter(q => q.verificationStatus === 'VERIFIED');
  if (cfg.bookmarkedOnly) {
    const bookmarks = new Set(data.bookmarks || []);
    pool = pool.filter(q => bookmarks.has(q.id));
  }
  if (cfg.incorrectOnly) {
    const incorrectIds = new Set((data.attempts || []).filter(a => a.grade === GRADE.INCORRECT).map(a => a.questionId));
    pool = pool.filter(q => incorrectIds.has(q.id));
  }
  if (cfg.order === 'random' && !preview) pool = shuffle(pool);
  else if (cfg.order === 'random' && preview) pool = [...pool];
  const count = Math.min(cfg.count, pool.length);
  return pool.slice(0, count);
}

export function createExam(questions, data, config) {
  const cfg = normalizeExamConfig(config);
  const existing = loadActiveExam(getActiveProfile()?.id);
  if (existing && existing.status !== 'submitted' && existing.status !== 'abandoned') {
    const err = new Error('An unfinished examination already exists. Resume or abandon it before starting a new one.');
    err.code = 'ACTIVE_EXAM_EXISTS';
    throw err;
  }
  const validation = validateExamConfig(config, questions, data);
  if (!validation.valid) {
    const err = new Error(validation.errors[0] || 'Invalid examination configuration');
    err.details = validation;
    throw err;
  }
  const selected = selectExamQuestions(questions, data, cfg);
  const now = new Date().toISOString();
  const durationMinutes = getSelectedDurationMinutes(cfg);
  const exam = {
    id: `exam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    profileId: getActiveProfile()?.id || null,
    name: cfg.name,
    config: { ...cfg, durationMinutesSelected: durationMinutes },
    questionIds: selected.map(q => q.id),
    index: 0,
    answers: {},
    flags: [],
    questionTimes: {},
    startedAt: now,
    updatedAt: now,
    submittedAt: null,
    abandonedAt: null,
    status: 'active', // active | paused | submitted | abandoned
    durationMs: durationMinutes * 60 * 1000,
    elapsedMs: 0,
    runningSince: Date.now(),
    pausedAt: null,
    lastTickAt: now,
    expiredAcknowledged: false,
    version: 1
  };
  persistActiveExam(exam);
  mirrorActiveExamToProfile(exam);
  return exam;
}

function hasStorage() {
  try {
    if (typeof window === 'undefined' || !('localStorage' in window)) return false;
    const ls = window.localStorage;
    return !!ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function';
  } catch { return false; }
}

export function persistActiveExam(exam) {
  if (!hasStorage()) return;
  const key = examStorageKey(exam?.profileId || getActiveProfile()?.id);
  if (!exam) {
    localStorage.removeItem(key);
    return;
  }
  localStorage.setItem(key, JSON.stringify(exam));
}

export function loadActiveExam(profileId = getActiveProfile()?.id) {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(examStorageKey(profileId));
    if (!raw) return null;
    const exam = JSON.parse(raw);
    if (!exam || !Array.isArray(exam.questionIds)) return null;
    return exam;
  } catch {
    return null;
  }
}

export function clearActiveExam(profileId = getActiveProfile()?.id) {
  if (!hasStorage()) return;
  localStorage.removeItem(examStorageKey(profileId));
}

function mirrorActiveExamToProfile(exam) {
  try {
    const data = getActiveData();
    if (!data) return;
    data.activeExam = exam ? {
      id: exam.id,
      status: exam.status,
      updatedAt: exam.updatedAt,
      startedAt: exam.startedAt,
      name: exam.name,
      questionCount: exam.questionIds.length,
      durationMs: exam.durationMs,
      elapsedMs: getElapsedMs(exam)
    } : null;
    saveActiveData();
  } catch {
    // Mirror is best-effort; localStorage is primary recovery source.
  }
}

export function getElapsedMs(exam, now = Date.now()) {
  if (!exam) return 0;
  let elapsed = Number(exam.elapsedMs || 0);
  if (exam.status === 'active' && exam.runningSince) {
    elapsed += Math.max(0, now - Number(exam.runningSince));
  }
  return Math.max(0, elapsed);
}

export function getRemainingMs(exam, now = Date.now()) {
  if (!exam) return 0;
  return Math.max(0, Number(exam.durationMs || 0) - getElapsedMs(exam, now));
}

export function isExpired(exam, now = Date.now()) {
  return !!exam && getRemainingMs(exam, now) <= 0;
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const pad = n => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function syncExamTime(exam, now = Date.now()) {
  if (!exam) return exam;
  if (exam.status === 'active' && exam.runningSince) {
    exam.elapsedMs = Number(exam.elapsedMs || 0) + Math.max(0, now - Number(exam.runningSince));
    exam.runningSince = now;
  }
  exam.updatedAt = new Date(now).toISOString();
  exam.lastTickAt = exam.updatedAt;
  persistActiveExam(exam);
  return exam;
}

/**
 * Recovery after refresh/restart/crash.
 * If an exam was active when the browser closed, count only the persisted
 * running segment up to lastTickAt/updatedAt, then pause it. This prevents
 * elapsed time from advancing while the app was closed.
 */
export function recoverExamOnLoad(exam) {
  if (!exam) return null;
  if (exam.status === 'submitted' || exam.status === 'abandoned') {
    clearActiveExam(exam.profileId || getActiveProfile()?.id);
    return null;
  }
  // Called on app startup/reload only. If an exam was active when the page died,
  // pause it and count only the persisted running segment (no time while closed).
  if (exam.status === 'active' && exam.runningSince) {
    const lastPersisted = Date.parse(exam.lastTickAt || exam.updatedAt || '') || Number(exam.runningSince);
    const boundedEnd = Math.max(Number(exam.runningSince), lastPersisted);
    exam.elapsedMs = Number(exam.elapsedMs || 0) + Math.max(0, boundedEnd - Number(exam.runningSince));
    exam.runningSince = null;
    exam.status = 'paused';
    exam.pausedAt = new Date().toISOString();
    exam.recoveredAt = exam.pausedAt;
    exam.recoveryReason = 'interrupted';
    exam.updatedAt = exam.pausedAt;
    persistActiveExam(exam);
    mirrorActiveExamToProfile(exam);
  }
  return exam;
}

export function pauseExam(exam, now = Date.now()) {
  if (!exam || exam.status !== 'active') return exam;
  exam.elapsedMs = getElapsedMs(exam, now);
  exam.runningSince = null;
  exam.pausedAt = new Date(now).toISOString();
  exam.status = 'paused';
  exam.updatedAt = exam.pausedAt;
  persistActiveExam(exam);
  mirrorActiveExamToProfile(exam);
  return exam;
}

export function resumeExam(exam, now = Date.now()) {
  if (!exam || exam.status !== 'paused') return exam;
  exam.runningSince = now;
  exam.pausedAt = null;
  exam.status = 'active';
  exam.updatedAt = new Date(now).toISOString();
  persistActiveExam(exam);
  mirrorActiveExamToProfile(exam);
  return exam;
}

export function abandonExam(exam, now = Date.now()) {
  if (!exam) return;
  syncExamTime(exam, now);
  exam.status = 'abandoned';
  exam.abandonedAt = new Date(now).toISOString();
  exam.updatedAt = exam.abandonedAt;
  exam.runningSince = null;
  clearActiveExam(exam.profileId || getActiveProfile()?.id);
  const data = getActiveData();
  if (data) {
    data.activeExam = null;
    saveActiveData();
  }
}

export function setCurrentExamIndex(exam, index) {
  if (!exam) return;
  exam.index = Math.max(0, Math.min(exam.questionIds.length - 1, Number(index) || 0));
  exam.updatedAt = new Date().toISOString();
  persistActiveExam(exam);
}

export function setExamAnswer(exam, questionId, response) {
  if (!exam) return;
  exam.answers[questionId] = {
    ...(exam.answers[questionId] || {}),
    response,
    answeredAt: new Date().toISOString()
  };
  exam.updatedAt = new Date().toISOString();
  persistActiveExam(exam);
}

export function toggleExamFlag(exam, questionId) {
  if (!exam) return false;
  const idx = exam.flags.indexOf(questionId);
  if (idx >= 0) exam.flags.splice(idx, 1); else exam.flags.push(questionId);
  exam.updatedAt = new Date().toISOString();
  persistActiveExam(exam);
  return idx < 0;
}

export function recordExamQuestionTime(exam, questionId, seconds) {
  if (!exam || !questionId) return;
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (!s) return;
  exam.questionTimes[questionId] = Number(exam.questionTimes[questionId] || 0) + s;
  exam.updatedAt = new Date().toISOString();
  persistActiveExam(exam);
}

export function answerState(exam, questionId) {
  const entry = exam?.answers?.[questionId];
  return entry?.response || null;
}

function responseHasContent(response) {
  if (!response) return false;
  if (response.type === 'choices') return Array.isArray(response.selected) && response.selected.length > 0;
  if (response.type === 'assignment') return Object.values(response.assignment || {}).some(v => Array.isArray(v) && v.length > 0);
  if (response.type === 'order') return Array.isArray(response.order) && response.order.length > 0;
  if (response.type === 'review') return !!response.reviewed;
  return false;
}

export function gradeExamQuestion(question, response) {
  const bundle = getInteractionBundle(question?.id);
  const usableKey = hasUsableAnswerKey(question);
  const verified = question?.verificationStatus === 'VERIFIED';
  const grade = determineGrade(question, response, bundle);
  const sourceKeyMatch = compareWithSourceKey(question, response);
  let reason = null;
  if (grade === GRADE.UNGRADABLE) {
    if (!verified) reason = `Not graded: verification status is ${question?.verificationStatus || 'UNKNOWN'}.`;
    else if (!usableKey) reason = 'Not graded: verified record has no usable answer key.';
    else reason = 'Not graded: this response type cannot be compared to the verified key definitively.';
  }
  return {
    questionId: question.id,
    grade,
    verificationStatus: question.verificationStatus,
    usableKey,
    sourceKeyMatch,
    selected: response || null,
    definitive: grade === GRADE.CORRECT || grade === GRADE.INCORRECT,
    ungradableReason: reason
  };
}

export function scoreExam(exam, questions) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const results = [];
  let correct = 0, incorrect = 0, unanswered = 0, ungradable = 0;
  for (const qid of exam.questionIds) {
    const question = qmap.get(qid);
    if (!question) {
      ungradable += 1;
      results.push({ questionId: qid, grade: GRADE.UNGRADABLE, verificationStatus: 'MISSING', sourceKeyMatch: null, selected: null, definitive: false, ungradableReason: 'Question record missing from dataset.' });
      continue;
    }
    const response = exam.answers?.[qid]?.response || null;
    if (!responseHasContent(response)) {
      unanswered += 1;
      const keyReason = !hasUsableAnswerKey(question) || question.verificationStatus !== 'VERIFIED'
        ? `Unanswered. ${question.verificationStatus !== 'VERIFIED' ? `Answer was not evidence-verified (${question.verificationStatus}).` : 'No usable answer key.'}`
        : 'Unanswered.';
      results.push({ questionId: qid, grade: GRADE.UNANSWERED, verificationStatus: question.verificationStatus, sourceKeyMatch: null, selected: null, definitive: false, ungradableReason: keyReason, isUnanswered: true });
      continue;
    }
    const graded = gradeExamQuestion(question, response);
    if (graded.grade === GRADE.CORRECT) correct += 1;
    else if (graded.grade === GRADE.INCORRECT) incorrect += 1;
    else ungradable += 1;
    results.push(graded);
  }

  const total = exam.questionIds.length;
  const gradable = correct + incorrect;
  const percentage = gradable > 0 ? Math.round((correct / gradable) * 100) : null;
  const rawScoreDisplay = `${correct}/${total}`;
  const gradableScoreDisplay = gradable > 0 ? `${correct}/${gradable}` : 'N/A';
  const overtimeMs = Math.max(0, getElapsedMs(exam) - Number(exam.durationMs || 0));

  const breakdown = buildBreakdown(exam, questions, results);
  return {
    examId: exam.id,
    name: exam.name,
    submittedAt: new Date().toISOString(),
    config: exam.config,
    total,
    answered: results.filter(r => responseHasContent(r.selected)).length,
    correct, incorrect, unanswered, ungradable, gradable,
    percentage,
    rawScoreDisplay,
    gradableScoreDisplay,
    durationMs: Number(exam.durationMs || 0),
    elapsedMs: getElapsedMs(exam),
    overtimeMs,
    expired: overtimeMs > 0,
    flags: [...(exam.flags || [])],
    questionTimes: { ...(exam.questionTimes || {}) },
    results,
    breakdown
  };
}

function buildBreakdown(exam, questions, results) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const by = (keyFn, labelFn) => {
    const out = new Map();
    results.forEach(r => {
      const q = qmap.get(r.questionId);
      if (!q) return;
      const key = keyFn(q);
      const item = out.get(key) || { key, label: labelFn(q), total: 0, correct: 0, incorrect: 0, unanswered: 0, ungradable: 0, gradable: 0, percentage: null };
      item.total += 1;
      if (r.grade === GRADE.CORRECT) item.correct += 1;
      else if (r.grade === GRADE.INCORRECT) item.incorrect += 1;
      else if (r.grade === GRADE.UNANSWERED) item.unanswered += 1;
      else item.ungradable += 1;
      item.gradable = item.correct + item.incorrect;
      item.percentage = item.gradable ? Math.round((item.correct / item.gradable) * 100) : null;
      out.set(key, item);
    });
    return [...out.values()].sort((a,b) => b.total - a.total || a.label.localeCompare(b.label));
  };
  return {
    domain: by(q => q.primaryDomain, q => q.primaryDomain),
    difficulty: by(q => q.difficulty, q => q.difficulty),
    format: by(q => q.format, q => q.format),
    verification: by(q => q.verificationStatus, q => q.verificationStatus)
  };
}

export async function submitExam(exam, questions) {
  if (!exam) throw new Error('No active examination.');
  syncExamTime(exam, Date.now());
  const result = scoreExam(exam, questions);
  exam.status = 'submitted';
  exam.submittedAt = result.submittedAt;
  exam.runningSince = null;
  exam.updatedAt = result.submittedAt;
  exam.result = result;
  persistActiveExam(exam);

  const data = getActiveData();
  data.examinations = Array.isArray(data.examinations) ? data.examinations : [];
  const stored = {
    ...result,
    id: exam.id,
    startedAt: exam.startedAt,
    submittedAt: result.submittedAt,
    config: exam.config,
    questionIds: [...exam.questionIds],
    flags: [...(exam.flags || [])],
    questionTimes: { ...(exam.questionTimes || {}) }
  };
  const existing = data.examinations.findIndex(e => e.id === stored.id);
  if (existing >= 0) data.examinations[existing] = stored; else data.examinations.push(stored);
  data.activeExam = null;
  await saveActiveData();
  clearActiveExam(exam.profileId || getActiveProfile()?.id);
  return stored;
}

export function getExamQuestion(exam, questions) {
  if (!exam) return null;
  const id = exam.questionIds[exam.index];
  const question = questions.find(q => q.id === id) || null;
  return question ? { question, index: exam.index, total: exam.questionIds.length } : null;
}

export function examSummary(exam) {
  if (!exam) return null;
  const total = exam.questionIds.length;
  let answered = 0;
  for (const qid of exam.questionIds) {
    if (responseHasContent(exam.answers?.[qid]?.response)) answered += 1;
  }
  return {
    total,
    answered,
    unanswered: total - answered,
    flagged: (exam.flags || []).length,
    elapsedMs: getElapsedMs(exam),
    remainingMs: getRemainingMs(exam),
    expired: isExpired(exam),
    status: exam.status
  };
}

export function getExamHistory(data = getActiveData()) {
  return [...(data?.examinations || [])].sort((a,b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
}

export function compareExamAttempts(a, b) {
  if (!a || !b) return null;
  return {
    scoreDelta: (a.percentage ?? null) !== null && (b.percentage ?? null) !== null ? a.percentage - b.percentage : null,
    correctDelta: (a.correct || 0) - (b.correct || 0),
    unansweredDelta: (a.unanswered || 0) - (b.unanswered || 0),
    ungradableDelta: (a.ungradable || 0) - (b.ungradable || 0),
    elapsedDeltaMs: (a.elapsedMs || 0) - (b.elapsedMs || 0)
  };
}
