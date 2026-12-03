/* global window, document, localStorage, Event */
// Runs before styles and React. Stores display preference only; no private data.
(function () {
  var key = 'vistanology:appearance';
  var aeroKey = 'vistanology:aero';
  var defaults = { blur: 9, glow: 25, bubbles: 1, motion: true, sound: false, solid: false, compact: false };
  function normalize(input) {
    var value = Object.assign({}, defaults);
    if (!input || typeof input !== 'object') return value;
    [['blur', 24], ['glow', 100], ['bubbles', 8]].forEach(function (limit) {
      var item = input[limit[0]];
      if (Number.isFinite(item)) value[limit[0]] = Math.max(0, Math.min(limit[1], Math.round(item)));
    });
    ['motion', 'sound', 'solid', 'compact'].forEach(function (name) {
      if (typeof input[name] === 'boolean') value[name] = input[name];
    });
    return value;
  }
  function aeroRead() { try { return normalize(JSON.parse(localStorage.getItem(aeroKey))); } catch { return normalize(null); } }
  function aeroApply(value) {
    var root = document.documentElement;
    root.dataset.aero = JSON.stringify(value);
    root.dataset.aeroMotion = String(value.motion);
    root.dataset.aeroSolid = String(value.solid);
    root.dataset.aeroCompact = String(value.compact);
    root.style.setProperty('--aero-blur', value.blur + 'px');
    root.style.setProperty('--aero-glow', value.glow + '%');
    root.style.setProperty('--optical-glow', String(value.glow / 100));
    document.dispatchEvent(new Event('vista:aero-applied'));
  }
  var media = window.matchMedia('(prefers-color-scheme: dark)');
  function valid(value) { return value === 'light' || value === 'night' ? value : 'system'; }
  function read() { try { return valid(localStorage.getItem(key)); } catch { return 'system'; } }
  function apply(preference) {
    document.documentElement.dataset.appearancePreference = preference;
    document.documentElement.dataset.appearance = preference === 'system' ? (media.matches ? 'night' : 'light') : preference;
    document.dispatchEvent(new Event('vista:appearance-applied'));
  }
  apply(read());
  aeroApply(aeroRead());
  document.addEventListener('vista:aero', function (event) {
    var value = normalize(event.detail);
    try { localStorage.setItem(aeroKey, JSON.stringify(value)); } catch { /* Apply for this page. */ }
    aeroApply(value);
  });
  media.addEventListener('change', function () { apply(valid(document.documentElement.dataset.appearancePreference)); });
  document.addEventListener('vista:appearance', function () { apply(valid(document.documentElement.dataset.appearancePreference)); });
  window.addEventListener('storage', function (event) {
    if (event.key === key || event.key === null) apply(read());
    if (event.key === aeroKey || event.key === null) aeroApply(aeroRead());
  });
})();
