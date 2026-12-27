// Buscador de guias.html: oculta las tarjetas que no contienen todas las palabras escritas.
(function () {
  var campo = document.getElementById('buscar');
  if (!campo) return;
  var plano = function (t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  // «botones» encuentra «botón» y «niño» encuentra «niños».
  var raiz = function (p) { return p.length > 5 ? p.replace(/es$|s$/, '') : p.length > 3 ? p.replace(/s$/, '') : p; };
  var grupos = [].slice.call(document.querySelectorAll('.grupo-guias'));
  var nada = document.getElementById('sin-guias');
  function filtrar() {
    var palabras = plano(campo.value).split(/\s+/).filter(Boolean).map(raiz);
    var total = 0;
    grupos.forEach(function (g) {
      var n = 0;
      [].forEach.call(g.querySelectorAll('.tarjeta'), function (t) {
        var si = palabras.every(function (p) { return t.getAttribute('data-texto').indexOf(p) !== -1; });
        t.hidden = !si;
        if (si) n++;
      });
      g.hidden = !n;
      total += n;
    });
    nada.hidden = total > 0;
  }
  campo.addEventListener('input', filtrar);
  campo.closest('.buscador').hidden = false;
  if (campo.value) filtrar();
})();
