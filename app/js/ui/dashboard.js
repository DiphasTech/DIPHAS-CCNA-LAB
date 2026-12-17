import { OFFICIAL_DOMAINS, DIFFICULTIES, LEARNING_PHASES } from '../data/constants.js';
import { dashboardStats, recommendations } from '../core/analytics.js';
import { getGamificationSnapshot } from '../core/gamification.js';
import { escapeHtml } from './common.js';

const el = id => document.getElementById(id);

function pct(n) { return n === null || n === undefined ? '—' : `${n}%`; }
function compact(n) { return Number(n || 0).toLocaleString(); }

function metric(k, v, d, tone = '') {
  return `<article class="metric-card ${tone}"><span class="k">${k}</span><strong class="v">${v}</strong><span class="d">${d}</span></article>`;
}

function barRow(label, sublabel, available, accuracy, attempted, className = '') {
  const width = accuracy === null ? 0 : Math.max(2, accuracy);
  return `<div class="progress-row">
    <div class="progress-label">${label}<small>${sublabel}</small></div>
    <div class="bar"><div class="bar-fill ${className}" style="width:${width}%"></div></div>
    <div class="progress-value">${pct(accuracy)}</div>
  </div>`;
}

function statRow(k, v) {
  return `<div class="stat-row"><span class="k">${k}</span><span class="v">${v}</span></div>`;
}

function shortDate(value) {
  try { return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch { return ''; }
}

export function renderDashboard(questions, data) {
  const stats = dashboardStats(questions, data);
  const b = stats.base;
  const g = getGamificationSnapshot(data, questions);

  el('heroQuestions').textContent = compact(b.available);
  el('heroAttempted').textContent = compact(b.attempted);
  el('heroAccuracy').textContent = pct(b.accuracy);
  el('heroStreak').textContent = `${b.streak || data.streaks?.current || 0}d`;

  const qualityNote = [
    `${b.supplementary} supplementary`,
    `${b.original} original dump`,
    'no invented performance data'
  ].join(' · ');
  el('dataQualitySummary').textContent = qualityNote;

  el('overviewCards').innerHTML = [
    metric('Total available', compact(b.available), 'derived working dataset'),
    metric('Original dump', compact(b.original), 'immutable source-derived'),
    metric('Supplementary', compact(b.supplementary), 'separate namespace'),
    metric('Viewed', compact(b.viewed), 'does not count as attempt'),
    metric('Attempted', compact(b.attempted), 'recorded locally'),
    metric('Unattempted', compact(b.unattempted), 'of available questions'),
    metric('Correct', compact(b.correct), 'verified answers only', 'good'),
    metric('Incorrect', compact(b.incorrect), 'verified answers only', b.incorrect ? 'bad' : ''),
    metric('Ungradable', compact(b.ungradable), 'unverified/disputed/incomplete', b.ungradable ? 'warn' : ''),
    metric('Accuracy', pct(b.accuracy), 'gradable attempts only'),
    metric('Mastered', compact(b.mastered), 'consistent evidence required'),
    metric('Study streak', `${data.streaks?.current || 0}d`, 'meaningful activity only')
  ].join('');

  el('domainPerformance').innerHTML = OFFICIAL_DOMAINS.map((domain, i) => {
    const s = stats.domainStats[domain] || {};
    return barRow(domain, `${compact(s.available || 0)} available · ${compact(s.attempted || 0)} attempted`, s.available, s.accuracy ?? null, s.attempted, i % 3 === 1 ? 'teal' : '');
  }).join('');

  const e = stats.examStats;
  el('examStats').innerHTML = [
    statRow('Examinations completed', compact(e.completed)),
    statRow('Average score', pct(e.averageScore)),
    statRow('Highest score', pct(e.highestScore)),
    statRow('Average completion time', e.averageMinutes === null ? '—' : `${e.averageMinutes} min`),
    statRow('Total examination time', e.totalMinutes === null ? '—' : `${e.totalMinutes} min`),
    statRow('Recent history', e.recent.length ? `${e.recent.length} record(s)` : 'No local examination records')
  ].join('');

  el('difficultyPerformance').innerHTML = DIFFICULTIES.map((d, i) => {
    const s = stats.difficultyStats[d] || {};
    return barRow(d, `${compact(s.available || 0)} available · ${compact(s.attempted || 0)} attempted`, s.available, s.accuracy ?? null, s.attempted, i % 2 ? 'violet' : '');
  }).join('');

  el('phasePerformance').innerHTML = stats.phaseStats.map(p => {
    const accuracy = p.attempted ? Math.min(100, Math.round((p.attempted / Math.min(10, Math.max(1, p.related))) * 100)) : null;
    return barRow(p.name, `${compact(p.related)} related · ${compact(p.attempted)} attempted`, p.related, accuracy, p.attempted, 'teal');
  }).join('');

  const recs = recommendations(stats, questions, data);
  el('recommendations').innerHTML = recs.map(r => `<div class="recommendation ${r.type}">${r.text}</div>`).join('');

  const a = stats.studyActivity;
  el('studyActivity').innerHTML = [
    statRow('Total study time', `${a.totalMinutes} min`),
    statRow('Current streak', `${a.currentStreak} day(s)`),
    statRow('Longest streak', `${a.longestStreak} day(s)`),
    statRow('Active study days', compact(a.activeDays)),
    statRow('Weekly questions', `${g.weekly.questions}/${g.weekly.goals.questionsPerWeek}`),
    statRow('Weekly study time', `${g.weekly.minutes}/${g.weekly.goals.minutesPerWeek} min`),
    statRow('Recent daily activity', a.daily.length ? a.daily.map(d => `${d.date}: ${Math.round(d.seconds/60)}m`).join(' · ') : 'No activity recorded')
  ].join('');

  const lg = el('dashboardLevelGoal');
  if (lg) lg.innerHTML = [
    statRow('Level', `Level ${g.xp.level}`),
    statRow('Total XP', `${compact(g.xp.totalXp)} XP`),
    statRow('Progress to next level', `${g.xp.progressXp}/${g.xp.neededXp} XP (${g.xp.progressPct}%)`),
    statRow('Daily goal questions', `${g.daily.questions}/${g.daily.goals.questionsPerDay}`),
    statRow('Daily goal time', `${g.daily.minutes}/${g.daily.goals.minutesPerDay} min`),
    statRow('Streak', `${g.streak.current} day(s) · longest ${g.streak.longest}`)
  ].join('');

  const badges = g.achievements.filter(x => x.unlockedAt).slice(-6).reverse();
  const da = el('dashboardAchievements');
  if (da) da.innerHTML = badges.length
    ? badges.map(a => `<span class="badge badge-good" title="${escapeHtml(a.description)}">${escapeHtml(a.name)} · ${shortDate(a.unlockedAt)}</span>`).join('')
    : '<span class="muted">No achievements unlocked yet. Earn XP through genuine learning activity.</span>';

  const next = g.recommendations[0];
  const dn = el('dashboardNextActivity');
  if (dn) dn.innerHTML = next
    ? `<div class="recommendation info"><strong>${escapeHtml(next.question?.id || 'Next step')}</strong> — ${escapeHtml(next.reason)} <span class="muted">(${escapeHtml(next.question?.primaryDomain || 'topic')})</span></div>`
    : '<div class="recommendation info">Complete an attempt or review to generate a personalised next activity.</div>';

  return stats;
}

export { getGamificationSnapshot };

