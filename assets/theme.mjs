// Shared light/dark theme: only the theme preference is stored.
const KEY = 'praesidium-theme';
function apply(light, persist) {
  document.documentElement.dataset.theme = light ? 'light' : '';
  for (const b of document.querySelectorAll('[data-theme-toggle]')) {
    b.textContent = light ? 'Dark theme' : 'Light theme';
    b.setAttribute('aria-pressed', String(light));
  }
  if (persist) { try { localStorage.setItem(KEY, light ? 'light' : 'dark'); } catch {} }
}
let stored = null;
try { stored = localStorage.getItem(KEY); } catch {}
apply(stored === 'light', false);
for (const b of document.querySelectorAll('[data-theme-toggle]'))
  b.addEventListener('click', () =>
    apply(document.documentElement.dataset.theme !== 'light', true));
