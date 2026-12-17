import { getInteractionBundle } from '../core/interaction-loader.js';
import { getActiveData, saveActiveData } from '../core/profile-manager.js';
import { toggleBookmark, toggleFlag, setNote } from '../core/learning-session.js';
import { answerKeyText } from '../core/grading.js';
import { escapeHtml, formatQuestionText, questionIdentity, questionMeta, shortText, statusBadge } from './common.js';
import { renderExhibits, wireExhibitButtons } from './exhibits.js';

let overlay = null;

function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'detail-overlay hidden';
  overlay.id = 'questionDetailOverlay';
  overlay.innerHTML = `<div class="detail-modal" role="dialog" aria-modal="true" aria-label="Question details">
    <div class="detail-head">
      <strong id="detailTitle">Question details</strong>
      <button type="button" class="icon-btn" id="detailClose" aria-label="Close question details">×</button>
    </div>
    <div class="detail-body" id="detailBody"></div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeQuestionDetails(); });
  document.getElementById('detailClose').addEventListener('click', closeQuestionDetails);
  window.addEventListener('keydown', e => { if (e.key === 'Escape') closeQuestionDetails(); });
  return overlay;
}

export function closeQuestionDetails() {
  if (overlay) overlay.classList.add('hidden');
}

export async function openQuestionDetails(question, { onPractice = null, onToast = () => {} } = {}) {
  ensureOverlay();
  const data = getActiveData();
  const bundle = getInteractionBundle(question.id);
  const bookmarked = data.bookmarks.includes(question.id);
  const flagged = data.flags.includes(question.id);
  const note = data.personalNotes[question.id] || '';
  const body = document.getElementById('detailBody');
  document.getElementById('detailTitle').textContent = `Question details · ${question.id}`;

  body.innerHTML = `
    ${questionIdentity(question)}
    ${questionMeta(question)}
    <h3>Question</h3>
    ${formatQuestionText(question.originalWording)}
    <h3>Source answer record</h3>
    <p>${escapeHtml(answerKeyText(question))}</p>
    <p class="muted tiny">${question.verificationStatus === 'VERIFIED'
      ? 'Evidence-verified answer. Definitive grading is permitted.'
      : 'Not evidence-verified. This source key is displayed for study only and is never graded as definitively correct or incorrect.'}</p>
    ${(question.options || []).length ? `<h3>Original options</h3><div class="detail-options">${question.options.map(o => `<div><strong>${escapeHtml(o.letter)}.</strong> ${formatQuestionText(o.text)}</div>`).join('')}</div>` : ''}
    ${bundle ? `<div class="derived-notice"><strong>Derived interactive study aid</strong><span>${escapeHtml(bundle.derivedStatus)} · ${escapeHtml(bundle.note || '')}</span></div>` : ''}
    <h3>Exhibits</h3>
    ${renderExhibits(question)}
    <h3>Explanation</h3>
    ${question.originalExplanation ? formatQuestionText(question.originalExplanation) : '<p class="muted">No explanation captured in source.</p>'}
    ${question.improvedExplanation ? `<h4>Refined explanation</h4>${formatQuestionText(question.improvedExplanation)}` : ''}
    ${question.reviewerNotes ? `<h4>Reviewer note</h4>${formatQuestionText(question.reviewerNotes)}` : ''}
    <h3>Per-profile study controls</h3>
    <div class="form-row">
      <button type="button" class="btn ${bookmarked ? 'secondary' : 'primary'}" id="detailBookmark">${bookmarked ? 'Remove bookmark' : 'Add bookmark'}</button>
      <button type="button" class="btn ${flagged ? 'secondary' : ''}" id="detailFlag">${flagged ? 'Remove review flag' : 'Flag for review'}</button>
      ${onPractice ? '<button type="button" class="btn secondary" id="detailPractice">Practise this question</button>' : ''}
    </div>
    <label class="note-label" for="detailNote">Personal note</label>
    <textarea id="detailNote" class="textarea" rows="3" maxlength="2000">${escapeHtml(note)}</textarea>
    <button type="button" class="btn" id="detailSaveNote">Save note</button>`;

  wireExhibitButtons(body, question);
  body.querySelector('#detailBookmark').addEventListener('click', async () => {
    const added = await toggleBookmark(question.id);
    onToast(added ? 'Bookmark added' : 'Bookmark removed');
    await openQuestionDetails(question, { onPractice, onToast });
  });
  body.querySelector('#detailFlag').addEventListener('click', async () => {
    const added = await toggleFlag(question.id);
    onToast(added ? 'Review flag added' : 'Review flag removed');
    await openQuestionDetails(question, { onPractice, onToast });
  });
  body.querySelector('#detailSaveNote').addEventListener('click', async () => {
    await setNote(question.id, body.querySelector('#detailNote').value);
    onToast('Note saved to this profile');
  });
  const practice = body.querySelector('#detailPractice');
  if (practice) practice.addEventListener('click', () => {
    closeQuestionDetails();
    onPractice(question);
  });

  overlay.classList.remove('hidden');
  document.getElementById('detailClose').focus();
}

export function questionListRow(question, { bookmarked = false, attempted = false, wrong = false } = {}) {
  return `<article class="question-row" data-question-id="${escapeHtml(question.id)}">
    <div class="question-row-main">
      <div class="question-row-title">
        <strong>${escapeHtml(question.id)}</strong>
        <span class="muted">Source ${escapeHtml(question.originalNumber ?? '—')}</span>
        ${statusBadge(question)}
        ${bookmarked ? '<span class="badge badge-good">Bookmarked</span>' : ''}
        ${attempted ? '<span class="badge badge-neutral">Attempted</span>' : ''}
        ${wrong ? '<span class="badge badge-warn">Source-key mismatch</span>' : ''}
      </div>
      <p>${escapeHtml(shortText(question.presentationWording || question.originalWording, 220))}</p>
      <div class="question-row-tags">
        <span class="badge badge-neutral">${escapeHtml(question.primaryDomain)}</span>
        <span class="badge badge-neutral">${escapeHtml(question.difficulty)}</span>
        <span class="badge badge-neutral">${escapeHtml(shortText(question.format, 28))}</span>
        ${question.flags?.missingAnswer ? '<span class="badge badge-warn">Missing answer</span>' : ''}
        ${question.flags?.possibleDuplicate ? '<span class="badge badge-warn">Possible duplicate</span>' : ''}
      </div>
    </div>
    <div class="question-row-actions">
      <button type="button" class="btn small" data-action="details" data-id="${escapeHtml(question.id)}">Details</button>
      <button type="button" class="btn small primary" data-action="practice-one" data-id="${escapeHtml(question.id)}">Practise</button>
    </div>
  </article>`;
}

export function wireQuestionList(container, questions, handlers) {
  container.addEventListener('click', e => {
    const button = e.target.closest('[data-action]');
    if (!button) return;
    const question = questions.find(q => q.id === button.dataset.id) || questions.find(q => q.id === button.closest('[data-question-id]')?.dataset.questionId);
    if (!question) return;
    if (button.dataset.action === 'details') handlers.onDetails(question);
    if (button.dataset.action === 'practice-one') handlers.onPractice(question);
  });
}
