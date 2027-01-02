// The demo's look switch, a reviewing hack (Randal, 24 Dec 2026: "switch from the KR style to something like an inator
// style (white and blue) to catch odd colour-scheme snafus"). Look: KR, Inator, or Plain (look.css); mode: system,
// light, or dark. Remembered in this browser; ?look=inator and ?mode=dark in the address win. Runs in <head>, before
// the page is drawn, so there is no flash of the wrong look; the strip is wired up once the page has loaded.
(function () {
  'use strict';
  // The first look is the default (Randal, 24 Dec 2026: Inator).
  var LOOKS = ['inator', 'kr', 'plain'], MODES = ['system', 'light', 'dark'];
  var KEY = 'draft-inator-demo:look', MODE_KEY = 'draft-inator-demo:mode';
  var params = new URLSearchParams(location.search);
  function stored(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: not remembered */ } }
  function pick(list, given, kept) {
    given = String(given || '').toLowerCase(); kept = String(kept || '').toLowerCase();
    return list.indexOf(given) >= 0 ? given : list.indexOf(kept) >= 0 ? kept : list[0];
  }
  var look = pick(LOOKS, params.get('look'), stored(KEY));
  var mode = pick(MODES, params.get('mode'), stored(MODE_KEY));
  if (params.has('look')) store(KEY, look);
  if (params.has('mode')) store(MODE_KEY, mode);

  function apply() {
    var html = document.documentElement;
    html.setAttribute('data-look', look);
    html.setAttribute('data-mode', mode);
    // The editor's own light/dark switch (docs/api.md): fixes Plain's defaults, and the colors src/ sets itself.
    var editor = document.getElementById('editor');
    if (editor) { if (mode === 'system') editor.removeAttribute('data-di-theme'); else editor.setAttribute('data-di-theme', mode); }
  }
  // Keep an address that names a look or mode in step, so a reload shows what was chosen.
  function syncURL(name, value) {
    if (!params.has(name)) return;
    params.set(name, value);
    history.replaceState(history.state, '', location.pathname + '?' + params.toString() + location.hash);
  }
  apply();
  if (window !== window.top) document.documentElement.setAttribute('data-framed', '');   // in the website's gallery: no strip

  function wire() {
    apply();
    var strip = document.querySelector('.demo-look');
    if (!strip) return;
    strip.addEventListener('submit', function (e) { e.preventDefault(); });
    strip.querySelectorAll('input[name="demo-look"]').forEach(function (r) {
      r.checked = r.value === look;
      r.addEventListener('change', function () { if (!r.checked) return; look = r.value; store(KEY, look); syncURL('look', look); apply(); });
    });
    strip.querySelectorAll('input[name="demo-mode"]').forEach(function (r) {
      r.checked = r.value === mode;
      r.addEventListener('change', function () { if (!r.checked) return; mode = r.value; store(MODE_KEY, mode); syncURL('mode', mode); apply(); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
