const APP_NAME = 'DIPHAS-CCNA-LAB';
const OWNER = 'KUCHANA DIPHAS';

function pad(n) { return String(n).padStart(2, '0'); }

export function isoStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

export function fileStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${safe.getFullYear()}${pad(safe.getMonth() + 1)}${pad(safe.getDate())}-${pad(safe.getHours())}${pad(safe.getMinutes())}${pad(safe.getSeconds())}`;
}

export function dateStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}`;
}

export function sanitizeFilenamePart(value, fallback = 'export') {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return clean || fallback;
}

export function buildFilename({ type, profileName, ext, date = new Date() }) {
  return `${APP_NAME.toLowerCase()}-${sanitizeFilenamePart(type, 'export')}-${sanitizeFilenamePart(profileName, 'profile')}-${dateStamp(date)}.${ext}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadJson(data, filename) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows, columns) {
  const cols = columns && columns.length ? columns : [...new Set(rows.flatMap(r => Object.keys(r || {})))];
  const lines = [cols.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(cols.map(col => csvCell(row?.[col])).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsv(rows, columns, filename) {
  downloadBlob(new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function reportMeta({ title, profileName, exportedAt = new Date(), subtitle = '', extra = [] }) {
  return {
    owner: OWNER,
    app: APP_NAME,
    title,
    subtitle,
    profileName,
    exportedAt: isoStamp(exportedAt),
    extra
  };
}

export function renderReportHtml({ meta, sections = [], note = '' }) {
  const extra = (meta.extra || []).filter(Boolean).map(item => `<span class="report-meta-pill">${escapeHtml(item)}</span>`).join('');
  const sectionHtml = sections.map(section => {
    const rows = Array.isArray(section.rows) ? section.rows : [];
    const columns = section.columns || (rows[0] ? Object.keys(rows[0]) : []);
    const table = rows.length
      ? `<div class="report-table-wrap"><table class="report-table"><thead><tr>${columns.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${columns.map(c => `<td>${escapeHtml(row?.[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : `<p class="report-empty">${escapeHtml(section.empty || 'No records.')}</p>`;
    const summary = Array.isArray(section.summary) && section.summary.length
      ? `<div class="report-summary">${section.summary.map(item => `<div class="report-summary-item"><span class="k">${escapeHtml(item.label)}</span><strong>${escapeHtml(item.value)}</strong></div>`).join('')}</div>`
      : '';
    const paragraph = section.paragraph ? `<p class="report-paragraph">${escapeHtml(section.paragraph)}</p>` : '';
    return `<section class="report-section">
      <div class="report-section-head">
        <h2>${escapeHtml(section.title || 'Section')}</h2>
        ${section.description ? `<p>${escapeHtml(section.description)}</p>` : ''}
      </div>
      ${summary}
      ${paragraph}
      ${table}
    </section>`;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(meta.title)} - ${escapeHtml(meta.app)}</title>
  <style>
    :root{--ink:#122033;--muted:#5b6a7d;--line:#d7e0ea;--brand:#0f6a5f;--bg:#f6f8fb;--card:#ffffff;--warn:#8a4b00;}
    *{box-sizing:border-box} body{margin:0;font:14px/1.45 Arial,Helvetica,sans-serif;color:var(--ink);background:var(--bg)}
    .report{max-width:1100px;margin:0 auto;padding:24px}
    .report-header{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin-bottom:16px}
    .brand{font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--brand);text-transform:uppercase}
    h1{margin:6px 0 8px;font-size:28px;line-height:1.2} .subtitle,.muted{color:var(--muted)}
    .report-meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
    .report-meta-pill{display:inline-block;padding:6px 10px;border:1px solid var(--line);border-radius:999px;background:#fbfcfe;font-size:12px}
    .report-section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin:0 0 16px;break-inside:avoid-page}
    .report-section-head h2{margin:0 0 4px;font-size:18px}.report-section-head p{margin:0 0 12px;color:var(--muted)}
    .report-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:0 0 12px}
    .report-summary-item{border:1px solid var(--line);border-radius:10px;padding:10px;background:#fbfcfe}
    .report-summary-item .k{display:block;color:var(--muted);font-size:12px}.report-summary-item strong{font-size:18px}
    .report-table-wrap{overflow:auto} table{width:100%;border-collapse:collapse;font-size:12px}
    th,td{border:1px solid var(--line);padding:7px 8px;vertical-align:top;text-align:left;word-break:break-word}
    th{background:#f2f6fa} tr{break-inside:avoid-page}
    .report-empty{color:var(--muted);margin:0}.report-note{color:var(--warn);font-size:12px;margin-top:8px}
    .report-footer{color:var(--muted);font-size:12px;margin-top:10px}
    .report-actions{display:flex;gap:10px;margin:0 0 16px}
    .report-actions button{border:1px solid var(--brand);background:var(--brand);color:#fff;padding:10px 14px;border-radius:8px;font:inherit;cursor:pointer}
    .report-actions button.secondary{background:#fff;color:var(--brand)}
    @media print{body{background:#fff}.report{max-width:none;padding:0}.report-actions{display:none!important}.report-header,.report-section{box-shadow:none}}
  </style>
</head>
<body>
  <div class="report">
    <div class="report-header">
      <div class="brand">${escapeHtml(meta.owner)} · ${escapeHtml(meta.app)}</div>
      <h1>${escapeHtml(meta.title)}</h1>
      ${meta.subtitle ? `<div class="subtitle">${escapeHtml(meta.subtitle)}</div>` : ''}
      <div class="report-meta">
        <span class="report-meta-pill">Profile: ${escapeHtml(meta.profileName || 'Unknown')}</span>
        <span class="report-meta-pill">Exported: ${escapeHtml(meta.exportedAt)}</span>
        ${extra}
      </div>
      ${note ? `<div class="report-note">${escapeHtml(note)}</div>` : ''}
    </div>
    <div class="report-actions">
      <button type="button" onclick="window.print()">Print / Save as PDF</button>
      <button type="button" class="secondary" onclick="window.close()">Close</button>
    </div>
    ${sectionHtml}
    <div class="report-footer">${escapeHtml(meta.owner)} · ${escapeHtml(meta.app)} · Local report generated from real stored records.</div>
  </div>
</body>
</html>`;
}

export function openPrintableReport(report) {
  const html = renderReportHtml(report);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    downloadBlob(blob, buildFilename({ type: report?.meta?.title || 'report', profileName: report?.meta?.profileName || 'profile', ext: 'html', date: new Date() }));
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return !!win;
}
