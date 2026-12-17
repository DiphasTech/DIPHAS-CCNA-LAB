import { dashboardStats, GRADE } from '../core/analytics.js';
import { getExamHistory } from '../core/exam-engine.js';
import { getGamificationSnapshot } from '../core/gamification.js';
import { buildFilename, dateStamp, downloadCsv, downloadJson, openPrintableReport, reportMeta } from '../core/export-utils.js';
import { escapeHtml } from './common.js';

const el = id => document.getElementById(id);

function profileName(data) { return data?.name || 'Profile'; }

function fmtPct(value) { return value === null || value === undefined ? 'N/A' : `${value}%`; }
function fmtDate(value) { if (!value) return ''; try { return new Date(value).toLocaleString(); } catch { return String(value); } }
function fmtMin(seconds) { return Math.round((Number(seconds) || 0) / 60); }

function attemptRow(a, q) {
  return {
    timestamp: a.timestamp || '',
    questionId: a.questionId || '',
    questionNumber: q?.originalNumber ?? '',
    domain: q?.primaryDomain || '',
    difficulty: q?.difficulty || '',
    format: q?.format || '',
    verificationStatus: a.verificationStatusAtAttempt || q?.verificationStatus || '',
    grade: a.grade || '',
    sourceKeyMatch: a.sourceKeyMatch === true ? 'true' : a.sourceKeyMatch === false ? 'false' : '',
    timeSpentSeconds: Math.round(Number(a.timeSpent) || 0),
    mode: a.mode || a.context || ''
  };
}

export function buildLearningProgressExport(questions, data) {
  const stats = dashboardStats(questions, data);
  const g = getGamificationSnapshot(data, questions);
  const generatedAt = new Date().toISOString();
  const domains = Object.entries(stats.domainStats).map(([domain, s]) => ({
    domain, available: s.available, attempted: s.attempted, correct: s.correct, incorrect: s.incorrect, ungradable: s.ungradable, mastered: s.mastered, accuracy: s.accuracy
  }));
  const difficulties = Object.entries(stats.difficultyStats).map(([difficulty, s]) => ({
    difficulty, available: s.available, attempted: s.attempted, correct: s.correct, accuracy: s.accuracy
  }));
  return {
    format: 'diphas-ccna-lab-progress-export',
    version: 1,
    owner: 'KUCHANA DIPHAS',
    app: 'DIPHAS-CCNA-LAB',
    generatedAt,
    profile: { id: data?.profileId || null, name: profileName(data) },
    note: 'Progress is based only on real local records. UNVERIFIED/INCOMPLETE questions are not correctness evidence.',
    totals: stats.base,
    domains,
    difficulties,
    phases: stats.phaseStats,
    exams: stats.examStats,
    gamification: {
      xpTotal: g.xp?.totalXp ?? 0,
      level: g.xp?.level ?? 1,
      streakCurrent: g.streak?.current ?? 0,
      streakLongest: g.streak?.longest ?? 0,
      daily: g.daily,
      weekly: g.weekly,
      achievementsUnlocked: (g.achievements || []).filter(a => a.unlockedAt).length,
      achievementsTotal: (g.achievements || []).length
    },
    achievements: (g.achievements || []).map(a => ({ id: a.id, name: a.name, unlockedAt: a.unlockedAt || null, progress: a.progress ?? null, target: a.target ?? null })),
    recommendations: (g.recommendations || []).map(r => ({ questionId: r.questionId, reason: r.reason, domain: r.domain, verificationStatus: r.verificationStatus }))
  };
}

function progressRows(exportObj) {
  const rows = [];
  for (const [k, v] of Object.entries(exportObj.totals || {})) rows.push({ section: 'total', key: k, value: v ?? '' });
  for (const d of exportObj.domains || []) rows.push({ section: 'domain', key: d.domain, value: `attempted=${d.attempted}`, correct: d.correct, incorrect: d.incorrect, ungradable: d.ungradable, accuracy: d.accuracy ?? '' , available: d.available });
  for (const d of exportObj.difficulties || []) rows.push({ section: 'difficulty', key: d.difficulty, value: `attempted=${d.attempted}`, correct: d.correct, accuracy: d.accuracy ?? '', available: d.available });
  rows.push({ section: 'gamification', key: 'xpTotal', value: exportObj.gamification?.xpTotal ?? 0 });
  rows.push({ section: 'gamification', key: 'level', value: exportObj.gamification?.level ?? 1 });
  rows.push({ section: 'gamification', key: 'streakCurrent', value: exportObj.gamification?.streakCurrent ?? 0 });
  rows.push({ section: 'gamification', key: 'streakLongest', value: exportObj.gamification?.streakLongest ?? 0 });
  return rows;
}

function examResultRows(exam, questions) {
  const qmap = new Map((questions || []).map(q => [q.id, q]));
  return (exam?.results || []).map(r => {
    const q = qmap.get(r.questionId);
    const time = exam?.questionTimes?.[r.questionId];
    return {
      examId: exam.id || '',
      submittedAt: exam.submittedAt || '',
      questionId: r.questionId || '',
      questionNumber: q?.originalNumber ?? '',
      domain: q?.primaryDomain || '',
      difficulty: q?.difficulty || '',
      format: q?.format || '',
      verificationStatus: r.verificationStatus || q?.verificationStatus || '',
      result: r.grade || '',
      definitive: r.definitive ? 'true' : 'false',
      sourceKeyMatch: r.sourceKeyMatch === true ? 'true' : r.sourceKeyMatch === false ? 'false' : '',
      timeSpentSeconds: time === undefined ? '' : Math.round(Number(time) || 0),
      reason: r.ungradableReason || ''
    };
  });
}

function examSummaryRow(exam) {
  return {
    examId: exam.id || '',
    name: exam.name || '',
    submittedAt: exam.submittedAt || '',
    mode: exam.config?.mode || '',
    total: exam.total ?? '',
    answered: exam.answered ?? '',
    correct: exam.correct ?? '',
    incorrect: exam.incorrect ?? '',
    unanswered: exam.unanswered ?? '',
    ungradable: exam.ungradable ?? '',
    rawScore: exam.rawScoreDisplay || '',
    gradableScore: exam.gradableScoreDisplay || '',
    percentage: exam.percentage ?? '',
    durationMinutes: Math.round((Number(exam.durationMs) || 0) / 60000),
    elapsedMinutes: Math.round((Number(exam.elapsedMs) || 0) / 60000),
    overtimeMinutes: Math.round((Number(exam.overtimeMs) || 0) / 60000)
  };
}

export function buildExamReportExport(exam, questions, data) {
  return {
    format: 'diphas-ccna-lab-exam-report',
    version: 1,
    owner: 'KUCHANA DIPHAS',
    app: 'DIPHAS-CCNA-LAB',
    generatedAt: new Date().toISOString(),
    profile: { id: data?.profileId || null, name: profileName(data) },
    note: 'Exam report contains real stored exam records only. UNVERIFIED/INCOMPLETE questions remain ungradable and are not counted as correct or incorrect.',
    exam: exam || null,
    rows: examResultRows(exam, questions)
  };
}

export function buildRevisionExport(questions, data) {
  const qmap = new Map((questions || []).map(q => [q.id, q]));
  const attempts = Array.isArray(data?.attempts) ? data.attempts : [];
  const definitiveMistakes = attempts.filter(a => a.grade === GRADE.INCORRECT).map(a => ({ type: 'definitive_mistake', ...attemptRow(a, qmap.get(a.questionId)) }));
  const sourceMismatches = attempts.filter(a => a.grade === GRADE.UNGRADABLE && a.sourceKeyMatch === false).map(a => ({ type: 'source_key_mismatch_non_definitive', ...attemptRow(a, qmap.get(a.questionId)) }));
  const ungradable = attempts.filter(a => a.grade === GRADE.UNGRADABLE).map(a => ({ type: 'ungradable_attempt', ...attemptRow(a, qmap.get(a.questionId)) }));
  const flagged = (data?.flags || []).map(id => { const q = qmap.get(id); return { type: 'flagged', questionId: id, questionNumber: q?.originalNumber ?? '', domain: q?.primaryDomain || '', difficulty: q?.difficulty || '', format: q?.format || '', verificationStatus: q?.verificationStatus || '' }; });
  const bookmarked = (data?.bookmarks || []).map(id => { const q = qmap.get(id); return { type: 'bookmarked', questionId: id, questionNumber: q?.originalNumber ?? '', domain: q?.primaryDomain || '', difficulty: q?.difficulty || '', format: q?.format || '', verificationStatus: q?.verificationStatus || '' }; });
  const notes = Object.entries(data?.personalNotes || {}).map(([id, note]) => { const q = qmap.get(id); return { type: 'note', questionId: id, questionNumber: q?.originalNumber ?? '', domain: q?.primaryDomain || '', verificationStatus: q?.verificationStatus || '', note: String(note || '') }; });
  const g = getGamificationSnapshot(data, questions);
  const recommendations = (g.recommendations || []).map(r => ({ type: 'recommendation', questionId: r.questionId, domain: r.domain || '', verificationStatus: r.verificationStatus || '', reason: r.reason || '', priority: r.priority ?? '' }));
  return {
    format: 'diphas-ccna-lab-revision-export',
    version: 1,
    owner: 'KUCHANA DIPHAS',
    app: 'DIPHAS-CCNA-LAB',
    generatedAt: new Date().toISOString(),
    profile: { id: data?.profileId || null, name: profileName(data) },
    note: 'Revision/mistake export contains real local records only. Source-key mismatches are not definitive correctness results.',
    counts: { definitiveMistakes: definitiveMistakes.length, sourceMismatches: sourceMismatches.length, ungradableAttempts: ungradable.length, flagged: flagged.length, bookmarked: bookmarked.length, notes: notes.length, recommendations: recommendations.length },
    definitiveMistakes, sourceMismatches, ungradableAttempts: ungradable, flagged, bookmarked, notes, recommendations
  };
}

function printableProgress(exportObj) {
  return {
    meta: reportMeta({ title: 'Learning Progress Report', profileName: exportObj.profile?.name, exportedAt: exportObj.generatedAt, subtitle: 'Real local learning/progress records', extra: ['KUCHANA DIPHAS branding', 'Local-only export'] }),
    note: exportObj.note,
    sections: [
      { title: 'Totals', description: 'Overall real recorded progress.', summary: [
        { label: 'Questions available', value: String(exportObj.totals?.available ?? 0) },
        { label: 'Attempted', value: String(exportObj.totals?.attempted ?? 0) },
        { label: 'Accuracy', value: fmtPct(exportObj.totals?.accuracy) },
        { label: 'Mastered', value: String(exportObj.totals?.mastered ?? 0) },
        { label: 'XP / Level', value: `${exportObj.gamification?.xpTotal ?? 0} / L${exportObj.gamification?.level ?? 1}` },
        { label: 'Streak', value: `${exportObj.gamification?.streakCurrent ?? 0} (longest ${exportObj.gamification?.streakLongest ?? 0})` }
      ] },
      { title: 'Domain Breakdown', description: 'Recorded performance by official CCNA domain.', rows: (exportObj.domains || []).map(d => ({ Domain: d.domain, Available: d.available, Attempted: d.attempted, Correct: d.correct, Incorrect: d.incorrect, Ungradable: d.ungradable, Accuracy: fmtPct(d.accuracy), Mastered: d.mastered })) },
      { title: 'Difficulty Breakdown', description: 'Recorded performance by difficulty.', rows: (exportObj.difficulties || []).map(d => ({ Difficulty: d.difficulty, Available: d.available, Attempted: d.attempted, Correct: d.correct, Accuracy: fmtPct(d.accuracy) })) },
      { title: 'Achievements', description: 'Unlocked/locked achievement status from real records.', rows: (exportObj.achievements || []).map(a => ({ Achievement: a.name, Status: a.unlockedAt ? 'Unlocked' : 'Locked', Progress: `${a.progress ?? 0}/${a.target ?? 0}`, UnlockedAt: fmtDate(a.unlockedAt) })) },
      { title: 'Recommendations', description: 'Rule-based recommendations from real local data.', rows: (exportObj.recommendations || []).map(r => ({ Question: r.questionId, Domain: r.domain || '', Verification: r.verificationStatus || '', Reason: r.reason || '' })), empty: 'No recommendations available.' }
    ]
  };
}

function printableExam(exportObj) {
  const exam = exportObj.exam || {};
  const qRows = (exportObj.rows || []).map(r => ({ Question: r.questionId, No: r.questionNumber, Domain: r.domain, Difficulty: r.difficulty, Format: r.format, Verification: r.verificationStatus, Result: r.result, 'Time (s)': r.timeSpentSeconds, Note: r.reason }));
  return {
    meta: reportMeta({ title: 'Examination Report', profileName: exportObj.profile?.name, exportedAt: exportObj.generatedAt, subtitle: exam.name || 'Exam report', extra: [exam.id ? `Exam ${exam.id}` : 'Exam', exam.submittedAt ? `Submitted ${fmtDate(exam.submittedAt)}` : 'Not submitted'] }),
    note: exportObj.note,
    sections: [
      { title: 'Exam Summary', summary: [
        { label: 'Raw score', value: String(exam.rawScoreDisplay || 'N/A') },
        { label: 'Gradable score', value: String(exam.gradableScoreDisplay || 'N/A') },
        { label: 'Accuracy', value: fmtPct(exam.percentage) },
        { label: 'Answered', value: `${exam.answered ?? 0}/${exam.total ?? 0}` },
        { label: 'Ungradable', value: String(exam.ungradable ?? 0) },
        { label: 'Overtime', value: `${Math.round((Number(exam.overtimeMs)||0)/60000)} min` }
      ], paragraph: `Mode: ${exam.config?.mode || 'N/A'}. Duration: ${Math.round((Number(exam.durationMs)||0)/60000)} min. Elapsed: ${Math.round((Number(exam.elapsedMs)||0)/60000)} min.` },
      { title: 'Domain Breakdown', rows: (exam.breakdown?.domain || []).map(r => ({ Domain: r.label, Total: r.total, Correct: r.correct, Incorrect: r.incorrect, Unanswered: r.unanswered, Ungradable: r.ungradable, Accuracy: fmtPct(r.percentage) })) },
      { title: 'Question Results', description: 'Per-question exam outcomes from stored exam record.', rows: qRows }
    ]
  };
}

function printableRevision(exportObj) {
  return {
    meta: reportMeta({ title: 'Revision / Mistakes Report', profileName: exportObj.profile?.name, exportedAt: exportObj.generatedAt, subtitle: 'Real local revision and mistake records', extra: ['No invented results'] }),
    note: exportObj.note,
    sections: [
      { title: 'Summary', summary: [
        { label: 'Definitive mistakes', value: String(exportObj.counts?.definitiveMistakes ?? 0) },
        { label: 'Source-key mismatches', value: String(exportObj.counts?.sourceMismatches ?? 0) },
        { label: 'Ungradable attempts', value: String(exportObj.counts?.ungradableAttempts ?? 0) },
        { label: 'Flagged', value: String(exportObj.counts?.flagged ?? 0) },
        { label: 'Bookmarked', value: String(exportObj.counts?.bookmarked ?? 0) },
        { label: 'Notes', value: String(exportObj.counts?.notes ?? 0) }
      ] },
      { title: 'Definitive Mistakes', rows: (exportObj.definitiveMistakes || []).map(r => ({ Time: fmtDate(r.timestamp), Question: r.questionId, Domain: r.domain, Verification: r.verificationStatus, Grade: r.grade, Mode: r.mode })) },
      { title: 'Source-key Mismatches (Non-definitive)', description: 'These did not match the source key but are not definitive correctness results.', rows: (exportObj.sourceMismatches || []).map(r => ({ Time: fmtDate(r.timestamp), Question: r.questionId, Domain: r.domain, Verification: r.verificationStatus, Grade: r.grade, Mode: r.mode })) },
      { title: 'Flagged / Bookmarked', rows: [...(exportObj.flagged || []), ...(exportObj.bookmarked || [])].map(r => ({ Type: r.type, Question: r.questionId, Domain: r.domain, Difficulty: r.difficulty, Verification: r.verificationStatus })) },
      { title: 'Recommendations', rows: (exportObj.recommendations || []).map(r => ({ Question: r.questionId, Domain: r.domain, Verification: r.verificationStatus, Priority: r.priority, Reason: r.reason })) }
    ]
  };
}

function selectedExam(data) {
  const exams = getExamHistory(data);
  const id = el('exportExamSelect')?.value;
  return exams.find(e => e.id === id) || exams[0] || null;
}

function renderExamSelect(data) {
  const select = el('exportExamSelect');
  if (!select) return;
  const exams = getExamHistory(data);
  if (!exams.length) {
    select.innerHTML = '<option value="">No examination history yet</option>';
    return;
  }
  const current = select.value;
  select.innerHTML = exams.map(exam => `<option value="${escapeHtml(exam.id)}">${escapeHtml(fmtDate(exam.submittedAt))} · ${escapeHtml(exam.name || 'Exam')} · ${escapeHtml(exam.rawScoreDisplay || '')}</option>`).join('');
  if (current && exams.some(e => e.id === current)) select.value = current;
}

export function renderExportCenter(questions, data) {
  renderExamSelect(data);
  const exams = getExamHistory(data);
  const attempts = Array.isArray(data?.attempts) ? data.attempts.length : 0;
  const exportMeta = el('exportCenterMeta');
  if (exportMeta) exportMeta.innerHTML = `<span class="pill">Profile: ${escapeHtml(profileName(data))}</span><span class="pill">Attempts: ${attempts}</span><span class="pill">Exams: ${exams.length}</span><span class="pill">Local-only exports</span>`;
  const note = el('exportCenterNote');
  if (note) note.textContent = exams.length ? 'Exports use real local profile records only. UNVERIFIED/INCOMPLETE items remain ungradable and are never shown as correct/incorrect.' : 'No exam history yet. Progress/revision/backup exports are still available when local records exist.';
}

export function wireExportCenter(getQuestions, getData, toast) {
  const q = () => getQuestions() || [];
  const d = () => getData();
  const p = () => profileName(d());

  el('exportProgressJsonBtn')?.addEventListener('click', () => {
    const obj = buildLearningProgressExport(q(), d());
    downloadJson(obj, buildFilename({ type: 'learning-progress', profileName: p(), ext: 'json' }));
    toast('Learning progress JSON exported');
  });
  el('exportProgressCsvBtn')?.addEventListener('click', () => {
    const obj = buildLearningProgressExport(q(), d());
    downloadCsv(progressRows(obj), ['section','key','value','correct','incorrect','ungradable','accuracy','available'], buildFilename({ type: 'learning-progress', profileName: p(), ext: 'csv' }));
    toast('Learning progress CSV exported');
  });
  el('exportProgressPrintBtn')?.addEventListener('click', () => {
    openPrintableReport(printableProgress(buildLearningProgressExport(q(), d())));
  });

  el('exportExamJsonBtn')?.addEventListener('click', () => {
    const exam = selectedExam(d());
    if (!exam) return toast('No examination record selected');
    downloadJson(buildExamReportExport(exam, q(), d()), buildFilename({ type: `exam-report-${exam.id}`, profileName: p(), ext: 'json' }));
    toast('Examination JSON exported');
  });
  el('exportExamCsvBtn')?.addEventListener('click', () => {
    const exam = selectedExam(d());
    if (!exam) return toast('No examination record selected');
    const exportObj = buildExamReportExport(exam, q(), d());
    downloadCsv(exportObj.rows, ['examId','submittedAt','questionId','questionNumber','domain','difficulty','format','verificationStatus','result','definitive','sourceKeyMatch','timeSpentSeconds','reason'], buildFilename({ type: `exam-report-${exam.id}`, profileName: p(), ext: 'csv' }));
    toast('Examination CSV exported');
  });
  el('exportExamPrintBtn')?.addEventListener('click', () => {
    const exam = selectedExam(d());
    if (!exam) return toast('No examination record selected');
    openPrintableReport(printableExam(buildExamReportExport(exam, q(), d())));
  });
  el('exportExamHistoryCsvBtn')?.addEventListener('click', () => {
    const rows = getExamHistory(d()).map(examSummaryRow);
    if (!rows.length) return toast('No examination history to export');
    downloadCsv(rows, ['examId','name','submittedAt','mode','total','answered','correct','incorrect','unanswered','ungradable','rawScore','gradableScore','percentage','durationMinutes','elapsedMinutes','overtimeMinutes'], buildFilename({ type: 'exam-history', profileName: p(), ext: 'csv' }));
    toast('Exam history CSV exported');
  });

  el('exportRevisionJsonBtn')?.addEventListener('click', () => {
    const obj = buildRevisionExport(q(), d());
    downloadJson(obj, buildFilename({ type: 'revision-mistakes', profileName: p(), ext: 'json' }));
    toast('Revision/mistakes JSON exported');
  });
  el('exportRevisionCsvBtn')?.addEventListener('click', () => {
    const obj = buildRevisionExport(q(), d());
    const rows = [...obj.definitiveMistakes, ...obj.sourceMismatches, ...obj.ungradableAttempts, ...obj.flagged, ...obj.bookmarked, ...obj.notes, ...obj.recommendations];
    downloadCsv(rows, ['type','timestamp','questionId','questionNumber','domain','difficulty','format','verificationStatus','grade','sourceKeyMatch','timeSpentSeconds','mode','reason','priority','note'], buildFilename({ type: 'revision-mistakes', profileName: p(), ext: 'csv' }));
    toast('Revision/mistakes CSV exported');
  });
  el('exportRevisionPrintBtn')?.addEventListener('click', () => {
    openPrintableReport(printableRevision(buildRevisionExport(q(), d())));
  });
}
