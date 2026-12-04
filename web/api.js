/* Capa de compatibilidad: reemplaza google.script.run por llamadas a Supabase.
   Cada función devuelve el mismo formato que devolvía Code.gs ({ ok, data, ... }),
   por lo que la interfaz no necesita cambios. Requiere config.js y supabase-js. */
(function () {
  'use strict';

  var CFG = window.TADA_CONFIG;
  var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage }
  });
  window.tadaSupabase = sb;

  var TZ = 'America/Lima';
  var PAGE = 1000;

  /* ───────── utilidades ───────── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function limaParts(d) {
    var f = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(d || new Date());
    var o = {};
    f.forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function hoyISO() { var p = limaParts(); return p.year + '-' + p.month + '-' + p.day; }
  function horaAhora() { var p = limaParts(); return p.hour + ':' + p.minute + ':' + p.second; }
  function fmtFecha(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso);
  }
  function fmtHora(t) {
    if (!t) return '';
    var m = String(t).match(/(\d{1,2}):(\d{2})/);
    return m ? pad(m[1]) + ':' + m[2] : '';
  }
  function parseFecha(s) {
    if (!s) return null;
    if (s instanceof Date) return isNaN(s) ? null : s.toISOString().slice(0, 10);
    s = String(s).trim();
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }
  function restarDias(iso, n) {
    var d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  }
  function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = Number(String(v).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }
  function entero(v) { var n = parseInt(v, 10); return isNaN(n) ? null : n; }
  function nulo(v) { v = str(v); return v === '' ? null : v; }
  function normEan(v) {
    var raw = str(v);
    return /[eE]/.test(raw) ? String(Math.round(Number(raw))) : raw.replace(/\.0+$/, '');
  }
  function usuarioAEmail(u) {
    var s = String(u).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return s + '@tada.local';
  }
  function lcEsc(s) { return String(s).replace(/[%_\\]/g, '\\$&'); }

  // Solo errores de autenticación reales (antes bastaba con que el texto dijera "token" o "expired")
  function esExpirada(error) {
    if (error && error.status === 401) return true;
    var t = (error && (error.message || error.code || '')) + '';
    return /jwt|not authenticated|session_not_found|refresh_token_not_found|invalid refresh token|auth session missing/i.test(t) && !/violates/i.test(t);
  }
  function mensaje(error) {
    var m = (error && error.message) || String(error);
    if (/row-level security/i.test(m)) return 'No tienes permiso para realizar esta acción.';
    if (/duplicate key/i.test(m)) return 'El registro ya existe.';
    return m;
  }
  function esRedCaida(error) {
    var m = (error && error.message) || '';
    return /failed to fetch|network|load failed|timeout|503|502|504/i.test(m);
  }

  /* ───────── sesión / perfil ───────── */
  var _perfil = null;
  var _sedes = null;

  async function cargarPerfil(uid) {
    var r = await sb.from('perfiles').select('usuario,rol,sede_id').eq('user_id', uid).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) throw new Error('Tu usuario no tiene perfil configurado. Contacta al administrador.');
    _perfil = r.data;
    return _perfil;
  }
  async function cargarSedes() {
    if (_sedes) return _sedes;
    var r = await sb.from('sedes').select('id,codigo,nombre').order('nombre');
    if (r.error) throw r.error;
    _sedes = r.data;
    return _sedes;
  }
  function sedeNombre(id) {
    var s = (_sedes || []).find(function (x) { return x.id === id; });
    return s ? s.nombre : '';
  }

  async function contexto() {
    var s = await sb.auth.getSession();
    if (!s.data.session) return null;
    if (!_perfil) await cargarPerfil(s.data.session.user.id);
    await cargarSedes();
    return _perfil;
  }

  function guard(fn) {
    return async function () {
      var args = Array.prototype.slice.call(arguments);
      for (var intento = 0; intento < 2; intento++) {
        try {
          var p = await contexto();
          if (!p) return { ok: false, error: 'Sesión expirada', expired: true };
          return await fn.apply(null, [p].concat(args.slice(1))); // args[0] = token (se ignora)
        } catch (e) {
          if (esExpirada(e)) {
            // antes de cerrar la sesión se intenta renovarla una vez y repetir la operación
            if (intento === 0) {
              try { var rr = await sb.auth.refreshSession(); if (rr.data && rr.data.session) continue; } catch (e2) { /* se informa abajo */ }
            }
            return { ok: false, error: 'Sesión expirada', expired: true };
          }
          return { ok: false, error: mensaje(e) };
        }
      }
    };
  }

  function sedeDe(p, fila) {
    if (p.rol === 'store') return p.sede_id;
    var id = fila && Number(fila.sheetId);
    return id || null;
  }
  function exigirSede(p, fila) {
    var id = sedeDe(p, fila);
    if (!id) throw new Error('Selecciona una sede.');
    return id;
  }
  function filtroSede(q, p) {
    return p.rol === 'store' ? q.eq('sede_id', p.sede_id) : q;
  }

  async function todas(construir) {
    var primero = await construir().range(0, PAGE - 1);
    if (primero.error) throw primero.error;
    var filas = primero.data;
    if (filas.length < PAGE) return filas;
    var paginas = [];
    var desde = PAGE;
    var hecho = false;
    while (!hecho) {
      var lote = [];
      for (var i = 0; i < 6; i++) { lote.push(construir().range(desde, desde + PAGE - 1)); desde += PAGE; }
      var res = await Promise.all(lote);
      for (var j = 0; j < res.length; j++) {
        if (res[j].error) throw res[j].error;
        paginas.push(res[j].data);
        if (res[j].data.length < PAGE) { hecho = true; break; }
      }
    }
    return filas.concat.apply(filas, paginas);
  }

  /* ───────── API ───────── */
  var API = {};

  API.login = async function (usuario, password) {
    try {
      var r = await sb.auth.signInWithPassword({ email: usuarioAEmail(usuario), password: password });
      if (r.error) return { ok: false, error: 'Usuario o contraseña incorrectos' };
      _perfil = null;
      var p = await cargarPerfil(r.data.user.id);
      await cargarSedes();
      return {
        ok: true, token: r.data.session.access_token, usuario: p.usuario, rol: p.rol,
        sheetId: p.rol === 'store' ? String(p.sede_id) : '*'
      };
    } catch (e) { return { ok: false, error: mensaje(e) }; }
  };

  API.cerrarSesion = async function () {
    // scope local: cierra solo ESTE equipo; el valor por defecto (global) cerraba la cuenta en todos los equipos
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* ignorar */ }
    _perfil = null;
    return { ok: true };
  };

  API.pingSession = async function () {
    try {
      // Al abrir la app el perfil y las sedes se piden a la vez que se valida el usuario
      // (antes eran tres viajes seguidos al servidor antes de poder pedir el primer dato).
      var local = await sb.auth.getSession();
      var uid = local.data && local.data.session && local.data.session.user.id;
      var previo = uid ? Promise.allSettled([_perfil ? null : cargarPerfil(uid), cargarSedes()]) : null;
      var r = await sb.auth.getUser();
      // Sin red (o servidor caído) no es sesión vencida: se propaga para que la app no cierre la sesión
      if (r.error && (r.error.name === 'AuthRetryableFetchError' || !r.error.status || r.error.status >= 500)) throw r.error;
      if (r.error || !r.data.user) return { ok: false, expired: true };
      if (previo) await previo; // los fallos se ignoran aquí: contexto() los vuelve a intentar y los informa
      var p = await contexto();
      if (!p) return { ok: false, expired: true };
      return { ok: true, usuario: p.usuario, rol: p.rol };
    } catch (e) {
      if (esExpirada(e)) return { ok: false, expired: true };
      throw e; // fallo de red: el frontend lo ignora
    }
  };

  /* ── STOCK ── */
  var _stockRows = {}; // _row -> { sede_id, sku }
  API.getStock = guard(async function (p) {
    var filas = await todas(function () {
      return filtroSede(sb.from('v_stock').select('*'), p).order('sede_id').order('sku');
    });
    _stockRows = {};
    var data = filas.map(function (r, i) {
      var row = i + 2;
      _stockRows[row] = { sede_id: r.sede_id, sku: r.sku };
      var o = {
        _row: row, sku: str(r.sku), desc: str(r.descripcion), marca: str(r.marca), categoria: str(r.categoria),
        entradas: num(r.entradas), salidas: num(r.salidas), mt: num(r.mt),
        stock: num(r.stock_actual), stockPack: num(r.stock_pack), packs: num(r.packs), costo: num(r.costo), precio: num(r.precio),
        fVenc: '', diasVenc: ''
      };
      o.sede = sedeNombre(r.sede_id);
      if (p.rol !== 'store') o.sheetId = String(r.sede_id);
      return o;
    });
    return { ok: true, data: data, usuario: p.usuario, rol: p.rol };
  });

  // Movimientos por día de un producto (últimos N días) para dibujar su evolución en la hoja de detalle
  API.getStockHistorial = guard(async function (p, row, dias) {
    var ref = _stockRows[row];
    if (!ref) return { ok: false, error: 'Producto no encontrado' };
    var n = Math.min(Math.max(Number(dias) || 30, 1), 90), d0 = new Date();
    d0.setDate(d0.getDate() - n);
    var desde = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
    async function dia(tabla, col) {
      var filas = await todas(function () {
        return sb.from(tabla).select('fecha,' + col).eq('sede_id', ref.sede_id).eq('sku', ref.sku).gte('fecha', desde).order('id');
      });
      var o = {};
      filas.forEach(function (f) { o[f.fecha] = (o[f.fecha] || 0) + num(f[col]); });
      return o;
    }
    var r = await Promise.all([dia('entradas', 'unidades'), dia('salidas', 'unidad'), dia('mt', 'cantidad')]);
    return { ok: true, data: { e: r[0], s: r[1], m: r[2] } };
  });

  // Kardex de un producto: saldo inicial del sistema, conteos, entradas, salidas (por día) y M-T entre dos fechas.
  // El saldo sigue la misma regla que v_stock: entradas - salidas - M-T.
  API.getKardex = guard(async function (p, row, desde, hasta) {
    var ref = _stockRows[row];
    if (!ref) return { ok: false, error: 'Producto no encontrado' };
    var d0 = parseFecha(desde), d1 = parseFecha(hasta);
    if (!d0 || !d1) return { ok: false, error: 'Elige las dos fechas' };
    if (d0 > d1) { var t = d0; d0 = d1; d1 = t; }
    function q(tabla, cols) { return sb.from(tabla).select(cols).eq('sede_id', ref.sede_id).eq('sku', ref.sku); }
    var r = await Promise.all([
      todas(function () { return q('entradas', 'unidades').lt('fecha', d0).order('id'); }),
      todas(function () { return q('salidas', 'unidad').lt('fecha', d0).order('id'); }),
      todas(function () { return q('mt', 'cantidad').lt('fecha', d0).order('id'); }),
      todas(function () { return q('entradas', 'id,fecha,unidades,factura,proveedor,oc,responsable').gte('fecha', d0).lte('fecha', d1).order('fecha').order('id'); }),
      todas(function () { return q('salidas', 'id,fecha,unidad,nro_pedido').gte('fecha', d0).lte('fecha', d1).order('fecha').order('id'); }),
      todas(function () { return q('mt', 'id,fecha,cantidad,tipo,motivo,observaciones').gte('fecha', d0).lte('fecha', d1).order('fecha').order('id'); }),
      todas(function () { return q('conteos', 'id,fecha,total').lte('fecha', d1).order('fecha').order('id'); })
    ]);
    function suma(a, c) { return a.reduce(function (s, f) { return s + num(f[c]); }, 0); }
    var inicial = suma(r[0], 'unidades') - suma(r[1], 'unidad') - suma(r[2], 'cantidad');
    // Conteos: todas las filas de un mismo día se suman (cada una es una ubicación o una vuelta de conteo)
    var cont = {};
    r[6].forEach(function (f) { cont[f.fecha] = (cont[f.fecha] || 0) + num(f.total); });
    var diasCont = Object.keys(cont).sort();
    var ult = diasCont.length ? { fecha: diasCont[diasCont.length - 1], total: cont[diasCont[diasCont.length - 1]] } : null;
    // Salidas: un renglón por día (con la cantidad de pedidos)
    var sal = {};
    r[4].forEach(function (f) {
      var o = sal[f.fecha] || (sal[f.fecha] = { u: 0, ped: {} });
      o.u += num(f.unidad); o.ped[f.nro_pedido] = 1;
    });
    var porDia = {};
    function dia(f) { return porDia[f] || (porDia[f] = { e: [], s: null, m: [] }); }
    r[3].forEach(function (f) { dia(f.fecha).e.push(f); });
    r[5].forEach(function (f) { dia(f.fecha).m.push(f); });
    Object.keys(sal).forEach(function (f) { dia(f).s = sal[f]; });
    diasCont.forEach(function (f) { if (f >= d0) dia(f); });
    var fechas = Object.keys(porDia).sort(), saldo = inicial, filas = [], tE = 0, tS = 0, tM = 0;
    fechas.forEach(function (f) {
      var o = porDia[f];
      if (cont[f] !== undefined) {
        filas.push({ fecha: f, tipo: 'Conteo', doc: '', det: 'Conteo físico del día', ent: 0, sal: 0, saldo: saldo, conteo: cont[f], dif: cont[f] - saldo });
      }
      o.e.forEach(function (x) {
        var u = num(x.unidades); saldo += u; tE += u;
        filas.push({ fecha: f, tipo: 'Entrada', doc: str(x.factura), det: [str(x.proveedor), x.oc ? 'OC ' + str(x.oc) : ''].filter(Boolean).join(' · '), ent: u, sal: 0, saldo: saldo });
      });
      o.m.forEach(function (x) {
        var c = num(x.cantidad); saldo -= c;
        if (c > 0) tM += c; else tE += -c;
        filas.push({ fecha: f, tipo: 'M-T', doc: str(x.tipo), det: [str(x.motivo), str(x.observaciones)].filter(Boolean).join(' · '), ent: c < 0 ? -c : 0, sal: c > 0 ? c : 0, saldo: saldo });
      });
      if (o.s) {
        saldo -= o.s.u; tS += o.s.u;
        var n = Object.keys(o.s.ped).length;
        filas.push({ fecha: f, tipo: 'Salidas', doc: '', det: n + (n === 1 ? ' pedido' : ' pedidos'), ent: 0, sal: o.s.u, saldo: saldo });
      }
    });
    return { ok: true, data: {
      sku: ref.sku, desc: str(ref.descripcion || ref.desc), sede: sedeNombre(ref.sede_id), desde: d0, hasta: d1,
      inicial: inicial, final: saldo, ultimoConteo: ult, filas: filas, totEntradas: tE, totSalidas: tS, totMT: tM
    } };
  });

  // Salidas por día y producto de los últimos N días completos (sin contar hoy): base de la vista de Reposición en Stock.
  API.getRotacion = guard(async function (p, dias) {
    var n = Math.min(Math.max(Number(dias) || 30, 1), 90);
    var hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
    var desde = restarDias(hoy, n);
    var res = await Promise.all([
      todas(function () {
        return filtroSede(sb.from('salidas').select('sede_id,sku,fecha,unidad'), p).gte('fecha', desde).lt('fecha', hoy).order('id');
      }),
      todas(function () { return sb.from('maestro_sku').select('sku,cod_sap').order('sku'); }).catch(function () { return []; })
    ]);
    var filas = res[0], sap = {};
    res[1].forEach(function (r) { var c = str(r.cod_sap); if (/^[0-9]+$/.test(c)) sap[r.sku] = c; });
    var acc = {};
    filas.forEach(function (f) {
      var k = f.sede_id + '|' + f.sku, d = acc[k] || (acc[k] = {});
      d[f.fecha] = (d[f.fecha] || 0) + num(f.unidad);
    });
    return { ok: true, data: { hoy: hoy, dias: n, sedeUnica: p.rol === 'store' ? p.sede_id : null, mapa: acc, sap: sap } };
  });

  // Stock en packs de todas las sedes (para la descarga del Dashboard); una tienda solo ve su sede en el resto de la app.
  API.getStockPackTodasSedes = guard(async function () {
    var filas = await todas(function () { return sb.rpc('stock_pack_todas_sedes'); });
    return {
      ok: true,
      data: filas.map(function (r) {
        return { sede: sedeNombre(r.sede_id), sku: str(r.sku), desc: str(r.descripcion), marca: str(r.marca),
          categoria: str(r.categoria), stockPack: num(r.stock_pack), sap: str(r.sap) };
      })
    };
  });

  // Valida los datos de presentación de un SKU: pack (unidades por pack, obligatorio) y, solo para administrador, SAP y precio del Maestro.
  function datosSKU(p, fila) {
    var pack = entero(fila.pack);
    if (pack === null || pack < 1) return { error: 'Indica cómo viene el producto: unidades por pack (1 o más).' };
    var o = { pack: pack, sap: null, precio: null };
    if (p.rol === 'admin' || p.rol === 'store') {  // el Maestro es global: lo escriben el administrador y las tiendas (lo exige también la base)
      var sap = str(fila.sap), precio = str(fila.precio);
      if (sap) {
        if (!/^[0-9]{4,10}$/.test(sap)) return { error: 'El código SAP debe tener solo números (4 a 10 dígitos).' };
        o.sap = sap;
      }
      if (precio) {
        var n = Number(precio.replace(',', '.'));
        if (!isFinite(n) || n < 0) return { error: 'El precio por unidad no es válido.' };
        o.precio = Math.round(n * 100) / 100;
      }
    }
    return o;
  }
  // Crea o completa la fila del Maestro: nunca pisa la descripción ni un dato que no se haya enviado.
  async function escribirMaestro(sku, desc, d) {
    if (d.sap === null && d.precio === null) return;
    var ex = await sb.from('maestro_sku').select('sku').eq('sku', sku).maybeSingle();
    if (ex.error) throw ex.error;
    var cambios = {};
    if (d.sap !== null) cambios.cod_sap = d.sap;
    if (d.precio !== null) cambios.precio = d.precio;
    var w = ex.data
      ? await sb.from('maestro_sku').update(cambios).eq('sku', sku)
      : await sb.from('maestro_sku').insert(Object.assign({ sku: sku, descripcion: desc }, cambios));
    if (w.error) throw w.error;
  }

  API.registrarSKU = guard(async function (p, fila) {
    var sku = str(fila.sku);
    if (!sku) return { ok: false, error: 'SKU obligatorio' };
    var d = datosSKU(p, fila);
    if (d.error) return { ok: false, error: d.error };
    var sede = exigirSede(p, fila);
    var r = await sb.from('sede_productos').insert({
      sede_id: sede, sku: sku, descripcion: str(fila.desc), marca: nulo(fila.marca), categoria: nulo(fila.categoria), packs: d.pack
    });
    if (r.error) {
      if (r.error.code === '23505') return { ok: false, error: 'El SKU "' + sku + '" ya existe en STOCK.' };
      throw r.error;
    }
    try { await escribirMaestro(sku, str(fila.desc), d); }
    catch (e) { return { ok: true, aviso: 'El producto se creó, pero no se pudo guardar el SAP o el precio en el Maestro: ' + (e && e.message ? e.message : e) }; }
    return { ok: true };
  });

  API.editarSKU = guard(async function (p, rowNum, fila) {
    var ref = _stockRows[rowNum];
    if (!ref) return { ok: false, error: 'Recarga el stock e intenta de nuevo.' };
    var d = datosSKU(p, fila);
    if (d.error) return { ok: false, error: d.error };
    var r = await sb.from('sede_productos').update({
      sku: str(fila.sku), descripcion: str(fila.desc), marca: nulo(fila.marca), categoria: nulo(fila.categoria), packs: d.pack
    }).eq('sede_id', ref.sede_id).eq('sku', ref.sku);
    if (r.error) {
      if (r.error.code === '23505') return { ok: false, error: 'El SKU "' + str(fila.sku) + '" ya existe.' };
      throw r.error;
    }
    try { await escribirMaestro(str(fila.sku), str(fila.desc), d); }
    catch (e) { return { ok: true, aviso: 'Los cambios se guardaron, pero no se pudo actualizar el SAP o el precio en el Maestro: ' + (e && e.message ? e.message : e) }; }
    return { ok: true };
  });

  // Quita un producto del stock de su tienda. Sus entradas, salidas y M-T ya registrados no se borran (quedan en el historial).
  API.eliminarSKU = guard(async function (p, rowNum) {
    var ref = _stockRows[rowNum];
    if (!ref) return { ok: false, error: 'Recarga el stock e intenta de nuevo.' };
    var r = await sb.from('sede_productos').delete().eq('sede_id', ref.sede_id).eq('sku', ref.sku).select('sku');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) return { ok: false, error: 'No tienes permiso para eliminar este producto.' };
    return { ok: true };
  });

  // Quita varios productos del stock de su tienda de una vez (devuelve cuáles se borraron; los movimientos se conservan)
  API.eliminarSKUs = guard(async function (p, rowNums) {
    var refs = (rowNums || []).map(function (n) { return { n: n, ref: _stockRows[n] }; }).filter(function (x) { return x.ref; });
    if (!refs.length) return { ok: false, error: 'Recarga el stock e intenta de nuevo.' };
    var borrados = [], fallidos = 0;
    for (var i = 0; i < refs.length; i += 8) {
      await Promise.all(refs.slice(i, i + 8).map(async function (x) {
        var r = await sb.from('sede_productos').delete().eq('sede_id', x.ref.sede_id).eq('sku', x.ref.sku).select('sku');
        if (!r.error && r.data && r.data.length) borrados.push(x.n); else fallidos++;
      }));
    }
    return { ok: true, borrados: borrados, fallidos: fallidos };
  });

  // Datos del Maestro de un código (SAP y precio por unidad): sirve para completar el formulario de SKU. Lo puede leer cualquier usuario.
  API.getMaestroSKU = guard(async function (p, sku) {
    var s0 = str(sku);
    if (!s0) return { ok: true, existe: false };
    var r = await sb.from('maestro_sku').select('sku,descripcion,cod_sap,precio').eq('sku', s0).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return { ok: true, existe: false };
    var sap = str(r.data.cod_sap);
    return { ok: true, existe: true, desc: str(r.data.descripcion), sap: /^[0-9]+$/.test(sap) ? sap : '', precio: r.data.precio === null ? '' : String(r.data.precio) };
  });

  /* ── MAESTRO DE PRECIOS Y SAP (solo administrador): catálogo global maestro_sku ── */
  // Todo el Maestro + stock por tienda (para valorizar) + productos de las tiendas que aún no están en el Maestro.
  API.getMaestroPrecios = guard(async function (p) {
    // El Maestro se puede ver con cualquier usuario. Una tienda ve el stock (y por eso el valor) de su propia sede.
    var sedes = (await cargarSedes()).slice().sort(function (a, b) { return a.id - b.id; });
    if (p.rol === 'store') sedes = sedes.filter(function (s) { return s.id === p.sede_id; });
    var res = await Promise.all([
      todas(function () { return sb.from('maestro_sku').select('sku,descripcion,cod_sap,precio').order('sku'); }),
      todas(function () { return sb.from('v_stock').select('sede_id,sku,descripcion,stock_actual').order('sku'); })
    ]);
    var stk = {};
    res[1].forEach(function (r) {
      var k = str(r.sku), o = stk[k] || (stk[k] = { desc: str(r.descripcion), por: {} });
      o.por[r.sede_id] = (o.por[r.sede_id] || 0) + num(r.stock_actual);
    });
    function fila(sku, desc, sap, precio, nuevo) {
      var o = stk[sku];
      return { sku: sku, desc: desc, sap: sap, precio: precio,
        stock: sedes.map(function (s) { return o ? (o.por[s.id] || 0) : 0; }),
        enTiendas: sedes.map(function (s) { return !!(o && (s.id in o.por)); }), nuevo: !!nuevo };
    }
    var enMaestro = {};
    var data = res[0].map(function (r) {
      var k = str(r.sku); enMaestro[k] = true;
      return fila(k, str(r.descripcion), str(r.cod_sap), r.precio === null ? null : num(r.precio), false);
    });
    var sin = Object.keys(stk).filter(function (k) { return !enMaestro[k]; }).map(function (k) { return fila(k, stk[k].desc, '', null, true); });
    return { ok: true, data: data, sinMaestro: sin, sedes: sedes.map(function (s) { return { id: s.id, nombre: s.nombre }; }) };
  });

  // filas: [{ sku, desc?, sap?, precio? }]  (clave ausente = no se toca; null = se borra). recalcular = recalcular el costo de las mermas ya registradas.
  API.guardarMaestroPrecios = guard(async function (p, filas, recalcular) {
    if (p.rol !== 'admin' && p.rol !== 'store') return { ok: false, error: 'Tu usuario es de solo lectura: no puede actualizar el Maestro.' };
    if (p.rol !== 'admin') recalcular = false;      // recalcular el costo de las mermas de todas las sedes es solo del administrador
    var lista = (filas || []).map(function (f) {
      var o = { sku: str(f.sku) };
      if ('desc' in f) o.desc = str(f.desc);
      if ('sap' in f) o.sap = (f.sap === null || str(f.sap) === '') ? null : str(f.sap);
      if ('precio' in f) o.precio = (f.precio === null || f.precio === '' || f.precio === undefined) ? null : Number(f.precio);
      return o;
    });
    if (!lista.length) return { ok: true, insertados: 0, actualizados: 0, mermas: 0 };
    var r = await sb.rpc('maestro_aplicar', { p_filas: lista, p_recalcular: !!recalcular });
    if (r.error) return { ok: false, error: r.error.message };
    return { ok: true, insertados: r.data.insertados, actualizados: r.data.actualizados, mermas: r.data.mermas };
  });

  // Cuántas mermas (M-T) hay registradas con ese SKU en todas las tiendas: para avisar antes de recalcular su costo.
  API.contarMermasSKU = guard(async function (p, sku) {
    if (p.rol !== 'admin') return { ok: false, error: 'Solo el administrador.' };
    var r = await sb.from('mt').select('id', { count: 'exact', head: true }).eq('sku', str(sku));
    if (r.error) throw r.error;
    return { ok: true, n: r.count || 0 };
  });

  API.buscarSKU = guard(async function (p, query) {
    var q = String(query || '').replace(/[,()*%\\]/g, ' ').trim();
    if (!q) return { ok: true, results: [] };
    var r = await filtroSede(sb.from('sede_productos').select('sku,descripcion,marca'), p)
      .or('sku.ilike.%' + q + '%,descripcion.ilike.%' + q + '%').order('sku').limit(30);
    if (r.error) throw r.error;
    var vistos = {};
    var results = [];
    r.data.forEach(function (x) {
      if (vistos[x.sku] || results.length >= 10) return;
      vistos[x.sku] = true;
      results.push({ sku: str(x.sku), desc: str(x.descripcion), marca: str(x.marca) });
    });
    return { ok: true, results: results };
  });

  // Qué SKUs de una lista existen en el Stock de la sede (devuelve {sku: descripción}); lo usa la lectura de la OC en PDF.
  API.skusEnStock = guard(async function (p, skus) {
    var sede = exigirSede(p, null);
    var lista = (skus || []).map(str).filter(Boolean);
    if (!lista.length) return { ok: true, data: {} };
    var r = await sb.from('sede_productos').select('sku,descripcion').eq('sede_id', sede).in('sku', lista);
    if (r.error) throw r.error;
    var m = {};
    r.data.forEach(function (x) { m[str(x.sku)] = str(x.descripcion); });
    return { ok: true, data: m };
  });

  API.getMaestroCompleto = guard(async function () {
    var filas = await todas(function () { return sb.from('maestro_sku').select('*').order('sku'); });
    return {
      ok: true,
      data: filas.map(function (r) {
        return { lovis: str(r.sku), desc: str(r.descripcion), sap: str(r.cod_sap), precio: num(r.precio) };
      })
    };
  });

  /* ── SALIDAS ── */
  function mapSalida(r) {
    return {
      _row: r.id, fecha: fmtFecha(r.fecha), hora: fmtHora(r.hora), sku: str(r.sku), nroPedido: str(r.nro_pedido),
      desc: str(r.descripcion), pack: num(r.pack), unidad: num(r.unidad), marca: str(r.marca),
      motorizado: str(r.motorizado), envases: str(r.envases), estado: str(r.estado),
      revision: str(r.revision), tamano: r.tamano == null ? '' : String(r.tamano)
    };
  }

  // Rango que pide la pantalla ({desde,hasta} en ISO); sin rango = solo hoy.
  function rangoPantalla(rango) {
    var hoy = hoyISO();
    var desde = parseFecha(rango && rango.desde) || hoy;
    var hasta = parseFecha(rango && rango.hasta) || (rango && rango.desde ? hoy : desde);
    return { desde: desde, hasta: hasta };
  }

  // Solo trae el rango pedido (por defecto, hoy): el historial completo se pide cuando el usuario elige fechas.
  API.getSalidas = guard(async function (p, force, rango) {
    var hoy = hoyISO();
    var rg = rangoPantalla(rango);
    var filas = await todas(function () {
      return filtroSede(sb.from('v_salidas').select('*'), p).gte('fecha', rg.desde).lte('fecha', rg.hasta).order('id');
    });
    return { ok: true, data: filas.map(mapSalida), hoyStr: fmtFecha(hoy), rango: rg };
  });

  // Cuántas líneas de hoy están "por confirmar" (mismo criterio que _salEstadoLinea: con estado, que no sea cancelado y sin revisión "entregado").
  // Devuelve solo el número: así el contador del menú no descarga todas las filas del día.
  API.contarSalidasPorConfirmar = guard(async function (p) {
    var hoy = hoyISO();
    var r = await filtroSede(sb.from('v_salidas').select('id', { count: 'exact', head: true }), p)
      .eq('fecha', hoy).not('estado', 'is', null).neq('estado', '').not('estado', 'ilike', 'cancelado')
      .or('revision.is.null,revision.not.ilike.entregado');
    if (r.error) throw r.error;
    return { ok: true, n: r.count || 0 };
  });

  API.registrarSalida = guard(async function (p, fila) {
    var pack = entero(fila.pack), unidad = entero(fila.unidad), sku = str(fila.sku);
    if (!sku) return { ok: false, error: 'SKU es obligatorio' };
    if (pack === null || pack < 0) return { ok: false, error: 'Pack inválido' };
    if (unidad === null || unidad < 0) return { ok: false, error: 'Unidades inválidas' };
    var sede = exigirSede(p, fila);
    var hora = horaAhora();
    var r = await sb.from('salidas').insert({
      sede_id: sede, fecha: hoyISO(), hora: hora, sku: sku, nro_pedido: nulo(fila.nroPedido),
      descripcion: str(fila.desc), pack: pack, unidad: unidad, motorizado: nulo(fila.motorizado), origen: 'manual'
    }).select('id').single();
    if (r.error) throw r.error;
    return {
      ok: true,
      inserted: {
        _row: r.data.id, fecha: fmtFecha(hoyISO()), hora: hora, sku: sku, nroPedido: str(fila.nroPedido),
        desc: str(fila.desc), pack: pack, unidad: unidad, marca: str(fila.marca),
        motorizado: str(fila.motorizado), envases: fila.envases !== undefined ? fila.envases : ''
      }
    };
  });

  // Buscador para armar un pedido a mano: primero el maestro (trae SKU y unidades por pack), luego Stock.
  API.buscarProductoPedido = guard(async function (p, query) {
    var q = String(query || '').replace(/[,()*%\\]/g, ' ').trim();
    if (!q) return { ok: true, results: [] };
    var sede = exigirSede(p, null);
    var filtro = 'descripcion.ilike.%' + q + '%,sku.ilike.%' + q + '%';
    var res = await Promise.all([
      sb.from('mbees').select('descripcion,sku,factor').eq('sede_id', sede).or(filtro).order('descripcion').limit(15),
      sb.from('sede_productos').select('sku,descripcion').eq('sede_id', sede).or(filtro).order('sku').limit(15)
    ]);
    if (res[0].error) throw res[0].error;
    if (res[1].error) throw res[1].error;
    var results = [];
    res[0].data.forEach(function (r) {
      if (/^SIN SKU/i.test(str(r.sku))) return;
      results.push({ sku: str(r.sku), desc: str(r.descripcion), factor: num(r.factor) || 1, fuente: 'maestro' });
    });
    res[1].data.forEach(function (r) {
      results.push({ sku: str(r.sku), desc: str(r.descripcion), factor: 1, fuente: 'stock' });
    });
    return { ok: true, results: results };
  });

  // Registra un pedido completo a mano (varias líneas). La base rechaza pedidos repetidos o cancelados.
  API.registrarPedidoManual = guard(async function (p, d) {
    var sede = exigirSede(p, null);
    var fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) ? d.fecha : null;
    var r = await sb.rpc('registrar_pedido_manual', {
      p_sede: sede, p_nro_pedido: str(d.nroPedido), p_fecha: fecha, p_motorizado: str(d.motorizado),
      p_lineas: (d.lineas || []).map(function (l) {
        return { sku: str(l.sku), descripcion: str(l.desc), pack: l.pack, unidad: l.unidad };
      })
    });
    if (r.error) throw r.error;
    return r.data;
  });

  API.editarSalida = guard(async function (p, rowNum, fila) {
    var r = await sb.from('salidas').update({
      sku: str(fila.sku), nro_pedido: nulo(fila.nroPedido), descripcion: str(fila.desc),
      pack: entero(fila.pack), unidad: entero(fila.unidad), motorizado: nulo(fila.motorizado)
    }).eq('id', rowNum).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se pudo editar (fila no encontrada o sin permiso)' };
    return { ok: true };
  });

  API.marcarEntregado = guard(async function (p, rowNum) {
    if (!rowNum) return { ok: false, error: 'Fila inválida' };
    var act = await sb.from('salidas').select('revision').eq('id', rowNum).maybeSingle();
    if (act.error) throw act.error;
    if (act.data && act.data.revision === 'Entregado') return { ok: true, yaConfirmado: true };
    var r = await sb.from('salidas').update({ revision: 'Entregado' }).eq('id', rowNum);
    if (r.error) throw r.error;
    return { ok: true };
  });

  API.cancelarSalida = guard(async function (p, rowNum, modo, expectedNroPedido, motivo) {
    var nro = str(expectedNroPedido), sede = p.sede_id;
    if (!nro && rowNum) {
      var s = await sb.from('salidas').select('nro_pedido,sede_id').eq('id', rowNum).maybeSingle();
      if (s.error) throw s.error;
      if (s.data) { nro = str(s.data.nro_pedido); sede = s.data.sede_id; }
    } else if (p.rol !== 'store') {
      var s2 = await sb.from('salidas').select('sede_id').eq('nro_pedido', nro).limit(1).maybeSingle();
      if (s2.error) throw s2.error;
      if (s2.data) sede = s2.data.sede_id;
    }
    if (!nro) return { ok: false, error: 'No se encontró el pedido a cancelar.', stale: true };
    var r = await sb.rpc('cancelar_pedido', { p_sede: sede, p_nro_pedido: nro, p_motivo: str(motivo) });
    if (r.error) throw r.error;
    return r.data;
  });

  // Elimina una fila de Salidas SOLO si es un duplicado (otro registro del mismo pedido con igual SKU, pack y unidades).
  // La base garantiza que siempre quede al menos una; no pasa a Cancelados.
  API.eliminarSalidaDuplicada = guard(async function (p, rowNum) {
    var r = await sb.rpc('eliminar_salida_duplicada', { p_id: Number(rowNum) });
    if (r.error) throw r.error;
    return r.data;
  });

  // Edición manual de una fila: SKU (p. ej. SKU espejo) y/o cantidades. Queda marcada para que la revalidación no la pise.
  API.editarSKUFila = guard(async function (p, rowNum, nuevoSKU, nuevaDesc, pack, unidad) {
    var cambios = { ajuste_manual: true };
    if (str(nuevoSKU)) cambios.sku = str(nuevoSKU);
    if (pack !== undefined && pack !== null && pack !== '') {
      var pk = entero(pack);
      if (pk === null || pk < 0) return { ok: false, error: 'El pack debe ser un número entero (0 o más)' };
      cambios.pack = pk;
    }
    if (unidad !== undefined && unidad !== null && unidad !== '') {
      var un = entero(unidad);
      if (un === null || un < 0) return { ok: false, error: 'Las unidades deben ser un número entero (0 o más)' };
      cambios.unidad = un;
    }
    var r = await sb.from('salidas').update(cambios).eq('id', rowNum).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se encontró la fila. Actualiza la pantalla.' };
    return { ok: true };
  });

  /* ── CANCELADOS ── */
  // Solo trae el rango pedido (por defecto, hoy)
  API.getCancelados = guard(async function (p, force, rango) {
    var rg = rangoPantalla(rango);
    var filas = await todas(function () {
      return filtroSede(sb.from('cancelados').select('*'), p).gte('fecha', rg.desde).lte('fecha', rg.hasta).order('id');
    });
    var data = filas.map(function (x) {
      return {
        _row: x.id, fecha: fmtFecha(x.fecha), hora: fmtHora(x.hora), sku: str(x.sku), nroPedido: str(x.nro_pedido),
        desc: str(x.descripcion), pack: num(x.pack), unidad: num(x.unidad), marca: str(x.marca),
        motorizado: str(x.motorizado), envases: str(x.envases), estado: str(x.estado),
        revision: str(x.revision), motivo: str(x.motivo)
      };
    });
    return { ok: true, data: data, rango: rg };
  });

  // Anula una cancelación hecha por error: el pedido completo vuelve de Cancelados a Salidas.
  API.anularCancelado = guard(async function (p, nroPedido) {
    var sede = exigirSede(p, null);
    var r = await sb.rpc('anular_cancelado', { p_sede: sede, p_nro_pedido: str(nroPedido) });
    if (r.error) throw r.error;
    return r.data;
  });

  /* ── ENTRADAS ── */
  function fVencTxt(v) {
    if (!v) return '';
    return /^\d{4}-\d{2}-\d{2}/.test(v) ? fmtFecha(v) : String(v);
  }
  // Solo trae el rango pedido (por defecto, hoy)
  API.getEntradas = guard(async function (p, force, rango) {
    var r = rangoPantalla(rango);
    var filas = await todas(function () {
      return filtroSede(sb.from('entradas').select('*'), p).gte('fecha', r.desde).lte('fecha', r.hasta).order('id');
    });
    return {
      ok: true,
      rango: r,
      data: filas.map(function (r) {
        return {
          _row: r.id, factura: str(r.factura), fecha: fmtFecha(r.fecha), sku: str(r.sku), desc: str(r.descripcion),
          unidades: num(r.unidades), fVenc: fVencTxt(r.f_vencimiento), proveedor: str(r.proveedor), oc: str(r.oc),
          dynamics: str(r.dynamics), responsable: str(r.responsable)
        };
      })
    };
  });

  API.registrarEntradasMultiple = guard(async function (p, filas, comun) {
    var sede = exigirSede(p, comun);
    var hoy = hoyISO(), fecha = str(comun.fecha) || hoy;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: 'Fecha de ingreso inválida' };
    if (fecha > hoy) return { ok: false, error: 'La fecha de ingreso no puede ser futura' };
    var rows = [];
    for (var i = 0; i < filas.length; i++) {
      var f = filas[i], sku = str(f.sku), und = entero(f.unidades);
      if (!sku) return { ok: false, error: 'SKU vacío en fila ' + (i + 1) };
      if (und === null || und < 0) return { ok: false, error: 'Unidades inválidas en fila ' + (i + 1) };
      rows.push({
        sede_id: sede, factura: nulo(comun.factura), fecha: fecha, sku: sku, descripcion: str(f.desc),
        unidades: und, f_vencimiento: nulo(comun.fVenc), proveedor: nulo(comun.proveedor), oc: nulo(comun.oc),
        dynamics: nulo(comun.dynamics), responsable: nulo(comun.responsable)
      });
    }
    var r = await sb.from('entradas').insert(rows);
    if (r.error) throw r.error;
    return { ok: true, registrados: rows.length };
  });

  API.editarDynamicsEntrada = guard(async function (p, rowNum, dynamics) {
    var ref = await sb.from('entradas').select('sede_id,oc').eq('id', rowNum).maybeSingle();
    if (ref.error) throw ref.error;
    if (!ref.data) return { ok: false, error: 'Fila no encontrada' };
    var oc = str(ref.data.oc);
    var q = sb.from('entradas').update({ dynamics: nulo(dynamics) }).eq('sede_id', ref.data.sede_id);
    q = oc ? q.eq('oc', oc) : q.eq('id', rowNum);
    var r = await q.select('id');
    if (r.error) throw r.error;
    return { ok: true, actualizados: r.data.length, oc: oc };
  });

  API.editarEntradaLinea = guard(async function (p, rowNum, d) {
    var sku = str(d.sku), und = entero(d.unidades);
    if (!sku) return { ok: false, error: 'SKU vacío' };
    if (und === null || und < 0) return { ok: false, error: 'Unidades inválidas' };
    var fecha = str(d.fecha);
    if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: 'Fecha de ingreso inválida' };
    if (fecha > hoyISO()) return { ok: false, error: 'La fecha de ingreso no puede ser futura' };
    var cambios = { sku: sku, descripcion: str(d.desc), unidades: und };
    if (fecha) cambios.fecha = fecha;
    var r = await sb.from('entradas').update(cambios).eq('id', Number(rowNum)).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se pudo editar (fila no encontrada o sin permiso)' };
    // Fecha de toda la factura: el resto de sus productos solo cambia de fecha
    var otros = (d.ids || []).map(Number).filter(function (x) { return x && x !== Number(rowNum); });
    if (fecha && otros.length) {
      var r2 = await sb.from('entradas').update({ fecha: fecha }).in('id', otros).select('id');
      if (r2.error) throw r2.error;
    }
    return { ok: true };
  });
  API.eliminarEntradas = guard(async function (p, ids) {
    var lista = (ids || []).map(Number).filter(Boolean);
    if (!lista.length) return { ok: false, error: 'Nada que eliminar' };
    var r = await sb.from('entradas').delete().in('id', lista).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se eliminó nada (sin permiso o ya no existe)' };
    return { ok: true, eliminados: r.data.length };
  });

  /* ── M-T ── */
  // Solo trae el rango pedido (por defecto, hoy)
  API.getMT = guard(async function (p, force, rango) {
    var rg = rangoPantalla(rango);
    var filas = await todas(function () {
      return filtroSede(sb.from('v_mt').select('*'), p).gte('fecha', rg.desde).lte('fecha', rg.hasta).order('id');
    });
    return {
      ok: true,
      rango: rg,
      data: filas.map(function (r) {
        return {
          _row: r.id, fecha: fmtFecha(r.fecha), sku: str(r.sku), desc: str(r.descripcion), cant: num(r.cantidad),
          tipo: str(r.tipo), motivo: str(r.motivo), obs: str(r.observaciones), estado: str(r.estado),
          nroFactura: str(r.nro_factura), fechaRetiro: fmtFecha(r.fecha_retiro), costo: num(r.costo)
        };
      })
    };
  });

  function validarMT(fila) {
    var cant = entero(fila.cant), sku = str(fila.sku), tipo = str(fila.tipo);
    if (!sku) return 'SKU es obligatorio';
    if (!tipo) return 'Tipo es obligatorio';
    if (cant === null) return 'Cantidad inválida';   // los ajustes de inventario guardan cantidades negativas
    return null;
  }
  // Buscador de Registrar M-T: SKU/descripcion con el stock actual de cada producto
  API.buscarSKUStock = guard(async function (p, query) {
    var q = String(query || '').replace(/[,()*%\\]/g, ' ').trim();
    if (!q) return { ok: true, results: [] };
    var r = await filtroSede(sb.from('sede_productos').select('sku,descripcion,marca'), p)
      .or('sku.ilike.%' + q + '%,descripcion.ilike.%' + q + '%').order('sku').limit(10);
    if (r.error) throw r.error;
    var skus = r.data.map(function (x) { return x.sku; }), stock = {};
    if (skus.length) {
      var s = await filtroSede(sb.from('v_stock').select('sku,stock_actual'), p).in('sku', skus);
      if (s.error) throw s.error;
      s.data.forEach(function (x) { if (!(x.sku in stock)) stock[x.sku] = num(x.stock_actual); });
    }
    var vistos = {};
    return {
      ok: true,
      results: r.data.filter(function (x) { if (vistos[x.sku]) return false; vistos[x.sku] = true; return true; })
        .map(function (x) { return { sku: str(x.sku), desc: str(x.descripcion), marca: str(x.marca), stock: stock[x.sku] || 0 }; })
    };
  });
  // Nombres de las otras sedes (destino de un traslado)
  API.getSedesDestino = guard(async function (p) {
    var propia = p.rol === 'store' ? p.sede_id : null;
    return { ok: true, data: (await cargarSedes()).filter(function (s) { return s.id !== propia; }).map(function (s) { return s.nombre; }) };
  });
  // Varios productos con el mismo tipo, motivo y fecha (todo o nada)
  API.registrarMTMultiple = guard(async function (p, comun, lineas) {
    var sede = exigirSede(p, comun);
    var hoy = hoyISO(), fecha = str(comun.fecha) || hoy, tipo = str(comun.tipo);
    if (!tipo) return { ok: false, error: 'Tipo es obligatorio' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: 'Fecha inválida' };
    if (fecha > hoy) return { ok: false, error: 'La fecha no puede ser futura' };
    if (!lineas || !lineas.length) return { ok: false, error: 'Agrega al menos un producto' };
    // los ajustes de inventario pueden ir en negativo (suman stock) o en positivo (restan stock); el resto de tipos solo resta
    var esAjuste = tipo.trim().toUpperCase().indexOf('AJUSTE') === 0 || tipo.trim().toUpperCase().indexOf('INVENTARIO') === 0;
    var rows = [];
    for (var i = 0; i < lineas.length; i++) {
      var f = lineas[i], sku = str(f.sku), cant = entero(f.cant);
      if (!sku) return { ok: false, error: 'SKU vacío en la línea ' + (i + 1) };
      if (cant === null || cant === 0 || (!esAjuste && cant < 0)) return { ok: false, error: 'Cantidad inválida en la línea ' + (i + 1) };
      rows.push({
        sede_id: sede, fecha: fecha, sku: sku, descripcion: str(f.desc), cantidad: cant, tipo: tipo,
        motivo: nulo(comun.motivo), observaciones: nulo(comun.obs), nro_factura: nulo(comun.nroFactura),
        fecha_retiro: parseFecha(comun.fechaRetiro)
      });
    }
    var r = await sb.from('mt').insert(rows);
    if (r.error) throw r.error;
    return { ok: true, registrados: rows.length };
  });
  API.editarMT = guard(async function (p, rowNum, fila) {
    var e = validarMT(fila);
    if (e) return { ok: false, error: e };
    var r = await sb.from('mt').update({
      sku: str(fila.sku), descripcion: str(fila.desc), cantidad: entero(fila.cant), tipo: str(fila.tipo),
      motivo: nulo(fila.motivo), observaciones: nulo(fila.obs), nro_factura: nulo(fila.nroFactura),
      fecha_retiro: parseFecha(fila.fechaRetiro)
    }).eq('id', Number(rowNum));
    if (r.error) throw r.error;
    return { ok: true };
  });
  API.eliminarMT = guard(async function (p, rowNum) {
    // un registro ya retirado (con factura o NC) no se borra: es lo que respalda el retiro
    var f = await sb.from('mt').select('nro_factura').eq('id', Number(rowNum)).maybeSingle();
    if (f.error) throw f.error;
    if (f.data && str(f.data.nro_factura)) return { ok: false, error: 'Este registro ya fue retirado (factura ' + str(f.data.nro_factura) + '). No se puede eliminar.' };
    var r = await sb.from('mt').delete().eq('id', Number(rowNum));
    if (r.error) throw r.error;
    return { ok: true };
  });

  // Pestaña Análisis de M-T: solo mermas, generado vs retirado (con factura), antigüedad, sedes, motivos y productos
  API.getMTAnalisis = guard(async function (p, sedeId) {
    var r = await sb.rpc('get_mt_analisis', { p_sede: p.rol === 'store' ? p.sede_id : (sedeId ? Number(sedeId) : null) });
    if (r.error) throw r.error;
    return { ok: true, data: r.data };
  });

  /* ── CONTEO ── */
  API.getMConteo = guard(async function (p) {
    var filas = await todas(function () { return filtroSede(sb.from('mconteo').select('*'), p).order('id'); });
    return {
      ok: true,
      data: filas.map(function (r) {
        return { id: r.id, ean: str(r.ean), sku: str(r.sku), sap: str(r.sap), producto: str(r.producto), multiplicador: Number(r.multiplicador || 1) };
      })
    };
  });

  // Alta y edición de una fila de MCONTEO (f.id = fila a editar; sin id = nueva). El EAN no puede repetirse en la sede.
  API.guardarMConteo = guard(async function (p, f) {
    var sede = exigirSede(p, null);
    var ean = normEan(f.ean), sku = str(f.sku), mult = Number(f.multiplicador);
    if (!ean) return { ok: false, error: 'El EAN es obligatorio' };
    if (!sku) return { ok: false, error: 'El SKU es obligatorio' };
    if (!(mult > 0)) return { ok: false, error: 'El multiplicador debe ser mayor a 0' };
    var dup = sb.from('mconteo').select('id').eq('sede_id', sede).eq('ean', ean).limit(1);
    if (f.id) dup = dup.neq('id', Number(f.id));
    dup = await dup;
    if (dup.error) throw dup.error;
    if (dup.data.length) return { ok: false, error: 'Ya existe ese EAN en el maestro de conteo.' };
    var fila = { ean: ean, sku: sku, sap: nulo(f.sap), producto: nulo(f.producto), multiplicador: mult };
    var r;
    if (f.id) {
      r = await sb.from('mconteo').update(fila).eq('id', Number(f.id)).eq('sede_id', sede).select('id');
      if (!r.error && !r.data.length) return { ok: false, error: 'No se pudo guardar (sin permiso o la fila ya no existe). Actualiza la pantalla.' };
    } else {
      fila.sede_id = sede;
      r = await sb.from('mconteo').insert(fila).select('id');
      if (!r.error && !r.data.length) return { ok: false, error: 'No se pudo guardar. Revisa tus permisos.' };
    }
    if (r.error) throw r.error;
    return { ok: true };
  });

  API.eliminarMConteo = guard(async function (p, id) {
    var sede = exigirSede(p, null);
    var r = await sb.from('mconteo').delete().eq('id', Number(id)).eq('sede_id', sede).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se pudo eliminar (sin permiso o la fila ya no existe).' };
    return { ok: true };
  });

  /* ── MAESTRO (MBEES): descripción del pedido -> SKU y unidades por pack ── */
  API.getMaestroMBEES = guard(async function (p) {
    var sede = exigirSede(p, null);
    var res = await Promise.all([
      todas(function () { return sb.from('mbees').select('descripcion,sku,factor').eq('sede_id', sede).order('descripcion'); }),
      todas(function () { return sb.from('sede_productos').select('sku,descripcion').eq('sede_id', sede).order('sku'); }),
      todas(function () { return sb.from('salidas').select('descripcion,pack').eq('sede_id', sede).in('sku', ['SIN SKU', '']).order('id'); })
    ]);
    var pend = {};
    res[2].forEach(function (r) {
      var d = str(r.descripcion);
      var x = pend[d] || (pend[d] = { descripcion: d, filas: 0, packs: 0 });
      x.filas++; x.packs += num(r.pack);
    });
    return {
      ok: true,
      data: res[0].map(function (r) { return { descripcion: str(r.descripcion), sku: str(r.sku), factor: num(r.factor) || 1 }; }),
      productos: res[1].map(function (r) { return { sku: str(r.sku), desc: str(r.descripcion) }; }),
      sinSku: Object.keys(pend).map(function (k) { return pend[k]; })
    };
  });

  API.guardarMBEES = guard(async function (p, f) {
    var sede = exigirSede(p, null);
    var desc = str(f.descripcion), sku = str(f.sku), factor = parseInt(f.factor, 10);
    if (!desc) return { ok: false, error: 'La descripción es obligatoria' };
    if (!sku) return { ok: false, error: 'El SKU es obligatorio' };
    if (!(factor >= 1)) return { ok: false, error: 'Las unidades por pack deben ser un número mayor a 0' };
    var orig = str(f.descripcionOriginal);
    var r;
    if (orig) {
      r = await sb.from('mbees').update({ descripcion: desc, sku: sku, factor: factor })
        .eq('sede_id', sede).eq('descripcion', orig).select('descripcion');
      if (!r.error && !r.data.length) return { ok: false, error: 'No se encontró la fila a editar. Actualiza la pantalla.' };
    } else {
      r = await sb.from('mbees').insert({ sede_id: sede, descripcion: desc, sku: sku, factor: factor });
    }
    if (r.error) {
      if (r.error.code === '23505') return { ok: false, error: 'Ya existe esa descripción en el maestro.' };
      throw r.error;
    }
    return { ok: true };
  });

  API.eliminarMBEES = guard(async function (p, descripcion) {
    var sede = exigirSede(p, null);
    var r = await sb.from('mbees').delete().eq('sede_id', sede).eq('descripcion', str(descripcion)).select('descripcion');
    if (r.error) throw r.error;
    return { ok: true, eliminados: r.data.length };
  });

  // opts: { descripcion (null = todo el maestro), incluirConSku, desde (dd/mm/aaaa o ISO), ejecutar }
  API.aplicarMaestro = guard(async function (p, opts) {
    var sede = exigirSede(p, null);
    opts = opts || {};
    var r = await sb.rpc('aplicar_maestro', {
      p_sede: sede,
      p_descripcion: opts.descripcion ? str(opts.descripcion) : null,
      p_incluir_con_sku: !!opts.incluirConSku,
      p_desde: opts.desde ? parseFecha(opts.desde) : null,
      p_ejecutar: !!opts.ejecutar
    });
    if (r.error) throw r.error;
    return r.data;
  });

  function mapMConteo(r) {
    return { ok: true, ean: str(r.ean), sku: str(r.sku), sap: str(r.sap), producto: str(r.producto), multiplicador: Number(r.multiplicador || 1) };
  }
  API.buscarEAN = guard(async function (p, ean) {
    var q = normEan(ean);
    var r = await filtroSede(sb.from('mconteo').select('*'), p).eq('ean', q).limit(1).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return { ok: false, error: 'EAN ' + q + ' no encontrado en MCONTEO' };
    return mapMConteo(r.data);
  });
  API.buscarSKUConteo = guard(async function (p, sku) {
    var r = await filtroSede(sb.from('mconteo').select('*'), p).ilike('sku', lcEsc(str(sku))).limit(1).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return { ok: false, error: 'SKU ' + sku + ' no encontrado en MCONTEO' };
    return mapMConteo(r.data);
  });

  function mapConteo(r) {
    return {
      _row: r.id, fecha: fmtFecha(r.fecha), hora: fmtHora(r.hora), ean: str(r.ean), sku: str(r.sku),
      producto: str(r.producto), packs: num(r.packs), und: num(r.und_packs), unds: num(r.unds),
      total: num(r.total), ubicacion: str(r.ubicacion), _uid: str(r.uid)
    };
  }
  // Trae el rango pedido (por defecto, hoy) y siempre los conteos de hoy, que la pantalla usa para sumar lo ya contado.
  API.getConteo = guard(async function (p, diasAtras, force, rango) {
    var r = rangoPantalla(rango), hoy = hoyISO();
    var filas = await todas(function () {
      var q = filtroSede(sb.from('conteos').select('*'), p);
      q = (r.desde <= hoy && r.hasta >= hoy)
        ? q.gte('fecha', r.desde).lte('fecha', r.hasta)
        : q.or('and(fecha.gte.' + r.desde + ',fecha.lte.' + r.hasta + '),fecha.eq.' + hoy);
      return q.order('id');
    });
    return { ok: true, data: filas.map(mapConteo), rango: r };
  });

  // Estado del conteo de hoy por sede (lineas, ultima hora y quienes contaron). Una tienda ve solo su sede; admin e invitado ven todas.
  API.getConteoHoySedes = guard(async function (p) {
    var hoy = hoyISO(), sedes = await cargarSedes();
    if (p.rol === 'store') sedes = sedes.filter(function (s) { return s.id === p.sede_id; });
    var filas = await todas(function () {
      return filtroSede(sb.from('conteos').select('sede_id,hora,created_by').eq('fecha', hoy), p).order('id');
    });
    var por = {};
    filas.forEach(function (r) {
      var o = por[r.sede_id] || (por[r.sede_id] = { lineas: 0, ultima: '', usuarios: {} });
      o.lineas++;
      var h = fmtHora(r.hora); if (h && h > o.ultima) o.ultima = h;
      if (r.created_by) o.usuarios[r.created_by] = true;
    });
    return { ok: true, hoy: hoy, sedes: sedes.map(function (s) {
      var o = por[s.id];
      return { id: s.id, nombre: s.nombre, lineas: o ? o.lineas : 0, ultima: o ? o.ultima : '', usuarios: o ? Object.keys(o.usuarios) : [] };
    }) };
  });

  // Catalogo de Tada de la sede (Stock > Activacion de codigos). Lo guarda cada tienda; se reemplaza completo al subir uno nuevo.
  API.getTadaCatalogo = guard(async function (p) {
    var sede = exigirSede(p, null);
    var filas = await todas(function () {
      return sb.from('tada_catalogo').select('id,descripcion,precio,activo,extraido_en,posicion,estado_actualizado_en,estado_actualizado_por,obsoleto,obsoleto_en,obsoleto_por').eq('sede_id', sede).order('posicion');
    });
    return { ok: true, fecha: filas.length ? filas[0].extraido_en : '', filas: filas.map(function (r) {
      return { obs: !!r.obsoleto, obsCuando: r.obsoleto_en || '', obsQuien: str(r.obsoleto_por), id: r.id, cuando: r.estado_actualizado_en || '', quien: str(r.estado_actualizado_por), d: str(r.descripcion), p: r.precio === null || r.precio === undefined ? '' : Number(r.precio).toFixed(2), on: r.activo === null || r.activo === undefined ? null : !!r.activo };
    }) };
  });
  // Marca que ya se apago (activo=false) o se encendio (activo=true) un codigo en Tada; queda guardado con quien y cuando.
  API.marcarTadaEstado = guard(async function (p, id, activo, limpiar) {
    var sede = exigirSede(p, null);
    var r = await sb.from('tada_catalogo').update({ activo: activo, estado_actualizado_en: limpiar ? null : new Date().toISOString(), estado_actualizado_por: limpiar ? null : p.usuario })
      .eq('id', Number(id)).eq('sede_id', sede).select('id,estado_actualizado_en');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se pudo actualizar (sin permiso o el código ya no existe).' };
    return { ok: true, cuando: r.data[0].estado_actualizado_en || '' };
  });
  // Reglas de Activacion de codigos compartidas por sede (minimos, modos, forzados, ediciones): todas las PCs de la tienda ven lo mismo.
  API.getTadaReglas = guard(async function (p) {
    var sede = exigirSede(p, null);
    var r = await sb.from('tada_reglas').select('clave,valor').eq('sede_id', sede);
    if (r.error) throw r.error;
    var o = {}; (r.data || []).forEach(function (x) { o[x.clave] = x.valor; });
    return { ok: true, reglas: o };
  });
  API.guardarTadaRegla = guard(async function (p, clave, valor) {
    var sede = exigirSede(p, null);
    var r = await sb.from('tada_reglas').upsert({ sede_id: sede, clave: String(clave), valor: valor, actualizado_en: new Date().toISOString(), actualizado_por: p.usuario }, { onConflict: 'sede_id,clave' });
    if (r.error) throw r.error;
    return { ok: true };
  });
  // Agrega productos nuevos al catalogo de Tada (en las 3 sedes) sin tocar los que ya estan.
  // Producto obsoleto (ya no se vende): se marca por descripcion en las 3 sedes; reversible.
  API.marcarTadaObsoleto = guard(async function (p, id, obsoleto) {
    var sede = exigirSede(p, null);
    var r = await sb.rpc('marcar_tada_obsoleto', { p_sede: sede, p_id: Number(id), p_obsoleto: !!obsoleto, p_usuario: p.usuario });
    if (r.error) throw r.error;
    return { ok: true, n: r.data };
  });
  API.agregarTadaCatalogo = guard(async function (p, filas) {
    var sede = exigirSede(p, null);
    if (!Array.isArray(filas) || !filas.length) return { ok: false, error: 'No hay productos para agregar.' };
    var r = await sb.rpc('agregar_tada_catalogo', { p_sede: sede, p_filas: filas });
    if (r.error) throw r.error;
    return { ok: true, agregados: (r.data && r.data.agregados) || 0, existentes: (r.data && r.data.existentes) || 0 };
  });
  API.guardarTadaCatalogo = guard(async function (p, filas, fecha) {
    var sede = exigirSede(p, null);
    if (!Array.isArray(filas) || !filas.length) return { ok: false, error: 'La lista está vacía.' };
    var r = await sb.rpc('reemplazar_tada_catalogo', { p_sede: sede, p_filas: filas, p_fecha: fecha || null });
    if (r.error) throw r.error;
    return { ok: true, n: r.data };
  });

  API.registrarConteo = guard(async function (p, filas) {
    var sede = exigirSede(p, null);
    var fecha = hoyISO(), hora = horaAhora();
    var inserted = [];
    var nuevas = [], edits = [];

    for (var fi = 0; fi < filas.length; fi++) {
      if (num(filas[fi].packs) < 0 || num(filas[fi].sueltas) < 0) return { ok: false, error: 'Packs y unidades no pueden ser negativos' };
    }

    filas.forEach(function (f) {
      var packs = num(f.packs), mult = num(f.multiplicador || 1) || 1, sueltas = num(f.sueltas);
      var und = packs * mult;
      var fila = {
        sede_id: sede, uid: nulo(f._uid), fecha: fecha, hora: hora, ean: nulo(f.ean), sku: str(f.sku),
        producto: nulo(f.producto), packs: packs, und_packs: und, unds: sueltas, total: und + sueltas,
        ubicacion: null, created_by: p.usuario
      };
      if (f._editRow) edits.push({ id: Number(f._editRow), fila: fila });
      else nuevas.push(fila);
    });

    try {
      for (var i = 0; i < edits.length; i++) {
        var e = edits[i];
        var upd = await sb.from('conteos').update({
          fecha: e.fila.fecha, hora: e.fila.hora, ean: e.fila.ean, sku: e.fila.sku, producto: e.fila.producto,
          packs: e.fila.packs, und_packs: e.fila.und_packs, unds: e.fila.unds, total: e.fila.total
        }).eq('id', e.id).select('*').single();
        if (upd.error) throw upd.error;
        inserted.push(mapConteo(upd.data));
      }

      var conUid = nuevas.filter(function (x) { return x.uid; });
      var sinUid = nuevas.filter(function (x) { return !x.uid; });

      if (conUid.length) {
        var ins = await sb.from('conteos').upsert(conUid, { onConflict: 'sede_id,uid', ignoreDuplicates: true }).select('*');
        if (ins.error) throw ins.error;
        var creados = {};
        ins.data.forEach(function (r) { creados[r.uid] = r; inserted.push(mapConteo(r)); });
        var faltan = conUid.filter(function (x) { return !creados[x.uid]; }).map(function (x) { return x.uid; });
        if (faltan.length) {
          var ex = await sb.from('conteos').select('*').eq('sede_id', sede).in('uid', faltan);
          if (ex.error) throw ex.error;
          ex.data.forEach(function (r) { var m = mapConteo(r); m._duplicado = true; inserted.push(m); });
        }
      }
      if (sinUid.length) {
        var ins2 = await sb.from('conteos').insert(sinUid).select('*');
        if (ins2.error) throw ins2.error;
        ins2.data.forEach(function (r) { inserted.push(mapConteo(r)); });
      }
    } catch (err) {
      if (esRedCaida(err)) {
        return { ok: false, error: 'Sin conexión con el servidor. Reintenta en unos segundos.', retryable: true };
      }
      throw err;
    }
    return { ok: true, registrados: filas.length, inserted: inserted };
  });

  API.eliminarConteo = guard(async function (p, rowNum) {
    var r = await sb.from('conteos').delete().eq('id', Number(rowNum));
    if (r.error) throw r.error;
    return { ok: true };
  });
  API.eliminarConteoMultiple = guard(async function (p, rowNums) {
    if (!rowNums || !rowNums.length) return { ok: true, eliminados: 0 };
    var ids = rowNums.map(Number);
    for (var i = 0; i < ids.length; i += 200) {
      var r = await sb.from('conteos').delete().in('id', ids.slice(i, i + 200));
      if (r.error) throw r.error;
    }
    return { ok: true, eliminados: ids.length };
  });
  API.eliminarConteoPorSKU = guard(async function (p, sku, fechaStr) {
    var sede = exigirSede(p, null);
    var r = await sb.from('conteos').delete().eq('sede_id', sede).eq('sku', str(sku)).eq('fecha', parseFecha(fechaStr)).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se encontraron registros para ese SKU y fecha' };
    return { ok: true, eliminados: r.data.length };
  });

  API.getValidacion = guard(async function (p, fechaStr) {
    var sede = exigirSede(p, null);
    var r = await sb.rpc('get_validacion', { p_sede: sede, p_fecha: parseFecha(fechaStr) });
    if (r.error) throw r.error;
    return { ok: true, data: r.data || [] };
  });

  /* ── ÓRDENES DE COMPRA ── */
  API.getOrdenesCompra = guard(async function () {
    var filas = await todas(function () { return sb.from('ordenes_compra').select('*').order('oc'); });
    return {
      ok: true,
      data: filas.map(function (r, i) {
        return {
          _row: i + 2, sedeId: r.sede_id, oc: str(r.oc), proveedor: str(r.proveedor), fechaRecepcion: fmtFecha(r.fecha_recepcion),
          entrega: str(r.nombre_entrega), estado: str(r.estado_recepcion) || 'Pendiente'
        };
      })
    };
  });

  API.importarOC = guard(async function (p, filas) {
    var vistos = {}, rows = [], omitidas = 0;
    (filas || []).forEach(function (f) {
      var oc = str(f.oc);
      if (!oc || vistos[oc]) { omitidas++; return; }
      vistos[oc] = true;
      rows.push({
        oc: oc, cuenta_proveedor: nulo(f.cuentaProveedor), cuenta_facturacion: nulo(f.cuentaFacturacion),
        proveedor: nulo(f.proveedor), tipo_compra: nulo(f.tipoCompra), estado_aprobacion: nulo(f.estadoAprobacion),
        estado_orden: nulo(f.estadoOrden), divisa: nulo(f.divisa), fecha_recepcion: parseFecha(f.fechaRecepcion),
        modo_entrega: nulo(f.modoEntrega), condiciones_entrega: nulo(f.condicionesEntrega),
        acuerdo_compra: nulo(f.acuerdoCompra), entrega_directa: nulo(f.entregaDirecta),
        subcontrato_proyecto: nulo(f.subcontratoProyecto), nombre_entrega: nulo(f.nombreEntrega),
        estado_recepcion: 'Pendiente'
      });
    });
    if (!rows.length) return { ok: true, agregadas: 0, omitidas: omitidas };
    var r = await sb.from('ordenes_compra').upsert(rows, { onConflict: 'oc', ignoreDuplicates: true }).select('oc');
    if (r.error) throw r.error;
    return { ok: true, agregadas: r.data.length, omitidas: omitidas + (rows.length - r.data.length) };
  });

  API.validarRecepcionOC = guard(async function () {
    var r = await sb.rpc('validar_recepcion_oc');
    if (r.error) throw r.error;
    return { ok: true, actualizadas: r.data || 0 };
  });

  /* ── DASHBOARD: alertas por sede + estado de OC (una sola llamada) ── */
  API.getDashboard = guard(async function (p) {
    // Mantiene al día el estado de las OC (las que ya tienen entradas pasan a Recibido) para no mostrar vencidas falsas
    if (p.rol !== 'invitado') { try { await sb.rpc('validar_recepcion_oc'); } catch (e) { /* no bloquea el tablero */ } }
    var r = await sb.rpc('dashboard_resumen');
    if (r.error) throw r.error;
    return { ok: true, data: r.data };
  });

  // Salidas de los últimos 7 días por sede, día y hora, más retornables por confirmar y cancelados (una sola llamada)
  API.getDashboardSalidas = guard(async function () {
    var r = await sb.rpc('dashboard_salidas');
    if (r.error) throw r.error;
    return { ok: true, data: r.data };
  });

  // Análisis de salidas para un rango de fechas ISO (yyyy-mm-dd): por día (con el periodo anterior), hora, mes, productos y cancelaciones
  API.getSalidasAnalisis = guard(async function (p, desde, hasta) {
    var r = await sb.rpc('dashboard_salidas_analisis', { p_desde: parseFecha(desde), p_hasta: parseFecha(hasta) });
    if (r.error) throw r.error;
    return { ok: true, data: r.data };
  });

  // Demanda real por sede, día de la semana y hora (pedidos, líneas y unidades) para dimensionar el personal de picking
  API.getDashboardPersonal = guard(async function (p, desde, hasta) {
    var r = await sb.rpc('dashboard_personal', { p_desde: parseFecha(desde), p_hasta: parseFecha(hasta) });
    if (r.error) throw r.error;
    return { ok: true, data: r.data };
  });

  // Elimina una orden de compra. El administrador, cualquiera; una tienda, solo las VENCIDAS de su sede (la base lo exige).
  // Las entradas ya registradas con esa OC no se tocan.
  API.eliminarOC = guard(async function (p, oc) {
    if (p.rol !== 'admin' && p.rol !== 'store') return { ok: false, error: 'Tu cuenta no puede eliminar órdenes de compra' };
    var r = await sb.from('ordenes_compra').delete().eq('oc', str(oc)).select('oc');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) return { ok: false, error: p.rol === 'store' ? 'Solo puedes eliminar órdenes vencidas de tu sede' : 'No se pudo eliminar la orden: ya no existe o no tienes permiso' };
    return { ok: true };
  });

  API.getDetalleEntradaOCGlobal = guard(async function (p, oc) {
    var r = await sb.from('entradas').select('*').eq('oc', str(oc)).order('id');
    if (r.error) throw r.error;
    return {
      ok: true, oc: str(oc),
      data: r.data.map(function (x) {
        return {
          tienda: sedeNombre(x.sede_id), factura: str(x.factura), fecha: fmtFecha(x.fecha), sku: str(x.sku),
          desc: str(x.descripcion), unidades: num(x.unidades), proveedor: str(x.proveedor)
        };
      })
    };
  });

  /* ── ENVASES SEMANAL: conteo por sector (Palet, Cámara, PFN que se mantiene), movimientos del día y motorizados ── */
  function mapEnvMoto(r) {
    return { id: r.id, fecha: r.fecha, motorizado: str(r.motorizado), tamano: r.tamano, caja: !!r.caja, tipo: r.tipo, cantidad: num(r.cantidad), nota: str(r.nota) };
  }
  // lunes = ISO del lunes de la semana a mostrar. Trae la semana (lunes a domingo), el último PFN anterior y todo el libro de motorizados.
  API.getEnvSemana = guard(async function (p, lunes) {
    var sede = exigirSede(p, null);
    var lun = parseFecha(lunes) || hoyISO(), dom = restarDias(lun, -6);
    var res = await Promise.all([
      todas(function () { return sb.from('envases_conteo').select('*').eq('sede_id', sede).gte('fecha', lun).lte('fecha', dom).order('fecha').order('id'); }),
      sb.from('envases_conteo').select('*').eq('sede_id', sede).eq('ubicacion', 'PFN').lt('fecha', lun).order('fecha', { ascending: false }).limit(200),
      todas(function () { return sb.from('envases_mov').select('*').eq('sede_id', sede).gte('fecha', lun).lte('fecha', dom).order('id'); }),
      todas(function () { return sb.from('envases_moto').select('*').eq('sede_id', sede).order('fecha').order('id'); }),
      sb.from('envases_precio').select('grupo,precio').eq('sede_id', sede),
      sb.from('envases_ubicacion').select('nombre').eq('sede_id', sede).order('id')
    ]);
    if (res[1].error) throw res[1].error;
    if (res[4].error) throw res[4].error;
    if (res[5].error) throw res[5].error;
    var precios = {};
    res[4].data.forEach(function (r) { precios[r.grupo] = Number(r.precio); });
    return { ok: true, hoy: hoyISO(), sede: sedeNombre(sede), desde: lun, hasta: dom,
      conteo: res[0].map(mapEnvConteo), pfnPrev: res[1].data.map(mapEnvConteo),
      mov: res[2].map(function (r) { var m = mapEnvMov(r); m.doc = r.documento_id ? 1 : 0; return m; }),
      moto: res[3].map(mapEnvMoto), precios: precios, ubicaciones: res[5].data.map(function (r) { return r.nombre; }) };
  });

  // d: { fecha, estado, tamano, ubicacion, packs, solas, unidades } guarda UNA línea del conteo al instante.
  API.agregarEnvConteoLinea = guard(async function (p, d) {
    var sede = exigirSede(p, null), fecha = parseFecha(d.fecha);
    var packs = enteroNoNeg(d.packs), solas = enteroNoNeg(d.solas), und = enteroNoNeg(d.unidades);
    if (!fecha) return { ok: false, error: 'Fecha inválida' };
    if (d.estado !== 'llena' && d.estado !== 'vacia') return { ok: false, error: 'Estado inválido' };
    if (ENV_TAMANOS.indexOf(Number(d.tamano)) < 0) return { ok: false, error: 'Elige el envase' };
    if (packs === null || solas === null || und === null) return { ok: false, error: 'Cantidades inválidas' };
    if (packs + solas + und === 0) return { ok: false, error: 'Ingresa al menos una cantidad' };
    var ubi = str(d.ubicacion) || 'Palet';
    if (ubi.toLowerCase() === 'pfn') return { ok: false, error: 'El PFN se registra en su pestaña' };
    if (ubi.toLowerCase() === 'moto') return { ok: false, error: 'Ese nombre está reservado para los motorizados' };
    // al empezar el conteo del día se guarda lo que deben los motorizados en ese momento (si el día ya tiene su foto, no se toca)
    var foto = await sb.rpc('fijar_envases_moto', { p_sede: sede, p_fecha: fecha, p_usuario: p.usuario });
    if (foto.error) throw foto.error;
    var r = await sb.from('envases_conteo').insert({ sede_id: sede, fecha: fecha, estado: d.estado, tamano: Number(d.tamano),
      ubicacion: ubi, packs: packs, cajas_solas: solas, unidades: und, created_by: p.usuario }).select('*').single();
    if (r.error) throw r.error;
    var moto = [];
    if (foto.data > 0) {
      var fm = await sb.from('envases_conteo').select('*').eq('sede_id', sede).eq('fecha', fecha).ilike('ubicacion', 'moto');
      if (fm.error) throw fm.error;
      moto = fm.data.map(mapEnvConteo);
    }
    return { ok: true, fila: mapEnvConteo(r.data), moto: moto };
  });
  // Cambia una línea ya guardada del conteo (estado, envase, ubicación y cantidades)
  API.editarEnvConteoLinea = guard(async function (p, id, d) {
    var packs = enteroNoNeg(d.packs), solas = enteroNoNeg(d.solas), und = enteroNoNeg(d.unidades);
    if (d.estado !== 'llena' && d.estado !== 'vacia') return { ok: false, error: 'Estado inválido' };
    if (ENV_TAMANOS.indexOf(Number(d.tamano)) < 0) return { ok: false, error: 'Elige el envase' };
    if (packs === null || solas === null || und === null) return { ok: false, error: 'Cantidades inválidas' };
    if (packs + solas + und === 0) return { ok: false, error: 'Ingresa al menos una cantidad' };
    var ubi = str(d.ubicacion) || 'Palet';
    if (ubi.toLowerCase() === 'pfn') return { ok: false, error: 'El PFN se registra en su pestaña' };
    if (ubi.toLowerCase() === 'moto') return { ok: false, error: 'Ese nombre está reservado para los motorizados' };
    var r = await sb.from('envases_conteo').update({ estado: d.estado, tamano: Number(d.tamano), ubicacion: ubi,
      packs: packs, cajas_solas: solas, unidades: und }).eq('id', Number(id)).select('*');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'La línea ya no existe o no tienes permiso. Actualiza la pantalla.' };
    return { ok: true, fila: mapEnvConteo(r.data[0]) };
  });
  API.quitarEnvConteoLinea = guard(async function (p, id) {
    var r = await sb.from('envases_conteo').delete().eq('id', Number(id)).select('id,sede_id,fecha');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'La línea ya no existe. Actualiza la pantalla.' };
    // si ya no queda ninguna línea del día, se quita también la foto de motorizados (se vuelve a tomar al empezar de nuevo)
    var x = r.data[0];
    var resto = await sb.from('envases_conteo').select('id', { count: 'exact', head: true }).eq('sede_id', x.sede_id).eq('fecha', x.fecha).not('ubicacion', 'ilike', 'moto').not('ubicacion', 'ilike', 'pfn');
    if (resto.error) throw resto.error;
    if (!resto.count) {
      var lim = await sb.from('envases_conteo').delete().eq('sede_id', x.sede_id).eq('fecha', x.fecha).ilike('ubicacion', 'moto');
      if (lim.error) throw lim.error;
      return { ok: true, sinFoto: x.fecha };
    }
    return { ok: true };
  });
  // Ubicación extra del conteo (solo para esta sede). Palet y Cámara de frío no se guardan: son fijas.
  API.guardarEnvUbicacion = guard(async function (p, nombre) {
    var sede = exigirSede(p, null), n = str(nombre);
    if (!n) return { ok: false, error: 'Escribe el nombre de la ubicación' };
    if (n.length > 30) return { ok: false, error: 'Máximo 30 letras' };
    if (['pfn', 'moto', 'palet', 'cámara', 'camara', 'cámara de frío', 'camara de frio'].indexOf(n.toLowerCase()) >= 0) return { ok: false, error: 'Esa ubicación ya existe' };
    var r = await sb.from('envases_ubicacion').insert({ sede_id: sede, nombre: n, created_by: p.usuario });
    if (r.error) { if (String(r.error.code) === '23505') return { ok: false, error: 'Esa ubicación ya existe' }; throw r.error; }
    return { ok: true, nombre: n };
  });

  // d: { fecha, lineas: [{ estado, tamano, ubicacion, packs, solas, unidades }] } reemplaza todo el conteo de ese día (ya no lo usa la pantalla)
  API.guardarEnvConteo = guard(async function (p, d) {
    var sede = exigirSede(p, null), fecha = parseFecha(d.fecha);
    if (!fecha) return { ok: false, error: 'Fecha inválida' };
    var lineas = [];
    for (var i = 0; i < (d.lineas || []).length; i++) {
      var l = d.lineas[i];
      var packs = enteroNoNeg(l.packs), solas = enteroNoNeg(l.solas), und = enteroNoNeg(l.unidades);
      if (l.estado !== 'llena' && l.estado !== 'vacia') return { ok: false, error: 'Estado inválido' };
      if (ENV_TAMANOS.indexOf(Number(l.tamano)) < 0) return { ok: false, error: 'Envase inválido' };
      if (packs === null || solas === null || und === null) return { ok: false, error: 'Cantidades inválidas' };
      if (packs + solas + und === 0) continue;
      lineas.push({ estado: l.estado, tamano: Number(l.tamano), ubicacion: str(l.ubicacion) || 'Palet', packs: packs, solas: solas, unidades: und });
    }
    var r = await sb.rpc('guardar_envases_conteo', { p_sede: sede, p_fecha: fecha, p_lineas: lineas, p_usuario: p.usuario });
    if (r.error) return { ok: false, error: mensaje(r.error) };
    return { ok: true, lineas: r.data };
  });

  // d: { fecha, lineas: [{ estado, tamano, solas, unidades }] } fija el PFN de esa fecha; vale para los días siguientes hasta el próximo cambio
  API.guardarEnvPfn = guard(async function (p, d) {
    var sede = exigirSede(p, null), fecha = parseFecha(d.fecha);
    if (!fecha) return { ok: false, error: 'Fecha inválida' };
    var lineas = [];
    for (var i = 0; i < (d.lineas || []).length; i++) {
      var l = d.lineas[i], solas = enteroNoNeg(l.solas), und = enteroNoNeg(l.unidades);
      if (l.estado !== 'llena' && l.estado !== 'vacia') return { ok: false, error: 'Estado inválido' };
      if (ENV_TAMANOS.indexOf(Number(l.tamano)) < 0) return { ok: false, error: 'Envase inválido' };
      if (solas === null || und === null) return { ok: false, error: 'Cantidades inválidas' };
      if (solas + und === 0) continue;
      lineas.push({ estado: l.estado, tamano: Number(l.tamano), packs: 0, solas: solas, unidades: und });
    }
    var r = await sb.rpc('guardar_envases_pfn', { p_sede: sede, p_fecha: fecha, p_lineas: lineas, p_usuario: p.usuario });
    if (r.error) return { ok: false, error: mensaje(r.error) };
    return { ok: true, lineas: r.data };
  });

  // d: { fecha, tipo: entrada | devolucion | venta, tamano, estado, unidades } fija la cantidad manual del día (0 la quita)
  API.setEnvMov = guard(async function (p, d) {
    var sede = exigirSede(p, null), fecha = parseFecha(d.fecha), und = enteroNoNeg(d.unidades);
    if (!fecha) return { ok: false, error: 'Fecha inválida' };
    if (und === null) return { ok: false, error: 'Cantidad inválida' };
    if (ENV_TAMANOS.indexOf(Number(d.tamano)) < 0) return { ok: false, error: 'Envase inválido' };
    var r = await sb.rpc('set_envase_mov', { p_sede: sede, p_fecha: fecha, p_tipo: str(d.tipo), p_tamano: Number(d.tamano),
      p_estado: d.estado === 'vacia' ? 'vacia' : 'llena', p_unidades: und, p_usuario: p.usuario });
    if (r.error) return { ok: false, error: mensaje(r.error) };
    return { ok: true };
  });

  // d: { fecha, motorizado, tamano, tipo: debe | dev, cantidad, nota }
  API.guardarEnvMoto = guard(async function (p, d) {
    var sede = exigirSede(p, null), fecha = parseFecha(d.fecha), cant = enteroNoNeg(d.cantidad), nombre = str(d.motorizado);
    if (!fecha) return { ok: false, error: 'Fecha inválida' };
    if (!nombre) return { ok: false, error: 'Escribe el nombre del motorizado' };
    if (!cant) return { ok: false, error: 'Ingresa una cantidad' };
    if (ENV_TAMANOS.indexOf(Number(d.tamano)) < 0) return { ok: false, error: 'Envase inválido' };
    if (d.tipo !== 'debe' && d.tipo !== 'dev') return { ok: false, error: 'Tipo inválido' };
    var r = await sb.from('envases_moto').insert({ sede_id: sede, fecha: fecha, motorizado: nombre, tamano: Number(d.tamano), tipo: d.tipo,
      cantidad: cant, caja: !!d.caja, nota: nulo(d.nota), created_by: p.usuario }).select('*').single();
    if (r.error) throw r.error;
    return { ok: true, fila: mapEnvMoto(r.data) };
  });
  // Cambia el nombre de un motorizado en todos sus movimientos (si el nuevo ya existe, se juntan)
  API.renombrarEnvMoto = guard(async function (p, viejo, nuevo) {
    var sede = exigirSede(p, null), n = str(nuevo);
    if (!n) return { ok: false, error: 'Escribe el nombre' };
    var r = await sb.from('envases_moto').update({ motorizado: n }).eq('sede_id', sede).eq('motorizado', str(viejo)).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se encontró el motorizado' };
    return { ok: true };
  });
  API.eliminarEnvMoto = guard(async function (p, id) {
    var r = await sb.from('envases_moto').delete().eq('id', Number(id)).select('id');
    if (r.error) throw r.error;
    if (!r.data.length) return { ok: false, error: 'No se pudo quitar (sin permiso o ya no existe)' };
    return { ok: true };
  });

  /* ── DOCUMENTOS DE DESPACHO: Marcaje, Orden de NC y Traslado (con historial) ── */
  function mapDoc(r) {
    return { id: r.id, tipo: r.tipo, fecha: r.fecha, reparto: str(r.reparto), transporte: str(r.transporte), placa: str(r.placa),
      horaInicio: str(r.hora_inicio), horaFin: str(r.hora_fin), nroFactura: str(r.nro_factura), destino: str(r.destino),
      observaciones: str(r.observaciones), lineas: r.lineas || [], usuario: str(r.created_by), creado: r.created_at };
  }
  API.getDocumentos = guard(async function (p) {
    var sede = exigirSede(p, null);
    var res = await Promise.all([
      sb.from('documentos').select('*').eq('sede_id', sede).order('id', { ascending: false }).limit(300),
      sb.from('envases_precio').select('grupo,precio').eq('sede_id', sede),
      sb.from('envases_mov').select('documento_id').eq('sede_id', sede).not('documento_id', 'is', null).limit(2000)
    ]);
    if (res[0].error) throw res[0].error;
    if (res[1].error) throw res[1].error;
    if (res[2].error) throw res[2].error;
    var precios = {};
    res[1].data.forEach(function (r) { precios[r.grupo] = Number(r.precio); });
    var conEnv = {};
    res[2].data.forEach(function (r) { conEnv[r.documento_id] = true; });
    return { ok: true, hoy: hoyISO(), sede: sedeNombre(sede), docs: res[0].data.map(mapDoc), precios: precios, conEnv: conEnv };
  });

  // Busca en el Stock de la sede por nombre o SKU (todas las palabras) y trae el SAP: primero el del maestro, si no el del maestro de conteo.
  API.buscarProductoDoc = guard(async function (p, query) {
    var sede = exigirSede(p, null);
    var terms = String(query || '').replace(/[,()*%\\]/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 5);
    if (!terms.length || terms.join('').length < 2) return { ok: true, results: [] };
    var q = sb.from('sede_productos').select('sku,descripcion,packs').eq('sede_id', sede);
    // las vocales y la ñ se buscan como comodín para que "guarana" encuentre "GUARANÁ"
    terms.forEach(function (t) { q = q.or('descripcion.ilike.%' + t.replace(/[aeiouáéíóúüñ]/gi, '_') + '%,sku.ilike.%' + t + '%'); });
    var r = await q.order('descripcion').limit(12);
    if (r.error) throw r.error;
    var skus = r.data.map(function (x) { return x.sku; });
    var sap = {};
    if (skus.length) {
      var res = await Promise.all([
        sb.from('maestro_sku').select('sku,cod_sap').in('sku', skus),
        sb.from('mconteo').select('sku,sap').eq('sede_id', sede).in('sku', skus)
      ]);
      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      res[1].data.forEach(function (x) {
        var v = str(x.sap);
        if (/^[0-9]+$/.test(v) && v !== x.sku) sap[x.sku] = v;
      });
      res[0].data.forEach(function (x) {
        var v = str(x.cod_sap);
        if (/^[0-9]+$/.test(v)) sap[x.sku] = v;
      });
    }
    return { ok: true, results: r.data.map(function (x) { return { sku: str(x.sku), desc: str(x.descripcion), sap: sap[x.sku] || '', fac: num(x.packs) > 1 ? num(x.packs) : 1 }; }) };
  });

  // d: { tipo, fecha, reparto, transporte, placa, horaInicio, horaFin, nroFactura, destino, observaciones, lineas, movs }
  API.guardarDocumento = guard(async function (p, d) {
    var sede = exigirSede(p, null);
    var tipo = str(d.tipo), fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) ? d.fecha : null;
    if (['marcaje', 'nc', 'traslado'].indexOf(tipo) < 0) return { ok: false, error: 'Tipo de documento inválido' };
    if (!fecha) return { ok: false, error: 'La fecha es obligatoria' };
    var lineas = d.lineas || [];
    if (!lineas.length) return { ok: false, error: 'No hay productos para guardar' };
    if (tipo === 'nc' && !str(d.nroFactura)) return { ok: false, error: 'El nro. de factura es obligatorio' };
    var r = await sb.rpc('guardar_documento', { p_sede: sede, p_tipo: tipo, p_usuario: p.usuario, p_movs: d.movs || [], p_datos: datosDoc(d, fecha, lineas) });
    if (r.error) throw r.error;
    return { ok: true, id: r.data };
  });
  function datosDoc(d, fecha, lineas) {
    return { fecha: fecha, reparto: str(d.reparto), transporte: str(d.transporte), placa: str(d.placa), horaInicio: str(d.horaInicio),
      horaFin: str(d.horaFin), nroFactura: str(d.nroFactura), destino: str(d.destino), observaciones: str(d.observaciones), lineas: lineas };
  }

  // Edita un documento ya guardado y rehace sus movimientos de Envases (marcaje) o sus filas de M-T (NC).
  API.actualizarDocumento = guard(async function (p, id, d) {
    var tipo = str(d.tipo), fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) ? d.fecha : null;
    if (!fecha) return { ok: false, error: 'La fecha es obligatoria' };
    var lineas = d.lineas || [];
    if (!lineas.length) return { ok: false, error: 'No hay productos para guardar' };
    if (tipo === 'nc' && !str(d.nroFactura)) return { ok: false, error: 'El nro. de factura es obligatorio' };
    var r = await sb.rpc('actualizar_documento', { p_id: Number(id), p_usuario: p.usuario, p_movs: d.movs || [], p_datos: datosDoc(d, fecha, lineas) });
    if (r.error) return { ok: false, error: mensaje(r.error) };
    return { ok: true };
  });

  // Elimina un documento del historial (y su efecto en Envases / las filas pendientes de M-T).
  API.eliminarDocumento = guard(async function (p, id) {
    var r = await sb.rpc('eliminar_documento', { p_id: Number(id) });
    if (r.error) return { ok: false, error: mensaje(r.error) };
    return { ok: true, conservadas: r.data && r.data.mt_conservadas || 0 };
  });

  /* ── EXPORT MULTI-SEDE ── */
  API.getExportMultiSede = guard(async function (p, modulo) {
    var cfg = {
      salidas: { tabla: 'v_salidas', cols: 'id,sede_id,fecha,hora,sku,nro_pedido,descripcion,pack,unidad,marca,motorizado,envases,estado,revision,tamano', map: function (r) {
        return { fecha: fmtFecha(r.fecha), hora: fmtHora(r.hora), sku: str(r.sku), nroPedido: str(r.nro_pedido), desc: str(r.descripcion),
          pack: r.pack || 0, unidad: r.unidad || 0, marca: str(r.marca), motorizado: str(r.motorizado), envases: str(r.envases),
          estado: str(r.estado), revision: str(r.revision), tamano: r.tamano == null ? '' : String(r.tamano) }; } },
      entradas: { tabla: 'entradas', cols: 'id,sede_id,factura,fecha,sku,descripcion,unidades,f_vencimiento,proveedor,oc,dynamics,responsable', map: function (r) {
        return { factura: str(r.factura), fecha: fmtFecha(r.fecha), sku: str(r.sku), desc: str(r.descripcion), unidades: r.unidades || 0,
          fVenc: fVencTxt(r.f_vencimiento), proveedor: str(r.proveedor), oc: str(r.oc), dynamics: str(r.dynamics), responsable: str(r.responsable) }; } },
      mt: { tabla: 'v_mt', cols: 'id,sede_id,fecha,sku,descripcion,cantidad,tipo,motivo,observaciones,estado,nro_factura,fecha_retiro', map: function (r) {
        return { fecha: fmtFecha(r.fecha), sku: str(r.sku), desc: str(r.descripcion), cant: r.cantidad || 0, tipo: str(r.tipo),
          motivo: str(r.motivo), obs: str(r.observaciones), estado: str(r.estado), nroFactura: str(r.nro_factura),
          fechaRetiro: fmtFecha(r.fecha_retiro) }; } },
      conteo: { tabla: 'conteos', cols: 'id,sede_id,fecha,hora,ean,sku,producto,packs,und_packs,unds,total,ubicacion', map: function (r) {
        return { fecha: fmtFecha(r.fecha), hora: fmtHora(r.hora), ean: str(r.ean), sku: str(r.sku), producto: str(r.producto),
          packs: r.packs || 0, und: r.und_packs || 0, unds: r.unds || 0, total: r.total || 0, ubicacion: str(r.ubicacion) }; } }
    }[modulo];
    if (!cfg) return { ok: false, error: 'Módulo no soportado: ' + modulo };
    var filas = await todas(function () { return sb.from(cfg.tabla).select(cfg.cols).order('id'); });
    var sedes = (_sedes || []).filter(function (s) { return p.rol !== 'store' || s.id === p.sede_id; }).map(function (s) {
      return { nombre: s.nombre, data: filas.filter(function (r) { return r.sede_id === s.id; }).map(cfg.map).filter(function (r) { return r.sku; }) };
    });
    return { ok: true, sedes: sedes };
  });

  /* ── ENVASES: conteo por líneas, movimientos, pendientes de motorizados y precios (todo manual, por tienda) ── */
  var ENV_TAMANOS = [310, 630, 1000];
  function mapEnvConteo(r) {
    return { id: r.id, fecha: r.fecha, estado: r.estado, tamano: r.tamano, ubicacion: str(r.ubicacion),
      packs: num(r.packs), solas: num(r.cajas_solas), unidades: num(r.unidades) };
  }
  function mapEnvMov(r) {
    return { id: r.id, fecha: r.fecha, tipo: r.tipo, tamano: r.tamano, estado: r.estado,
      packs: num(r.packs), unidades: num(r.unidades), cajas: num(r.cajas), nota: str(r.nota) };
  }
  function enteroNoNeg(v) { var n = entero(v === '' || v === null || v === undefined ? 0 : v); return n === null || n < 0 ? null : n; }

  API.guardarEnvasePrecios = guard(async function (p, precios) {
    var sede = exigirSede(p, null);
    var filas = [];
    ['caja', 'bot630_1000', 'bot310'].forEach(function (g) {
      var v = num(precios && precios[g]);
      if (v < 0) throw new Error('Precio inválido');
      filas.push({ sede_id: sede, grupo: g, precio: v });
    });
    var r = await sb.from('envases_precio').upsert(filas, { onConflict: 'sede_id,grupo' });
    if (r.error) throw r.error;
    return { ok: true };
  });

  /* ───────── google.script.run ───────── */
  function runner(onOk, onFail) {
    return new Proxy({}, {
      get: function (_, prop) {
        if (prop === 'withSuccessHandler') return function (fn) { return runner(fn, onFail); };
        if (prop === 'withFailureHandler') return function (fn) { return runner(onOk, fn); };
        return function () {
          var args = arguments;
          Promise.resolve()
            .then(function () {
              if (typeof API[prop] !== 'function') throw new Error('Función no soportada: ' + String(prop));
              return API[prop].apply(null, args);
            })
            .then(function (r) { if (onOk) onOk(r); },
                  function (e) { if (onFail) onFail(e); else console.error(e); });
        };
      }
    });
  }

  /* ───────── Tiempo real (Salidas) ───────── */
  var _rt = { canal: null, actCanal: null, cambios: {}, timer: null, visto: false };

  async function _rtVaciar(rangoFn, onCambio) {
    var cambios = _rt.cambios; _rt.cambios = {};
    var upd = [], borrados = [];
    Object.keys(cambios).forEach(function (id) { (cambios[id] === 'del' ? borrados : upd).push(Number(id)); });
    var filas = [];
    for (var i = 0; i < upd.length; i += 100) {
      var r = await sb.from('v_salidas').select('*').in('id', upd.slice(i, i + 100));
      if (r.error) return;
      filas = filas.concat(r.data);
    }
    var rg = rangoFn() || {};
    var hoy = hoyISO();
    var desde = (rg.desde) || hoy, hasta = (rg.hasta) || hoy;
    filas = filas.filter(function (f) { return f.fecha >= desde && f.fecha <= hasta; });
    // una fila editada que sale del rango visible se trata como borrada
    var vistos = {}; filas.forEach(function (f) { vistos[f.id] = true; });
    upd.forEach(function (id) { if (!vistos[id]) borrados.push(id); });
    onCambio({ upserts: filas.map(mapSalida), borrados: borrados });
  }

  window.TadaRealtime = {
    // rangoFn: devuelve el rango cargado en pantalla ({desde,hasta}) o null = hoy
    salidas: async function (rangoFn, onCambio, onReconectar) {
      this.detener();
      var p = await contexto();
      if (!p) return;
      var cfg = { event: '*', schema: 'public', table: 'salidas' };
      if (p.rol === 'store') cfg.filter = 'sede_id=eq.' + p.sede_id;
      var avisar = function (pl) {
        var id = (pl.new && pl.new.id) || (pl.old && pl.old.id);
        if (!id) return;
        _rt.cambios[id] = pl.eventType === 'DELETE' ? 'del' : 'upd';
        clearTimeout(_rt.timer);
        _rt.timer = setTimeout(function () { _rtVaciar(rangoFn, onCambio).catch(function () {}); }, 300);
      };
      _rt.visto = false;
      // Realtime no admite filtros en DELETE (solo viaja el id): se escucha aparte y se ignora lo que no esté cargado.
      _rt.canal = sb.channel('salidas-vivo')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'salidas', filter: cfg.filter }, avisar)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'salidas', filter: cfg.filter }, avisar)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'salidas' }, avisar)
        .subscribe(function (status) {
          if (status !== 'SUBSCRIBED') return;
          if (_rt.visto && onReconectar) onReconectar(); // se cayó la conexión: pudo haber cambios perdidos
          _rt.visto = true;
        });
    },
    // Tiempo real para Activacion de codigos (canal propio, no interfiere con el de Salidas):
    // onStock = cambio en ventas, entradas, mermas o conteos de la sede; onCatalogo = cambio en el catalogo de Tada de la sede.
    activacion: async function (onStock, onCatalogo, onEstado, onReconectar, onReglas) {
      if (_rt.actCanal) { try { sb.removeChannel(_rt.actCanal); } catch (e) { /* ignorar */ } _rt.actCanal = null; }
      var p = await contexto();
      if (!p || p.rol !== 'store') return;
      var f = 'sede_id=eq.' + p.sede_id, visto = false;
      var ch = sb.channel('activacion-vivo');
      ['salidas', 'entradas', 'mt', 'conteos'].forEach(function (t) {
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: t, filter: f }, function () { onStock(); });
        ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: t, filter: f }, function () { onStock(); });
      });
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'tada_catalogo', filter: f }, function () { onCatalogo(); });
      if (onReglas) ch.on('postgres_changes', { event: '*', schema: 'public', table: 'tada_reglas', filter: f }, function () { onReglas(); });
      _rt.actCanal = ch.subscribe(function (status) {
        if (onEstado) onEstado(status === 'SUBSCRIBED');
        if (status !== 'SUBSCRIBED') return;
        if (visto && onReconectar) onReconectar();
        visto = true;
      });
    },
    // true si el canal está conectado (el celular puede dejarlo caído al volver de segundo plano)
    vivo: function () { return !!(_rt.canal && _rt.canal.state === 'joined'); },
    detener: function () {
      clearTimeout(_rt.timer); _rt.cambios = {};
      if (_rt.canal) { try { sb.removeChannel(_rt.canal); } catch (e) { /* ignorar */ } _rt.canal = null; }
    }
  };

  window.google = { script: { run: runner(null, null) } };
})();
