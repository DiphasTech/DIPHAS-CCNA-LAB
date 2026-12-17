const STORAGE_KEY = 'diphas-ccna-lab:theme';

export function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEY);
  const theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
  applyTheme(theme);
  return theme;
}

export function applyTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = normalized;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', normalized === 'dark' ? '#07111f' : '#f7f9fc');
  const btn = document.getElementById('themeToggle');
  if (btn) {
    btn.textContent = normalized === 'dark' ? '☾' : '☀';
    btn.setAttribute('aria-label', normalized === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  const settingsTheme = document.getElementById('settingsTheme');
  if (settingsTheme) settingsTheme.value = normalized;
}

export function setTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  localStorage.setItem(STORAGE_KEY, normalized);
  applyTheme(normalized);
}

export function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}
