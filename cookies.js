/* Aviso de cookies y Google Analytics — chollosdelibros.es
 *
 * Google Analytics (G-JTTQQKTL8K) solo se carga si el visitante pulsa «Aceptar».
 * Hasta entonces no se pide nada a Google ni se instala ninguna cookie. Si pulsa
 * «Rechazar», no se carga nunca. La elección se guarda 6 meses en localStorage y
 * se puede cambiar con el botón «Cookies» de la esquina.
 */
(function () {
  'use strict';
  var ID = 'G-JTTQQKTL8K';
  var CLAVE = 'cdl_cookies_v1';
  var MESES = 6;

  function leer() {
    try {
      var b = JSON.parse(localStorage.getItem(CLAVE));
      if (!b || !b.ts) return null;
      return (Date.now() - b.ts) / 2592e6 > MESES ? null : b;
    } catch (e) { return null; }
  }
  function guardar(acepta) {
    try { localStorage.setItem(CLAVE, JSON.stringify({ acepta: acepta, ts: Date.now() })); } catch (e) {}
  }

  var cargado = false;
  function cargarAnalytics() {
    if (cargado) return;
    cargado = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', ID);
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.appendChild(s);
  }
  function borrarCookiesGa() {
    document.cookie.split(';').forEach(function (c) {
      var n = c.split('=')[0].trim();
      if (/^_ga/.test(n)) {
        var dom = location.hostname.replace(/^www\./, '');
        document.cookie = n + '=; Max-Age=0; path=/; domain=.' + dom;
        document.cookie = n + '=; Max-Age=0; path=/';
      }
    });
  }

  var CSS = [
    '.cdl-ck{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#1f1d1a;color:#fbf8f3;',
    'padding:1rem 1.2rem;box-shadow:0 -4px 18px rgba(0,0,0,.2);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}',
    '.cdl-ck-in{max-width:1080px;margin:0 auto;display:flex;gap:1rem;align-items:center;flex-wrap:wrap}',
    '.cdl-ck p{margin:0;flex:1 1 320px}',
    '.cdl-ck a{color:#f0b9a8}',
    '.cdl-ck-b{display:flex;gap:.5rem}',
    '.cdl-ck button{font:inherit;padding:.55rem 1.2rem;border-radius:8px;cursor:pointer;border:1px solid #b4472b}',
    '.cdl-si{background:#b4472b;color:#fff;font-weight:700}',
    '.cdl-no{background:transparent;color:#fbf8f3}',
    '.cdl-re{position:fixed;left:10px;bottom:10px;z-index:9998;background:#fff;color:#5f5a52;border:1px solid #e6dfd3;',
    'border-radius:6px;padding:.3rem .6rem;font:12px system-ui,sans-serif;cursor:pointer;opacity:.8}',
    '@media(max-width:600px){.cdl-ck-b{width:100%}.cdl-ck-b button{flex:1}}'
  ].join('');
  function css() {
    if (document.getElementById('cdl-ck-css')) return;
    var s = document.createElement('style');
    s.id = 'cdl-ck-css'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function reabrir() {
    if (document.querySelector('.cdl-re')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'cdl-re'; b.textContent = 'Cookies';
    b.setAttribute('aria-label', 'Cambiar mis preferencias de cookies');
    b.addEventListener('click', function () { b.remove(); aviso(); });
    document.body.appendChild(b);
  }

  function aviso() {
    var d = document.createElement('div');
    d.className = 'cdl-ck';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Aviso de cookies');
    d.innerHTML = '<div class="cdl-ck-in"><p>Usamos Google Analytics para saber cuántas personas visitan la web y qué páginas leen. ' +
      'Solo se activa si lo aceptas; si lo rechazas, la web funciona igual. ' +
      '<a href="/privacidad.html">Más información</a>.</p>' +
      '<div class="cdl-ck-b"><button type="button" class="cdl-no">Rechazar</button>' +
      '<button type="button" class="cdl-si">Aceptar</button></div></div>';
    document.body.appendChild(d);
    function decidir(acepta) {
      guardar(acepta);
      if (acepta) cargarAnalytics(); else borrarCookiesGa();
      d.remove(); reabrir();
    }
    d.querySelector('.cdl-si').addEventListener('click', function () { decidir(true); });
    d.querySelector('.cdl-no').addEventListener('click', function () { decidir(false); });
  }

  function arrancar() {
    css();
    var previo = leer();
    if (previo) { if (previo.acepta) cargarAnalytics(); reabrir(); return; }
    aviso();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();
