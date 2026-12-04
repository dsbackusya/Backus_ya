/* En Tada: cuando la app envía una lista, aparece una pastilla «Desactivar / Activar en Tada · N» que abre el panel de trabajo. */
(function () {
  'use strict';
  var boton = null;
  function quitar() { if (boton) { boton.remove(); boton = null; } }
  function pintar(lista, accion) {
    quitar();
    if (!lista || !lista.length) return;
    var enc = accion === 'encender';
    tdxEstilos();
    boton = document.createElement('button');
    boton.type = 'button'; boton.id = 'tada-des-pill'; boton.className = 'tdx-pill'; boton.dataset.accion = enc ? 'on' : 'off'; boton.dataset.oculto = 'true';
    boton.setAttribute('aria-haspopup', 'dialog');
    boton.innerHTML = '<span class="ic" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3v9"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/></svg></span>' +
      '<span class="tx">' + (enc ? 'Activar' : 'Desactivar') + ' en Tada</span><span class="n tn">' + lista.length + '</span>';
    boton.addEventListener('click', function () {
      var b = boton; b.dataset.oculto = 'true';   /* la pastilla se desvanece mientras el panel sale de ella */
      iniciarTadaDesactivar({
        lista: lista,
        accion: enc ? 'encender' : 'apagar',
        alTerminar: function (res) { chrome.storage.local.set({ resultado: res }); },
        alQuitar: function (rest) { if (rest && rest.length) chrome.storage.local.set({ lista: rest }); else chrome.storage.local.remove(['lista', 'accion']); },
        alCerrar: function () { chrome.storage.local.get(['lista', 'accion'], function (d) { pintar(d.lista, d.accion); }); }
      });
      setTimeout(function () { if (b.parentNode) b.remove(); if (boton === b) boton = null; }, 200);
    });
    document.body.appendChild(boton);
    void boton.offsetWidth; boton.dataset.oculto = 'false';   /* entra con una transición corta */
  }
  chrome.storage.local.get(['lista', 'accion'], function (d) { pintar(d.lista, d.accion); });
  chrome.storage.onChanged.addListener(function (c, area) {
    if (area !== 'local' || !c.listaTs) return;   /* listaTs cambia solo cuando la app envía una lista nueva (no cuando el panel quita códigos) */
    var h = window.__tadaDes;   /* un panel viejo ya terminado no debe tapar la lista nueva de la app */
    if (h && document.getElementById('tada-des')) { if (h.ocupado && h.ocupado()) return; try { h.cerrar(true); } catch (e) { /* ignorar */ } }
    chrome.storage.local.get(['lista', 'accion'], function (d) { pintar(d.lista, d.accion); });
  });
})();
