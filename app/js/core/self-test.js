import { getActiveData, createProfile, switchProfile } from './profile-manager.js';
import { clearSession, createSession } from './learning-session.js';
import { renderSession } from '../ui/learning-view.js';
import { openExhibit } from '../ui/exhibits.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function assert(condition, message, lines) {
  if (!condition) throw new Error(message);
  lines.push(`PASS ${message}`);
}

function banner(lines, ok) {
  const old = document.getElementById('stageCSelfTest');
  if (old) old.remove();
  const node = document.createElement('pre');
  node.id = 'stageCSelfTest';
  node.style.cssText = 'position:fixed;inset:12px;z-index:9999;margin:0;padding:20px;overflow:auto;background:#fff;color:#000;border:6px solid ' +
    (ok ? '#0a0' : '#c00') + ';font:700 17px/1.45 monospace;white-space:pre-wrap;';
  node.textContent = `${ok ? 'STAGE C SELFTEST PASS' : 'STAGE C SELFTEST FAIL'}\n${lines.join('\n')}`;
  document.body.appendChild(node);
}

export async function runSelfTest(questions) {
  const lines = [];
  try {
    const q = id => questions.find(item => item.id === id);
    assert(questions.length === 1795, 'dataset loaded: 1795 questions', lines);
    assert(document.querySelectorAll('#roadmapGrid .phase-card').length === 12, 'roadmap rendered: 12 phases', lines);
    assert(document.querySelectorAll('#domainGrid .domain-card').length === 6, 'domains rendered: 6 official domains', lines);
    assert(document.querySelectorAll('#difficultyGrid .difficulty-card').length === 5, 'difficulty rendered: 5 levels', lines);
    assert(document.querySelectorAll('#libraryList .question-row').length === 50, 'library rendered: first 50 results', lines);
    assert(document.querySelectorAll('#overviewCards .metric-card').length >= 12, 'dashboard metrics rendered', lines);
    assert(document.querySelectorAll('#revisionSections .revision-section').length >= 8, 'revision queues rendered', lines);
    assert(!!document.getElementById('prFilterForm'), 'practice filter form rendered', lines);

    const handlers = { onToast: () => {}, onDetails: () => {}, onPractice: () => {} };

    createSession({ questions: [q('DUMP-Q0015')], filters: {}, mode: 'study', name: 'SELFTEST drag' });
    renderSession(questions, getActiveData(), handlers);
    const pool = document.querySelectorAll('#sessionQuestion .pool-chip');
    assert(pool.length === 6, 'drag-and-drop pool rendered with 6 source-derived items', lines);
    pool[0].click();
    document.querySelector('#sessionQuestion .drop-target').click();
    assert(document.querySelectorAll('#sessionQuestion .placed-chip').length === 1, 'drag-and-drop tap placement works', lines);

    createSession({ questions: [q('DUMP-Q0470')], filters: {}, mode: 'study', name: 'SELFTEST order' });
    renderSession(questions, getActiveData(), handlers);
    assert(document.querySelectorAll('#sessionQuestion .order-workspace .pool-chip').length === 4, 'ordering pool rendered with 4 items', lines);
    document.querySelector('#sessionQuestion .order-workspace .pool-chip').click();
    assert(document.querySelectorAll('#sessionQuestion .order-item').length === 1, 'ordering item placement works', lines);
    document.querySelector('#sessionQuestion .order-item [data-order="down"]').click();
    assert(document.querySelectorAll('#sessionQuestion .order-item').length === 1, 'ordering controls work', lines);

    createSession({ questions: [q('DUMP-Q0560')], filters: {}, mode: 'study', name: 'SELFTEST matching' });
    renderSession(questions, getActiveData(), handlers);
    assert(document.querySelectorAll('#sessionQuestion .drop-target').length === 2, 'matching targets rendered', lines);

    openExhibit(q('DUMP-Q0015').images);
    assert(!document.getElementById('exhibitOverlay').classList.contains('hidden'), 'exhibit overlay opens', lines);
    document.getElementById('exhibitClose').click();

    createSession({ questions: [q('DUMP-Q0001')], filters: {}, mode: 'study', name: 'SELFTEST mcq' });
    renderSession(questions, getActiveData(), handlers);
    assert(document.querySelectorAll('#sessionQuestion .choice-row').length === 4, 'MCQ renderer preserved 4 options', lines);
    document.querySelector('#sessionQuestion input[value="D"]').click();
    document.getElementById('sessionSubmit').click();
    await wait(500);
    const feedback = document.getElementById('sessionFeedback')?.textContent || '';
    assert(feedback.includes('Ungradable'), 'unverified MCQ is recorded as ungradable', lines);
    assert(getActiveData().attempts.length > 0, 'attempt persisted to active profile', lines);

    const before = getActiveData().attempts.length;
    await createProfile('SELF TEST SECOND PROFILE');
    assert(getActiveData().attempts.length === 0, 'new profile has independent attempt history', lines);
    const secondId = getActiveData().name;
    assert(secondId === 'SELF TEST SECOND PROFILE', 'profile creation/switch works', lines);
    await switchProfile('profile-kuchana-diphas');
    assert(getActiveData().attempts.length === before, 'original profile data restored after switch', lines);

    clearSession();
    banner(lines, true);
  } catch (error) {
    lines.push(`FAIL ${error.message}`);
    banner(lines, false);
  }
}
