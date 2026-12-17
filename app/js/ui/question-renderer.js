import { GRADE } from '../core/analytics.js';
import { answerKeyText, compareWithDerivedBundle, compareWithSourceKey } from '../core/grading.js';
import { escapeHtml, formatLabel, formatQuestionText, questionIdentity, questionMeta, statusBadge } from './common.js';
import { renderExhibits, wireExhibitButtons } from './exhibits.js';

function shuffleOptions(options) {
  const arr = options.map((option, index) => ({ option, index }));
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.map(x => x.option);
}

function renderChoices(question, answer, prefs) {
  const options = prefs?.answerOrder === 'shuffle' ? shuffleOptions(question.options || []) : (question.options || []);
  const selected = new Set(answer?.selected || []);
  const multiple = question.format === 'multiple-answer-mcq';
  return `<div class="answer-choices" data-response-type="choices">
    ${options.map(option => `
      <label class="choice-row ${selected.has(option.letter) ? 'selected' : ''}">
        <input type="${multiple ? 'checkbox' : 'radio'}" name="answerChoice" value="${escapeHtml(option.letter)}" ${selected.has(option.letter) ? 'checked' : ''}>
        <span class="choice-letter">${escapeHtml(option.letter)}</span>
        <span class="choice-text">${formatQuestionText(option.text)}</span>
      </label>`).join('')}
  </div>`;
}

function renderAssignment(bundle, answer) {
  const assigned = answer?.assignment || {};
  const assignedIds = new Set(Object.values(assigned).flat());
  return `<div class="interactive-workspace" data-response-type="assignment">
    <div class="workspace-note">
      Drag an item onto a target, or tap an item and then tap a target. Tap a placed item to remove it.
    </div>
    <div class="item-pool" data-role="pool">
      ${(bundle.items || []).map(item => `
        <button type="button" class="pool-chip ${assignedIds.has(item.id) ? 'placed' : ''}" draggable="true" data-item="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>
      `).join('')}
    </div>
    <div class="drop-grid">
      ${(bundle.targets || []).map(target => `
        <div class="drop-target" data-target="${escapeHtml(target.id)}">
          <strong>${escapeHtml(target.label)}</strong>
          <div class="target-items" data-role="target-items">
            ${(assigned[target.id] || []).map(id => {
              const item = (bundle.items || []).find(x => x.id === id);
              return item ? `<button type="button" class="placed-chip" data-item="${escapeHtml(id)}">${escapeHtml(item.label)} <span aria-hidden="true">×</span></button>` : '';
            }).join('')}
          </div>
        </div>`).join('')}
    </div>
  </div>`;
}

function renderOrdering(bundle, answer) {
  const order = answer?.order || [];
  const ordered = new Set(order);
  const byId = new Map((bundle.items || []).map(item => [item.id, item]));
  return `<div class="interactive-workspace order-workspace" data-response-type="order">
    <div class="workspace-note">
      Tap items in the required order, or drag them into the sequence. Use ↑ / ↓ to adjust position.
    </div>
    <div class="item-pool" data-role="pool">
      ${(bundle.items || []).filter(item => !ordered.has(item.id)).map(item => `
        <button type="button" class="pool-chip" draggable="true" data-item="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>
      `).join('') || '<span class="muted">All items placed.</span>'}
    </div>
    <div class="order-list" data-role="order-list">
      ${order.map((id, index) => {
        const item = byId.get(id);
        if (!item) return '';
        return `<div class="order-item" draggable="true" data-item="${escapeHtml(id)}">
          <span class="order-index">${index + 1}</span>
          <span>${escapeHtml(item.label)}</span>
          <span class="order-actions">
            <button type="button" class="mini-btn" data-order="up" aria-label="Move up">↑</button>
            <button type="button" class="mini-btn" data-order="down" aria-label="Move down">↓</button>
            <button type="button" class="mini-btn" data-order="remove" aria-label="Remove">×</button>
          </span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function renderBundleNotice(bundle) {
  if (!bundle) return '';
  return `<div class="derived-notice">
    <strong>Derived interactive study aid</strong>
    <span>${escapeHtml(bundle.derivedStatus || 'UNVERIFIED')} · ${escapeHtml(bundle.note || '')}</span>
    <span class="muted">Evidence: ${escapeHtml((bundle.sourceEvidence || []).join(', '))}</span>
  </div>`;
}

function renderReviewWorkspace(question, answer) {
  const reviewed = !!answer?.reviewed;
  const hasImages = (question.images || []).length > 0;
  return `<div class="interactive-workspace review-workspace" data-response-type="review">
    <div class="workspace-note">
      The source does not provide structured selectable options for this question format.
      Study the preserved exhibit directly; this item is recorded as ungradable and is never converted into an ordinary MCQ.
    </div>
    ${hasImages ? renderExhibits(question) : '<div class="empty-state"><strong>No mapped exhibit</strong><span>The source question has no image mapping.</span></div>'}
    <label class="review-check">
      <input type="checkbox" data-role="reviewed" ${reviewed ? 'checked' : ''}>
      I reviewed this source item and its exhibit.
    </label>
  </div>`;
}

export function renderQuestionBody(question, { bundle = null, answer = null, prefs = {}, mode = 'study' } = {}) {
  const interactive = ['drag-and-drop', 'matching', 'ordering'].includes(question.format);
  let workspace = '';
  if (interactive && bundle && (bundle.type === 'drag-drop' || bundle.type === 'matching') && bundle.targets?.length) {
    workspace = renderAssignment(bundle, answer);
  } else if (interactive && bundle && bundle.type === 'ordering' && bundle.items?.length) {
    workspace = renderOrdering(bundle, answer);
  } else if (interactive) {
    workspace = renderReviewWorkspace(question, answer);
  } else if ((question.options || []).length >= 2) {
    workspace = renderChoices(question, answer, prefs);
  } else {
    workspace = renderReviewWorkspace(question, answer);
  }

  return `
    ${questionIdentity(question)}
    ${questionMeta(question)}
    ${formatQuestionText(question.presentationWording || question.originalWording)}
    ${(question.presentationWording && question.presentationWording !== question.originalWording)
      ? `<details class="original-wording"><summary>Show original wording preserved from source</summary>${formatQuestionText(question.originalWording)}</details>` : ''}
    ${question.hasExhibitReference && !interactive ? `<div class="exhibit-section"><h4>Source exhibit</h4>${renderExhibits(question)}</div>` : ''}
    ${renderBundleNotice(bundle)}
    ${workspace}
    ${mode === 'study' ? '<p class="muted tiny">Study mode: submissions are recorded locally but do not create definitive performance claims for unverified questions.</p>' : ''}`;
}

function removeAssigned(root, itemId) {
  root.querySelectorAll('.target-items, .order-list').forEach(zone => {
    zone.querySelectorAll(`[data-item="${CSS.escape(itemId)}"]`).forEach(node => node.remove());
  });
}

function setSelectedItem(root, itemId) {
  root.dataset.selectedItem = itemId;
  root.querySelectorAll('.pool-chip').forEach(chip => chip.classList.toggle('selected', chip.dataset.item === itemId));
}

function moveToTarget(root, targetId, itemId, bundle) {
  const item = (bundle.items || []).find(x => x.id === itemId);
  if (!item) return;
  removeAssigned(root, itemId);
  const zone = root.querySelector(`.drop-target[data-target="${CSS.escape(targetId)}"] [data-role="target-items"]`);
  if (!zone) return;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'placed-chip';
  chip.dataset.item = item.id;
  chip.textContent = `${item.label} ×`;
  zone.appendChild(chip);
  setSelectedItem(root, '');
}

function reindexOrder(root) {
  root.querySelectorAll('.order-item').forEach((node, index) => {
    const badge = node.querySelector('.order-index');
    if (badge) badge.textContent = String(index + 1);
  });
}

export function wireQuestionInteraction(root, question, bundle, onChange) {
  wireExhibitButtons(root, question);
  root.querySelectorAll('input[name="answerChoice"]').forEach(input => {
    input.addEventListener('change', () => {
      root.querySelectorAll('.choice-row').forEach(row => row.classList.toggle('selected', !!row.querySelector('input:checked')));
      onChange();
    });
  });

  const review = root.querySelector('[data-role="reviewed"]');
  if (review) review.addEventListener('change', onChange);

  const assignment = root.querySelector('[data-response-type="assignment"]');
  if (assignment && bundle) {
    assignment.querySelectorAll('.pool-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const id = chip.dataset.item;
        if (root.dataset.selectedItem === id) setSelectedItem(root, '');
        else setSelectedItem(root, id);
        onChange();
      });
      chip.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', chip.dataset.item);
        e.dataTransfer.effectAllowed = 'move';
      });
    });
    assignment.querySelectorAll('.drop-target').forEach(target => {
      target.addEventListener('click', () => {
        const id = root.dataset.selectedItem;
        if (id) moveToTarget(root, target.dataset.target, id, bundle);
        onChange();
      });
      target.addEventListener('dragover', e => { e.preventDefault(); target.classList.add('drag-over'); });
      target.addEventListener('dragleave', () => target.classList.remove('drag-over'));
      target.addEventListener('drop', e => {
        e.preventDefault();
        target.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain') || root.dataset.selectedItem;
        if (id) moveToTarget(root, target.dataset.target, id, bundle);
        onChange();
      });
    });
    assignment.addEventListener('click', e => {
      const chip = e.target.closest('.placed-chip');
      if (!chip) return;
      chip.remove();
      onChange();
    });
  }

  const ordering = root.querySelector('[data-response-type="order"]');
  if (ordering && bundle) {
    const list = ordering.querySelector('[data-role="order-list"]');
    ordering.querySelectorAll('.pool-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const item = (bundle.items || []).find(x => x.id === chip.dataset.item);
        if (!item) return;
        const node = document.createElement('div');
        node.className = 'order-item';
        node.draggable = true;
        node.dataset.item = item.id;
        node.innerHTML = `<span class="order-index"></span><span>${escapeHtml(item.label)}</span>
          <span class="order-actions"><button type="button" class="mini-btn" data-order="up">↑</button><button type="button" class="mini-btn" data-order="down">↓</button><button type="button" class="mini-btn" data-order="remove">×</button></span>`;
        list.appendChild(node);
        chip.remove();
        reindexOrder(ordering);
        wireOrderItem(node, ordering);
        onChange();
      });
      chip.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', chip.dataset.item));
    });
    function wireOrderItem(node, container) {
      node.addEventListener('dragstart', e => e.dataTransfer.setData('text/plain', node.dataset.item));
      node.querySelector('[data-order="up"]').addEventListener('click', () => {
        const prev = node.previousElementSibling;
        if (prev) container.insertBefore(node, prev);
        reindexOrder(container); onChange();
      });
      node.querySelector('[data-order="down"]').addEventListener('click', () => {
        const next = node.nextElementSibling;
        if (next) container.insertBefore(next, node);
        reindexOrder(container); onChange();
      });
      node.querySelector('[data-order="remove"]').addEventListener('click', () => {
        const itemId = node.dataset.item;
        node.remove();
        const pool = container.parentElement.querySelector('[data-role="pool"]');
        const item = (bundle.items || []).find(x => x.id === itemId);
        if (pool && item) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'pool-chip';
          chip.draggable = true;
          chip.dataset.item = item.id;
          chip.textContent = item.label;
          pool.appendChild(chip);
        }
        reindexOrder(container); onChange();
      });
    }
    ordering.querySelectorAll('.order-item').forEach(node => wireOrderItem(node, ordering));
    list.addEventListener('dragover', e => e.preventDefault());
    list.addEventListener('drop', e => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain');
      if (!id) return;
      const existing = list.querySelector(`[data-item="${CSS.escape(id)}"]`);
      if (existing) existing.remove();
      const item = (bundle.items || []).find(x => x.id === id);
      if (!item) return;
      const node = document.createElement('div');
      node.className = 'order-item';
      node.draggable = true;
      node.dataset.item = id;
      node.innerHTML = `<span class="order-index"></span><span>${escapeHtml(item.label)}</span>
        <span class="order-actions"><button type="button" class="mini-btn" data-order="up">↑</button><button type="button" class="mini-btn" data-order="down">↓</button><button type="button" class="mini-btn" data-order="remove">×</button></span>`;
      list.appendChild(node);
      reindexOrder(list);
      wireOrderItem(node, list);
      const poolChip = ordering.querySelector(`.pool-chip[data-item="${CSS.escape(id)}"]`);
      if (poolChip) poolChip.remove();
      onChange();
    });
  }
}

export function getResponse(root, question) {
  const typeEl = root.querySelector('[data-response-type]');
  const type = typeEl?.dataset.responseType || 'review';
  if (type === 'choices') {
    const selected = [...root.querySelectorAll('input[name="answerChoice"]:checked')].map(x => x.value);
    return { type, selected };
  }
  if (type === 'assignment') {
    const assignment = {};
    root.querySelectorAll('.drop-target').forEach(target => {
      assignment[target.dataset.target] = [...target.querySelectorAll('.placed-chip')].map(chip => chip.dataset.item);
    });
    return { type, assignment };
  }
  if (type === 'order') {
    return { type, order: [...root.querySelectorAll('.order-item')].map(node => node.dataset.item) };
  }
  return { type: 'review', reviewed: !!root.querySelector('[data-role="reviewed"]:checked') };
}

export function hasResponse(response) {
  if (!response) return false;
  if (response.type === 'choices') return (response.selected || []).length > 0;
  if (response.type === 'assignment') return Object.values(response.assignment || {}).some(items => items.length);
  if (response.type === 'order') return (response.order || []).length > 0;
  return !!response.reviewed;
}

export function renderFeedback(question, response, attempt, bundle = null) {
  const definitive = attempt.grade === GRADE.CORRECT || attempt.grade === GRADE.INCORRECT;
  const sourceMatch = compareWithSourceKey(question, response);
  const derivedMatch = compareWithDerivedBundle(bundle, response);
  const tone = definitive ? (attempt.grade === GRADE.CORRECT ? 'good' : 'bad') : 'neutral';
  const headline = definitive
    ? (attempt.grade === GRADE.CORRECT ? 'Correct — verified answer' : 'Incorrect — verified answer')
    : 'Ungradable — no definitive correctness claim';

  const sourceLine = sourceMatch === null
    ? `Source answer key: ${answerKeyText(question)}`
    : `Matches source key: ${sourceMatch ? 'yes' : 'no'} · source key: ${answerKeyText(question)}`;

  const derivedLine = derivedMatch === null ? '' : `<div class="feedback-line"><strong>Derived study bundle:</strong> your arrangement ${derivedMatch ? 'matches' : 'does not match'} the OCR-derived practice key. This is not a definitive grade.</div>`;

  const explanation = question.originalExplanation
    ? `<div class="feedback-block"><h4>Original explanation</h4>${formatQuestionText(question.originalExplanation)}</div>`
    : '<div class="feedback-block muted">No explanation was captured in the source.</div>';
  const improved = question.improvedExplanation
    ? `<div class="feedback-block"><h4>Refined explanation</h4>${formatQuestionText(question.improvedExplanation)}</div>` : '';
  const reviewer = question.reviewerNotes
    ? `<div class="feedback-block"><h4>Reviewer note</h4>${formatQuestionText(question.reviewerNotes)}</div>` : '';
  const disputed = question.verificationStatus === 'DISPUTED'
    ? `<div class="feedback-block"><strong>Disputed record.</strong> Original answer preserved: ${escapeHtml(question.originalAnswer || 'none')}. Proposed correction: ${escapeHtml(question.proposedCorrectedAnswer || 'not recorded')}.</div>` : '';

  return `<div class="feedback-panel ${tone}">
    <div class="feedback-head"><strong>${headline}</strong>${statusBadge(question)}</div>
    <div class="feedback-line">${escapeHtml(sourceLine)}</div>
    ${derivedLine}
    ${disputed}
    ${explanation}${improved}${reviewer}
  </div>`;
}

export function questionCardTitle(question) {
  return `<span class="badge badge-neutral">${escapeHtml(formatLabel(question.format))}</span> ${escapeHtml(question.id)}`;
}
