/* global window, document, localStorage, Event */
// Runs before styles and React. Stores display preference only; no private data.
(function () {
  var key = 'vistanology:appearance';
  var media = window.matchMedia('(prefers-color-scheme: dark)');
  function valid(value) { return value === 'light' || value === 'night' ? value : 'system'; }
  function read() { try { return valid(localStorage.getItem(key)); } catch { return 'system'; } }
  function apply(preference) {
    document.documentElement.dataset.appearancePreference = preference;
    document.documentElement.dataset.appearance = preference === 'system' ? (media.matches ? 'night' : 'light') : preference;
    document.dispatchEvent(new Event('vista:appearance-applied'));
  }
  apply(read());
  media.addEventListener('change', function () { apply(valid(document.documentElement.dataset.appearancePreference)); });
  document.addEventListener('vista:appearance', function () { apply(valid(document.documentElement.dataset.appearancePreference)); });
  window.addEventListener('storage', function (event) { if (event.key === key || event.key === null) apply(read()); });
})();
