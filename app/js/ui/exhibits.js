import { imagePath } from '../core/image-resolver.js';

let overlay = null;
let currentIndex = 0;
let currentImages = [];
let zoom = 1;

function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'exhibit-overlay hidden';
  overlay.id = 'exhibitOverlay';
  overlay.innerHTML = `
    <div class="exhibit-modal" role="dialog" aria-modal="true" aria-label="Exhibit image viewer">
      <div class="exhibit-toolbar">
        <strong id="exhibitTitle">Exhibit</strong>
        <div class="exhibit-controls">
          <button class="icon-btn" id="exhibitZoomOut" aria-label="Zoom out">−</button>
          <span id="exhibitZoomLabel">100%</span>
          <button class="icon-btn" id="exhibitZoomIn" aria-label="Zoom in">+</button>
          <button class="icon-btn" id="exhibitClose" aria-label="Close exhibit">×</button>
        </div>
      </div>
      <div class="exhibit-stage" id="exhibitStage"><img id="exhibitImage" alt="Exhibit"></div>
      <div class="exhibit-nav">
        <button class="btn" id="exhibitPrev">Previous</button>
        <span id="exhibitCounter"></span>
        <button class="btn" id="exhibitNext">Next</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeExhibit(); });
  document.getElementById('exhibitClose').addEventListener('click', closeExhibit);
  document.getElementById('exhibitZoomIn').addEventListener('click', () => setZoom(zoom + 0.25));
  document.getElementById('exhibitZoomOut').addEventListener('click', () => setZoom(zoom - 0.25));
  document.getElementById('exhibitPrev').addEventListener('click', () => showIndex((currentIndex - 1 + currentImages.length) % currentImages.length));
  document.getElementById('exhibitNext').addEventListener('click', () => showIndex((currentIndex + 1) % currentImages.length));
  window.addEventListener('keydown', e => {
    if (overlay.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeExhibit();
    if (e.key === 'ArrowLeft') document.getElementById('exhibitPrev').click();
    if (e.key === 'ArrowRight') document.getElementById('exhibitNext').click();
  });
  return overlay;
}

function setZoom(value) {
  zoom = Math.max(0.5, Math.min(3, Math.round(value * 100) / 100));
  const img = document.getElementById('exhibitImage');
  if (img) img.style.transform = `scale(${zoom})`;
  document.getElementById('exhibitZoomLabel').textContent = `${Math.round(zoom * 100)}%`;
}

function showIndex(index) {
  if (!currentImages.length) return;
  currentIndex = index;
  const item = currentImages[index];
  const img = document.getElementById('exhibitImage');
  img.src = imagePath(item.file);
  img.alt = `Source exhibit ${index + 1} of ${currentImages.length}`;
  document.getElementById('exhibitTitle').textContent = `Source exhibit · page ${item.page || '?'}`;
  document.getElementById('exhibitCounter').textContent = `${index + 1} / ${currentImages.length}`;
  document.getElementById('exhibitZoomLabel').textContent = '100%';
  img.style.transform = 'scale(1)';
  zoom = 1;
}

export function openExhibit(images, index = 0, label = 'Exhibit') {
  if (!images?.length) return;
  currentImages = images;
  ensureOverlay();
  document.getElementById('exhibitTitle').textContent = label;
  overlay.classList.remove('hidden');
  showIndex(index);
  document.getElementById('exhibitClose').focus();
}

export function closeExhibit() {
  if (overlay) overlay.classList.add('hidden');
}

export function renderExhibits(question) {
  const images = question.images || [];
  if (!images.length) return `<div class="empty-state">No mapped exhibit images for this question.</div>`;
  return `<div class="exhibit-grid">
    ${images.map((im, i) => `<button class="exhibit-thumb" data-exhibit-index="${i}" type="button" aria-label="Open exhibit ${i + 1}">
      <img src="${imagePath(im.file)}" alt="${question.id} exhibit ${i + 1}" loading="lazy">
      <span>Page ${im.page || '?'} · open</span>
    </button>`).join('')}
  </div>`;
}

export function wireExhibitButtons(root, question) {
  root.querySelectorAll('[data-exhibit-index]').forEach(btn => {
    btn.addEventListener('click', () => openExhibit(question.images, Number(btn.dataset.exhibitIndex), `${question.id} · Exhibits`));
  });
}
