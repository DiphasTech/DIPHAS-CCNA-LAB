import { GRADE } from '../core/analytics.js';
import { determineGrade } from '../core/grading.js';
import { getInteractionBundle } from '../core/interaction-loader.js';
import { clearSession, completeSession, currentQuestion, getSession, markViewed, persistSession, setSessionAnswer, toggleBookmark, toggleFlag } from '../core/learning-session.js';
import { getActiveData } from '../core/profile-manager.js';
import { escapeHtml, questionMeta } from './common.js';
import { getResponse, hasResponse, renderFeedback, renderQuestionBody, wireQuestionInteraction } from './question-renderer.js';

let renderedAt = Date.now();
let draftResponse = null;

const el = id => document.getElementById(id);

function persistCurrentAnswer(questionId, response) {
  const session = getSession();
  if (!session) return;
  session.answers[questionId] = { ...(session.answers[questionId] || {}), response };
  persistSession();
}

function goTo(index) {
  const session = getSession();
  if (!session) return;
  session.index = Math.max(0, Math.min(session.questionIds.length - 1, index));
  session.completedAt = null;
  persistSession();
  const questions = window.__diphasQuestions || [];
  renderSession(questions, getActiveData(), { onToast: () => {} });
}

export function renderSession(questions, data, handlers = {}) {
  const session = getSession();
  const host = el('sessionHost');
  if (!session) {
    host.innerHTML = '<div class="empty-state"><strong>No active session</strong><span>Configure filters and start a session above.</span></div>';
    return;
  }

  if (session.completedAt) {
    renderSummary(session, questions, handlers);
    return;
  }

  const item = currentQuestion(session, questions);
  if (!item) {
    host.innerHTML = '<div class="empty-state"><strong>Session data unavailable</strong><span>One or more saved question IDs are no longer present.</span></div>';
    return;
  }

  const { question, index, total, answer } = item;
  const bundle = getInteractionBundle(question.id);
  const submitted = !!answer?.submitted;
  const response = answer?.response || null;
  renderedAt = Date.now();
  draftResponse = response;

  host.innerHTML = `<div class="session-card card">
    <div class="session-head">
      <div>
        <span class="eyebrow">${escapeHtml(session.mode)} session · ${escapeHtml(session.name)}</span>
        <h2>Question ${index + 1} of ${total}</h2>
      </div>
      <div class="session-progress"><strong>${Math.round(((index + 1) / total) * 100)}%</strong>${`<div class="bar"><div class="bar-fill teal" style="width:${((index + 1) / total) * 100}%"></div></div>`}</div>
    </div>
    <div class="session-nav">
      <button type="button" class="btn small" id="sessionPrev" ${index === 0 ? 'disabled' : ''}>Previous</button>
      <span class="muted tiny">${Object.keys(session.answers || {}).filter(id => session.answers[id]?.submitted).length} submitted</span>
      <button type="button" class="btn small" id="sessionNext" ${index === total - 1 ? 'disabled' : ''}>Next</button>
    </div>
    <div class="question-workspace ${submitted ? 'submitted' : ''}" id="sessionQuestion">
      ${renderQuestionBody(question, { bundle, answer: response, prefs: data.preferences || {}, mode: session.mode })}
    </div>
    <div class="action-bar">
      <button type="button" class="btn" id="sessionBookmark">${(data.bookmarks || []).includes(question.id) ? 'Remove bookmark' : 'Bookmark'}</button>
      <button type="button" class="btn" id="sessionFlag">${(data.flags || []).includes(question.id) ? 'Unflag' : 'Flag for review'}</button>
      <button type="button" class="btn" id="sessionDetails">Full details</button>
      ${submitted
        ? '<span class="badge badge-good">Response recorded</span>'
        : '<button type="button" class="btn primary" id="sessionSubmit">Submit response</button>'}
      ${index === total - 1 ? '<button type="button" class="btn secondary" id="sessionFinish">Finish session</button>' : ''}
    </div>
    ${submitted && answer?.attemptId ? `<div id="sessionFeedback">${renderFeedback(question, response, { grade: answer.grade || GRADE.UNGRADABLE }, bundle)}</div>` : '<div id="sessionFeedback"></div>'}
  </div>`;

  const workspace = el('sessionQuestion');
  if (!submitted) {
    wireQuestionInteraction(workspace, question, bundle, () => {
      draftResponse = getResponse(workspace, question);
      persistCurrentAnswer(question.id, draftResponse);
    });
  }

  el('sessionPrev').addEventListener('click', () => goTo(index - 1));
  el('sessionNext').addEventListener('click', () => goTo(index + 1));
  el('sessionBookmark').addEventListener('click', async () => {
    const added = await toggleBookmark(question.id);
    handlers.onToast?.(added ? 'Bookmark added' : 'Bookmark removed');
    renderSession(questions, getActiveData(), handlers);
  });
  el('sessionFlag').addEventListener('click', async () => {
    const added = await toggleFlag(question.id);
    handlers.onToast?.(added ? 'Review flag added' : 'Review flag removed');
    renderSession(questions, getActiveData(), handlers);
  });
  el('sessionDetails').addEventListener('click', () => handlers.onDetails?.(question));

  const submit = el('sessionSubmit');
  if (submit) submit.addEventListener('click', async () => {
    const current = getResponse(workspace, question);
    if (!hasResponse(current)) {
      handlers.onToast?.('Select an answer, arrange the items, or confirm review before submitting.');
      return;
    }
    const grade = determineGrade(question, current, bundle);
    const attempt = await window.__diphasRecordAnswer(question, current, grade, {
      mode: session.mode,
      sessionId: session.id,
      timeSpent: Math.round((Date.now() - renderedAt) / 1000)
    });
    setSessionAnswer(question.id, {
      response: current,
      submitted: true,
      grade: attempt.grade,
      attemptId: attempt.id,
      sourceKeyMatch: attempt.sourceKeyMatch
    });
    handlers.onToast?.(grade === GRADE.UNGRADABLE
      ? 'Recorded as ungradable — no definitive correctness claim.'
      : `Recorded as ${grade.toLowerCase()}.`);
    renderSession(questions, getActiveData(), handlers);
  });

  const finish = el('sessionFinish');
  if (finish) finish.addEventListener('click', async () => {
    const s = await completeSession();
    await window.__diphasRefreshGamification?.();
    renderSession(questions, getActiveData(), handlers);
    handlers.onSessionComplete?.(s);
  });

  markViewed(question.id);
}

function renderSummary(session, questions, handlers) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const answers = Object.entries(session.answers || {}).filter(([, a]) => a.submitted);
  const counts = { CORRECT: 0, INCORRECT: 0, UNGRADABLE: 0 };
  answers.forEach(([, a]) => { counts[a.grade] = (counts[a.grade] || 0) + 1; });
  const gradable = counts.CORRECT + counts.INCORRECT;
  const accuracy = gradable ? Math.round((counts.CORRECT / gradable) * 100) : null;
  const ungradableIds = answers.filter(([, a]) => a.grade === GRADE.UNGRADABLE).map(([id]) => qmap.get(id)).filter(Boolean);
  el('sessionHost').innerHTML = `<div class="card session-summary">
    <span class="eyebrow">Session complete</span>
    <h2>${escapeHtml(session.name)}</h2>
    <div class="cards-grid">
      <div class="metric-card"><span class="k">Questions in session</span><strong class="v">${session.questionIds.length}</strong></div>
      <div class="metric-card"><span class="k">Submitted</span><strong class="v">${answers.length}</strong></div>
      <div class="metric-card good"><span class="k">Definitive correct</span><strong class="v">${counts.CORRECT}</strong></div>
      <div class="metric-card bad"><span class="k">Definitive incorrect</span><strong class="v">${counts.INCORRECT}</strong></div>
      <div class="metric-card warn"><span class="k">Ungradable</span><strong class="v">${counts.UNGRADABLE}</strong></div>
      <div class="metric-card"><span class="k">Accuracy</span><strong class="v">${accuracy === null ? '—' : `${accuracy}%`}</strong><span class="d">gradable attempts only</span></div>
    </div>
    <p class="muted">Accuracy uses only evidence-verified questions. Current data contains no verified answers, so definitive accuracy remains unavailable.</p>
    ${ungradableIds.length ? `<div class="recommendation info">${ungradableIds.length} question(s) were recorded as ungradable because the source answer is unverified or incomplete.</div>` : ''}
    <div class="form-row top-gap">
      <button type="button" class="btn secondary" id="summaryReview">Review ungradable questions</button>
      <button type="button" class="btn danger" id="summaryDiscard">Discard session</button>
    </div>
  </div>`;
  el('summaryReview').addEventListener('click', () => handlers.onUngradable?.(ungradableIds));
  el('summaryDiscard').addEventListener('click', () => {
    clearSession();
    handlers.onCleared?.();
  });
}

export function clearLearningView() {
  draftResponse = null;
  const host = el('sessionHost');
  if (host) host.innerHTML = '<div class="empty-state"><strong>Session discarded</strong><span>Configure a new session to continue.</span></div>';
}
