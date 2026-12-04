/* Puente entre la app (backusya.vercel.app) y la extensión: la app envía la lista de códigos a desactivar y recibe el resultado.
   Solo habla con la propia página (mismo origen) y guarda los datos en el almacenamiento local de la extensión. */
(function () {
  'use strict';
  var origen = location.origin;
  function aviso() { window.postMessage({ tipo: 'tada-ext-presente', version: chrome.runtime.getManifest().version }, origen); }
  function entregar() {
    chrome.storage.local.get('resultado', function (x) {
      if (x && x.resultado) window.postMessage({ tipo: 'tada-ext-resultado', resultado: x.resultado }, origen);
    });
  }
  aviso();
  window.addEventListener('message', function (e) {
    if (e.source !== window || e.origin !== origen || !e.data || typeof e.data.tipo !== 'string') return;
    var d = e.data;
    if (d.tipo === 'tada-ext-ping') aviso();
    else if (d.tipo === 'tada-ext-lista') {
      var l = Array.isArray(d.lista) ? d.lista.filter(function (x) { return typeof x === 'string' && x.length > 0 && x.length <= 300; }).slice(0, 3000) : [];
      /* si la extensión se recargó, este script quedó huérfano y chrome.* lanza error: se avisa a la app para que ofrezca recargar */
      try {
        chrome.storage.local.set({ lista: l, accion: d.accion === 'encender' ? 'encender' : 'apagar', listaTs: Date.now() }, function () {
          if (chrome.runtime.lastError) { window.postMessage({ tipo: 'tada-ext-lista-error' }, origen); return; }
          window.postMessage({ tipo: 'tada-ext-lista-ok', n: l.length }, origen);
        });
      } catch (err) { window.postMessage({ tipo: 'tada-ext-lista-error' }, origen); }
    } else if (d.tipo === 'tada-ext-resultado-ok') chrome.storage.local.remove('resultado');
  });
  /* el resultado llega cuando termina de desactivar en la pestaña de Tada; si la app estaba cerrada, se entrega al abrirla */
  chrome.storage.onChanged.addListener(function (c, area) { if (area === 'local' && c.resultado && c.resultado.newValue) entregar(); });
  var n = 0, t = setInterval(function () { entregar(); if (++n >= 10) clearInterval(t); }, 3000);
})();
