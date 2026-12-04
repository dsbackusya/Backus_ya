/* En Tada: cuando la app envía una lista, aparece un botón «Desactivar en Tada · N» que abre el panel de trabajo. */
(function () {
  'use strict';
  var boton = null;
  function quitar() { if (boton) { boton.remove(); boton = null; } }
  function pintar(lista) {
    quitar();
    if (!lista || !lista.length) return;
    boton = document.createElement('button');
    boton.type = 'button'; boton.id = 'tada-des-pill';
    boton.textContent = 'Desactivar en Tada · ' + lista.length + (lista.length === 1 ? ' código' : ' códigos');
    boton.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;border:0;border-radius:999px;padding:12px 18px;font:600 13px system-ui,sans-serif;color:#fff;background:#6d5ef0;box-shadow:0 10px 28px rgba(0,0,0,.35);cursor:pointer';
    boton.addEventListener('click', function () {
      quitar();
      iniciarTadaDesactivar({
        lista: lista,
        alTerminar: function (res) { chrome.storage.local.set({ resultado: res }); chrome.storage.local.remove('lista'); },
        alCerrar: function () { chrome.storage.local.get('lista', function (d) { pintar(d.lista); }); }
      });
    });
    document.body.appendChild(boton);
  }
  chrome.storage.local.get('lista', function (d) { pintar(d.lista); });
  chrome.storage.onChanged.addListener(function (c, area) { if (area === 'local' && c.lista && !document.getElementById('tada-des')) pintar(c.lista.newValue); });
})();
