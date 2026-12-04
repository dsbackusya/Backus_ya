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

/* ── estilos del panel y del botón flotante (se inyectan una sola vez) ── */
function tdxEstilos() {
  if (document.getElementById('tdx-estilos')) return;
  var st = document.createElement('style'); st.id = 'tdx-estilos';
  st.textContent = [
    '.tdx,.tdx-pill{--surface:#16161b;--surface2:#1d1d24;--bg:#0e0e12;--line:#2a2a33;--line2:#363641;--text:#f2f2f5;--text2:#b9b9c6;--text3:#83838f;--accent:#6d5ef0;--accent-soft:#b5a5fa;--off:#e5484d;--off-soft:#ff8a9b;--on:#3fc58a;--on-soft:#7be0b2;--warn:#f2b04b;--eo:cubic-bezier(.23,1,.32,1);--act:var(--off);--act-soft:var(--off-soft);font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text);-webkit-font-smoothing:antialiased}',
    '.tdx[data-accion=on],.tdx-pill[data-accion=on]{--act:var(--on);--act-soft:var(--on-soft)}',
    '.tdx *{box-sizing:border-box}.tdx button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}.tdx-pill{cursor:pointer;border:0;padding:0}',
    '.tdx button:focus-visible,.tdx-pill:focus-visible{outline:2px solid var(--accent-soft);outline-offset:2px}',
    '.tdx .tn,.tdx-pill .tn{font-variant-numeric:tabular-nums}',
    /* botón flotante */
    '.tdx-pill{position:fixed;right:18px;bottom:18px;z-index:2147483646;display:flex;align-items:center;gap:10px;height:44px;padding:0 8px 0 14px;border-radius:999px;background:#17171d;box-shadow:0 10px 28px rgba(0,0,0,.35),0 0 0 1px rgba(255,255,255,.08);transform-origin:bottom right;transition:opacity 180ms var(--eo),transform 180ms var(--eo),box-shadow 180ms var(--eo)}',
    '.tdx-pill[data-oculto=true]{opacity:0;transform:scale(.95) translateY(4px);pointer-events:none}.tdx-pill:active{transform:scale(.97)}',
    '.tdx-pill .ic{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--act) 22%,transparent);color:var(--act-soft)}',
    '.tdx-pill .tx{font-weight:600;white-space:nowrap}.tdx-pill .n{min-width:28px;height:28px;border-radius:999px;display:grid;place-items:center;background:var(--act);color:#fff;font-weight:700;font-size:12.5px;padding:0 8px}',
    '@media (hover:hover) and (pointer:fine){.tdx-pill:hover{box-shadow:0 14px 34px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.16)}}',
    /* panel */
    '.tdx{position:fixed;right:18px;bottom:18px;z-index:2147483647;width:min(420px,calc(100vw - 36px));max-height:calc(100vh - 36px);display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line2);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.5);transform-origin:bottom right;opacity:1;transform:none;transition:opacity 220ms var(--eo),transform 220ms var(--eo)}',
    '.tdx[data-abierto=false]{opacity:0;transform:translateY(10px) scale(.96);pointer-events:none;transition-duration:150ms}',
    '.tdx .ph{display:flex;align-items:center;gap:12px;padding:16px 16px 12px}',
    '.tdx .chip{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--act) 18%,transparent);color:var(--act-soft)}',
    '.tdx h3{margin:0;font-size:15px;font-weight:600;letter-spacing:-.01em;color:var(--text)}.tdx .ph p{margin:0;color:var(--text3);font-size:12px}',
    '.tdx .x{margin-left:auto;width:32px;height:32px;border-radius:9px;display:grid;place-items:center;color:var(--text3);transition:transform 140ms var(--eo),background-color 160ms var(--eo)}.tdx .x:active{transform:scale(.94)}',
    '@media (hover:hover) and (pointer:fine){.tdx .x:hover{background:var(--surface2);color:var(--text)}}',
    '.tdx .steps{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:0 16px 12px}',
    '.tdx .cta[hidden]{display:none}',
    '.tdx .st{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--surface2);color:var(--text3);font-size:12px;border:1px solid transparent;transition:background-color 200ms var(--eo),color 200ms var(--eo),border-color 200ms var(--eo)}',
    '.tdx .st .d{width:18px;height:18px;border-radius:50%;display:grid;place-items:center;flex:none;font-size:10.5px;font-weight:700;background:var(--line2);color:var(--text2)}',
    '.tdx .st[data-s=actual]{color:var(--text);border-color:color-mix(in srgb,var(--accent) 60%,transparent);background:color-mix(in srgb,var(--accent) 10%,var(--surface2))}.tdx .st[data-s=actual] .d{background:var(--accent);color:#fff}',
    '.tdx .st[data-s=hecho]{color:var(--text2)}.tdx .st[data-s=hecho] .d{background:var(--on);color:#06251a}',
    '.tdx .bar{display:flex;align-items:center;justify-content:space-between;padding:4px 16px 8px;color:var(--text3);font-size:12px}',
    '.tdx .bar button{color:var(--accent-soft);font-size:12px;padding:6px 8px;border-radius:8px}',
    '.tdx .lista{overflow:auto;margin:0 16px;border:1px solid var(--line);border-radius:12px;background:var(--bg);max-height:210px;min-height:64px}',
    '.tdx .it{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 12px;border-top:1px solid var(--line);cursor:pointer;transition:background-color 160ms var(--eo)}',
    '.tdx .it:first-child{border-top:0}.tdx .it[data-e=corriendo]{background:color-mix(in srgb,var(--accent) 10%,transparent)}',
    '.tdx .it .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;color:var(--text)}.tdx .it[data-e=hecho] .nm{color:var(--text2)}',
    '.tdx .cb{width:18px;height:18px;border-radius:6px;border:1.5px solid var(--line2);display:grid;place-items:center;color:transparent;transition:background-color 140ms var(--eo),border-color 140ms var(--eo)}',
    '.tdx .it[aria-checked=true] .cb{background:var(--accent);border-color:var(--accent);color:#fff}',
    '.tdx .est{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--text3);white-space:nowrap}',
    '.tdx .est[data-k=hecho]{color:var(--on-soft)}.tdx .est[data-k=sim]{color:var(--warn)}.tdx .est[data-k=nf],.tdx .est[data-k=err],.tdx .est[data-k=dup]{color:var(--off-soft)}',
    '.tdx .spin{animation:tdxg 700ms linear infinite;color:var(--accent-soft)}@keyframes tdxg{to{transform:rotate(360deg)}}',
    '.tdx .prog{margin:12px 16px 0}.tdx .prog[hidden]{display:none}.tdx .prog .t{display:flex;justify-content:space-between;color:var(--text3);font-size:12px;margin-bottom:6px}',
    '.tdx .prog .r{height:4px;border-radius:999px;background:var(--line);overflow:hidden}.tdx .prog .r i{display:block;height:100%;width:100%;transform-origin:left;transform:scaleX(0);background:var(--accent);transition:transform 260ms var(--eo)}',
    '.tdx .aviso{margin:10px 16px 0;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--warn) 12%,var(--surface2));border:1px solid color-mix(in srgb,var(--warn) 40%,transparent);color:var(--text);font-size:12px}.tdx .aviso[hidden]{display:none}',
    '.tdx .res{margin:12px 16px 0;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--on) 10%,var(--surface2));border:1px solid color-mix(in srgb,var(--on) 35%,transparent)}.tdx .res[hidden]{display:none}',
    '.tdx .res b{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text)}.tdx .res .cs{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}',
    '.tdx .res .cs span{padding:3px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--line2);font-size:11.5px;color:var(--text2)}.tdx .res small{display:block;margin-top:8px;color:var(--text3);font-size:11.5px}',
    '.tdx .pf{display:flex;gap:8px;padding:14px 16px 16px}',
    '.tdx .cta{position:relative;flex:1;height:44px;border-radius:12px;font-weight:600;font-size:13.5px;color:#fff;background:var(--accent);overflow:hidden;transition:transform 140ms var(--eo),opacity 200ms var(--eo)}',
    '.tdx .cta:active{transform:scale(.98)}.tdx .cta[disabled]{opacity:.45;pointer-events:none}',
    '.tdx .cta.fuerte{background:color-mix(in srgb,var(--act) 28%,var(--surface2));color:var(--text);border:1px solid color-mix(in srgb,var(--act) 55%,transparent)}',
    '.tdx .cta .rel{position:absolute;inset:0;background:var(--act);clip-path:inset(0 100% 0 0);transition:clip-path 200ms var(--eo)}.tdx .cta.sost .rel{clip-path:inset(0 0 0 0);transition:clip-path 1200ms linear}.tdx .cta span{position:relative}',
    '.tdx .sec{height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--line2);color:var(--text2);font-weight:500;transition:transform 140ms var(--eo)}.tdx .sec:active{transform:scale(.97)}.tdx .sec[hidden]{display:none}',
    '.tdx .ayuda{padding:0 16px 14px;margin-top:-6px;color:var(--text3);font-size:11.5px;text-align:center}',
    '@media (pointer:coarse){.tdx .x,.tdx .bar button{min-width:44px;min-height:44px}.tdx .it{padding:12px}}',
    '@media (prefers-reduced-motion:reduce){.tdx,.tdx[data-abierto=false],.tdx-pill{transition:opacity 120ms linear;transform:none}.tdx .spin{animation-duration:1.6s}.tdx .prog .r i{transition:none}}'
  ].join('\n');
  document.head.appendChild(st);
}

function iniciarTadaDesactivar(opts) {
  'use strict';
  opts = opts || {};
  var LISTA = opts.lista || [];
  var ENC = opts.accion === 'encender', VERBO = ENC ? 'Activar' : 'Desactivar', FINAL = ENC ? 'true' : 'false';
  var PAUSA = 350, ESPERA_BUSQUEDA = 7000, ESPERA_CAMBIO = 5000;

  if (!/seller\.tadadelivery\.com\.pe$/.test(location.hostname)) {
    alert('Abre primero el Inventario de Tada (seller.tadadelivery.com.pe/v2/inventory).');
    return null;
  }
  if (window.__tadaDes && window.__tadaDes.cerrar) { try { window.__tadaDes.cerrar(true); } catch (e) { /* ignorar */ } }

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
    var f0 = firma(), cambio = false, est = 0, t0 = Date.now();
    btn.click();
    /* esperar a que la tabla termine de filtrar: primero a que cambie (o a que pasen 1,3 s si el resultado es el mismo)
       y luego a que se mantenga igual dos sondeos seguidos; así no se pierde tiempo en esperas fijas */
    while (Date.now() - t0 < ESPERA_BUSQUEDA) {
      await pausa(220); var f1 = firma();
      if (f1 !== f0) { cambio = true; f0 = f1; est = 0; }
      else if (cambio || Date.now() - t0 > 1300) { if (++est >= 2) break; }
    }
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

  /* modo: 'simular' no cambia nada; 'aplicar' mueve el interruptor */
  async function procesar(desc, modo) {
    var obj = norm(desc), m = await buscar(desc);
    if (!m.length) return { r: 'no_encontrado' };
    if (m.length > 1) return { r: 'duplicado', d: m.length + ' productos con ese nombre' };
    var sw = interruptor(m[0]);
    if (!sw) return { r: 'error', d: 'no encuentro el interruptor' };
    if (sw.getAttribute('aria-checked') === FINAL) return { r: 'ya_hecho' };
    if (modo === 'simular') return { r: 'se_cambiaria' };
    sw.click();
    var listo = function () { var f = coincidencias(obj)[0]; var s = f && interruptor(f); return !!s && s.getAttribute('aria-checked') === FINAL; };
    var ok = await esperar(listo, 2500);
    if (!ok) {
      var pop = popupVisible();
      if (pop) {
        var b = botonConfirmar(pop);
        if (!b) return { r: 'popup_desconocido', d: textoDe(pop).slice(0, 140) };
        b.click(); ok = await esperar(listo, ESPERA_CAMBIO);
      }
    }
    /* Tada a veces tarda más en apagar que en encender: se espera un poco más antes de darlo por no confirmado
       (si cambió y no se contaba, el resumen no ofrecía «Deshacer») */
    if (!ok && !popupVisible()) ok = await esperar(listo, ESPERA_CAMBIO + 3000);
    return ok ? { r: 'hecho' } : { r: 'sin_confirmar' };
  }

  /* ── panel ── */
  tdxEstilos();
  var IC = {
    pend: '<svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="currentColor" opacity=".4"/></svg>',
    spin: '<svg class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/></svg>',
    ok: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    sim: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    ya: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 12h12"/></svg>',
    nf: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };
  function etiquetas() {   /* depende de la dirección actual (activar / desactivar), que puede alternarse en el mismo panel */
    return {
      pend: ['pend', 'Pendiente'], corriendo: ['spin', 'Procesando'], sim: ['sim', ENC ? 'Se encendería' : 'Se apagaría'], hecho: ['ok', ENC ? 'Encendido' : 'Apagado'],
      ya: ['ya', ENC ? 'Ya estaba encendido' : 'Ya estaba apagado'], nf: ['nf', 'No encontrado'], dup: ['nf', 'Duplicado, no se toca'], err: ['nf', 'No se pudo']
    };
  }
  function fijarDir(enc) { ENC = enc; VERBO = enc ? 'Activar' : 'Desactivar'; FINAL = enc ? 'true' : 'false'; }
  var S = { paso: 1, corriendo: false, parar: false, mar: LISTA.map(function () { return true; }), est: LISTA.map(function () { return 'pend'; }), det: {}, res: null };

  var p = document.createElement('div'); p.id = 'tada-des'; p.className = 'tdx'; p.dataset.accion = ENC ? 'on' : 'off'; p.dataset.abierto = 'false';
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-labelledby', 'tdx-t');
  p.innerHTML =
    '<div class="ph"><span class="chip" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3v9"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/></svg></span>' +
    '<div><h3 id="tdx-t">' + VERBO + ' en Tada</h3><p><span class="tn">' + LISTA.length + '</span> ' + (LISTA.length === 1 ? 'código' : 'códigos') + ' de la app</p></div>' +
    '<button type="button" class="x" data-a="cerrar" aria-label="Cerrar panel"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="bar"><span class="tn" id="tdx-mar"></span><span><button type="button" data-a="marcar">Marcar todos</button><button type="button" data-a="desmarcar">Desmarcar</button><button type="button" data-a="quitar" title="Saca de la lista los códigos marcados">Quitar marcados</button></span></div>' +
    '<div class="lista" id="tdx-lista" role="group" aria-label="Códigos"></div>' +
    '<div class="prog" id="tdx-prog" hidden aria-live="polite"><div class="t"><span class="tn" id="tdx-prog-t"></span><span class="tn" id="tdx-prog-p"></span></div><div class="r"><i id="tdx-prog-i"></i></div></div>' +
    '<div class="aviso" id="tdx-aviso" hidden role="alert"></div>' +
    '<div class="res" id="tdx-res" hidden role="status"><b><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--on-soft)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span id="tdx-res-t"></span></b><div class="cs" id="tdx-res-c"></div><small id="tdx-res-s"></small></div>' +
    '<div class="pf"><button type="button" class="sec" data-a="parar" id="tdx-parar" hidden>Detener</button><button type="button" class="sec" data-a="descartar" id="tdx-cerrar">Cerrar</button><button type="button" class="cta" id="tdx-cta"><i class="rel"></i><span id="tdx-cta-t"></span></button></div>' +
    '<div class="ayuda" id="tdx-ayuda"></div>';
  document.body.appendChild(p);
  var $ = function (id) { return p.querySelector('#' + id); };

  function nMar() { return S.mar.filter(Boolean).length; }
  function pendientes() { return LISTA.filter(function (d, i) { return S.mar[i] && (S.est[i] === 'sim' || S.est[i] === 'pend'); }).length; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pintar() {
    var v = VERBO, n = nMar();
    $('tdx-mar').textContent = n + ' de ' + LISTA.length + ' marcados';
    var ET = etiquetas();
    $('tdx-lista').innerHTML = LISTA.map(function (d, i) {
      var e = ET[S.est[i]], det = S.det[i] ? ' title="' + esc(S.det[i]) + '"' : '';
      return '<div class="it" role="checkbox" tabindex="0" aria-checked="' + S.mar[i] + '" data-i="' + i + '" data-e="' + S.est[i] + '"><span class="cb"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="nm" title="' + esc(d) + '">' + esc(d) + '</span><span class="est" data-k="' + (S.est[i] === 'err' || S.est[i] === 'dup' ? S.est[i] : S.est[i]) + '"' + det + '>' + IC[e[0]] + e[1] + '</span></div>';
    }).join('');
    var cta = $('tdx-cta'), t = $('tdx-cta-t');
    var hechos = camb().length;
    cta.classList.toggle('fuerte', S.paso === 1);
    if (S.paso === 4) { cta.hidden = !hechos; cta.disabled = S.corriendo; t.textContent = (ENC ? 'Desactivar' : 'Activar') + (hechos === 1 ? ' código' : ' códigos'); }   /* ya hecho: se ofrece lo contrario */
    else { cta.hidden = false; cta.disabled = S.corriendo || n === 0; t.textContent = v + (n === 1 ? ' código' : ' códigos'); }
    $('tdx-ayuda').textContent = '';
    $('tdx-parar').hidden = !S.corriendo; $('tdx-cerrar').hidden = S.corriendo;
  }
  /* códigos que ahora están en el estado pedido (los que se cambiaron o ya estaban así) */
  function camb() { var r = []; LISTA.forEach(function (d, i) { if (S.est[i] === 'hecho' || S.est[i] === 'ya') r.push(i); }); return r; }
  function aviso(t) { var a = $('tdx-aviso'); a.textContent = t || ''; a.hidden = !t; }

  async function correr(modo, solo1) {
    if (S.corriendo) return;
    var L = LISTA.map(function (d, i) { return i; }).filter(function (i) { return S.mar[i] && !(modo === 'aplicar' && S.est[i] === 'hecho'); });
    if (!L.length) { aviso('No hay códigos marcados.'); return; }
    var detenido = false; S.corriendo = true; S.parar = false; aviso('');
    if (!S.res) S.res = { version: 1, accion: ENC ? 'encender' : 'apagar', fecha: new Date().toISOString(), modo: modo, apagados: [], yaApagados: [], encendidos: [], yaEncendidos: [], noEncontrados: [], otros: [] };
    var CAMB = ENC ? 'encendidos' : 'apagados', YA = ENC ? 'yaEncendidos' : 'yaApagados', hechos = 0, total = L.length, rr = S.res;
    function quitar(arr, d) { var k = arr.indexOf(d); if (k >= 0) arr.splice(k, 1); }
    $('tdx-prog').hidden = false; $('tdx-res').hidden = true; pintar();
    for (var k = 0; k < L.length; k++) {
      if (S.parar) { aviso('Detenido.'); break; }
      var i = L[k], d = LISTA[i], r;
      S.est[i] = 'corriendo'; pintar(); $('tdx-prog-t').textContent = 'Procesando ' + (k + 1) + ' de ' + total; $('tdx-prog-p').textContent = Math.round(k / total * 100) + '%'; $('tdx-prog-i').style.transform = 'scaleX(' + (k / total) + ')';
      var fila = p.querySelector('.it[data-i="' + i + '"]'); if (fila) fila.scrollIntoView({ block: 'nearest' });
      try { r = await procesar(d, modo); } catch (e) { r = { r: 'error', d: e.message }; }
      S.det[i] = r.d || '';
      S.est[i] = { hecho: 'hecho', ya_hecho: 'ya', se_cambiaria: 'sim', no_encontrado: 'nf', duplicado: 'dup' }[r.r] || 'err';
      if (modo === 'aplicar') {
        if (r.r === 'hecho') { quitar(rr[YA], d); if (rr[CAMB].indexOf(d) < 0) rr[CAMB].push(d); hechos++; }
        else if (r.r === 'ya_hecho') { if (rr[YA].indexOf(d) < 0 && rr[CAMB].indexOf(d) < 0) rr[YA].push(d); }
        else if (r.r === 'no_encontrado') { if (rr.noEncontrados.indexOf(d) < 0) rr.noEncontrados.push(d); }
        else if (r.r !== 'se_cambiaria') rr.otros.push({ d: d, r: r.r, det: r.d || '' });
      }
      pintar(); $('tdx-prog-i').style.transform = 'scaleX(' + ((k + 1) / total) + ')'; $('tdx-prog-p').textContent = Math.round((k + 1) / total * 100) + '%';
      if (r.r === 'popup_desconocido') { detenido = true; aviso('Me detengo: apareció una ventana de Tada que no reconozco. Dice: «' + (r.d || '') + '»'); break; }
      if (modo === 'aplicar' && solo1 && hechos >= 1) break;
      await pausa(PAUSA);
    }
    S.corriendo = false; limpiarBusqueda();
    if (!S.parar && !detenido) { S.paso = 4; resumen(); }   /* directo: se aplica a todos los marcados y se muestra el resumen */
    $('tdx-prog').hidden = S.paso === 4; pintar();
  }
  function resumen() {
    var R = S.res, CAMB = ENC ? 'encendidos' : 'apagados', YA = ENC ? 'yaEncendidos' : 'yaApagados', c = R[CAMB].length;
    $('tdx-res-t').textContent = 'Listo · ' + c + (ENC ? (c === 1 ? ' código encendido' : ' códigos encendidos') : (c === 1 ? ' código apagado' : ' códigos apagados'));
    $('tdx-res-c').innerHTML = '<span>' + c + (ENC ? ' encendidos' : ' apagados') + '</span><span>' + R[YA].length + (ENC ? ' ya estaban encendidos' : ' ya estaban apagados') + '</span><span>' + R.noEncontrados.length + ' no encontrado' + (R.noEncontrados.length === 1 ? '' : 's') + '</span>';
    var enviado = false;
    if (opts.alTerminar && (R[CAMB].length || R[YA].length)) { try { opts.alTerminar(R); enviado = true; } catch (e) { /* ignorar */ } }
    $('tdx-res-s').innerHTML = enviado ? 'Resultado enviado a la app: los códigos se marcan solos como ' + (ENC ? 'activados' : 'desactivados') + '.' : '<button type="button" data-a="copiar" style="color:var(--accent-soft);padding:6px 0">Copiar resultado para pegarlo en la app</button>';
    $('tdx-res').hidden = false;
  }
  /* tras activar se ofrece desactivar y viceversa, sin bucles: solo cuando el usuario pulsa el botón */
  function alternar() {
    if (S.corriendo) return;
    var cam = camb(); if (!cam.length) return;
    var set = {}; cam.forEach(function (i) { set[i] = 1; });
    sacar(function (i) { return !set[i]; });
    fijarDir(!ENC);
    S.mar = LISTA.map(function () { return true; }); S.est = LISTA.map(function () { return 'pend'; }); S.det = {}; S.res = null; S.paso = 1;
    $('tdx-res').hidden = true; $('tdx-prog').hidden = true; aviso('');
    $('tdx-t').textContent = VERBO + ' en Tada'; p.dataset.accion = ENC ? 'on' : 'off';
    pintar(); correr('aplicar', false);
  }
  /* «Cerrar»: descarta estos códigos de forma persistente (no vuelven a aparecer al recargar) */
  function descartar() {
    if (S.corriendo) return;
    if (opts.alDescartar) { try { opts.alDescartar(); } catch (e) { /* ignorar */ } }
    cerrar(true);
  }
  function copiar() {
    var t = JSON.stringify(S.res), fin = function () { aviso('Resultado copiado. Pégalo en la app («' + VERBO + ' en Tada» → «Pegar resultado»).'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(fin, function () { prompt('Copia este texto:', t); }); else prompt('Copia este texto:', t);
  }

  /* mantener pulsado para el paso final (lento donde se decide; al soltar, vuelve rápido) */
  var hold = null, cta = $('tdx-cta');
  function inicioHold() { if (S.paso !== 3 || S.corriendo || pendientes() < 1 || hold) return; cta.classList.add('sost'); hold = setTimeout(function () { hold = null; cta.classList.remove('sost'); correr('aplicar', false); }, 1200); }
  function finHold() { if (hold) { clearTimeout(hold); hold = null; } cta.classList.remove('sost'); }
  cta.addEventListener('pointerdown', function (e) { if (S.paso === 3) { e.preventDefault(); inicioHold(); } });
  ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (ev) { cta.addEventListener(ev, finHold); });
  cta.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && S.paso === 3) { e.preventDefault(); if (!e.repeat) inicioHold(); } });
  cta.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') finHold(); });
  cta.addEventListener('click', function () { if (S.corriendo) return; if (S.paso === 1) correr('aplicar', false); else if (S.paso === 4) alternar(); });

  /* saca de la lista (y de lo guardado en la extensión) los códigos indicados */
  function guardarLista() { if (opts.alQuitar) { try { opts.alQuitar(LISTA.slice()); } catch (e) { /* ignorar */ } } }
  function sacar(fuera) {
    var L2 = [], M2 = [], E2 = [], D2 = {};
    LISTA.forEach(function (d, i) { if (fuera(i)) return; D2[L2.length] = S.det[i]; L2.push(d); M2.push(S.mar[i]); E2.push(S.est[i]); });
    LISTA.length = 0; L2.forEach(function (d) { LISTA.push(d); });
    S.mar = M2; S.est = E2; S.det = D2;
    var n = p.querySelector('.ph .tn'); if (n) n.textContent = LISTA.length;
  }
  function quitarMarcados() {
    if (S.corriendo) return;
    if (!nMar()) { aviso('Marca los códigos que quieres quitar de la lista.'); return; }
    var mar = S.mar.slice(); sacar(function (i) { return mar[i]; }); aviso(''); guardarLista();
    if (!LISTA.length) { cerrar(); return; }
    pintar();
  }
  function marcar(i) { if (S.corriendo) return; S.mar[i] = !S.mar[i]; pintar(); var f = p.querySelector('.it[data-i="' + i + '"]'); if (f && document.activeElement !== f && p.contains(document.activeElement)) f.focus(); }
  p.addEventListener('click', function (e) {
    var it = e.target.closest && e.target.closest('.it'); if (it) { marcar(+it.dataset.i); return; }
    var a = e.target.closest && e.target.closest('[data-a]'); a = a && a.getAttribute('data-a'); if (!a) return;
    if (a === 'cerrar') { if (S.paso === 4) descartar(); else cerrar(); } else if (a === 'descartar') descartar(); else if (a === 'parar') S.parar = true;
    else if (a === 'marcar' || a === 'desmarcar') { if (!S.corriendo) { S.mar = S.mar.map(function () { return a === 'marcar'; }); pintar(); } }
    else if (a === 'quitar') quitarMarcados();
    else if (a === 'copiar') copiar();
  });
  p.addEventListener('keydown', function (e) {
    if ((e.key === ' ' || e.key === 'Enter') && e.target.classList && e.target.classList.contains('it')) { e.preventDefault(); marcar(+e.target.dataset.i); }
    else if (e.key === 'Escape' && !S.corriendo) { if (S.paso === 4) descartar(); else cerrar(); }
  });

  function cerrar(sinAviso) {
    S.parar = true; finHold(); p.dataset.abierto = 'false';
    setTimeout(function () { p.remove(); }, 160);
    if (window.__tadaDes && window.__tadaDes.p === p) window.__tadaDes = null;
    if (!sinAviso && opts.alCerrar) { try { opts.alCerrar(); } catch (e) { /* ignorar */ } }
  }
  window.__tadaDes = { cerrar: cerrar, procesar: procesar, norm: norm, p: p, ocupado: function () { return S.corriendo; } };
  pintar();
  void p.offsetWidth; p.dataset.abierto = 'true';   /* entra desde la esquina donde estaba el botón */
  setTimeout(function () { try { cta.focus({ preventScroll: true }); } catch (e) { /* ignorar */ } }, 80);
  return window.__tadaDes;
}

  iniciarTadaDesactivar({ lista: LISTA, accion: ACCION });
})();
