import { DIFFICULTIES, DIFFICULTY_NOTES, DOMAIN_WEIGHTS, LEARNING_PHASES, OFFICIAL_DOMAINS, VERIFICATION_STATUSES } from '../data/constants.js';
import { filterQuestions, phasesForQuestion, normalizeFilters } from '../core/question-filters.js';
import { dashboardStats, GRADE } from '../core/analytics.js';
import { bar, emptyState, escapeHtml, formatLabel, shortText, statusBadge } from './common.js';
import { questionListRow, wireQuestionList } from './question-details.js';

const el = id => document.getElementById(id);
const PAGE_SIZE = 50;
const listStates = new WeakMap();
let libraryState = { questions: [], data: [], results: [], offset: 0, ready: false };

function formatOptions(questions, field) {
  return [...new Set(questions.map(q => q[field]).filter(Boolean))];
}

function selectOptions(values, selected = 'ALL', allLabel = 'All') {
  return `<option value="ALL" ${selected === 'ALL' ? 'selected' : ''}>${escapeHtml(allLabel)}</option>${values.map(v => `<option value="${escapeHtml(v)}" ${selected === v ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('')}`;
}

function filterForm(prefix, questions, { withSearch = true } = {}) {
  const formats = formatOptions(questions, 'format');
  return `<form class="filter-form" id="${prefix}FilterForm">
    <div class="filter-grid">
      <label>Source<select class="select" data-f="source">${selectOptions(['ORIGINAL_DUMP', 'SUPPLEMENTARY'], 'ALL', 'All sources')}</select></label>
      <label>Domain<select class="select" data-f="domain">${selectOptions(OFFICIAL_DOMAINS, 'ALL', 'All domains')}</select></label>
      <label>Difficulty<select class="select" data-f="difficulty">${selectOptions(DIFFICULTIES, 'ALL', 'All levels')}</select></label>
      <label>Format<select class="select" data-f="format">${selectOptions(formats, 'ALL', 'All formats')}</select></label>
      <label>Verification<select class="select" data-f="verification">${selectOptions(VERIFICATION_STATUSES, 'ALL', 'All statuses')}</select></label>
      <label>Roadmap phase<select class="select" data-f="phase">${selectOptions(LEARNING_PHASES.map(p => p.id), 'ALL', 'All phases')}</select></label>
    </div>
    ${withSearch ? `<label class="search-label">Search wording, ID, options and tags<input class="input" type="search" data-f="search" placeholder="e.g. OSPF, subnet, DUMP-Q0001"></label>` : ''}
    <div class="toggle-grid">
      <label><input type="checkbox" data-f="flagged"> My review flags</label>
      <label><input type="checkbox" data-f="missingAnswer"> Missing answers</label>
      <label><input type="checkbox" data-f="lowConfidence"> Low-confidence classification</label>
      <label><input type="checkbox" data-f="possibleDuplicate"> Possible duplicates</label>
      <label><input type="checkbox" data-f="unattempted"> Unattempted</label>
      <label><input type="checkbox" data-f="incorrect"> Source-key mismatches</label>
      <label><input type="checkbox" data-f="bookmarked"> Bookmarked</label>
    </div>
  </form>`;
}

function readForm(form) {
  const input = {};
  form.querySelectorAll('[data-f]').forEach(node => {
    input[node.dataset.f] = node.type === 'checkbox' ? node.checked : node.value;
  });
  return normalizeFilters(input);
}

export function setLibraryFilters(filters = {}) {
  const form = el('libFilterForm');
  if (!form) return;
  const values = normalizeFilters(filters);
  form.querySelectorAll('[data-f]').forEach(node => {
    const key = node.dataset.f;
    if (node.type === 'checkbox') node.checked = !!values[key];
    else if (values[key] && values[key] !== 'ALL') node.value = values[key];
  });
}

function renderList(container, questions, handlers) {
  listStates.set(container, { questions, handlers });
  container.innerHTML = questions.length
    ? questions.map(q => {
        const data = handlers.data || {};
        return questionListRow(q, {
          bookmarked: (data.bookmarks || []).includes(q.id),
          attempted: (data.attempts || []).some(a => a.questionId === q.id),
          wrong: (data.attempts || []).some(a => a.questionId === q.id && a.grade === GRADE.INCORRECT)
        });
      }).join('')
    : emptyState('No matching questions', 'Adjust the filters or start a different study queue.');
}

function wireList(container) {
  if (container.dataset.wired) return;
  container.dataset.wired = '1';
  container.addEventListener('click', e => {
    const button = e.target.closest('[data-action]');
    if (!button) return;
    const state = listStates.get(container);
    if (!state) return;
    const question = state.questions.find(q => q.id === button.dataset.id);
    if (!question) return;
    if (button.dataset.action === 'details') state.handlers.onDetails(question);
    if (button.dataset.action === 'practice-one') state.handlers.onPractice(question);
  });
}

export function renderRoadmap(questions, data, handlers) {
  const stats = dashboardStats(questions, data);
  const phaseIndex = new Map(stats.phaseStats.map(p => [p.id, p]));
  el('roadmapGrid').innerHTML = LEARNING_PHASES.map((phase, i) => {
    const s = phaseIndex.get(phase.id) || { related: 0, attempted: 0 };
    const progress = s.related ? Math.min(100, Math.round((s.attempted / Math.min(10, s.related)) * 100)) : 0;
    return `<article class="browse-card phase-card">
      <span class="phase-number">${String(i + 1).padStart(2, '0')}</span>
      <h3>${escapeHtml(phase.name)}</h3>
      <ul>${phase.objectives.map(o => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
      <div class="browse-stat"><span>${s.related} related questions</span><span>${s.attempted} attempted</span></div>
      ${bar(progress, 'violet')}
      <div class="form-row top-gap">
        <button type="button" class="btn small" data-phase-browse="${phase.id}">Browse</button>
        <button type="button" class="btn small primary" data-phase-study="${phase.id}">Study phase</button>
      </div>
    </article>`;
  }).join('');

  const grid = el('roadmapGrid');
  grid.querySelectorAll('[data-phase-browse]').forEach(btn => btn.addEventListener('click', () => handlers.onBrowse({ phase: btn.dataset.phaseBrowse })));
  grid.querySelectorAll('[data-phase-study]').forEach(btn => btn.addEventListener('click', () => handlers.onStudy({ phase: btn.dataset.phaseStudy })));
}

export function renderDomains(questions, data, handlers) {
  const stats = dashboardStats(questions, data);
  el('domainGrid').innerHTML = OFFICIAL_DOMAINS.map(domain => {
    const s = stats.domainStats[domain];
    return `<article class="browse-card domain-card">
      <div class="domain-head"><h3>${escapeHtml(domain)}</h3><span class="weight">${DOMAIN_WEIGHTS[domain]}%</span></div>
      <p class="muted">Official CCNA 200-301 v1.1 domain weight.</p>
      <div class="browse-stat"><span>${s.available} available</span><span>${s.attempted} attempted</span></div>
      <div class="browse-stat"><span>Accuracy: ${s.accuracy === null ? '—' : `${s.accuracy}%`}</span><span>${s.mastered} mastered</span></div>
      <div class="form-row top-gap">
        <button type="button" class="btn small" data-domain-browse="${escapeHtml(domain)}">Browse questions</button>
        <button type="button" class="btn small primary" data-domain-study="${escapeHtml(domain)}">Practise domain</button>
      </div>
    </article>`;
  }).join('');
  const grid = el('domainGrid');
  grid.querySelectorAll('[data-domain-browse]').forEach(btn => btn.addEventListener('click', () => handlers.onBrowse({ domain: btn.dataset.domainBrowse })));
  grid.querySelectorAll('[data-domain-study]').forEach(btn => btn.addEventListener('click', () => handlers.onStudy({ domain: btn.dataset.domainStudy })));
}

export function renderDifficulty(questions, data, handlers) {
  const stats = dashboardStats(questions, data);
  el('difficultyGrid').innerHTML = DIFFICULTIES.map(level => {
    const s = stats.difficultyStats[level];
    return `<article class="browse-card difficulty-card">
      <h3>${escapeHtml(level)}</h3>
      <p class="muted">${escapeHtml(DIFFICULTY_NOTES[level])}</p>
      <div class="browse-stat"><span>${s.available} available</span><span>${s.attempted} attempted</span></div>
      <div class="browse-stat"><span>Accuracy: ${s.accuracy === null ? '—' : `${s.accuracy}%`}</span></div>
      <div class="form-row top-gap">
        <button type="button" class="btn small" data-level-browse="${escapeHtml(level)}">Browse</button>
        <button type="button" class="btn small primary" data-level-study="${escapeHtml(level)}">Practise</button>
      </div>
    </article>`;
  }).join('');
  const grid = el('difficultyGrid');
  grid.querySelectorAll('[data-level-browse]').forEach(btn => btn.addEventListener('click', () => handlers.onBrowse({ difficulty: btn.dataset.levelBrowse })));
  grid.querySelectorAll('[data-level-study]').forEach(btn => btn.addEventListener('click', () => handlers.onStudy({ difficulty: btn.dataset.levelStudy })));
}

function updateLibraryResults() {
  const results = libraryState.results.slice(0, libraryState.offset);
  const container = el('libraryList');
  renderList(container, results, libraryState.handlers);
  el('librarySummary').textContent = `${libraryState.results.length} matching question${libraryState.results.length === 1 ? '' : 's'} · showing ${results.length}`;
  el('libraryMore').classList.toggle('hidden', libraryState.offset >= libraryState.results.length);
}

export function renderLibrary(questions, data, handlers) {
  libraryState = { ...libraryState, questions, data, handlers };
  const form = el('libFilterForm');
  if (!libraryState.ready) {
    form.innerHTML = filterForm('lib', questions);
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('change', () => {
      libraryState.offset = PAGE_SIZE;
      applyLibraryFilters();
    });
    form.addEventListener('input', e => {
      if (e.target.dataset.f === 'search') {
        clearTimeout(libraryState.searchTimer);
        libraryState.searchTimer = setTimeout(() => {
          libraryState.offset = PAGE_SIZE;
          applyLibraryFilters();
        }, 250);
      }
    });
    el('libraryMore').addEventListener('click', () => {
      libraryState.offset += PAGE_SIZE;
      updateLibraryResults();
    });
    libraryState.ready = true;
  }
  applyLibraryFilters();
}

function applyLibraryFilters() {
  const form = el('libFilterForm');
  libraryState.results = filterQuestions(libraryState.questions, libraryState.data, readForm(form));
  libraryState.offset = PAGE_SIZE;
  updateLibraryResults();
}

export function renderPracticeSetup(questions, data, handlers, session) {
  const host = el('practiceSetup');
  if (!host.dataset.ready) {
    host.innerHTML = `
      <div class="card">
        <div class="card-head"><h2>Configure a practice session</h2><span class="muted">Local filters · no invented scores</span></div>
        ${filterForm('pr', questions)}
        <div class="form-row top-gap">
          <label>Questions<select class="select" id="prCount"><option value="5">5</option><option value="10" selected>10</option><option value="20">20</option><option value="50">50</option><option value="0">All matching</option></select></label>
          <label>Mode<select class="select" id="prMode"><option value="study">Guided study</option><option value="practice">Practice</option></select></label>
          <label>Session name<input class="input" id="prName" value="CCNA Practice" maxlength="60"></label>
          <button type="button" class="btn primary" id="prStart">Start Session</button>
        </div>
        <p class="muted tiny" id="prPreview">Calculating pool…</p>
        <p class="ungradable-note">Unverified, disputed and incomplete records are displayed with their source answers but are recorded as UNGRADABLE. They are never graded definitively.</p>
      </div>
      <div class="card" id="resumeCard">
        <div class="card-head"><h2>Saved session</h2><span class="muted">Stored locally</span></div>
        <div id="resumeInfo"></div>
      </div>`;
    host.querySelector('form').addEventListener('submit', e => e.preventDefault());
    host.querySelector('form').addEventListener('change', () => updatePracticePreview(questions, data));
    host.querySelector('form').addEventListener('input', e => { if (e.target.dataset.f === 'search') updatePracticePreview(questions, data); });
    el('prStart').addEventListener('click', () => {
      const form = host.querySelector('form');
      handlers.onStart({
        filters: readForm(form),
        count: Number(el('prCount').value),
        mode: el('prMode').value,
        name: el('prName').value.trim() || 'CCNA Practice'
      });
    });
    host.dataset.ready = '1';
  }

  const resumeInfo = el('resumeInfo');
  if (session) {
    const answered = Object.keys(session.answers || {}).length;
    resumeInfo.innerHTML = `<p>${escapeHtml(session.name)} · ${session.questionIds.length} questions · ${answered} answered</p>
      <button type="button" class="btn secondary" id="prResume">Resume Session</button>
      <button type="button" class="btn danger" id="prClear">Discard Session</button>`;
    el('prResume').addEventListener('click', handlers.onResume);
    el('prClear').addEventListener('click', handlers.onClear);
  } else {
    resumeInfo.innerHTML = '<p class="muted">No saved session.</p>';
  }
  updatePracticePreview(questions, data);
}

function updatePracticePreview(questions, data) {
  const form = el('prFilterForm');
  if (!form) return;
  const results = filterQuestions(questions, data, readForm(form));
  const count = Number(el('prCount')?.value || 0);
  const selected = count > 0 ? Math.min(count, results.length) : results.length;
  const unverified = results.filter(q => q.verificationStatus !== 'VERIFIED').length;
  el('prPreview').textContent = `${results.length} matching · ${selected} will be selected · ${unverified} not evidence-verified (ungradable).`;
}

export function renderRevision(questions, data, handlers) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const qa = [];
  const missing = questions.filter(q => q.flags?.missingAnswer);
  const low = questions.filter(q => q.classificationConfidence < 0.6);
  const dupes = questions.filter(q => q.flags?.possibleDuplicate);
  const disputed = questions.filter(q => q.verificationStatus === 'DISPUTED');
  const incomplete = questions.filter(q => q.verificationStatus === 'INCOMPLETE');
  const mine = data.flags.map(id => qmap.get(id)).filter(Boolean);
  const sourceMismatch = [...new Set(data.attempts.filter(a => a.sourceKeyMatch === false).map(a => a.questionId))].map(id => qmap.get(id)).filter(Boolean);
  const wrong = [...new Set(data.attempts.filter(a => a.grade === GRADE.INCORRECT).map(a => a.questionId))].map(id => qmap.get(id)).filter(Boolean);
  const weakDomains = Object.entries(dashboardStats(questions, data).domainStats)
    .filter(([, s]) => s.accuracy !== null && s.accuracy < 70 && s.attempted >= 3)
    .map(([domain, s]) => `${domain} (${s.accuracy}%)`);

  el('revisionSummary').innerHTML = [
    `Missing answer ${missing.length}`, `Low confidence ${low.length}`, `Possible duplicates ${dupes.length}`,
    `Disputed ${disputed.length}`, `Incomplete ${incomplete.length}`, `My flags ${mine.length}`
  ].map(t => `<span class="pill">${escapeHtml(t)}</span>`).join('');

  const sections = [
    ['Source quality — missing answers', missing, { missingAnswer: true }],
    ['Source quality — low-confidence classification', low, { lowConfidence: true }],
    ['Source quality — possible duplicates', dupes, { possibleDuplicate: true }],
    ['Incomplete records', incomplete, { verification: 'INCOMPLETE' }],
    ['Disputed records', disputed, { verification: 'DISPUTED' }],
    ['My review flags', mine, { flagged: true }],
    ['Source-key mismatches (not definitive)', sourceMismatch, { incorrect: true }],
    ['Definitive mistakes', wrong, { incorrect: true }]
  ];
  el('revisionSections').innerHTML = sections.map(([title, list, filters], i) => `
    <section class="revision-section">
      <div class="section-head"><h3>${escapeHtml(title)}</h3><span class="muted">${list.length} question${list.length === 1 ? '' : 's'}</span></div>
      ${list.length ? `<div class="question-list" data-revision-list="${i}"></div>` : emptyState('No records in this queue')}
      ${list.length ? `<button type="button" class="btn small" data-revision-study="${i}">Study this queue</button>` : ''}
    </section>`).join('');
  if (weakDomains.length) {
    el('revisionSections').insertAdjacentHTML('afterbegin', `<div class="recommendation warn">Weak domains from recorded attempts: ${escapeHtml(weakDomains.join(', '))}</div>`);
  }

  sections.forEach(([, list], i) => {
    const container = el('revisionSections').querySelector(`[data-revision-list="${i}"]`);
    if (container) {
      renderList(container, list.slice(0, 20), { ...handlers, data });
      wireList(container);
    }
  });
  el('revisionSections').querySelectorAll('[data-revision-study]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onStudy(sections[Number(btn.dataset.revisionStudy)][2]));
  });
}

export function renderMistakes(questions, data, handlers) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const definitive = data.attempts.filter(a => a.grade === GRADE.INCORRECT);
  const sourceMismatch = data.attempts.filter(a => a.grade === GRADE.UNGRADABLE && a.sourceKeyMatch === false);
  const ungradable = data.attempts.filter(a => a.grade === GRADE.UNGRADABLE);
  const unique = attempts => [...new Map(attempts.map(a => [a.questionId, a])).values()];
  const groups = [
    ['Definitive mistakes', 'Only evidence-verified questions can appear here.', unique(definitive)],
    ['Source-key mismatches', 'These did not match the source key but are NOT definitive correctness results.', unique(sourceMismatch)],
    ['Ungradable attempts', 'Recorded study activity for unverified, disputed or incomplete records.', unique(ungradable)]
  ];
  el('mistakeGroups').innerHTML = groups.map(([title, note, attempts], i) => `
    <section class="revision-section">
      <div class="section-head"><h3>${escapeHtml(title)}</h3><span class="muted">${attempts.length} question${attempts.length === 1 ? '' : 's'}</span></div>
      <p class="muted tiny">${escapeHtml(note)}</p>
      ${attempts.length ? `<div class="question-list" data-mistake-list="${i}"></div>` : emptyState('No records yet')}
    </section>`).join('');
  groups.forEach(([, , attempts], i) => {
    const container = el('mistakeGroups').querySelector(`[data-mistake-list="${i}"]`);
    if (!container) return;
    const list = attempts.map(a => qmap.get(a.questionId)).filter(Boolean);
    renderList(container, list, { ...handlers, data });
    wireList(container);
  });
}

export function renderBookmarks(questions, data, handlers) {
  const qmap = new Map(questions.map(q => [q.id, q]));
  const list = data.bookmarks.map(id => qmap.get(id)).filter(Boolean);
  el('bookmarkSummary').textContent = `${list.length} bookmarked question${list.length === 1 ? '' : 's'} in this profile`;
  const container = el('bookmarkList');
  renderList(container, list, { ...handlers, data });
  wireList(container);
}

export function initBrowseLists() {
  ['libraryList'].forEach(id => wireList(el(id)));
}

export function browsePhaseLabel(phaseId) {
  return LEARNING_PHASES.find(p => p.id === phaseId)?.name || phaseId;
}

export function questionPhaseLabels(question) {
  return phasesForQuestion(question).map(browsePhaseLabel);
}

export function questionText(question) {
  return shortText(question.presentationWording || question.originalWording, 180);
}

export function formatName(question) {
  return formatLabel(question.format);
}

export function statusLabel(question) {
  return statusBadge(question);
}
