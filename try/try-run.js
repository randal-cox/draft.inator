// Inside Try it's frame: takes the page to run from Try it (its parent, on this site), writes it here, and reports the
// first mistake. A page that runs this again after it is written only reports.
(function () {
  'use strict';
  var say = function (type, text) { if (parent !== window) parent.postMessage({ from: 'try-run', type: type, text: text || '' }, location.origin); };
  window.addEventListener('error', function (e) { say('error', e.message ? e.message + (e.lineno ? ' (line ' + e.lineno + ' of the page)' : '') : 'A file could not be loaded: ' + ((e.target && (e.target.src || e.target.href)) || 'unknown')); }, true);
  window.addEventListener('unhandledrejection', function (e) { say('error', String((e.reason && e.reason.message) || e.reason)); });
  if (document.currentScript.hasAttribute('data-written')) return;
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== parent || !e.data || typeof e.data.page !== 'string') return;
    document.open(); document.write(e.data.page); document.close();
  }, { once: true });
  say('ready');
})();
