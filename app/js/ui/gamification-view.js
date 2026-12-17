import { escapeHtml } from './common.js';
import { getGamificationSnapshot, XP_RULES } from '../core/gamification.js';

const el = id => document.getElementById(id);
function pct(n) { return n === null || n === undefined ? '—' : `${n}%`; }
function fmtDate(v) { try { return new Date(v).toLocaleString(); } catch { return ''; } }
function fmtDay(v) { try { return new Date(`${v}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch { return v; } }
function statusLabel(s) {
  return ({ demonstrated_weakness: 'Demonstrated weakness', insufficient_evidence: 'Insufficient evidence', improving: 'Improving', needs_practice: 'Needs practice', demonstrated_strength: 'Demonstrated strength' })[s] || s;
}
function statusClass(s) {
  return ({ demonstrated_weakness: 'bad', insufficient_evidence: 'warn', improving: 'good', needs_practice: 'warn', demonstrated_strength: 'good' })[s] || '';
}
function bucketCard(title, rows) {
  return `<div class="card"><div class="card-head"><h3>${escapeHtml(title)}</h3><span class="muted">gradable evidence only</span></div>
    ${rows.length ? `<div class="table-like">${rows.slice(0, 8).map(r => `
      <div class="table-row">
        <span class="k"><strong>${escapeHtml(r.label || r.key || r.domain || r.questionId)}</strong><br><span class="muted tiny">${escapeHtml(r.reason || `${r.attempted || 0} attempted`)}</span></span>
        <span class="v"><span class="badge ${statusClass(r.status)}">${escapeHtml(statusLabel(r.status))}</span> ${pct(r.accuracy)} · ${r.attempted || 0} attempts</span>
      </div>`).join('')}</div>` : '<p class="muted">No recorded gradable attempts yet.</p>'}
  </div>`;
}

export function renderAchievementsPage(questions, data, handlers = {}) {
  const host = el('achievementsHost');
  if (!host) return;
  const g = getGamificationSnapshot(data, questions);
  const unlocked = g.achievements.filter(a => a.unlockedAt);
  host.innerHTML = `
  <div class="card">
    <div class="card-head"><h2>Level ${g.xp.level}</h2><span class="muted">${g.xp.totalXp} total XP · Africa/Kampala days</span></div>
    <div class="bar"><div class="bar-fill teal" style="width:${g.xp.progressPct}%"></div></div>
    <p class="muted tiny top-gap">${g.xp.progressXp}/${g.xp.neededXp} XP toward level ${g.xp.level + 1}. XP is awarded once per genuine event and never for unverified correctness.</p>
  </div>
  <div class="dashboard-grid two-col top-gap">
    <div class="card">
      <div class="card-head"><h3>Daily Goal</h3><span class="muted">${g.today}</span></div>
      <div class="stat-list">
        <div class="stat-row"><span class="k">Questions</span><span class="v">${g.daily.questions}/${g.daily.goals.questionsPerDay} (${g.daily.questionsPct}%)</span></div>
        <div class="stat-row"><span class="k">Study time</span><span class="v">${g.daily.minutes}/${g.daily.goals.minutesPerDay} min (${g.daily.minutesPct}%)</span></div>
        <div class="stat-row"><span class="k">Status</span><span class="v">${g.daily.fullyCompleted ? 'Complete' : (g.daily.completed ? 'Partially complete' : 'In progress')}</span></div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Weekly Target</h3><span class="muted">${g.weekly.start} → ${g.weekly.end}</span></div>
      <div class="stat-list">
        <div class="stat-row"><span class="k">Questions</span><span class="v">${g.weekly.questions}/${g.weekly.goals.questionsPerWeek} (${g.weekly.questionsPct}%)</span></div>
        <div class="stat-row"><span class="k">Study time</span><span class="v">${g.weekly.minutes}/${g.weekly.goals.minutesPerWeek} min (${g.weekly.minutesPct}%)</span></div>
        <div class="stat-row"><span class="k">Sessions</span><span class="v">${g.weekly.sessionsCompleted}/${g.weekly.goals.sessionsPerWeek} (${g.weekly.sessionsPct}%)</span></div>
      </div>
    </div>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Achievements</h3><span class="muted">${unlocked.length}/${g.achievements.length} unlocked</span></div>
    <div class="cards-grid">
      ${g.achievements.map(a => `<article class="metric-card ${a.unlockedAt ? 'good' : ''}">
        <span class="k">${a.unlockedAt ? 'UNLOCKED' : 'LOCKED'}</span>
        <strong class="v">${escapeHtml(a.name)}</strong>
        <span class="d">${escapeHtml(a.description)}</span>
        <span class="d">${a.unlockedAt ? fmtDate(a.unlockedAt) : `Progress ${a.progress}/${a.target}`}</span>
        ${a.target > 1 ? `<div class="bar"><div class="bar-fill" style="width:${Math.min(100, Math.round(a.progress / a.target * 100))}%"></div></div>` : ''}
      </article>`).join('')}
    </div>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>XP Rules</h3><span class="muted">transparent & local</span></div>
    <div class="table-like">${XP_RULES.map(r => `<div class="table-row"><span class="k">${escapeHtml(r.label)}</span><span class="v">+${r.xp} XP</span></div>`).join('')}</div>
    <p class="muted tiny top-gap">Attempt XP is per recorded attempt; verified-correct XP is first-time per question; correctness XP is never awarded for UNVERIFIED, DISPUTED or INCOMPLETE questions.</p>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Recent XP Activity</h3><span class="muted">newest first</span></div>
    ${g.xp.recentEvents.length ? `<div class="table-like">${g.xp.recentEvents.map(e => `<div class="table-row"><span class="k">${escapeHtml(e.label)}<br><span class="muted tiny">${fmtDate(e.at)}</span></span><span class="v">+${e.xp} XP</span></div>`).join('')}</div>` : '<p class="muted">No XP earned yet.</p>'}
  </div>`;
}

export function renderAnalyticsPage(questions, data, handlers = {}) {
  const host = el('analyticsHost');
  if (!host) return;
  const g = getGamificationSnapshot(data, questions);
  const i = g.intelligence;
  const exams = Array.isArray(data.examinations) ? data.examinations : [];
  host.innerHTML = `
  <div class="dashboard-grid two-col">
    ${bucketCard('Weak CCNA domains', i.domains.filter(x => x.status === 'demonstrated_weakness' || x.status === 'needs_practice'))}
    ${bucketCard('Learning phases', i.phases)}
    ${bucketCard('Difficulty areas', i.difficulties)}
    ${bucketCard('Question formats', i.formats)}
  </div>
  <div class="dashboard-grid two-col top-gap">
    <div class="card">
      <div class="card-head"><h3>Classification</h3><span class="muted">minimum ${i.summary.minEvidence} gradable attempts</span></div>
      <div class="stat-list">
        <div class="stat-row"><span class="k">Demonstrated weakness</span><span class="v">${i.weakAreas.length} domain(s)</span></div>
        <div class="stat-row"><span class="k">Insufficient evidence</span><span class="v">${i.insufficient.length} domain(s)</span></div>
        <div class="stat-row"><span class="k">Improving</span><span class="v">${i.improving.length} area(s)</span></div>
        <div class="stat-row"><span class="k">Demonstrated strength</span><span class="v">${i.strengths.length} domain(s)</span></div>
        <div class="stat-row"><span class="k">Graded attempts</span><span class="v">${i.summary.gradedAttempts} of ${i.summary.totalAttempts}</span></div>
      </div>
      <p class="muted tiny top-gap">Ungradable attempts are excluded from accuracy. An area with too few attempts is shown as insufficient evidence, not weak.</p>
    </div>
    <div class="card">
      <div class="card-head"><h3>Frequently missed verified questions</h3><span class="muted">verified incorrect only</span></div>
      ${i.frequentMisses.length ? `<div class="table-like">${i.frequentMisses.map(m => `<div class="table-row"><span class="k">${escapeHtml(m.questionId)}</span><span class="v">${m.count} miss(es)</span></div>`).join('')}</div>` : '<p class="muted">No verified incorrect attempts recorded.</p>'}
    </div>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Unattempted topics</h3><span class="muted">not used as weakness evidence</span></div>
    <div class="table-like">${i.unattemptedTopics.slice(0, 6).map(t => `<div class="table-row"><span class="k">${escapeHtml(t.domain)}</span><span class="v">${t.unattempted}/${t.total} unattempted</span></div>`).join('')}</div>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Study activity calendar</h3><span class="muted">last 28 Kampala days</span></div>
    <div class="activity-calendar">${g.calendar.map(d => `<span class="activity-day ${d.active ? 'active' : ''}" title="${d.key}: ${d.attempts} attempts, ${d.minutes} min">${fmtDay(d.key)}</span>`).join('')}</div>
    <p class="muted tiny top-gap">Current streak ${g.streak.current} day(s), longest ${g.streak.longest}. Activity counts only recorded attempts, completed sessions or submitted exams.</p>
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Examination trends</h3><span class="muted">local history only</span></div>
    ${exams.length ? `<div class="table-like">${exams.slice(-8).reverse().map(e => `<div class="table-row"><span class="k">${escapeHtml(e.name || 'Examination')}<br><span class="muted tiny">${fmtDate(e.submittedAt)}</span></span><span class="v">${pct(e.percentage)} · ${e.correct}/${e.gradable || 0} gradable · ${e.ungradable} ungradable</span></div>`).join('')}</div>` : '<p class="muted">No submitted examinations recorded.</p>'}
  </div>
  <div class="card top-gap">
    <div class="card-head"><h3>Smart revision recommendations</h3><span class="muted">prioritised and explainable</span></div>
    ${g.recommendations.length ? `<div class="revision-reco-list">${g.recommendations.map((r, idx) => `<div class="recommendation info">
      <strong>${idx + 1}. ${escapeHtml(r.question?.id || r.questionId)}</strong> — ${escapeHtml(r.reason)} <span class="muted">(${escapeHtml(r.domain || 'topic')} · ${escapeHtml(r.verificationStatus || 'status')})</span>
      <div class="form-row top-gap"><button type="button" class="btn small" data-revision-start="${escapeHtml(r.questionId)}">Revise this question</button></div>
    </div>`).join('')}</div>` : '<p class="muted">No revision recommendations yet.</p>'}
  </div>`;

  host.querySelectorAll('[data-revision-start]').forEach(btn => btn.addEventListener('click', () => {
    handlers.onRevisionStart?.(btn.dataset.revisionStart);
  }));
}
