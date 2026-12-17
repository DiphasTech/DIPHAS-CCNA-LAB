import { DOMAIN_WEIGHTS } from '../data/constants.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function shortText(value, max = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const CLI_LINE = /^(config(?:ure)?\s+t(?:erminal)?|enable\s|ip\s|ipv6\s|interface\s|router\s|line\s|service\s|no\s|deny\s|permit\s|access-list\s|username\s|hostname\s|default-gateway|logging\s|ntp\s|snmp-server\s|vlan\s|switchport\s|channel-group|spanning-tree|show\s|debug\s|copy\s|write\s|wlan\s|ssid\s|security\s|radius-server\s|clock\s|banner\s|description\s)/i;

export function formatQuestionText(value) {
  const lines = String(value ?? '').split(/\r?\n/);
  const parts = [];
  let buffer = [];
  const flush = () => {
    if (!buffer.length) return;
    if (buffer.every(line => CLI_LINE.test(line.trim()))) {
      parts.push(`<pre class="cli-block"><code>${escapeHtml(buffer.join('\n'))}</code></pre>`);
    } else {
      parts.push(`<p class="question-text">${buffer.map(escapeHtml).join('<br>')}</p>`);
    }
    buffer = [];
  };
  for (const line of lines) {
    if (CLI_LINE.test(line.trim())) {
      buffer.push(line);
      continue;
    }
    flush();
    if (line.trim()) parts.push(`<p class="question-text">${escapeHtml(line)}</p>`);
  }
  flush();
  return parts.join('') || '<p class="muted">No text recorded.</p>';
}

export function statusMeta(question) {
  switch (question.verificationStatus) {
    case 'VERIFIED':
      return { label: 'Verified', cls: 'status-verified', title: 'Evidence-based verification complete' };
    case 'DISPUTED':
      return { label: 'Disputed — original preserved', cls: 'status-disputed', title: 'Evidence conflicts with the source answer' };
    case 'INCOMPLETE':
      return { label: 'Incomplete — answer not captured', cls: 'status-incomplete', title: 'Source answer text is unavailable or image-only' };
    default:
      return { label: 'Unverified — source key only', cls: 'status-unverified', title: 'Not evidence-verified; never graded definitively' };
  }
}

export function statusBadge(question) {
  const s = statusMeta(question);
  return `<span class="badge ${s.cls}" title="${escapeHtml(s.title)}">${escapeHtml(s.label)}</span>`;
}

export function sourceBadge(question) {
  const supplementary = question.source === 'SUPPLEMENTARY';
  return `<span class="badge ${supplementary ? 'badge-supplementary' : 'badge-original'}">${supplementary ? 'Supplementary' : 'Original dump'}</span>`;
}

export function flagBadges(question) {
  const badges = [];
  if (question.flags?.missingAnswer) badges.push('<span class="badge badge-warn">Missing answer</span>');
  if (question.flags?.answerMayBeImageOnly) badges.push('<span class="badge badge-warn">Image-only answer</span>');
  if (question.flags?.possibleDuplicate) badges.push('<span class="badge badge-warn">Possible duplicate</span>');
  if (question.flags?.ambiguous) badges.push('<span class="badge badge-neutral">Ambiguous classification</span>');
  if (typeof question.classificationConfidence === 'number' && question.classificationConfidence < 0.6) {
    badges.push(`<span class="badge badge-neutral">Low confidence ${Math.round(question.classificationConfidence * 100)}%</span>`);
  }
  return badges.join('');
}

export function formatLabel(format) {
  const map = {
    'single-answer-mcq': 'Single-answer MCQ',
    'multiple-answer-mcq': 'Multiple-answer MCQ',
    'drag-and-drop': 'Drag-and-drop',
    matching: 'Matching',
    ordering: 'Ordering',
    'cli-interpretation': 'CLI interpretation',
    simulation: 'Simulation',
    'scenario-based': 'Scenario-based'
  };
  return map[format] || format;
}

export function questionMeta(question) {
  const weight = DOMAIN_WEIGHTS[question.primaryDomain];
  return `
    <div class="question-meta">
      ${sourceBadge(question)}
      ${statusBadge(question)}
      <span class="badge badge-neutral">${escapeHtml(question.primaryDomain)}${weight ? ` · ${weight}%` : ''}</span>
      <span class="badge badge-neutral">${escapeHtml(question.difficulty)}</span>
      <span class="badge badge-neutral">${escapeHtml(formatLabel(question.format))}</span>
      ${flagBadges(question)}
    </div>`;
}

export function questionIdentity(question) {
  return `<div class="question-identity">
    <strong>${escapeHtml(question.id)}</strong>
    <span>Source no. ${escapeHtml(question.originalNumber ?? '—')} · pages ${escapeHtml(question.pageStart ?? '?')}–${escapeHtml(question.pageEnd ?? '?')}</span>
  </div>`;
}

export function emptyState(title, detail = '') {
  return `<div class="empty-state"><strong>${escapeHtml(title)}</strong>${detail ? `<span>${escapeHtml(detail)}</span>` : ''}</div>`;
}

export function bar(width, className = '') {
  return `<div class="bar"><div class="bar-fill ${className}" style="width:${Math.max(0, Math.min(100, Number(width) || 0))}%"></div></div>`;
}
