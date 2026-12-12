// Tema claro/escuro. Carregado no <head>, antes do CSS, para a tela nunca piscar clara.
// Escolha guardada neste aparelho: 'auto' (segue o celular), 'light' ou 'dark'.
(function () {
  var KEY = 'nb_theme';
  var root = document.documentElement;
  var media = window.matchMedia('(prefers-color-scheme: dark)');
  function saved() {
    try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; }
  }
  function isDark(choice) {
    if (choice !== 'auto') return choice === 'dark';
    var app = window.NBApp; // no app Android quem sabe o tema do celular é o próprio app
    if (app) return !!(app.systemDark && app.systemDark());
    return media.matches;
  }
  function paint() {
    var dark = isDark(saved());
    root.dataset.theme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = (dark ? meta.getAttribute('data-dark') : meta.getAttribute('data-light')) || meta.content;
    window.dispatchEvent(new Event('nb:theme'));
  }
  function change() {
    var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var before = root.dataset.theme;
    if (still || !document.body) return paint();
    if (document.startViewTransition && !document.hidden) return document.startViewTransition(paint);
    // aparelhos antigos: uma cortina da cor anterior que some
    var veil = document.createElement('div');
    veil.style.cssText = 'position:fixed;inset:0;z-index:999;pointer-events:none;transition:opacity .25s;background:'
      + getComputedStyle(document.body).backgroundColor;
    paint();
    if (before === root.dataset.theme) return;
    document.body.appendChild(veil);
    requestAnimationFrame(function () { requestAnimationFrame(function () { veil.style.opacity = '0'; }); });
    setTimeout(function () { veil.remove(); }, 300);
  }
  paint();
  if (media.addEventListener) media.addEventListener('change', function () { if (saved() === 'auto') change(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) change(); });
  window.NBTheme = {
    get: saved,
    set: function (choice) {
      try { localStorage.setItem(KEY, choice); } catch (e) { /* aba anônima */ }
      change();
    },
  };
})();
