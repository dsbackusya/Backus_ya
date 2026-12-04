/* En Tada: cuando la app envía una lista, aparece una pastilla «Desactivar / Activar en Tada · N» que abre el panel de trabajo.
   Sin lista pendiente, durante 10 minutos ofrece «Deshacer último» con lo último que cambió la extensión. */
(function () {
  'use strict';
  var boton = null, venceT = null, VIDA = 10 * 60 * 1000;
  function quitar() { clearTimeout(venceT); if (boton) { boton.remove(); boton = null; } }
  function guardarLista(rest) { if (rest && rest.length) chrome.storage.local.set({ lista: rest }); else chrome.storage.local.remove(['lista', 'accion']); }
  function guardarUltimo(lista, accion) { chrome.storage.local.set({ ultimo: { lista: lista, accion: accion, ts: Date.now() } }); }
  function pastilla(o) {
    quitar();
    var enc = o.accion === 'encender';
    tdxEstilos();
    var b = boton = document.createElement('button');
    b.type = 'button'; b.id = 'tada-des-pill'; b.className = 'tdx-pill'; b.dataset.accion = enc ? 'on' : 'off'; b.dataset.oculto = 'true';
    b.setAttribute('aria-haspopup', 'dialog');
    var icono = o.deshacer
      ? '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'
      : '<path d="M12 3v9"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/>';
    b.innerHTML = '<span class="ic" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' + icono + '</svg></span>' +
      '<span class="tx">' + (o.deshacer ? 'Deshacer último' : (enc ? 'Activar' : 'Desactivar') + ' en Tada') + '</span><span class="n tn">' + o.lista.length + '</span>';
    b.addEventListener('click', function () {
      b.dataset.oculto = 'true';   /* la pastilla se desvanece mientras el panel sale de ella */
      if (o.deshacer) chrome.storage.local.remove('ultimo');
      iniciarTadaDesactivar({
        lista: o.lista,
        accion: enc ? 'encender' : 'apagar',
        auto: !!o.deshacer,
        alTerminar: function (res) { chrome.storage.local.set({ resultado: res }); },
        alQuitar: o.deshacer ? null : guardarLista,
        alUltimo: guardarUltimo,
        alCerrar: function () { pintar(); }
      });
      setTimeout(function () { if (b.parentNode) b.remove(); if (boton === b) boton = null; }, 200);
    });
    document.body.appendChild(b);
    void b.offsetWidth; b.dataset.oculto = 'false';   /* entra con una transición corta */
  }
  /* decide qué mostrar: la lista pendiente de la app o, si no hay, el «deshacer» reciente */
  function pintar() {
    chrome.storage.local.get(['lista', 'accion', 'ultimo'], function (d) {
      if (d.lista && d.lista.length) { pastilla({ lista: d.lista, accion: d.accion }); return; }
      var u = d.ultimo, resta = u ? VIDA - (Date.now() - u.ts) : 0;
      if (u && u.lista && u.lista.length && resta > 0) {
        pastilla({ lista: u.lista, accion: u.accion === 'encender' ? 'apagar' : 'encender', deshacer: true });
        venceT = setTimeout(function () { chrome.storage.local.remove('ultimo'); quitar(); }, resta);
      } else quitar();
    });
  }
  pintar();
  chrome.storage.onChanged.addListener(function (c, area) {
    if (area !== 'local') return;
    if (c.listaTs) {   /* listaTs cambia solo cuando la app envía una lista nueva (no cuando el panel quita códigos) */
      var h = window.__tadaDes;   /* un panel viejo ya terminado no debe tapar la lista nueva de la app */
      if (h && document.getElementById('tada-des')) { if (h.ocupado && h.ocupado()) return; try { h.cerrar(true); } catch (e) { /* ignorar */ } }
      pintar();
    }
  });
})();
