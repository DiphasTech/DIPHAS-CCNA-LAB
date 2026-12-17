import { initTheme, toggleTheme, applyTheme, setTheme } from './core/theme.js';
import { initProfiles, getProfileState, getActiveProfile, getActiveData, saveActiveData, switchProfile, createProfile, renameActiveProfile, deleteActiveProfile, exportActiveBackup, importBackup, validateBackup } from './core/profile-manager.js';
import { loadQuestions } from './core/data-loader.js';
import { loadImageCorrections } from './core/image-resolver.js';
import { loadInteractionBundles } from './core/interaction-loader.js';
import { filterQuestions } from './core/question-filters.js';
import { recordAnswer } from './core/learning-session.js';
import { createSession, clearSession, restoreSession, getSession } from './core/learning-session.js';
import { renderDashboard } from './ui/dashboard.js';
import { renderAchievementsPage, renderAnalyticsPage } from './ui/gamification-view.js';
import { renderExportCenter, wireExportCenter } from './ui/export-center.js';
import { buildFilename, downloadJson } from './core/export-utils.js';
import { getGamificationSnapshot, evaluateGamification, getGoalConfig } from './core/gamification.js';
import { escapeHtml } from './ui/common.js';
import { openQuestionDetails } from './ui/question-details.js';
import {
  renderRoadmap, renderDomains, renderDifficulty, renderLibrary, renderPracticeSetup,
  renderRevision, renderMistakes, renderBookmarks, setLibraryFilters, initBrowseLists
} from './ui/browse.js';
import { renderSession, clearLearningView } from './ui/learning-view.js';
import { renderExaminationsPage, cleanupExamView, resetExamRecoveryCheck } from './ui/exam-view.js';
import { loadActiveExam, persistActiveExam, examStorageKey, recoverExamOnLoad } from './core/exam-engine.js';
import { runSelfTest } from './core/self-test.js';

const el = id => document.getElementById(id);
const PAGE_TITLES = {
  dashboard: 'Dashboard', roadmap: 'Learning Roadmap', domains: 'Domains', practice: 'Practice',
  examinations: 'Examinations', difficulty: 'Difficulty Levels', revision: 'Revision Centre',
  mistakes: 'Mistake Notebook', bookmarks: 'Bookmarks', achievements: 'Achievements',
  analytics: 'Performance Analytics', library: 'Question Library', exports: 'Export Centre', profiles: 'Profiles', settings: 'Settings'
};

let questions = [];
let toastTimer = null;
let activePage = 'dashboard';

function toast(message) {
  const node = el('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 3200);
}

function showPage(page) {
  if (!PAGE_TITLES[page]) page = 'dashboard';
  activePage = page;
  if (page !== 'examinations') cleanupExamView();
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('hidden', p.dataset.page !== page));
  document.querySelectorAll('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  el('sectionTitle').textContent = PAGE_TITLES[page];
  el('sectionEyebrow').textContent = page === 'dashboard' ? 'DIPHAS CCNA LAB' : PAGE_TITLES[page].toUpperCase();
  el('sidebar').classList.remove('open');
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  if (page === 'examinations') renderExaminations();
  if (page === 'exports') renderExportCenter(questions, getActiveData());
  if (page === 'achievements' || page === 'analytics') {
    const data = refreshGamification();
    if (page === 'achievements') renderAchievementsPage(questions, data, gamificationHandlers());
    else renderAnalyticsPage(questions, data, gamificationHandlers());
  }
  el('content').focus({ preventScroll: true });
}

function renderProfileSelect() {
  const { profiles, activeId } = getProfileState();
  el('profileSelect').innerHTML = profiles.map(p => `<option value="${p.id}" ${p.id === activeId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
}

function renderProfileList() {
  const { profiles, activeId } = getProfileState();
  el('profileList').innerHTML = profiles.map(p => `
    <div class="profile-card">
      <strong>${escapeHtml(p.name)} ${p.id === activeId ? '• active' : ''}</strong>
      <small>Created ${new Date(p.createdAt).toLocaleDateString()} · local profile</small>
    </div>
  `).join('');
}

function applyPreferencesToUI() {
  const data = getActiveData();
  const theme = data.preferences?.theme || localStorage.getItem('diphas-ccna-lab:theme') || 'dark';
  setTheme(theme);
  el('settingsMastery').value = data.preferences?.masteryCorrectAttempts || 3;
  el('settingsAnswerOrder').value = data.preferences?.answerOrder || 'original';
  const goals = getGoalConfig(data);
  const setIfPresent = (id, value) => { const node = el(id); if (node) node.value = value; };
  setIfPresent('settingsDailyQuestions', goals.daily.questionsPerDay);
  setIfPresent('settingsDailyMinutes', goals.daily.minutesPerDay);
  setIfPresent('settingsWeeklyQuestions', goals.weekly.questionsPerWeek);
  setIfPresent('settingsWeeklyMinutes', goals.weekly.minutesPerWeek);
  setIfPresent('settingsWeeklySessions', goals.weekly.sessionsPerWeek);
}

function updateOfflinePill() {
  const text = navigator.onLine ? 'OFFLINE READY' : 'OFFLINE ACTIVE';
  el('offlinePill').textContent = text;
  el('settingsOffline').textContent = text;
}

function questionHandlers() {
  return {
    data: getActiveData(),
    onToast: toast,
    onDetails: question => openQuestionDetails(question, { onPractice: practiceOne, onToast: toast }),
    onPractice: question => practiceOne(question),
    onBrowse: filters => {
      setLibraryFilters(filters);
      renderLibrary(questions, getActiveData(), questionHandlers());
      showPage('library');
    },
    onStudy: filters => {
      startSession({ filters, count: 15, mode: 'study', name: 'Targeted Study' });
    },
    onStart: config => startSession(config),
    onResume: () => {
      showPage('practice');
      renderSession(questions, getActiveData(), questionHandlers());
    },
    onClear: () => {
      clearSession();
      clearLearningView();
      refreshAll();
      toast('Saved session discarded');
    },
    onUngradable: () => {
      showPage('library');
      toast('Ungradable questions are listed in the library with their status badges.');
    },
    onCleared: () => refreshAll(),
    onSessionComplete: () => refreshAll()
  };
}

function practiceOne(question) {
  createSession({
    questions: [question],
    filters: { search: question.id },
    mode: 'study',
    name: `Study ${question.id}`
  });
  showPage('practice');
  renderSession(questions, getActiveData(), questionHandlers());
}

function startSession({ filters = {}, count = 10, mode = 'study', name = 'CCNA Practice' }) {
  const pool = filterQuestions(questions, getActiveData(), filters);
  const selected = count > 0 ? pool.slice(0, count) : pool;
  if (!selected.length) {
    toast('No questions match the selected filters.');
    return;
  }
  createSession({ questions: selected, filters, mode, name });
  showPage('practice');
  renderSession(questions, getActiveData(), questionHandlers());
  toast(`Session started with ${selected.length} question${selected.length === 1 ? '' : 's'}`);
}

function refreshGamification() {
  const data = getActiveData();
  evaluateGamification(data, questions);
  // IndexedDB write is fire-and-forget for synchronous render paths; the
  // awaited hook below guarantees persistence when called from async flows.
  void saveActiveData();
  return data;
}
window.__diphasRefreshGamification = async () => {
  const data = getActiveData();
  evaluateGamification(data, questions);
  await saveActiveData();
  return data;
};

function gamificationHandlers() {
  return {
    onRevisionStart: questionId => {
      const q = questions.find(x => x.id === questionId);
      if (!q) { toast('Question unavailable'); return; }
      createSession({ questions: [q], filters: { verification: 'ALL' }, mode: 'revision', name: `Revision ${questionId}` });
      showPage('practice');
      renderSession(questions, getActiveData(), questionHandlers());
      toast('Revision session started from recommendation');
    },
    onToast: toast
  };
}

function examHandlers() {
  return {
    onToast: toast,
    onChanged: () => {
      refreshAll();
      if (activePage === 'examinations') renderExaminationsPage(questions, getActiveData(), examHandlers());
    }
  };
}

function persistExamBeforeLeave() {
  // Save any in-progress exam draft/time without submitting.
  try {
    const mod = window.__diphasExamPersist;
    if (typeof mod === 'function') mod();
  } catch {}
}

function renderExaminations() {
  renderExaminationsPage(questions, getActiveData(), examHandlers());
}

function refreshAll() {
  let data = getActiveData();
  data = refreshGamification();
  window.__diphasQuestions = questions;
  const handlers = questionHandlers();
  renderDashboard(questions, data);
  renderProfileSelect();
  renderProfileList();
  applyPreferencesToUI();
  updateOfflinePill();
  renderRoadmap(questions, data, handlers);
  renderDomains(questions, data, handlers);
  renderDifficulty(questions, data, handlers);
  renderLibrary(questions, data, handlers);
  renderPracticeSetup(questions, data, handlers, getSession());
  renderRevision(questions, data, handlers);
  renderMistakes(questions, data, handlers);
  renderBookmarks(questions, data, handlers);
  renderSession(questions, data, handlers);
  renderExportCenter(questions, data);
  if (activePage === 'achievements') renderAchievementsPage(questions, data, gamificationHandlers());
  if (activePage === 'analytics') renderAnalyticsPage(questions, data, gamificationHandlers());
  if (activePage === 'examinations') renderExaminations();
}

function wireNavigation() {
  document.querySelectorAll('.nav-item').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    showPage(a.dataset.page);
  }));
  el('menuBtn').addEventListener('click', () => el('sidebar').classList.add('open'));
  el('sidebarClose').addEventListener('click', () => el('sidebar').classList.remove('open'));
  window.addEventListener('hashchange', () => showPage(location.hash.slice(1)));
}

function wireTheme() {
  initTheme();
  el('themeToggle').addEventListener('click', async () => {
    toggleTheme();
    const data = getActiveData();
    data.preferences.theme = document.documentElement.dataset.theme;
    await saveActiveData();
  });
  el('settingsTheme').addEventListener('change', async e => {
    setTheme(e.target.value);
    const data = getActiveData();
    data.preferences.theme = e.target.value;
    await saveActiveData();
  });
}

function wireProfiles() {
  const resetSession = () => { clearSession(); clearLearningView(); cleanupExamView(); resetExamRecoveryCheck(); };
  el('profileSelect').addEventListener('change', async e => {
    resetSession();
    await switchProfile(e.target.value);
    await refreshAll();
    toast('Profile switched');
  });
  el('createProfileBtn').addEventListener('click', async () => {
    try {
      resetSession();
      await createProfile(el('newProfileName').value);
      el('newProfileName').value = '';
      await refreshAll();
      toast('Local profile created');
    } catch (error) { toast(error.message); }
  });
  el('renameProfileBtn').addEventListener('click', async () => {
    try {
      const name = prompt('New name for active profile', getActiveProfile().name);
      if (name === null) return;
      await renameActiveProfile(name);
      await refreshAll();
      toast('Profile renamed');
    } catch (error) { toast(error.message); }
  });
  el('deleteProfileBtn').addEventListener('click', async () => {
    if (!confirm('Delete the active local profile and all of its local data? This cannot be undone unless you have a backup.')) return;
    try {
      resetSession();
      await deleteActiveProfile();
      await refreshAll();
      toast('Profile deleted');
    } catch (error) { toast(error.message); }
  });
  const setBackupStatus = (msg, tone = '') => {
    const node = el('backupStatus');
    if (!node) return;
    node.textContent = msg;
    node.className = `backup-status ${tone}`.trim();
  };

  const doExportBackup = async () => {
    try {
      const backup = await exportActiveBackup();
      downloadJson(backup, buildFilename({ type: 'profile-backup', profileName: backup.profile?.name || 'profile', ext: 'json' }));
      const s = backup.summary || {};
      setBackupStatus(`Backup exported for "${backup.profile?.name || 'profile'}" (${s.attempts || 0} attempts, ${s.examinations || 0} exams, ${s.bookmarks || 0} bookmarks, ${s.notes || 0} notes).`, 'good');
      toast('Backup exported');
    } catch (error) {
      setBackupStatus(`Backup export failed: ${error.message}`, 'bad');
      toast(error.message);
    }
  };

  el('exportBackupBtn').addEventListener('click', doExportBackup);
  el('exportBackupFromCenterBtn')?.addEventListener('click', doExportBackup);
  el('importBackupInput').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const input = e.target;
    input.disabled = true;
    try {
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new Error('Backup file is not valid JSON'); }
      const validation = validateBackup(parsed);
      const s = validation.summary || {};
      const msg = [
        `Restore backup as a NEW local profile (existing profiles will NOT be overwritten)?`,
        '',
        `Profile in backup: ${validation.profileName}`,
        `Exported: ${validation.exportedAt || 'unknown'}`,
        `Attempts: ${s.attempts || 0}`,
        `Examinations: ${s.examinations || 0}`,
        `Bookmarks: ${s.bookmarks || 0}`,
        `Notes: ${s.notes || 0}`,
        `Achievements unlocked: ${s.achievements || 0}`,
        `XP: ${s.xpTotal || 0}`,
        `Streak: ${s.streakCurrent || 0}`,
        '',
        'Cancel to keep everything unchanged.'
      ].join('\n');
      if (!confirm(msg)) {
        setBackupStatus('Backup import cancelled. No data was changed.', 'warn');
        return;
      }
      resetSession();
      setBackupStatus('Valid backup detected. Restoring safely...', 'warn');
      const result = await importBackup(parsed, { mode: 'new-profile' });
      await refreshAll();
      setBackupStatus(`Backup restored as new profile "${result.profile.name}". Existing profiles were not overwritten.`, 'good');
      toast(`Backup restored as ${result.profile.name}`);
    } catch (error) {
      setBackupStatus(`Import failed: ${error.message}`, 'bad');
      toast(`Import failed: ${error.message}`);
    } finally {
      input.value = '';
      input.disabled = false;
    }
  });
}

function wireSettings() {
  el('settingsMastery').addEventListener('change', async e => {
    const value = Math.max(2, Math.min(10, Number(e.target.value) || 3));
    e.target.value = value;
    const data = getActiveData();
    data.preferences.masteryCorrectAttempts = value;
    await saveActiveData();
    toast('Mastery criteria saved');
  });
  el('settingsAnswerOrder').addEventListener('change', async e => {
    const data = getActiveData();
    data.preferences.answerOrder = e.target.value;
    await saveActiveData();
    toast('Preference saved');
  });
  const goalsSave = el('settingsGoalsSave');
  if (goalsSave) goalsSave.addEventListener('click', async () => {
    const bounded = (id, fallback, min, max) => {
      const value = Math.round(Number(el(id)?.value) || fallback);
      return Math.max(min, Math.min(max, value));
    };
    const data = getActiveData();
    const daily = {
      questionsPerDay: bounded('settingsDailyQuestions', 10, 1, 500),
      minutesPerDay: bounded('settingsDailyMinutes', 15, 1, 1440)
    };
    const weekly = {
      questionsPerWeek: bounded('settingsWeeklyQuestions', 50, 1, 5000),
      minutesPerWeek: bounded('settingsWeeklyMinutes', 90, 1, 10080),
      sessionsPerWeek: bounded('settingsWeeklySessions', 3, 1, 100)
    };
    data.gamification.dailyGoals = daily;
    data.gamification.weeklyGoals = weekly;
    data.preferences.dailyGoalQuestions = daily.questionsPerDay;
    data.preferences.dailyGoalMinutes = daily.minutesPerDay;
    data.preferences.weeklyGoalQuestions = weekly.questionsPerWeek;
    data.preferences.weeklyGoalMinutes = weekly.minutesPerWeek;
    data.preferences.weeklyGoalSessions = weekly.sessionsPerWeek;
    await saveActiveData();
    el('settingsGoalsFeedback').textContent = 'Goals saved for this profile.';
    toast('Goals saved');
  });
  const count = el('prCount');
  if (count) count.addEventListener('change', () => {
    const form = el('prFilterForm');
    form?.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

window.__diphasRecordAnswer = async (question, response, grade, meta) => {
  const attempt = await recordAnswer(question, response, grade, meta);
  const data = refreshGamification();
  renderDashboard(questions, data);
  return attempt;
};

// Test/debug hooks (local-only app; no remote exposure).
window.__diphasDebug = {
  getActiveData,
  getActiveProfile,
  saveActiveData,
  loadActiveExam,
  persistActiveExam,
  examStorageKey,
  recoverExamOnLoad,
  refreshAll: () => refreshAll()
};

async function registerServiceWorker() {
  // Test harnesses can disable registration with ?no-sw=1 while still exercising the full app UI.
  if (!('serviceWorker' in navigator) || new URLSearchParams(location.search).has('no-sw')) {
    updateOfflinePill();
    return;
  }
  try {
    await navigator.serviceWorker.register('./sw.js');
    updateOfflinePill();
  } catch (error) {
    console.warn('Service worker registration failed', error);
    toast('Application loaded, but offline caching did not register');
  }
}

async function main() {
  try {
    wireTheme();
    wireNavigation();
    await initProfiles();
    applyPreferencesToUI();
    wireProfiles();
    wireSettings();
    wireExportCenter(() => questions, getActiveData, toast);

    questions = await loadQuestions();
    await loadInteractionBundles();
    await loadImageCorrections();
    initBrowseLists();
    restoreSession(questions);

    refreshAll();
    if (new URLSearchParams(location.search).has('selftest')) await runSelfTest(questions);
    showPage(location.hash.slice(1) || 'dashboard');
    window.addEventListener('online', updateOfflinePill);
    window.addEventListener('offline', updateOfflinePill);
    await registerServiceWorker();
  } catch (error) {
    console.error(error);
    el('content').innerHTML = `<div class="card"><h2>Application startup error</h2><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
}

await main();
