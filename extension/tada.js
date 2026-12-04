/* En Tada: cuando la app envía una lista, aparece una pastilla «Activar / Desactivar en Tada» que abre el panel de trabajo.
   En el panel, tras activar se ofrece desactivar (y al revés). «Cerrar» descarta los códigos de forma persistente. */
(function () {
  'use strict';
  var boton = null;
  function quitar() { if (boton) { boton.remove(); boton = null; } }
  function guardarLista(rest) { if (rest && rest.length) chrome.storage.local.set({ lista: rest }); else chrome.storage.local.remove(['lista', 'accion']); }
  function descartar() { chrome.storage.local.remove(['lista', 'accion', 'ultimo']); }   /* «Cerrar»: no vuelven a aparecer al recargar */
  function pastilla(lista, accion) {
    quitar();
    if (!lista || !lista.length) return;
    var enc = accion === 'encender';
    tdxEstilos();
    var b = boton = document.createElement('button');
    b.type = 'button'; b.id = 'tada-des-pill'; b.className = 'tdx-pill'; b.dataset.accion = enc ? 'on' : 'off'; b.dataset.oculto = 'true';
    b.setAttribute('aria-haspopup', 'dialog');
    b.innerHTML = '<span class="ic" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3v9"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/></svg></span>' +
      '<span class="tx">' + (enc ? 'Activar' : 'Desactivar') + ' en Tada</span><span class="n tn">' + lista.length + '</span>';
    b.addEventListener('click', function () {
      b.dataset.oculto = 'true';   /* la pastilla se desvanece mientras el panel sale de ella */
      iniciarTadaDesactivar({
        lista: lista,
        accion: enc ? 'encender' : 'apagar',
        alTerminar: function (res) { chrome.storage.local.set({ resultado: res }); },
        alQuitar: guardarLista,
        alDescartar: descartar,
        alCerrar: function () { pintar(); }
      });
      setTimeout(function () { if (b.parentNode) b.remove(); if (boton === b) boton = null; }, 200);
    });
    document.body.appendChild(b);
    void b.offsetWidth; b.dataset.oculto = 'false';   /* entra con una transición corta */
  }
  function pintar() { chrome.storage.local.get(['lista', 'accion'], function (d) { pastilla(d.lista, d.accion); }); }
  chrome.storage.local.remove('ultimo');   /* versiones anteriores guardaban aquí un «deshacer» que ya no existe */
  pintar();
  chrome.storage.onChanged.addListener(function (c, area) {
    if (area !== 'local' || !c.listaTs) return;   /* listaTs cambia solo cuando la app envía una lista nueva (no cuando el panel quita códigos) */
    var h = window.__tadaDes;   /* un panel viejo ya terminado no debe tapar la lista nueva de la app */
    if (h && document.getElementById('tada-des')) { if (h.ocupado && h.ocupado()) return; try { h.cerrar(true); } catch (e) { /* ignorar */ } }
    pintar();
  });
})();
