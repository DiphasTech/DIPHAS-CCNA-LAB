import { DIFFICULTIES, FORMATS, LEARNING_PHASES, OFFICIAL_DOMAINS, VERIFICATION_STATUSES } from '../data/constants.js';
import { GRADE } from '../core/analytics.js';
import { getInteractionBundle } from '../core/interaction-loader.js';
import { escapeHtml, formatLabel, questionMeta, statusBadge, shortText } from './common.js';
import { getResponse, hasResponse, renderFeedback, renderQuestionBody, wireQuestionInteraction } from './question-renderer.js';
import {
  abandonExam, compareExamAttempts, createExam, examSummary, formatDuration, getElapsedMs, getExamHistory,
  getExamQuestion, getRemainingMs, isExpired, loadActiveExam, pauseExam, recordExamQuestionTime,
  recoverExamOnLoad, resumeExam, setCurrentExamIndex, setExamAnswer, submitExam, syncExamTime,
  toggleExamFlag, validateExamConfig, getSelectedDurationMinutes, defaultExamConfig, persistActiveExam,
  clearActiveExam
} from '../core/exam-engine.js';
import { getActiveData, getActiveProfile, saveActiveData } from '../core/profile-manager.js';

const el = id => document.getElementById(id);
let tickHandle = null;
let renderedQuestionAt = Date.now();
let lastRenderedQuestionId = null;
let activeHandlers = {};
let lastResultId = null;
let recoveryCheckedThisPage = false;

function stopTick() { if (tickHandle) { clearInterval(tickHandle); tickHandle = null; } }
function currentExam() { return loadActiveExam(getActiveProfile()?.id); }

function saveDraftResponse(exam, question) {
  if (!exam || !question) return;
  const workspace = document.getElementById('examQuestion');
  if (!workspace) return;
  setExamAnswer(exam, question.id, getResponse(workspace, question));
}

function flushQuestionTime(exam) {
  if (!exam || !lastRenderedQuestionId) return;
  const seconds = Math.round((Date.now() - renderedQuestionAt) / 1000);
  if (seconds > 0) recordExamQuestionTime(exam, lastRenderedQuestionId, seconds);
  renderedQuestionAt = Date.now();
}

function persistExam(exam) {
  exam.updatedAt = new Date().toISOString();
  persistActiveExam(exam);
}

function startTick() {
  stopTick();
  tickHandle = setInterval(() => {
    const exam = currentExam();
    if (!exam || exam.status === 'submitted' || exam.status === 'abandoned') { stopTick(); return; }
    // Persist running exam periodically for crash/refresh recovery (no auto-submit).
    if (exam.status === 'active') {
      syncExamTime(exam, Date.now());
    }
    const remaining = getRemainingMs(exam);
    const elapsed = getElapsedMs(exam);
    const expired = isExpired(exam);
    const timer = el('examTimer');
    const status = el('examTimerStatus');
    const wrap = el('examTimerWrap');
    const overtime = el('examOvertime');
    const banner = el('examExpiredBanner');
    const elapsedEl = el('examElapsed');
    if (timer) timer.textContent = formatDuration(remaining);
    if (status) {
      status.textContent = exam.status === 'paused' ? 'Paused' : (expired ? 'TIME EXPIRED — overtime running' : 'Time remaining');
      status.className = `exam-timer-status ${exam.status === 'paused' ? 'paused' : (expired ? 'expired' : 'running')}`;
    }
    if (wrap) wrap.classList.toggle('expired', expired);
    if (overtime) {
      const over = Math.max(0, elapsed - Number(exam.durationMs || 0));
      overtime.textContent = over > 0 ? `Overtime: ${formatDuration(over)}` : '';
      overtime.classList.toggle('hidden', over <= 0);
    }
    if (banner) banner.classList.toggle('hidden', !expired);
    if (elapsedEl) elapsedEl.textContent = formatDuration(elapsed);
    // CRITICAL: no auto-submit at 00:00. UI updates only.
  }, 1000);
}

function optionList(values, selected = 'ALL', all = 'All') {
  return `<option value="ALL" ${selected === 'ALL' ? 'selected' : ''}>${escapeHtml(all)}</option>${values.map(v => `<option value="${escapeHtml(v)}" ${selected === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}`;
}

export function renderExamSetup(questions, data, handlers = {}) {
  activeHandlers = handlers;
  const host = el('examSetupHost');
  if (!host) return;
  const cfg = defaultExamConfig();
  const bookmarks = (data.bookmarks || []).length;
  const incorrect = (data.attempts || []).filter(a => a.grade === GRADE.INCORRECT).length;
  host.innerHTML = `
  <div class="card exam-setup-card">
    <div class="card-head">
      <h2>Examination Setup</h2>
      <span class="muted">Configure, start, pause, recover and submit manually</span>
    </div>
    <form id="examSetupForm" class="filter-form exam-setup-form">
      <div class="filter-grid exam-setup-grid">
        <label>Examination mode
          <select class="select" name="mode">
            <option value="full">Full CCNA mixed</option>
            <option value="domain">Domain-based</option>
            <option value="phase">Phase-based</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <label>CCNA domain
          <select class="select" name="domain">${optionList(OFFICIAL_DOMAINS, 'ALL', 'Select / all domains')}</select>
        </label>
        <label>Learning phase
          <select class="select" name="phase"><option value="ALL">Select / all phases</option>${LEARNING_PHASES.map(p => `<option value="${p.id}">${p.id.replace('phase-', 'Phase ')} — ${escapeHtml(p.name)}</option>`).join('')}</select>
        </label>
        <label>Difficulty
          <select class="select" name="difficulty">${optionList(DIFFICULTIES, 'ALL', 'All difficulties')}</select>
        </label>
        <label>Question format
          <select class="select" name="format">${optionList(FORMATS, 'ALL', 'All formats')}</select>
        </label>
        <label>Question source
          <select class="select" name="source">
            <option value="ALL">Original + supplementary</option>
            <option value="ORIGINAL_DUMP">Original dump only</option>
            <option value="SUPPLEMENTARY">Supplementary only</option>
          </select>
        </label>
        <label>Number of questions
          <input class="input" type="number" name="count" min="1" max="200" value="${cfg.count}">
        </label>
        <label>Question order
          <select class="select" name="order">
            <option value="random">Random</option>
            <option value="sequential">Sequential</option>
          </select>
        </label>
        <label>Duration
          <select class="select" name="durationMinutes">
            <option value="30">30 minutes</option>
            <option value="60">60 minutes</option>
            <option value="90" selected>90 minutes</option>
            <option value="100">100 minutes</option>
            <option value="120">120 minutes</option>
            <option value="150">150 minutes</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <label id="customDurationWrap" class="hidden">Custom duration (minutes)
          <input class="input" type="number" name="customDurationMinutes" min="1" max="600" value="90">
        </label>
        <label>Verification filter
          <select class="select" name="verification">${optionList(VERIFICATION_STATUSES, 'ALL', 'All verification statuses')}</select>
        </label>
        <label>Exam name
          <input class="input" type="text" name="name" maxlength="80" value="CCNA Examination">
        </label>
      </div>
      <div class="toggle-grid">
        <label><input type="checkbox" name="verifiedOnly"> Verified-only mode (gradable only)</label>
        <label><input type="checkbox" name="bookmarkedOnly"> Bookmarked questions only (${bookmarks})</label>
        <label><input type="checkbox" name="incorrectOnly"> Previously incorrect only (${incorrect})</label>
        <label><input type="checkbox" name="unattemptedOnly"> Unattempted questions only</label>
        <label><input type="checkbox" name="flaggedOnly"> Flagged questions only</label>
      </div>
      <div class="form-row top-gap">
        <button type="button" class="btn secondary" id="examPreviewBtn">Validate configuration</button>
        <button type="submit" class="btn primary" id="examStartBtn">Start Examination</button>
      </div>
    </form>
    <div id="examSetupFeedback" class="top-gap muted tiny">Choose a configuration and validate it before starting.</div>
    <p class="ungradable-note top-gap">Only VERIFIED questions can be graded definitively. UNVERIFIED, DISPUTED and INCOMPLETE questions are shown but marked UNGRADABLE. The timer never auto-submits.</p>
  </div>`;

  const form = el('examSetupForm');
  const feedback = el('examSetupFeedback');
  const duration = form.querySelector('[name="durationMinutes"]');
  const customWrap = el('customDurationWrap');
  const syncCustom = () => customWrap.classList.toggle('hidden', duration.value !== 'custom');
  duration.addEventListener('change', syncCustom); syncCustom();

  function readConfig() {
    const cfg = {};
    for (const [k, v] of new FormData(form).entries()) cfg[k] = v;
    ['verifiedOnly','bookmarkedOnly','incorrectOnly','unattemptedOnly','flaggedOnly'].forEach(k => { cfg[k] = form.querySelector(`[name="${k}"]`).checked; });
    cfg.durationMinutes = cfg.durationMinutes === 'custom' ? 'custom' : Number(cfg.durationMinutes);
    cfg.count = Number(cfg.count || 20);
    cfg.customDurationMinutes = Number(cfg.customDurationMinutes || 90);
    return cfg;
  }
  function showValidation() {
    const result = validateExamConfig(readConfig(), questions, getActiveData());
    const lines = [];
    lines.push(`Matching pool: ${result.poolSize} question(s). Selected: ${Math.min(result.config.count, result.poolSize)}.`);
    lines.push(`Duration: ${getSelectedDurationMinutes(result.config)} minute(s). Order: ${result.config.order}.`);
    if (result.errors.length) lines.push(`Errors: ${result.errors.join(' ')}`);
    if (result.warnings.length) lines.push(`Warnings: ${result.warnings.join(' ')}`);
    if (!result.errors.length) lines.push('Configuration is valid.');
    feedback.innerHTML = `<div class="${result.errors.length ? 'recommendation bad' : 'recommendation good'}">${lines.map(escapeHtml).join('<br>')}</div>`;
    return result;
  }
  el('examPreviewBtn').addEventListener('click', showValidation);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const result = showValidation();
    if (!result.valid) { handlers.onToast?.(result.errors[0] || 'Invalid exam configuration'); return; }
    try {
      const exam = createExam(questions, getActiveData(), result.config);
      handlers.onToast?.(`Examination started (${exam.questionIds.length} questions).`);
      handlers.onChanged?.(exam);
    } catch (err) {
      handlers.onToast?.(err.message || 'Could not start examination');
    }
  });
}

function answeredIds(exam) {
  return new Set((exam.questionIds || []).filter(qid => hasResponse(exam.answers?.[qid]?.response)));
}

function persistAndRender(exam, questions, data, handlers) {
  persistExam(exam);
  renderExamActive(questions, data, handlers);
}

function navigateExam(questions, data, handlers, nextIndex) {
  const exam = currentExam();
  if (!exam) return;
  const item = getExamQuestion(exam, questions);
  if (item?.question) {
    saveDraftResponse(exam, item.question);
    flushQuestionTime(exam);
  }
  setCurrentExamIndex(exam, nextIndex);
  syncExamTime(exam, Date.now());
  renderExamActive(questions, getActiveData(), handlers);
}

export function renderExamActive(questions, data, handlers = {}) {
  activeHandlers = handlers;
  const exam = currentExam();
  const host = el('examActiveHost');
  if (!host) return;
  if (exam && exam.status === 'active') window.__diphasExamLive = exam.id;
  if (!exam || exam.status === 'submitted' || exam.status === 'abandoned') {
    host.innerHTML = `<div class="empty-state"><strong>No active examination</strong><span>Configure and start an examination.</span></div>`;
    stopTick();
    return;
  }

  const item = getExamQuestion(exam, questions);
  if (!item) {
    host.innerHTML = `<div class="empty-state"><strong>Examination question unavailable</strong><span>The saved exam references a missing question. You can abandon this exam.</span><div class="form-row top-gap"><button type="button" class="btn danger" id="examAbortMissing">Abandon exam</button></div></div>`;
    el('examAbortMissing')?.addEventListener('click', () => { abandonExam(exam); handlers.onChanged?.(); });
    return;
  }

  const { question, index, total } = item;
  const bundle = getInteractionBundle(question.id);
  const response = exam.answers?.[question.id]?.response || null;
  const answered = answeredIds(exam);
  const summary = examSummary(exam);
  const expired = isExpired(exam);
  const paused = exam.status === 'paused';

  host.innerHTML = `
  <div class="exam-layout">
    <div class="card exam-main">
      <div class="exam-topbar">
        <div>
          <span class="eyebrow">Examination · ${escapeHtml(exam.name)}</span>
          <h2>Question ${index + 1} of ${total}</h2>
          <p class="muted tiny">${escapeHtml(exam.config.mode)} · ${exam.config.order} · ${Math.round(exam.durationMs/60000)} min allocated</p>
        </div>
        <div class="exam-timer-wrap ${expired ? 'expired' : ''}" id="examTimerWrap">
          <span class="k">Timer</span>
          <strong class="exam-timer" id="examTimer">${formatDuration(getRemainingMs(exam))}</strong>
          <span class="exam-timer-status ${paused ? 'paused' : (expired ? 'expired' : 'running')}" id="examTimerStatus">${paused ? 'Paused' : (expired ? 'TIME EXPIRED — overtime running' : 'Time remaining')}</span>
          <span class="exam-overtime ${expired ? '' : 'hidden'}" id="examOvertime">${expired ? `Overtime: ${formatDuration(getElapsedMs(exam) - exam.durationMs)}` : ''}</span>
        </div>
      </div>
      <div id="examExpiredBanner" class="exam-expired-banner ${expired ? '' : 'hidden'}" role="alert">
        <strong>TIME EXPIRED</strong>
        <span>The allocated time has ended. The exam has NOT been submitted. You may continue answering, reviewing and navigating. Submit only when you choose to.</span>
      </div>
      <div class="exam-progress-row">
        <span class="badge ${answered.has(question.id) ? 'badge-good' : 'badge-warn'}" id="examAnswerState">${answered.has(question.id) ? 'Answered' : 'Unanswered'}</span>
        <span class="badge ${exam.flags.includes(question.id) ? 'badge-warn' : 'badge-neutral'}" id="examFlagState">${exam.flags.includes(question.id) ? 'Flagged for review' : 'Not flagged'}</span>
        <span class="muted tiny" id="examCounts">Answered ${summary.answered}/${summary.total} · Unanswered ${summary.unanswered} · Flagged ${summary.flagged}</span>
      </div>
      <div class="question-workspace" id="examQuestion">
        ${renderQuestionBody(question, { bundle, answer: response, prefs: data.preferences || {}, mode: 'exam' })}
      </div>
      <div class="action-bar exam-actions">
        <button type="button" class="btn" id="examPrev" ${index === 0 ? 'disabled' : ''}>Previous</button>
        <button type="button" class="btn" id="examNext" ${index === total - 1 ? 'disabled' : ''}>Next</button>
        <button type="button" class="btn ${exam.flags.includes(question.id) ? 'secondary' : ''}" id="examFlag">${exam.flags.includes(question.id) ? 'Unflag' : 'Flag for review'}</button>
        <button type="button" class="btn" id="examClear">Clear answer</button>
        <span class="spacer"></span>
        <button type="button" class="btn secondary" id="examPause">${paused ? 'Resume Exam' : 'Pause Exam'}</button>
        <button type="button" class="btn primary" id="examSubmit">Submit Examination</button>
      </div>
      <p class="muted tiny">Autosaved locally after every answer and navigation action. Submission is manual only.</p>
    </div>
    <aside class="card exam-side">
      <div class="card-head"><h3>Question Navigator</h3><span class="muted">jump to any question</span></div>
      <div class="exam-legend">
        <span><i class="legend-dot current"></i>Current</span>
        <span><i class="legend-dot answered"></i>Answered</span>
        <span><i class="legend-dot unanswered"></i>Unanswered</span>
        <span><i class="legend-dot flagged"></i>Flagged</span>
      </div>
      <div class="exam-nav-grid" id="examNavGrid">
        ${exam.questionIds.map((qid, i) => {
          const isCurrent = i === index;
          const isAnswered = answered.has(qid);
          const isFlagged = exam.flags.includes(qid);
          return `<button type="button" class="exam-nav-btn ${isCurrent ? 'current' : ''} ${isAnswered ? 'answered' : 'unanswered'} ${isFlagged ? 'flagged' : ''}" data-exam-index="${i}" aria-label="Question ${i + 1}${isAnswered ? ', answered' : ', unanswered'}${isFlagged ? ', flagged' : ''}">${i + 1}</button>`;
        }).join('')}
      </div>
      <div class="stat-list top-gap">
        <div class="stat-row"><span class="k">Answered</span><span class="v" id="examStatAnswered">${summary.answered}</span></div>
        <div class="stat-row"><span class="k">Unanswered</span><span class="v" id="examStatUnanswered">${summary.unanswered}</span></div>
        <div class="stat-row"><span class="k">Flagged</span><span class="v" id="examStatFlagged">${summary.flagged}</span></div>
        <div class="stat-row"><span class="k">Elapsed</span><span class="v" id="examElapsed">${formatDuration(getElapsedMs(exam))}</span></div>
        <div class="stat-row"><span class="k">Allocated</span><span class="v">${formatDuration(exam.durationMs)}</span></div>
      </div>
      <div class="form-row top-gap">
        <button type="button" class="btn danger small" id="examAbandon">Abandon exam</button>
      </div>
      <p class="muted tiny top-gap">Abandon discards this unfinished exam. Submitted exam history is not affected.</p>
    </aside>
  </div>`;

  lastRenderedQuestionId = question.id;
  renderedQuestionAt = Date.now();

  const workspace = el('examQuestion');
  wireQuestionInteraction(workspace, question, bundle, () => {
    setExamAnswer(exam, question.id, getResponse(workspace, question));
    syncExamTime(exam, Date.now());
    // update lightweight UI state without losing input focus where possible
    const nowAnswered = hasResponse(getResponse(workspace, question));
    const badge = el('examAnswerState');
    if (badge) { badge.textContent = nowAnswered ? 'Answered' : 'Unanswered'; badge.className = `badge ${nowAnswered ? 'badge-good' : 'badge-warn'}`; }
    const navBtn = host.querySelector(`[data-exam-index="${index}"]`);
    if (navBtn) { navBtn.classList.toggle('answered', nowAnswered); navBtn.classList.toggle('unanswered', !nowAnswered); }
    const summary2 = examSummary(currentExam());
    const c = el('examCounts'); if (c) c.textContent = `Answered ${summary2.answered}/${summary2.total} · Unanswered ${summary2.unanswered} · Flagged ${summary2.flagged}`;
    const sa = el('examStatAnswered'); if (sa) sa.textContent = String(summary2.answered);
    const su = el('examStatUnanswered'); if (su) su.textContent = String(summary2.unanswered);
  });

  el('examPrev')?.addEventListener('click', () => navigateExam(questions, data, handlers, index - 1));
  el('examNext')?.addEventListener('click', () => navigateExam(questions, data, handlers, index + 1));
  el('examFlag')?.addEventListener('click', () => {
    saveDraftResponse(exam, question);
    flushQuestionTime(exam);
    toggleExamFlag(exam, question.id);
    syncExamTime(exam, Date.now());
    renderExamActive(questions, getActiveData(), handlers);
  });
  el('examClear')?.addEventListener('click', () => {
    saveDraftResponse(exam, question);
    flushQuestionTime(exam);
    delete exam.answers[question.id];
    persistAndRender(exam, questions, getActiveData(), handlers);
  });
  el('examPause')?.addEventListener('click', () => {
    const ex = currentExam();
    if (!ex) return;
    const itemNow = getExamQuestion(ex, questions);
    if (itemNow?.question) { saveDraftResponse(ex, itemNow.question); flushQuestionTime(ex); }
    if (ex.status === 'paused') resumeExam(ex, Date.now());
    else pauseExam(ex, Date.now());
    renderExamActive(questions, getActiveData(), handlers);
  });
  el('examSubmit')?.addEventListener('click', () => openSubmitConfirm(currentExam(), questions, getActiveData(), handlers));
  el('examAbandon')?.addEventListener('click', () => {
    if (!confirm('Abandon this unfinished examination? This cannot be recovered. Submitted exam history is not affected.')) return;
    flushQuestionTime(exam);
    abandonExam(currentExam(), Date.now());
    stopTick();
    handlers.onToast?.('Examination abandoned.');
    handlers.onChanged?.();
  });
  host.querySelectorAll('[data-exam-index]').forEach(btn => btn.addEventListener('click', () => {
    navigateExam(questions, getActiveData(), handlers, Number(btn.dataset.examIndex));
  }));

  startTick();
}

function openSubmitConfirm(exam, questions, data, handlers) {
  if (!exam) return;
  const item = getExamQuestion(exam, questions);
  if (item?.question) { saveDraftResponse(exam, item.question); flushQuestionTime(exam); }
  syncExamTime(exam, Date.now());
  const summary = examSummary(exam);
  const expired = isExpired(exam);
  const overlay = document.createElement('div');
  overlay.className = 'detail-overlay';
  overlay.innerHTML = `<div class="detail-modal" role="dialog" aria-modal="true" aria-label="Submit examination">
    <div class="detail-head">
      <strong>Submit examination?</strong>
      <button type="button" class="icon-btn" id="examSubmitClose" aria-label="Close">×</button>
    </div>
    <div class="detail-body">
      <p>You are about to submit <strong>${escapeHtml(exam.name)}</strong>.</p>
      <div class="cards-grid exam-confirm-grid">
        <div class="metric-card"><span class="k">Answered</span><strong class="v">${summary.answered}</strong></div>
        <div class="metric-card ${summary.unanswered ? 'warn' : ''}"><span class="k">Unanswered</span><strong class="v">${summary.unanswered}</strong></div>
        <div class="metric-card"><span class="k">Flagged</span><strong class="v">${summary.flagged}</strong></div>
        <div class="metric-card ${expired ? 'bad' : ''}"><span class="k">Timer</span><strong class="v">${expired ? 'Expired' : 'In time'}</strong></div>
      </div>
      ${expired ? '<div class="recommendation bad top-gap">Time expired. This exam will still be submitted only because you confirmed it now. Overtime is recorded.</div>' : ''}
      ${summary.unanswered ? '<div class="recommendation warn top-gap">Unanswered questions will be recorded as unanswered and not graded as correct/incorrect.</div>' : ''}
      <p class="muted top-gap">After submission, answers are locked into exam history and the exam cannot be silently overwritten.</p>
      <div class="form-row top-gap">
        <button type="button" class="btn" id="examSubmitCancel">Keep working</button>
        <button type="button" class="btn primary" id="examSubmitConfirm">Submit Examination</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  overlay.querySelector('#examSubmitClose').addEventListener('click', close);
  overlay.querySelector('#examSubmitCancel').addEventListener('click', close);
  overlay.querySelector('#examSubmitConfirm').addEventListener('click', async () => {
    const btn = overlay.querySelector('#examSubmitConfirm');
    btn.disabled = true;
    btn.textContent = 'Submitting…';
    try {
      const result = await submitExam(currentExam(), questions);
      stopTick();
      close();
      lastResultId = result.id;
      handlers.onToast?.('Examination submitted.');
      handlers.onChanged?.(result);
      renderExamResult(questions, getActiveData(), handlers, result.id);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Submit Examination';
      handlers.onToast?.(err.message || 'Submission failed');
    }
  });
}

function breakdownTable(title, rows) {
  if (!rows.length) return '';
  return `<div class="card"><div class="card-head"><h3>${escapeHtml(title)}</h3><span class="muted">gradable accuracy only</span></div>
    <div class="table-like">${rows.map(r => `
      <div class="table-row">
        <span class="k">${escapeHtml(String(r.label))}</span>
        <span class="v">${r.correct}/${r.total} correct · ${r.unanswered} unanswered · ${r.ungradable} ungradable · ${r.percentage === null ? '—' : `${r.percentage}%`}</span>
      </div>`).join('')}</div></div>`;
}

export function renderExamResult(questions, data, handlers = {}, examId = lastResultId) {
  activeHandlers = handlers;
  const host = el('examResultHost');
  if (!host) return;
  const history = getExamHistory(data);
  const result = history.find(e => e.id === examId) || history[0];
  if (!result) {
    host.innerHTML = `<div class="empty-state"><strong>No examination result selected</strong><span>Complete an exam to see results.</span></div>`;
    return;
  }
  lastResultId = result.id;
  const qmap = new Map(questions.map(q => [q.id, q]));
  const overtime = Math.max(0, (result.elapsedMs || 0) - (result.durationMs || 0));

  host.innerHTML = `
  <div class="card exam-result-card">
    <div class="card-head">
      <div>
        <span class="eyebrow">Examination result</span>
        <h2>${escapeHtml(result.name || 'Examination')}</h2>
        <p class="muted tiny">Submitted ${new Date(result.submittedAt).toLocaleString()} · ${escapeHtml(result.config?.mode || 'exam')} · ${escapeHtml(result.config?.order || 'random')}</p>
      </div>
      <div class="form-row">
        <button type="button" class="btn" id="examExportResult">Export result JSON</button>
      </div>
    </div>
    <div class="cards-grid exam-result-grid">
      <div class="metric-card good"><span class="k">Correct</span><strong class="v">${result.correct}</strong><span class="d">verified/definitive only</span></div>
      <div class="metric-card bad"><span class="k">Incorrect</span><strong class="v">${result.incorrect}</strong><span class="d">verified/definitive only</span></div>
      <div class="metric-card warn"><span class="k">Unanswered</span><strong class="v">${result.unanswered}</strong></div>
      <div class="metric-card warn"><span class="k">Ungradable</span><strong class="v">${result.ungradable}</strong><span class="d">unverified/disputed/incomplete</span></div>
      <div class="metric-card"><span class="k">Total questions</span><strong class="v">${result.total}</strong></div>
      <div class="metric-card"><span class="k">Score</span><strong class="v">${result.percentage === null ? 'N/A' : `${result.percentage}%`}</strong><span class="d">${escapeHtml(result.gradableScoreDisplay || '')} gradable</span></div>
      <div class="metric-card"><span class="k">Time allocated</span><strong class="v">${formatDuration(result.durationMs || 0)}</strong></div>
      <div class="metric-card ${overtime > 0 ? 'warn' : ''}"><span class="k">Time used</span><strong class="v">${formatDuration(result.elapsedMs || 0)}</strong><span class="d">${overtime > 0 ? `Overtime ${formatDuration(overtime)}` : 'Within allocation'}</span></div>
    </div>
    <p class="muted top-gap">Raw coverage: ${escapeHtml(result.rawScoreDisplay || '')}. Percentage uses only gradable verified questions. Ungradable questions are never counted as correct or incorrect.</p>
  </div>
  <div class="dashboard-grid two-col top-gap">
    ${breakdownTable('Domain performance', result.breakdown?.domain || [])}
    ${breakdownTable('Difficulty performance', result.breakdown?.difficulty || [])}
  </div>
  <div class="dashboard-grid two-col top-gap">
    ${breakdownTable('Format performance', result.breakdown?.format || [])}
    ${breakdownTable('Verification coverage', result.breakdown?.verification || [])}
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Per-question review</h3><span class="muted">answers, grading status, explanations</span></div>
    <div class="exam-review-list">
      ${(result.results || []).map((r, i) => {
        const q = qmap.get(r.questionId);
        if (!q) return `<div class="question-row"><div class="question-row-main"><strong>${escapeHtml(r.questionId)}</strong><p class="muted">Missing question record.</p></div></div>`;
        const gradeClass = r.grade === GRADE.CORRECT ? 'good' : r.grade === GRADE.INCORRECT ? 'bad' : 'warn';
        const gradeLabel = r.grade === GRADE.UNANSWERED ? 'Unanswered' : r.grade === GRADE.UNGRADABLE ? 'Ungradable' : r.grade === GRADE.CORRECT ? 'Correct (verified)' : 'Incorrect (verified)';
        const time = result.questionTimes?.[r.questionId];
        return `<details class="exam-review-item">
          <summary>
            <span class="exam-review-q"><strong>Q${i + 1}</strong> ${escapeHtml(q.id)}</span>
            <span class="badge ${gradeClass === 'good' ? 'badge-good' : gradeClass === 'bad' ? 'badge-bad' : 'badge-warn'}">${escapeHtml(gradeLabel)}</span>
            <span class="muted tiny">${escapeHtml(q.primaryDomain)} · ${escapeHtml(q.difficulty)} · ${time ? `${time}s` : 'no time recorded'}</span>
          </summary>
          <div class="exam-review-body">
            <div class="muted tiny">${escapeHtml(shortText(q.presentationWording || q.originalWording, 220))}</div>
            ${r.ungradableReason ? `<div class="recommendation warn top-gap">${escapeHtml(r.ungradableReason)}</div>` : ''}
            <div class="top-gap">${renderFeedback(q, r.selected, { grade: r.grade }, getInteractionBundle(q.id))}</div>
          </div>
        </details>`;
      }).join('')}
    </div>
  </div>`;

  el('examExportResult').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diphas-ccna-lab-exam-${result.id}-${new Date(result.submittedAt).toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    handlers.onToast?.('Exam result exported');
  });
}

export function renderExamHistory(questions, data, handlers = {}) {
  activeHandlers = handlers;
  const host = el('examHistoryHost');
  if (!host) return;
  const history = getExamHistory(data);
  if (!history.length) {
    host.innerHTML = `<div class="empty-state"><strong>No examination history</strong><span>Submitted examinations will appear here and are never overwritten.</span></div>`;
    return;
  }
  const latest = history[0];
  const previous = history[1];
  const comparison = compareExamAttempts(latest, previous);
  host.innerHTML = `
  <div class="card">
    <div class="card-head"><h2>Examination history</h2><span class="muted">local profile only</span></div>
    ${comparison ? `<div class="recommendation info">Latest vs previous: ${comparison.scoreDelta === null ? 'score delta N/A (ungraded coverage differs)' : `score ${comparison.scoreDelta > 0 ? '+' : ''}${comparison.scoreDelta}%`}, correct ${comparison.correctDelta > 0 ? '+' : ''}${comparison.correctDelta}, unanswered ${comparison.unansweredDelta > 0 ? '+' : ''}${comparison.unansweredDelta}, ungradable ${comparison.ungradableDelta > 0 ? '+' : ''}${comparison.ungradableDelta}.</div>` : '<p class="muted">Complete more than one exam to see comparison.</p>'}
    <div class="table-like top-gap">
      ${history.map((exam, i) => `
        <div class="table-row exam-history-row">
          <span class="k"><strong>${escapeHtml(exam.name || 'Examination')}</strong><br><span class="muted tiny">${new Date(exam.submittedAt).toLocaleString()} · ${exam.total} questions</span></span>
          <span class="v">${exam.percentage === null ? 'N/A' : `${exam.percentage}%`} (${exam.correct}/${exam.gradable || 0} gradable) · ${exam.unanswered} unanswered · ${exam.ungradable} ungradable</span>
          <span class="form-row exam-history-actions">
            <button type="button" class="btn small" data-exam-review="${escapeHtml(exam.id)}">Review</button>
            ${i < history.length - 1 ? `<button type="button" class="btn small" data-exam-compare="${escapeHtml(exam.id)}" data-exam-compare-prev="${escapeHtml(history[i+1].id)}">Compare</button>` : ''}
          </span>
        </div>`).join('')}
    </div>
    <div id="examCompareHost" class="top-gap"></div>
  </div>`;

  host.querySelectorAll('[data-exam-review]').forEach(btn => btn.addEventListener('click', () => {
    renderExamResult(questions, data, handlers, btn.dataset.examReview);
    el('examResultHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  host.querySelectorAll('[data-exam-compare]').forEach(btn => btn.addEventListener('click', () => {
    const a = history.find(x => x.id === btn.dataset.examCompare);
    const b = history.find(x => x.id === btn.dataset.examComparePrev);
    const cmp = compareExamAttempts(a, b);
    el('examCompareHost').innerHTML = cmp ? `<div class="recommendation info"><strong>Comparison:</strong> ${escapeHtml(a.name)} vs ${escapeHtml(b.name)} — score ${cmp.scoreDelta === null ? 'N/A' : `${cmp.scoreDelta > 0 ? '+' : ''}${cmp.scoreDelta}%`}, correct ${cmp.correctDelta > 0 ? '+' : ''}${cmp.correctDelta}, unanswered ${cmp.unansweredDelta > 0 ? '+' : ''}${cmp.unansweredDelta}, ungradable ${cmp.ungradableDelta > 0 ? '+' : ''}${cmp.ungradableDelta}, elapsed ${Math.round((cmp.elapsedDeltaMs || 0)/1000)}s.</div>` : '';
  }));
}

export function renderExamRecovery(questions, data, handlers = {}) {
  activeHandlers = handlers;
  const host = el('examRecoveryHost');
  if (!host) return;
  let exam = loadActiveExam(getActiveProfile()?.id);
  // Only apply crash-recovery once per page load. This prevents an active exam
  // from being paused by normal re-renders in the same live page session.
  if (!recoveryCheckedThisPage) {
    exam = recoverExamOnLoad(exam);
    recoveryCheckedThisPage = true;
  }
  if (!exam || exam.status === 'submitted' || exam.status === 'abandoned') {
    host.innerHTML = '';
    return;
  }
  // Show recovery card when exam is paused/interrupted and needs explicit user action.
  const needsAttention = exam.status === 'paused' || exam.recoveryReason === 'interrupted';
  if (!needsAttention) { host.innerHTML = ''; return; }
  const summary = examSummary(exam);
  host.innerHTML = `<div class="card recovery-card">
    <div class="card-head"><h2>Unfinished examination recovered</h2><span class="badge badge-warn">${escapeHtml(exam.status)}</span></div>
    <p>An unfinished exam was found for this profile. It was not discarded. ${exam.recoveryReason === 'interrupted' ? 'It was paused because the browser/app closed while it was running.' : ''}</p>
    <div class="cards-grid exam-confirm-grid">
      <div class="metric-card"><span class="k">Exam</span><strong class="v tiny">${escapeHtml(exam.name)}</strong></div>
      <div class="metric-card"><span class="k">Progress</span><strong class="v">${summary.answered}/${summary.total}</strong><span class="d">answered</span></div>
      <div class="metric-card"><span class="k">Elapsed</span><strong class="v">${formatDuration(summary.elapsedMs)}</strong></div>
      <div class="metric-card ${summary.expired ? 'bad' : ''}"><span class="k">Timer</span><strong class="v">${summary.expired ? 'Expired' : formatDuration(summary.remainingMs)}</strong></div>
    </div>
    <div class="form-row top-gap">
      <button type="button" class="btn primary" id="examResumeRecovered">Resume examination</button>
      <button type="button" class="btn danger" id="examDiscardRecovered">Discard recovered exam</button>
    </div>
  </div>`;
  el('examResumeRecovered').addEventListener('click', () => {
    const ex = loadActiveExam(getActiveProfile()?.id);
    if (ex && ex.status === 'paused') resumeExam(ex, Date.now());
    handlers.onToast?.('Recovered examination resumed.');
    handlers.onChanged?.();
    el('examActiveHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  el('examDiscardRecovered').addEventListener('click', () => {
    if (!confirm('Discard this recovered unfinished exam? This cannot be undone.')) return;
    clearActiveExam(getActiveProfile()?.id);
    const data2 = getActiveData();
    data2.activeExam = null;
    saveActiveData();
    handlers.onToast?.('Recovered exam discarded.');
    handlers.onChanged?.();
  });
}

export function renderExaminationsPage(questions, data, handlers = {}) {
  renderExamRecovery(questions, data, handlers);
  renderExamSetup(questions, data, handlers);
  const exam = loadActiveExam(getActiveProfile()?.id);
  if (exam && exam.status !== 'submitted' && exam.status !== 'abandoned') {
    renderExamActive(questions, data, handlers);
  } else {
    const host = el('examActiveHost');
    if (host) host.innerHTML = `<div class="empty-state"><strong>No active examination</strong><span>Start a new exam or review past results below.</span></div>`;
    stopTick();
  }
  renderExamHistory(questions, data, handlers);
  const history = getExamHistory(data);
  if (history.length) renderExamResult(questions, data, handlers, lastResultId || history[0].id);
  else {
    const host = el('examResultHost');
    if (host) host.innerHTML = `<div class="empty-state"><strong>No submitted examination yet</strong><span>Results and per-question review will appear after manual submission.</span></div>`;
  }
}

export function resetExamRecoveryCheck() { recoveryCheckedThisPage = false; }

export function cleanupExamView() {
  const exam = currentExam();
  if (exam && exam.status !== 'submitted' && exam.status !== 'abandoned') {
    const item = getExamQuestion(exam, window.__diphasQuestions || []);
    if (item?.question) {
      try { saveDraftResponse(exam, item.question); flushQuestionTime(exam); syncExamTime(exam, Date.now()); } catch {}
    } else {
      try { syncExamTime(exam, Date.now()); } catch {}
    }
  }
  stopTick();
}

function handleExamVisibility() {
  const exam = currentExam();
  if (!exam) return;
  if (document.hidden && exam.status === 'active') {
    const item = getExamQuestion(exam, window.__diphasQuestions || []);
    if (item?.question) { try { saveDraftResponse(exam, item.question); flushQuestionTime(exam); } catch {} }
    try { syncExamTime(exam, Date.now()); } catch {}
  }
}

window.addEventListener('visibilitychange', handleExamVisibility);
window.addEventListener('pagehide', () => {
  const exam = currentExam();
  if (!exam) return;
  const item = getExamQuestion(exam, window.__diphasQuestions || []);
  if (item?.question) { try { saveDraftResponse(exam, item.question); flushQuestionTime(exam); } catch {} }
  try { syncExamTime(exam, Date.now()); } catch {}
});

export function getActiveExamForTests() { return currentExam(); }

window.__diphasExamDebug = {
  load: () => currentExam(),
  saveNow: () => { const ex = currentExam(); if (ex) persistActiveExam(ex); return ex; },
  forceExpire: () => {
    const ex = currentExam();
    if (!ex) return null;
    ex.startedAt = new Date(Date.now() - (ex.durationMs + 5000)).toISOString();
    ex.elapsedMs = ex.durationMs + 5000;
    ex.runningSince = ex.status === 'active' ? Date.now() : null;
    ex.updatedAt = new Date().toISOString();
    persistActiveExam(ex);
    return ex;
  }
};
