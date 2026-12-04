/* Desactivar códigos en Tada Delivery (lo genera la app con la lista de códigos; fuente: extension/tada_core.js).
   Se pega en la consola del navegador (F12) estando en https://seller.tadadelivery.com.pe/v2/inventory con la sesión iniciada.
   No guarda ni pide contraseñas. Empieza siempre con «Simular», que no cambia nada. */
(function () {
  var LISTA = /*__LISTA__*/[];
  var ACCION = /*__ACCION__*/'apagar';
/* Núcleo para activar o desactivar productos en Tada Delivery. Lo usan la extensión y el script que se pega en la consola
   (tools/build_tada.py arma el script de web/data/tada_desactivar.js a partir de este archivo).
   Solo toca el interruptor «En stock / Fuera de stock» de cada producto de la lista; nunca el de «Tienda abierta».
   opts: { lista: [descripciones], accion: 'apagar' | 'encender', alTerminar(resultado), alCerrar() } */
function iniciarTadaDesactivar(opts) {
  'use strict';
  opts = opts || {};
  var LISTA = opts.lista || [];
  var ENC = opts.accion === 'encender', VERBO = ENC ? 'Activar' : 'Desactivar', FINAL = ENC ? 'true' : 'false';
  var PAUSA = 900, ESPERA_BUSQUEDA = 7000, ESPERA_CAMBIO = 5000;

  if (!/seller\.tadadelivery\.com\.pe$/.test(location.hostname)) {
    alert('Abre primero el Inventario de Tada (seller.tadadelivery.com.pe/v2/inventory).');
    return null;
  }
  if (window.__tadaDes && window.__tadaDes.cerrar) { try { window.__tadaDes.cerrar(); } catch (e) { /* ignorar */ } }

  /* ── utilidades ── */
  function arreglar(s) { s = String(s || ''); if (/[ÃÂ]/.test(s)) { try { return decodeURIComponent(escape(s)); } catch (e) { /* ignorar */ } } return s; }
  function norm(s) { return arreglar(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function todos(root, out) { out = out || []; root.querySelectorAll('*').forEach(function (e) { out.push(e); if (e.shadowRoot) todos(e.shadowRoot, out); }); return out; }
  function textoDe(n) { var s = ''; if (n.shadowRoot) s += textoDe(n.shadowRoot); (n.childNodes || []).forEach(function (c) { if (c.nodeType === 3) s += c.textContent + ' '; else if (c.nodeType === 1) s += textoDe(c); }); return s.replace(/\s+/g, ' ').trim(); }
  function pausa(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function esperar(fn, max, paso) { var t = Date.now(); while (Date.now() - t < max) { var v = fn(); if (v) return v; await pausa(paso || 150); } return fn(); }

  /* ── la tabla de productos de Tada (componentes con shadow DOM) ── */
  function filas() { return todos(document).filter(function (e) { return e.tagName === 'HEXA-CONTAINER' && e.classList.contains('table-row') && e.querySelector('.table-item--stock'); }); }
  function nombreDe(f) { var p = f.querySelector('.table-item--product'); var t = p && p.querySelector('hexa-v2-text'); return t ? textoDe(t) : ''; }
  function interruptor(f) { var t = f && f.querySelector('.table-item--stock hexa-v2-toggle'); return t && t.shadowRoot ? t.shadowRoot.querySelector('[role=switch]') : null; }
  function firma() { return filas().map(function (f) { return norm(nombreDe(f)); }).join('|'); }
  function coincidencias(obj) { return filas().filter(function (f) { return norm(nombreDe(f)) === obj; }); }

  /* lo que se escribe en el buscador: Tada guarda algunos nombres con tildes mal codificadas («MaÃ­z»), así que se busca con
     el tramo más largo de palabras sin tildes ni símbolos raros; después se compara el nombre completo */
  function consulta(desc) {
    var ps = String(desc).trim().split(/\s+/), mejor = [], act = [];
    ps.forEach(function (w) { if (/^[\x20-\x7e]+$/.test(w)) act.push(w); else { if (act.length > mejor.length) mejor = act; act = []; } });
    if (act.length > mejor.length) mejor = act;
    return mejor.length ? mejor.join(' ') : String(desc).trim();
  }
  function limpiarBusqueda() {
    var b = todos(document).filter(function (e) { return e.tagName === 'BUTTON' && /^(×|x)?\s*Borrar todos$/i.test((e.textContent || '').trim()); })[0];
    if (b) b.click();
  }
  async function buscar(desc) {
    /* la página puede estar todavía cargando: se espera hasta 15 s a que aparezca el buscador */
    var buscador = function () {
      var all = todos(document);
      var i = all.filter(function (e) { return e.tagName === 'INPUT' && e.getAttribute('data-testid') === 'input' && ((e.getRootNode().host || {}).tagName === 'HEXA-V2-INPUT-TEXT'); })[0];
      var b = all.filter(function (e) { return e.tagName === 'BUTTON' && (e.textContent || '').trim() === 'Buscar'; })[0];
      return i && b ? { inp: i, btn: b } : null;
    };
    var bu = await esperar(buscador, 15000, 300);
    if (!bu) throw new Error('No encuentro el buscador de Tada. ¿Estás en Inventario General?');
    var inp = bu.inp, btn = bu.btn;
    var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(inp, consulta(desc)); inp.dispatchEvent(new Event('input', { bubbles: true, composed: true })); inp.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    btn.click();
    /* esperar a que la tabla termine de filtrar (la firma de las filas deja de cambiar) */
    await pausa(700);
    var f0 = firma(), est = 0, t0 = Date.now();
    while (Date.now() - t0 < ESPERA_BUSQUEDA && est < 3) { await pausa(350); var f1 = firma(); if (f1 === f0) est++; else { est = 0; f0 = f1; } }
    return coincidencias(norm(desc));
  }

  function popupVisible() {
    return todos(document).filter(function (e) { return e.tagName === 'HEXA-V2-POPUP'; }).filter(function (p) { var r = p.getBoundingClientRect(); return r.width > 0 && r.height > 0 && textoDe(p).length > 0; })[0] || null;
  }
  function botonConfirmar(pop) {
    return todos(pop).filter(function (e) { return e.tagName === 'BUTTON'; }).filter(function (b) {
      var t = textoDe(b); return /^(confirmar|aceptar|continuar|s[ií]|marcar|desactivar|activar|encender|guardar|ok)\b/i.test(t) && !/cancelar|cerrar|^no\b/i.test(t);
    })[0] || null;
  }

  /* modo: 'simular' no cambia nada; 'aplicar' apaga el interruptor */
  async function procesar(desc, modo) {
    var obj = norm(desc), m = await buscar(desc);
    if (!m.length) return { r: 'no_encontrado' };
    if (m.length > 1) return { r: 'duplicado', d: m.length + ' productos con ese nombre' };
    var sw = interruptor(m[0]);
    if (!sw) return { r: 'error', d: 'no encuentro el interruptor' };
    if (sw.getAttribute('aria-checked') === FINAL) return { r: 'ya_hecho' };
    if (modo === 'simular') return { r: 'se_cambiaria' };
    sw.click();
    var apagado = function () { var f = coincidencias(obj)[0]; var s = f && interruptor(f); return !!s && s.getAttribute('aria-checked') === FINAL; };
    var ok = await esperar(apagado, 2500);
    if (!ok) {
      var pop = popupVisible();
      if (pop) {
        var b = botonConfirmar(pop);
        if (!b) return { r: 'popup_desconocido', d: textoDe(pop).slice(0, 140) };
        b.click(); ok = await esperar(apagado, ESPERA_CAMBIO);
      }
    }
    return ok ? { r: 'hecho' } : { r: 'sin_confirmar' };
  }

  /* ── panel ── */
  var estado = { corriendo: false, parar: false, res: null };
  var p = document.createElement('div'); p.id = 'tada-des';
  p.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:400px;max-height:84vh;display:flex;flex-direction:column;gap:8px;font:13px/1.4 system-ui,sans-serif;background:#141418;color:#eee;border:1px solid #6d5ef0;border-radius:14px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,.45)';
  var bs = 'border:0;border-radius:9px;padding:9px 12px;font:600 12px system-ui;cursor:pointer;color:#fff;background:#3a3a45';
  p.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:14px">' + VERBO + ' en Tada</b><button data-a="cerrar" style="' + bs + ';padding:5px 9px">×</button></div>' +
    '<div style="color:#b9b9c6">Marca los códigos que quieres ' + (ENC ? 'activar' : 'desactivar') + '. Empieza con «Simular»: no cambia nada.</div>' +
    '<div style="display:flex;gap:8px;align-items:center;color:#b9b9c6"><button data-a="marcar" style="' + bs + ';padding:5px 9px;font-weight:500">Marcar todos</button><button data-a="quitar" style="' + bs + ';padding:5px 9px;font-weight:500">Quitar todos</button><span id="tada-des-n" style="margin-left:auto"></span></div>' +
    '<div id="tada-des-lista" style="overflow:auto;max-height:22vh;background:#0c0c10;border-radius:9px;padding:6px 8px">' + LISTA.map(function (d, i) { return '<label style="display:flex;gap:8px;align-items:flex-start;padding:4px 0;cursor:pointer;font-size:12px"><input type="checkbox" data-i="' + i + '" checked style="margin-top:2px;accent-color:#6d5ef0"><span></span></label>'; }).join('') + '</div>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap"><button data-a="simular" style="' + bs + '">Simular</button><button data-a="uno" style="' + bs + ';background:#6d5ef0">' + VERBO + ' 1 de prueba</button><button data-a="todos" style="' + bs + ';background:#d6454a" id="tada-des-b-todos">' + VERBO + ' marcados</button><button data-a="parar" style="' + bs + '">Detener</button></div>' +
    '<div id="tada-des-prog" style="color:#b9b9c6"></div>' +
    '<div id="tada-des-log" style="overflow:auto;flex:1;min-height:80px;max-height:44vh;background:#0c0c10;border-radius:9px;padding:8px;font:12px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap"></div>' +
    '<button data-a="copiar" style="' + bs + ';display:none" id="tada-des-copiar">Copiar resultado (para pegarlo en la app)</button>';
  document.body.appendChild(p);
  var log = p.querySelector('#tada-des-log'), prog = p.querySelector('#tada-des-prog');
  Array.prototype.forEach.call(p.querySelectorAll('#tada-des-lista label span'), function (sp, i) { sp.textContent = LISTA[i]; });
  function activos() { var on = {}; Array.prototype.forEach.call(p.querySelectorAll('#tada-des-lista input'), function (c) { if (c.checked) on[c.getAttribute('data-i')] = true; }); return LISTA.filter(function (d, i) { return on[i]; }); }
  function cuenta() { var n = activos().length; p.querySelector('#tada-des-n').textContent = n + ' de ' + LISTA.length + ' marcados'; p.querySelector('#tada-des-b-todos').textContent = VERBO + ' ' + (n === LISTA.length ? 'todos' : 'marcados (' + n + ')'); }
  cuenta();
  function linea(t, c) { var d = document.createElement('div'); d.textContent = t; if (c) d.style.color = c; log.appendChild(d); log.scrollTop = log.scrollHeight; }
  var ETQ = { hecho: [ENC ? '✓ encendido' : '✓ apagado', '#5ad19a'], ya_hecho: [ENC ? '• ya estaba encendido' : '• ya estaba apagado', '#9aa'], se_cambiaria: [ENC ? '→ se encendería' : '→ se apagaría', '#f2b04b'], no_encontrado: ['✗ no encontrado en Tada', '#ff8a9b'], duplicado: ['✗ duplicado, no se toca', '#ff8a9b'], sin_confirmar: ['✗ no se confirmó el cambio', '#ff8a9b'], popup_desconocido: ['✗ ventana desconocida', '#ff8a9b'], error: ['✗ error', '#ff8a9b'] };

  async function correr(modo, maxAplicados) {
    if (estado.corriendo) return;
    var L = activos();
    if (!L.length) { linea('No hay códigos marcados.', '#ff8a9b'); return; }
    if (modo === 'aplicar' && maxAplicados !== 1 && !confirm('Se van a ' + (ENC ? 'ACTIVAR' : 'DESACTIVAR') + ' hasta ' + L.length + ' productos en Tada.\n\n¿Seguir?')) return;
    estado.corriendo = true; estado.parar = false; estado.res = { version: 1, accion: ENC ? 'encender' : 'apagar', fecha: new Date().toISOString(), modo: modo, apagados: [], yaApagados: [], encendidos: [], yaEncendidos: [], noEncontrados: [], otros: [] };
    var CAMBIADOS = ENC ? 'encendidos' : 'apagados', YA = ENC ? 'yaEncendidos' : 'yaApagados';
    linea('── ' + (modo === 'simular' ? 'Simulación' : (ENC ? 'Activando' : 'Desactivando')) + ' ──', '#b5a5fa');
    var aplicados = 0;
    for (var i = 0; i < L.length; i++) {
      if (estado.parar) { linea('Detenido.', '#f2b04b'); break; }
      prog.textContent = 'Procesando ' + (i + 1) + ' de ' + L.length;
      var d = L[i], r;
      try { r = await procesar(d, modo); } catch (e) { r = { r: 'error', d: e.message }; }
      var et = ETQ[r.r] || [r.r, '#eee'];
      linea(et[0] + ' · ' + d + (r.d ? ' (' + r.d + ')' : ''), et[1]);
      if (r.r === 'hecho') { estado.res[CAMBIADOS].push(d); aplicados++; }
      else if (r.r === 'ya_hecho') estado.res[YA].push(d);
      else if (r.r === 'no_encontrado') estado.res.noEncontrados.push(d);
      else if (r.r !== 'se_cambiaria') estado.res.otros.push({ d: d, r: r.r, det: r.d || '' });
      if (r.r === 'popup_desconocido') { linea('Me detengo: apareció una ventana que no reconozco. Revisa el texto de arriba.', '#f2b04b'); break; }
      if (modo === 'aplicar' && maxAplicados && aplicados >= maxAplicados) { linea('Prueba terminada: revisa en Tada que quedó «Fuera de stock».', '#b5a5fa'); break; }
      await pausa(PAUSA);
    }
    var R = estado.res; limpiarBusqueda();
    prog.textContent = 'Listo · ' + (ENC ? 'encendidos ' : 'apagados ') + R[CAMBIADOS].length + (ENC ? ' · ya encendidos ' : ' · ya apagados ') + R[YA].length + ' · no encontrados ' + R.noEncontrados.length + ' · otros ' + R.otros.length;
    if (modo === 'aplicar') {
      if (opts.alTerminar && (R[CAMBIADOS].length || R[YA].length)) { try { opts.alTerminar(R); linea('Resultado enviado a la app: los códigos se marcan solos como ' + (ENC ? 'activados' : 'desactivados') + '.', '#5ad19a'); } catch (e) { p.querySelector('#tada-des-copiar').style.display = ''; } }
      else p.querySelector('#tada-des-copiar').style.display = '';
    }
    estado.corriendo = false;
  }
  function copiar() {
    var t = JSON.stringify(estado.res);
    var fin = function () { linea('Resultado copiado. Pégalo en la app («' + VERBO + ' en Tada» → «Pegar resultado»).', '#5ad19a'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(fin, function () { prompt('Copia este texto:', t); });
    else prompt('Copia este texto:', t);
  }
  function cerrar() { estado.parar = true; p.remove(); if (opts.alCerrar) { try { opts.alCerrar(); } catch (e) { /* ignorar */ } } }
  p.addEventListener('click', function (e) {
    var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
    if (a === 'cerrar') cerrar(); else if (a === 'parar') estado.parar = true;
    else if (a === 'marcar' || a === 'quitar') { Array.prototype.forEach.call(p.querySelectorAll('#tada-des-lista input'), function (c) { c.checked = a === 'marcar'; }); cuenta(); }
    else if (a === 'simular') correr('simular'); else if (a === 'uno') correr('aplicar', 1); else if (a === 'todos') correr('aplicar'); else if (a === 'copiar') copiar();
  });
  p.addEventListener('change', function (e) { if (e.target && e.target.getAttribute && e.target.getAttribute('data-i') !== null) cuenta(); });
  window.__tadaDes = { cerrar: cerrar, procesar: procesar, norm: norm };
  linea('Listo. Primero pulsa «Simular».', '#b9b9c6');
  return window.__tadaDes;
}

  iniciarTadaDesactivar({ lista: LISTA, accion: ACCION });
})();
