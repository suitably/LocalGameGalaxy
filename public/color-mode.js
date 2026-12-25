/*
 * Boot code, runs before the bundle: paints a stored light or dark setting at once (DESIGN.md §9).
 * A file, not an inline script, so a Content-Security-Policy without 'unsafe-inline' allows it.
 * It is outside src/, so it reads localStorage itself; the key is STORAGE_KEYS.COLOR_MODE.
 * "system" (or nothing stored) is covered by the media query in src/index.css.
 */
(function () {
  try {
    var mode = window.localStorage.getItem('lgg_color_mode');
    if (mode !== 'light' && mode !== 'dark') return;
    document.documentElement.setAttribute('data-color-mode', mode);
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.setAttribute('content', mode === 'light' ? '#FAF6F0' : '#17141C');
    });
  } catch {
    // storage blocked: the system scheme paints
  }
})();
