// Inside Try it's frame: takes the page to run from Try it (its parent, on this site), writes it here, and reports the
// first mistake. A page that runs this again after it is written only reports.
(function () {
  'use strict';
  var say = function (type, text) { if (parent !== window) parent.postMessage({ from: 'try-run', type: type, text: text || '' }, location.origin); };
  // Only the page's own mistakes. A browser extension's (its files aren't this site's; a browser says just "Script
  // error." for them) and the browser's harmless note about resizing are not the visitor's to fix.
  var ours = function (url) { return !url || url.indexOf(location.origin + '/') === 0 || url.indexOf('about:') === 0; };
  window.addEventListener('error', function (e) {
    if (!e.message) { var t = e.target, src = t && (t.src || t.href); if (src && ours(src)) say('error', 'A file could not be loaded: ' + src); return; }
    if (!ours(e.filename) || (/^Script error\.?$/.test(e.message) && !e.filename) || /^ResizeObserver loop/.test(e.message)) return;
    var file = (e.filename || '').split(/[?#]/)[0].split('/').pop();
    say('error', e.message + (e.lineno ? ' (line ' + e.lineno + (file && file !== 'run.html' ? ' of ' + file : ' of the page') + ')' : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    if (/-extension:\/\/|webkit-masked-url:/.test(String((r && r.stack) || ''))) return;
    say('error', String((r && r.message) || r));
  });
  if (document.currentScript.hasAttribute('data-written')) return;
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== parent || !e.data || typeof e.data.page !== 'string') return;
    document.open(); document.write(e.data.page); document.close();
  }, { once: true });
  say('ready');
})();
