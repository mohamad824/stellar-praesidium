// Shared theme: LIGHT is primary/default (Zul, 28 Dec 2026); dark is
// opt-in. Only the theme preference is stored.
const KEY = 'praesidium-theme';
function apply(dark, persist) {
  document.documentElement.dataset.theme = dark ? 'dark' : '';
  for (const b of document.querySelectorAll('[data-theme-toggle]')) {
    b.textContent = dark ? 'Light theme' : 'Dark theme';
    b.setAttribute('aria-pressed', String(dark));
  }
  if (persist) { try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch {} }
}
let stored = null;
try { stored = localStorage.getItem(KEY); } catch {}
apply(stored === 'dark', false);
for (const b of document.querySelectorAll('[data-theme-toggle]'))
  b.addEventListener('click', () =>
    apply(document.documentElement.dataset.theme !== 'dark', true));
