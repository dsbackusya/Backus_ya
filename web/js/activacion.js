/* ══════════════════════════════════════════════════════════════
   ACTIVACIÓN DE CÓDIGOS (Tada) — submenú de Stock
   Cruza la lista de productos de Tada con el Maestro de Bees (descripción -> SKU y unidades por pack)
   y con el stock de la sede, y propone qué códigos apagar o encender. No cambia nada en Tada.
   · Un código de Tada puede juntar varios productos ("A + B"): se apaga si falta aunque sea uno.
   · Se mide en packs disponibles: packs = stock del SKU / unidades que pide el código (factor de Bees).
   · Mínimo de packs por categoría (cervezas 4, el resto 1), editable.
   · Regalos y accesorios se deciden a mano: se pueden ignorar, o agregar/cambiar componentes de cada código.
   Las reglas (mínimos, modos, forzados, ediciones) se guardan en el servidor por sede y las comparten todas las PCs; la alarma y el historial quedan en cada navegador.
   ══════════════════════════════════════════════════════════════ */
var ACT_LISTA_FECHA='02/12/2026';   // fecha en que se extrajo la lista que viene incluida en la app (data/tada_inventario.json)
var ACT={ reglasAbierto:false, pop:false, fcat:'', fmarca:'', catAbierto:false, sel:{}, recien:{}, incl:false, tada:null, ts:0, bees:[], stk:{}, cats:[], ov:{}, umbral:{}, alarmas:[], sonido:true, cfg:{ sonido:true, voz:true, notif:false, insistir:true, previo:true, hay:true }, hist:[], umbralU:{}, modo:{}, modoSku:{}, minSku:{}, frio:{}, forzar:{}, catProd:{}, pq:{}, ign:false, filtro:'todos', q:'', max:120, ev:[], edit:null };
var ACT_REGALO=/gratis|regalo|vasos?\b|shaker|dados|cooler|bolso|polo\b|abanico|gorra|wasska|bowl|sticker|chelerit/i;

/* ── almacenamiento local, por sede ── */
function _actSede(){ var e=document.getElementById('sb-sede'); return ((e&&e.textContent)||'sede').trim(); }
function _actKey(k){ return 'tada_act_'+_actSede()+'_'+k; }
function _actLeer(k,def){ try{ var v=localStorage.getItem(_actKey(k)); return v?JSON.parse(v):def; }catch(e){ return def; } }
function _actGuardarLocal(k,v){ try{ localStorage.setItem(_actKey(k),JSON.stringify(v)); return true; }catch(e){ return false; } }
/* las reglas se comparten entre todas las PCs de la sede (tabla tada_reglas); lo personal (alarma, historial) sigue en este navegador */
var ACT_COMP=['ov','umbral','umbralu','modo','modosku','minsku','frio','forzar','ign'];
function _actGuardar(k,v){
  var ok=_actGuardarLocal(k,v);
  if(ACT_COMP.indexOf(k)>=0) _actSubir(k,v);
  return ok;
}
function _actSubir(k,v,ya){
  var T=ACT._subT||(ACT._subT={}); clearTimeout(T[k]);
  var go=function(){ if(!S||!S.token) return; ACT._subiendo=(ACT._subiendo||0)+1;
    google.script.run.withSuccessHandler(function(r){ ACT._subiendo--; if(!r||!r.ok) showToast('Las reglas se guardaron solo en este navegador (sin conexión con el servidor).','err'); })
      .withFailureHandler(function(){ ACT._subiendo--; showToast('Las reglas se guardaron solo en este navegador (sin conexión con el servidor).','err'); }).guardarTadaRegla(S.token,k,v); };
  if(ya) go(); else T[k]=setTimeout(go,400);
}
/* iguala este navegador con el servidor; devuelve true si cambió algo. Si el servidor aún no tiene reglas de la sede, esta PC publica las suyas */
function _actAplicarReglas(rg){
  if(!rg||!rg.ok) return false;
  var s=rg.reglas||{}, cambio=false;
  if(!Object.keys(s).length){ ACT_COMP.forEach(function(k){ var v=_actLeer(k,null); if(v!==null) _actSubir(k,v,true); }); return false; }
  ACT_COMP.forEach(function(k){
    var vac=(k==='ign')?false:{}, sv=s[k]!==undefined?s[k]:vac, lv=_actLeer(k,null); if(lv===null) lv=vac;
    if(JSON.stringify(sv)!==JSON.stringify(lv)){ _actGuardarLocal(k,sv); cambio=true; }
  });
  return cambio;
}
function _actCargarReglas(){
  ACT.ov=_actLeer('ov',{})||{}; ACT.umbral=_actLeer('umbral',{})||{}; ACT.umbralU=_actLeer('umbralu',{})||{}; ACT.modo=_actLeer('modo',{})||{}; ACT.modoSku=_actLeer('modosku',{})||{}; ACT.minSku=_actLeer('minsku',{})||{}; ACT.frio=_actLeer('frio',{})||{}; ACT.forzar=_actLeer('forzar',{})||{}; ACT.ign=!!_actLeer('ign',false);
}
/* otra PC cambió las reglas: se traen y se redibuja */
function _actReglasVivo(){
  if(!S||!S.token||ACT._subiendo||!ACT.tada) return;
  google.script.run.withSuccessHandler(function(r){
    if(ACT._subiendo||!_actAplicarReglas(r)) return;
    _actCargarReglas(); _actCalcular();
    if(_actEnPag()){ if(_actOcupado()){ ACT._pendDibujo=true; } else { renderActivacion(); showToast('Las reglas se actualizaron desde otra PC.','ok'); } }
  }).withFailureHandler(function(){}).getTadaReglas(S.token);
}

/* ── normalización de nombres ── */
var _ACT_NC=new Map();   // memoria de normalizaciones: los mismos textos se normalizan miles de veces en cada recálculo
function _actNorm(s){
  s=String(s==null?'':s);
  var h=_ACT_NC.get(s); if(h!==undefined) return h;
  h=_actNormRaw(s); if(_ACT_NC.size>20000) _ACT_NC.clear(); _ACT_NC.set(s,h); return h;
}
function _actNormRaw(s){
  s=s.replace(/Ã­/g,'í').replace(/Ã±/g,'ñ').replace(/Ã³/g,'ó').replace(/Ã©/g,'é').replace(/Ã¡/g,'á').replace(/Ãº/g,'ú').replace(/Ã¼/g,'ü').replace(/Ã‘/g,'Ñ');
  try{ s=s.normalize('NFD').replace(/[̀-ͯ]/g,''); }catch(e){}
  s=s.toLowerCase().replace(/­/g,'');
  s=s.replace(/(\d)\s+(ml|lt|l|gr|g|kg|und|cm)\b/g,'$1$2');
  return s.replace(/[^a-z0-9()]+/g,' ').trim();
}
function _actSinPref(k){ return k.replace(/^\(\d+\)\s*/,''); }
function _actPref(k){ var m=k.match(/^\((\d+)\)\s*/); return m?parseInt(m[1],10):null; }

/* ── índice del Maestro de Bees ── */
function _actIndexar(){
  var ex={}, base={}, toks=[], tokIdx={};
  ACT.bees.forEach(function(b){
    if(!b.sku) return;
    var k=_actNorm(b.descripcion), bk=_actSinPref(k), e={ d:b.descripcion, sku:String(b.sku), factor:Number(b.factor)||1, pref:_actPref(k), k:k, bk:bk };
    if(!ex[k]) ex[k]=e;
    (base[bk]||(base[bk]=[])).push(e);
    var t=bk.split(' ').filter(function(x){ return x.length>1; }), s={}, n=0;
    t.forEach(function(x){ if(!s[x]){ s[x]=1; n++; (tokIdx[x]||(tokIdx[x]=[])).push(toks.length); } });
    toks.push({ e:e, t:t, s:s, n:n });   // s/n: palabras distintas; tokIdx: palabra -> posiciones, para no comparar con todo el Maestro
  });
  ACT.bx={ ex:ex, base:base, toks:toks, tokIdx:tokIdx, cache:new Map() };
}
function _actJaccard(a,b){
  var sa={}, i, inter=0, n=0; for(i=0;i<a.length;i++) sa[a[i]]=1;
  var sb={}; for(i=0;i<b.length;i++) sb[b[i]]=1;
  var ka=Object.keys(sa), kb=Object.keys(sb);
  ka.forEach(function(x){ if(sb[x]) inter++; });
  n=ka.length+kb.length-inter; return n?inter/n:0;
}
/* busca una descripción en el Maestro: exacta, con otro prefijo (n) o aproximada */
function _actBuscar(txt){
  var B=ACT.bx; if(!B) return null;
  var key=String(txt), h=B.cache.get(key); if(h!==undefined) return h;   // el resultado solo depende del Maestro: se recuerda hasta que se reindexe
  h=_actBuscarRaw(txt); B.cache.set(key,h); return h;
}
function _actBuscarRaw(txt){
  var B=ACT.bx;
  var k=_actNorm(txt), pref=_actPref(k), bk=_actSinPref(k);
  if(B.ex[k]) return { e:B.ex[k], tipo:'exacto', mult:1 };
  var lst=B.base[bk]||[];
  if(lst.length){
    var uno=lst.filter(function(x){ return x.pref===1||x.pref===null; })[0];
    if(pref!==null&&uno) return { e:uno, tipo:'prefijo', mult:pref };
    if(pref===null&&uno) return { e:uno, tipo:'exacto', mult:1 };
    return { e:lst[0], tipo:'aprox', mult:1 };
  }
  var tk=bk.split(' ').filter(function(x){ return x.length>1; }), mejor=null, mj=0;
  /* solo se comparan los productos que comparten alguna palabra (Jaccard > 0 lo exige) y se descartan los que por tamaño no pueden ganar;
     los candidatos van en el orden del Maestro, así el desempate es el mismo que recorriendo todo */
  var uq={}, uk=[]; tk.forEach(function(x){ if(!uq[x]){ uq[x]=1; uk.push(x); } });
  var cand=[], visto={}; uk.forEach(function(x){ (B.tokIdx[x]||[]).forEach(function(i){ if(!visto[i]){ visto[i]=1; cand.push(i); } }); });
  cand.sort(function(a,b){ return a-b; });
  var ka=uk.length;
  cand.forEach(function(i){
    var o=B.toks[i], kb=o.n; if(Math.min(ka,kb)/Math.max(ka,kb)<=mj) return;
    var inter=0; for(var q=0;q<ka;q++) if(o.s[uk[q]]) inter++;
    var j=inter/(ka+kb-inter); if(j>mj){ mj=j; mejor=o.e; }
  });
  if(mejor&&mj>=0.8) return { e:mejor, tipo:'aprox', mult:(pref!==null&&mejor.pref===null?pref:1) };
  return null;
}

/* hasta 3 descripciones parecidas del Maestro para un componente sin SKU */
function _actSugerir(txt){
  var B=ACT.bx; if(!B) return [];
  var k=_actNorm(txt), pref=_actPref(k), tk=_actSinPref(k).split(' ').filter(function(x){ return x.length>1; }), c=[];
  B.toks.forEach(function(o){ var j=_actJaccard(tk,o.t); if(j>=0.34) c.push({ e:o.e, j:j }); });
  c.sort(function(a,b){ return b.j-a.j; });
  return c.slice(0,3).map(function(x){ return { d:x.e.d, sku:x.e.sku, st:!!ACT.stk[x.e.sku], factor:x.e.factor*((pref!==null&&x.e.pref===null)?pref:1) }; });
}

/* ── componentes de un código de Tada ── */
function _actPiezas(d){
  var whole=_actBuscar(d);
  if(whole&&whole.tipo==='exacto') return [{ txt:d, m:whole }];
  return String(d).split(/\s\+\s/).map(function(p){ return { txt:p.trim(), m:_actBuscar(p) }; }).filter(function(p){ return p.txt; });
}
/* cada categoría se mide en packs completos (stock ÷ unidades por pack) o en unidades sueltas; el modo y el mínimo se guardan por separado */
function _actModo(cat,sku){ if(sku&&ACT.modoSku[sku]) return ACT.modoSku[sku]==='u'?'u':'p'; var m=ACT.modo[cat]; if((m===undefined||m==='')&&cat!=='CERVEZAS'&&cat!=='*') m=ACT.modo['*']; return m==='u'?'u':'p'; }
function _actNeed(cat,mm){
  var m=mm||_actModo(cat), st=m==='u'?ACT.umbralU:ACT.umbral, v=st[cat];
  if(v===undefined||v===null||v===''){ v=(cat==='CERVEZAS')?(m==='u'?1:4):((cat!=='*'&&st['*']!==undefined)?st['*']:1); }
  return Math.max(0,Number(v)||0);
}
function _actUni(m){ return m==='u'?'u.':'packs'; }
function _actEvaluar(row){
  var ov=ACT.ov[_actNorm(row.d)]||{}, oc=ov.c||{}, comps=[], falta=[], sin=0;
  _actPiezas(row.d).forEach(function(p){
    var pk=_actNorm(p.txt), o=oc[pk], c={ txt:p.txt, pk:pk, sku:'', factor:1, bees:'', tipo:'sin', ign:false, man:false };
    if(p.m){ c.sku=p.m.e.sku; c.factor=p.m.e.factor*p.m.mult; c.bees=p.m.e.d; c.tipo=p.m.tipo; }
    if(o){ c.man=true; if(o.sku!==undefined&&o.sku!==''){ c.sku=String(o.sku); c.tipo='manual'; c.bees=''; } if(o.factor) c.factor=Number(o.factor)||c.factor; if(o.ign) c.ign=true; }
    if(!c.sku&&!c.ign&&ACT.ign&&ACT_REGALO.test(p.txt)) { c.ign=true; c.auto=true; }
    comps.push(c);
  });
  (ov.extra||[]).forEach(function(x){ comps.push({ txt:'(agregado a mano)', pk:'', sku:String(x.sku), factor:Number(x.factor)||1, bees:'', tipo:'manual', ign:false, man:true, extra:true }); });
  comps.forEach(function(c){
    if(c.ign) return;
    if(!c.sku){ sin++; return; }
    var s=ACT.stk[c.sku]; c.cat=s?s.cat:''; c.desc=s?s.desc:''; c.enStock=!!s;
    if(!s){ sin++; c.noStock=true; return; }   // el SKU del Maestro no existe en el stock de la sede (ej. «CAJA»): se revisa a mano
    c.units=s?Math.max(0,s.stock):0; c.marca=s?s.marca:''; c.pk=s?s.pk:1; c.packs=Math.floor(c.units/c.pk); /* solo packs completos: un pack incompleto cuenta 0 */ c.modo=_actModo(c.cat,c.sku); c.propio=ACT.minSku[c.sku]!==undefined; c.need=c.propio?ACT.minSku[c.sku]:_actNeed(c.cat,c.modo); c.cant=c.modo==='u'?c.units:c.packs; var fr=ACT.frio[c.sku]; c.frio=!!(fr&&fr.solo); c.sinFrio=c.frio&&!fr.helado; c.ok=!c.sinFrio&&c.cant>=c.need&&c.units>=(c.factor||1);
    if(!c.ok) falta.push(c);
  });
  var forz=ACT.forzar[_actNorm(row.d)]||null, fon=!!forz&&forz.a==='on', ok=forz?fon:!falta.length, on=row.on===true, accion;
  if(forz) accion=(row.on===null||row.on===undefined)?(fon?'hay':'falta'):(fon?(on?'ok_on':'encender'):(on?'apagar':'ok_off'));   /* manual: manda sobre el stock */
  else if(sin>0) accion='revisar';
  else if(row.on===null||row.on===undefined) accion=ok?'hay':'falta';   // la tienda aún no subió el estado de Tada
  else if(ok) accion=on?'ok_on':'encender'; else accion=on?'apagar':'ok_off';
  return { comps:comps, falta:falta, sin:sin, ok:ok, accion:accion, forz:forz };
}
var ACT_ACC={ hay:['Hay stock de todo','a-si'], falta:['Falta stock','a-no'], apagar:['Apagar','a-no'], encender:['Encender','a-si'], revisar:['Revisar','a-rv'], ok_on:['Activo · sin cambio','a-ok'], ok_off:['Apagado · sin cambio','a-ok'] };

/* ── vigilancia en segundo plano: la alarma de «sin stock» funciona desde cualquier pantalla de la tienda ── */
function _actEnPag(){ return typeof CURRENT_PAGE!=='undefined'&&CURRENT_PAGE==='activacion'; }
function _actDibujaCarga(silent){
  if(silent&&!_actEnPag()){ ACT._pendDibujo=true; return; }
  _actGalQuitar(); renderActivacion();
}
function actVigilarIniciar(){
  if(!S||S.rol!=='store'||!S.token||ACT._vigTok===S.token) return;
  if(ACT._vigTok){ ACT.alarmas=[]; _actPendSync(); ACT.tada=null; ACT.stk={}; ACT.ev=[]; _actGalQuitar(); }   // otra sesión en la misma página
  ACT._vigTok=S.token;
  setTimeout(function(){ if(S&&S.token&&!ACT.tada&&!PAGE_LOADING['activacion']) loadActivacion(true); },2500);
}

/* ── carga de datos ── */
function loadActivacion(silent){
  if(!S||!S.token){ if(silent) return; errBox('activacion-root','Sin sesión activa. Recarga la página.','activacion'); PAGE_LOADING['activacion']=false; return; }
  var t=(REQ_TOKEN.activacion=(REQ_TOKEN.activacion||0)+1), res={ st:null, bb:null, tc:null, rg:null }, falta=4;
  var listo=function(){
    if(--falta>0||t!==REQ_TOKEN.activacion) return;
    if(!silent) PAGE_LOADING['activacion']=false;
    if(!res.st||!res.st.ok){ if(silent) return; errBox('activacion-root',(res.st&&res.st.error)||'No se pudo leer el stock','activacion'); return; }
    if(!res.bb||!res.bb.ok){ if(silent) return; errBox('activacion-root',(res.bb&&res.bb.error)||'No se pudo leer el Maestro de Bees','activacion'); return; }
    ACT.stk={}; var cs={};
    res.st.data.forEach(function(x){ ACT.stk[String(x.sku)]={ stock:Number(x.stock)||0, cat:x.categoria||'', marca:x.marca||'', desc:x.desc||'', pk:Math.max(1,Number(x.packs)||1) }; if(x.categoria) cs[x.categoria]=1; });
    ACT.cats=Object.keys(cs).sort();
    ACT.bees=res.bb.data||[]; _actIndexar();
    ACT.tada=null; ACT.ts=0; ACT.fechaDb='';
    if(res.tc&&res.tc.ok&&res.tc.filas.length){ ACT.tada=res.tc.filas; ACT.fechaDb=res.tc.fecha||''; }
    _actAplicarReglas(res.rg); _actCargarReglas(); _actCfgCargar();
    ACT.max=120; ACT.incl=false;
    if(!ACT.tada){   // sin lista propia: se usa la que viene incluida en la app
      fetch('data/tada_inventario.json').then(function(r){ if(!r.ok) throw new Error('sin lista'); return r.json(); })
        .then(function(j){ ACT.tada=j.filas; ACT.ts=0; ACT.incl=true; if(j.fecha) ACT_LISTA_FECHA=j.fecha; })
        .catch(function(){ ACT.tada=null; })
        .then(function(){ _actCalcular(); _actDibujaCarga(silent); ACT.upd=new Date(); _actVivoUi(); _actVivoIniciar(); });
      return;
    }
    _actCalcular(); _actDibujaCarga(silent); ACT.upd=new Date(); _actVivoUi(); _actVivoIniciar();
  };
  google.script.run.withSuccessHandler(function(r){ res.st=r; listo(); }).withFailureHandler(function(e){ res.st={ ok:false, error:e.message }; listo(); }).getStock(S.token);
  google.script.run.withSuccessHandler(function(r){ res.bb=r; listo(); }).withFailureHandler(function(e){ res.bb={ ok:false, error:e.message }; listo(); }).getMaestroMBEES(S.token);
  google.script.run.withSuccessHandler(function(r){ res.tc=r; listo(); }).withFailureHandler(function(){ res.tc=null; listo(); }).getTadaCatalogo(S.token);   // si falla, se usa la lista incluida
  google.script.run.withSuccessHandler(function(r){ res.rg=r; listo(); }).withFailureHandler(function(){ res.rg=null; listo(); }).getTadaReglas(S.token);   // si falla, se usan las guardadas en este navegador
}
function _actArmarEv(r){
  var v=_actEvaluar(r), cs={}, ms={};
  v.comps.forEach(function(c){ if(c.ign||!c.sku) return; if(c.cat) cs[c.cat]=1; if(c.marca) ms[c.marca]=1; });
  var hay=[_actNorm(r.d)]; v.comps.forEach(function(c){ if(c.sku) hay.push(_actNorm(c.sku)); if(c.desc) hay.push(_actNorm(c.desc)); if(c.bees) hay.push(_actNorm(c.bees)); });
  return { r:r, v:v, cats:Object.keys(cs), marcas:Object.keys(ms), hay:' '+hay.join(' | ')+' ' };
}
function _actCalcular(){ ACT.ev=(ACT.tada||[]).map(_actArmarEv); }
/* recalcula solo un código (p. ej. al marcarlo como apagado): marcar muchos ya no recalcula toda la lista cada vez */
function _actCalcularFila(r){
  for(var i=0;i<ACT.ev.length;i++) if(ACT.ev[i].r===r){ ACT.ev[i]=_actArmarEv(r); return; }
  _actCalcular();
}
/* filtros de categoría y marca: un código entra si alguno de sus componentes coincide */
/* la búsqueda mira la descripción de Tada y también el SKU y el nombre de cada componente enlazado; todas las palabras deben aparecer */
function _actCoincide(x,q){ var t=q.split(' '); for(var i=0;i<t.length;i++){ if(t[i]&&x.hay.indexOf(t[i])<0) return false; } return true; }
function _actPasaCM(x){ return (!ACT.fcat||x.cats.indexOf(ACT.fcat)>=0)&&(!ACT.fmarca||x.marcas.indexOf(ACT.fmarca)>=0); }

/* ── pantalla ── */
function _actFechaLinda(iso){ var m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m?m[3]+'/'+m[2]+'/'+m[1]:String(iso||''); }
function _actConteos(){ var c={ todos:0, apagar:0, encender:0, revisar:0, sin:0, hay:0, falta:0, obs:0 }; ACT.ev.forEach(function(x){ if(!_actPasaCM(x)) return; if(x.r.obs){ c.obs++; return; } c.todos++; var a=x.v.accion; if(a==='apagar') c.apagar++; else if(a==='encender') c.encender++; else if(a==='revisar') c.revisar++; else if(a==='hay') c.hay++; else if(a==='falta') c.falta++; else c.sin++; }); return c; }
function _actVisibles(){
  var q=_actNorm(ACT.q), f=ACT.filtro;
  return ACT.ev.filter(function(x){
    if(!_actPasaCM(x)) return false;
    if(f==='obs') return !!x.r.obs&&(!q||_actCoincide(x,q));
    if(x.r.obs) return false;
    var a=x.v.accion, rc=x.r.id!==undefined&&ACT.recien[x.r.id];
    if(f==='apagar'&&a!=='apagar'&&rc!=='apagar') return false; if(f==='encender'&&a!=='encender'&&rc!=='encender') return false; if(f==='revisar'&&a!=='revisar') return false; if(f==='hay'&&a!=='hay') return false; if(f==='falta'&&a!=='falta') return false;
    if(f==='sin'&&(a!=='ok_on'&&a!=='ok_off')) return false;
    if(q&&!_actCoincide(x,q)) return false; return true; });
}
/* ── parte superior: estado de la lista y reglas ── */
function _actHoyLima(){ return new Date().toLocaleDateString('en-CA',{timeZone:'America/Lima'}); }
function _actDiasDesde(iso){ var a=Date.parse(String(iso||'').slice(0,10)+'T00:00:00Z'), b=Date.parse(_actHoyLima()+'T00:00:00Z'); return isNaN(a)?null:Math.max(0,Math.round((b-a)/86400000)); }
/* cuántos códigos usan cada categoría (por sus componentes ya resueltos) */
function _actCatCuentas(){
  var cat={}, cerv=0;
  var vivos=0; ACT.ev.forEach(function(x){ if(x.r.obs) return; vivos++; var s={}; x.v.comps.forEach(function(c){ if(!c.ign&&c.sku&&!c.noStock&&c.cat) s[c.cat]=1; }); Object.keys(s).forEach(function(k){ cat[k]=(cat[k]||0)+1; }); if(s['CERVEZAS']) cerv++; });
  return { cat:cat, cerv:cerv, resto:vivos-cerv };
}
function _actRegalosN(){
  var u={}; ACT.ev.forEach(function(x){ if(x.r.obs) return; x.v.comps.forEach(function(c){ if(c.auto||(!c.sku&&!c.ign&&ACT_REGALO.test(c.txt))) u[_actNorm(c.txt)]=1; }); }); return Object.keys(u).length;
}
function _actStepHtml(k,v,sm){ return '<div class="act-step'+(sm?' sm':'')+'" data-k="'+esc(k)+'"><button type="button" aria-label="Menos" onclick="actStep(this,-1)">−</button><output>'+v+'</output><button type="button" aria-label="Más" onclick="actStep(this,1)">+</button></div>'; }
function _actModoHtml(k){ var m=_actModo(k); return '<div class="act-md" role="group" aria-label="Medir en" data-k="'+esc(k)+'"><button type="button" class="'+(m==='p'?'on':'')+'" aria-pressed="'+(m==='p')+'" onclick="actModo(this,\'p\')">Packs</button><button type="button" class="'+(m==='u'?'on':'')+'" aria-pressed="'+(m==='u')+'" onclick="actModo(this,\'u\')">Unid.</button></div>'; }
/* productos de una categoría (los SKU que usan los códigos de Tada) y su modo propio: Auto = como la categoría */
function _actProdsCat(k){
  if(!ACT._pc||ACT._pc.ev!==ACT.ev){   /* un solo recorrido para todas las categorías; se rehace cuando cambia el cálculo */
    var por={}; ACT.ev.forEach(function(x){ if(x.r.obs) return; x.v.comps.forEach(function(c){ if(c.ign||!c.sku||c.noStock||!c.cat) return; var m=por[c.cat]||(por[c.cat]={}); if(!m[c.sku]) m[c.sku]={ sku:c.sku, n:c.desc||c.bees||c.txt, u:c.units, pk:c.pk }; }); });
    Object.keys(por).forEach(function(cat){ por[cat]=Object.keys(por[cat]).map(function(q){ return por[cat][q]; }).sort(function(a,b){ return String(a.n).localeCompare(String(b.n),'es'); }); });
    ACT._pc={ ev:ACT.ev, por:por };
  }
  return ACT._pc.por[k]||[];
}
function _actProdRows(k){
  var q=_actNorm(ACT.pq[k]||''), cm=_actModo(k);
  var l=_actProdsCat(k).filter(function(p){ return !q||_actNorm(p.n+' '+p.sku).indexOf(q)>=0; });
  if(!l.length) return '<div class="act-pr-v">Ningún producto con ese texto.</div>';
  return l.map(function(p){
    var o=ACT.modoSku[p.sku]||'a', bt=function(v,t){ return '<button type="button" class="'+(o===v?'on':'')+'" aria-pressed="'+(o===v)+'" onclick="actModoSku(this,\''+v+'\')">'+t+'</button>'; };
    var propio=ACT.minSku[p.sku]!==undefined, mn=propio?ACT.minSku[p.sku]:_actNeed(k,_actModo(k,p.sku));
    return '<div class="act-pr" data-sku="'+esc(p.sku)+'"><div class="n">'+esc(p.n)+'<small>SKU '+esc(p.sku)+' · stock '+p.u+' u. · pack de '+p.pk+'</small></div>'+
      '<div class="act-pc"><button type="button" class="act-fzs'+(ACT.frio[p.sku]&&ACT.frio[p.sku].solo?' on':'')+'" aria-pressed="'+!!(ACT.frio[p.sku]&&ACT.frio[p.sku].solo)+'" title="Solo se vende helado: si no hay helado, el código se apaga aunque haya stock" onclick="actFrioSolo(this)">Solo helado</button><div class="act-pmin"><span class="l">Mín.</span><div class="act-step sm"><button type="button" aria-label="Menos" onclick="actMinSku(this,-1)">−</button><output'+(propio?'':' class="auto"')+'>'+mn+'</output><button type="button" aria-label="Más" onclick="actMinSku(this,1)">+</button></div><button type="button" class="act-pmr" title="Volver al mínimo de la categoría" onclick="actMinSkuAuto(this)"'+(propio?'':' hidden')+'>auto</button></div>'+
      '<div class="act-md sm" role="group" aria-label="Medir en">'+bt('a','Auto')+bt('p','Packs')+bt('u','Unid.')+'</div></div></div>';
  }).join('');
}
function _actProdsHtml(k){
  return '<div class="act-pr-h"><input class="inp" type="search" placeholder="Buscar producto de '+esc(k)+'…" aria-label="Buscar producto" value="'+esc(ACT.pq[k]||'')+'" oninput="actProdQ(this,this.value)"><small>Auto sigue a la categoría ('+(_actModo(k)==='u'?'Unid.':'Packs')+'). Mínimo de la categoría en packs: <b>'+_actNeed(k,'p')+'</b> · en unidades: <b>'+_actNeed(k,'u')+'</b>. Cada producto puede tener su propio <b>Mín.</b> (por ejemplo 1 para los de poca salida).</small></div><div class="act-pr-l">'+_actProdRows(k)+'</div>';
}
function actProdTog(btn){ var k=btn.closest('.act-cat').getAttribute('data-k'); ACT.catProd[k]=!ACT.catProd[k]; renderActivacion(); }
function actProdQ(inp,v){ var w=inp.closest('.act-prods'), k=w.getAttribute('data-k'); ACT.pq[k]=v; w.querySelector('.act-pr-l').innerHTML=_actProdRows(k); }
function actModoSku(btn,m){
  var w=btn.closest('.act-pr'), k=btn.closest('.act-prods').getAttribute('data-k'), sku=w.getAttribute('data-sku');
  if(m==='a') delete ACT.modoSku[sku]; else ACT.modoSku[sku]=m;
  _actGuardar('modosku',ACT.modoSku); _actCalcular();
  Array.prototype.forEach.call(w.querySelectorAll('.act-md button'),function(b,i){ var on=['a','p','u'][i]===m; b.classList.toggle('on',on); b.setAttribute('aria-pressed',on); });
  _actMinSkuUi(w,k,sku); _actLista(); _actFlash();
}
function _actProdsN(k){ return _actProdsCat(k).filter(function(q){ return ACT.modoSku[q.sku]||ACT.minSku[q.sku]!==undefined||(ACT.frio[q.sku]&&ACT.frio[q.sku].solo); }).length; }
/* refresca el mínimo mostrado en la fila y la insignia del botón «Productos» */
function _actMinSkuUi(w,k,sku){
  var propio=ACT.minSku[sku]!==undefined, o=w.querySelector('.act-pmin output'), r=w.querySelector('.act-pmr');
  if(o){ o.textContent=propio?ACT.minSku[sku]:_actNeed(k,_actModo(k,sku)); o.classList.toggle('auto',!propio); }
  if(r) r.hidden=!propio;
  var host=w.closest('.act-prods'), pb=host&&host.previousElementSibling&&host.previousElementSibling.querySelector('.act-pb'), np=_actProdsN(k);
  if(pb) pb.innerHTML='Productos'+(np?' <i>'+np+'</i>':'');
}
/* «solo helado»: el producto solo se vende frío; con «no hay helado» sus códigos pasan a Apagar aunque haya stock */
function actFrioSolo(btn){
  var w=btn.closest('.act-pr'), k=btn.closest('.act-prods').getAttribute('data-k'), sku=w.getAttribute('data-sku'), f=ACT.frio[sku];
  if(f&&f.solo) delete ACT.frio[sku]; else ACT.frio[sku]={ solo:true, helado:true };
  _actGuardar('frio',ACT.frio); _actCalcular();
  var on=!!ACT.frio[sku]; btn.classList.toggle('on',on); btn.setAttribute('aria-pressed',on?'true':'false');
  _actMinSkuUi(w,k,sku); _actLista(); _actFlash();
}
function actFrioTog(sku){
  var f=ACT.frio[sku]; if(!f||!f.solo) return;
  f.helado=!f.helado; _actGuardar('frio',ACT.frio); _actCalcular(); _actLista(); _actFlash();
  var n=''; ACT.ev.some(function(x){ return x.v.comps.some(function(c){ if(c.sku===sku){ n=c.desc||c.bees||c.txt; return true; } return false; }); });
  showToast(f.helado?'Hay helado: '+String(n).slice(0,50):'Sin helado: '+String(n).slice(0,50)+'. Sus códigos pasan a Apagar.',f.helado?'ok':'err');
}
/* mínimo propio de un producto (en su modo: packs o unidades); «auto» vuelve al de la categoría */
function actMinSku(btn,d){
  var w=btn.closest('.act-pr'), k=btn.closest('.act-prods').getAttribute('data-k'), sku=w.getAttribute('data-sku');
  var cur=ACT.minSku[sku]!==undefined?ACT.minSku[sku]:_actNeed(k,_actModo(k,sku));
  ACT.minSku[sku]=Math.max(0,Math.min(99,cur+d)); _actGuardar('minsku',ACT.minSku); _actCalcular();
  _actMinSkuUi(w,k,sku); _actLista(); _actFlash();
}
function actMinSkuAuto(btn){
  var w=btn.closest('.act-pr'), k=btn.closest('.act-prods').getAttribute('data-k'), sku=w.getAttribute('data-sku');
  delete ACT.minSku[sku]; _actGuardar('minsku',ACT.minSku); _actCalcular();
  _actMinSkuUi(w,k,sku); _actLista(); _actFlash();
}
function _actTopHtml(){
  var tienda=_actSede(), todas=ACT.tada||[], vivas=todas.filter(function(r){ return !r.obs; }), n=vivas.length, nobs=todas.length-n, cc=_actCatCuentas();
  var act=vivas.filter(function(r){ return r.on===true; }).length, apa=vivas.filter(function(r){ return r.on===false; }).length, sd=n-act-apa;
  var meta=n?'<span><em>'+n+'</em> códigos</span>'+(sd===n?'<span>Estado en Tada: sin dato</span>':'<span><em>'+act+'</em> activos en Tada</span><span><em>'+apa+'</em> apagados</span>')+(nobs?'<span><em>'+nobs+'</em> obsoletos</span>':''):'<span>Aún no hay lista. Sube el CSV o Excel con las columnas «Descripcion en Tada» y «Estado en Tada».</span>';
  var otras=Object.keys(cc.cat).sort(function(a,b){ return a==='CERVEZAS'?-1:b==='CERVEZAS'?1:cc.cat[b]-cc.cat[a]; });   /* Cervezas también tiene su lista de productos (su regla se edita arriba) */
  var filas=otras.map(function(k){ var ex=ACT.umbral[k]!==undefined; var np=_actProdsN(k), ab=!!ACT.catProd[k]; return '<div class="act-cat" data-k="'+esc(k)+'"><span>'+esc(k)+'</span><small>'+cc.cat[k]+(cc.cat[k]===1?' código':' códigos')+'</small><button type="button" class="act-pb'+(ab?' on':'')+'" aria-expanded="'+ab+'" onclick="actProdTog(this)">Productos'+(np?' <i>'+np+'</i>':'')+'</button>'+(k==='CERVEZAS'?'<span class="act-cv">su regla está arriba</span><span></span>':_actModoHtml(k)+_actStepHtml(k,_actNeed(k),true))+'</div>'+(ab?'<div class="act-prods" data-k="'+esc(k)+'">'+_actProdsHtml(k)+'</div>':''); }).join('');
  var reg=_actRegalosN();
  return _actAlarmaHtml()+'<section class="sal2-pnl act-strip" aria-label="Lista de Tada"><div class="act-ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg></div>'+
      '<div class="act-st"><div><b>Lista de Tada</b> · '+esc(tienda)+'</div><div class="act-meta">'+meta+'</div></div>'+
      '<div class="act-bt"><div class="act-fw"><button type="button" class="btn btn-ghost btn-sm" id="act-snd" aria-haspopup="dialog" aria-expanded="'+(ACT.almPop?'true':'false')+'" aria-controls="act-alm" onclick="actAlmPop(event)">'+_actAlmTxt()+'</button>'+_actAlmPanel()+'</div>'+(n&&!ACT.incl?'<button type="button" class="btn btn-ghost btn-sm" onclick="actAgregarUno()">Agregar uno</button>':'')+'<label class="btn btn-primary btn-sm act-file">'+(n&&!ACT.incl?'Agregar productos':'Cargar lista de Tada')+'<input type="file" id="act-file" accept=".csv,.xlsx,.xls,text/csv" style="display:none" onchange="actCargar(this.files[0]);this.value=\'\'"></label></div></section>'+
    '<section class="sal2-pnl act-rules" aria-label="Reglas"><div class="act-rl"><span>Reglas:</span><span>Cervezas <b id="act-rs-c">'+_actNeed('CERVEZAS')+' '+_actUni(_actModo('CERVEZAS'))+'</b></span><i class="act-sep"></i><span>Resto <b id="act-rs-r">'+_actNeed('*')+' '+_actUni(_actModo('*'))+'</b></span><i class="act-sep"></i><span>Regalos: <b id="act-rs-g">'+(ACT.ign?'se ignoran':'se evalúan')+'</b></span><span class="act-saved" id="act-saved" role="status">Guardado ✓</span><span class="act-sp"></span>'+
      '<button type="button" class="btn btn-ghost btn-sm" id="act-rl-b" aria-expanded="'+(ACT.reglasAbierto?'true':'false')+'" aria-controls="act-rl-ed" title="Cada categoría se mide en packs completos (stock ÷ unidades por pack del SKU) o en unidades sueltas. Todos los componentes deben llegar al mínimo." onclick="actReglas()">'+(ACT.reglasAbierto?'Cerrar':'Editar reglas')+'</button></div>'+
      '<div class="act-rl-ed'+(ACT.reglasAbierto?' on':'')+'" id="act-rl-ed"><div class="act-main">'+
        '<div class="act-rule"><div class="n"><b>Cervezas</b><small>'+cc.cerv+' códigos</small></div><div class="act-ctl">'+_actModoHtml('CERVEZAS')+_actStepHtml('CERVEZAS',_actNeed('CERVEZAS'))+'</div></div>'+
        '<div class="act-rule"><div class="n"><b>Resto de categorías</b><small>'+cc.resto+' códigos</small></div><div class="act-ctl">'+_actModoHtml('*')+_actStepHtml('*',_actNeed('*'))+'</div></div>'+
        '<div class="act-rule g"><div class="n"><b>Ignorar regalos sin SKU</b><small>Polo, vasos, shaker, cooler… · '+(reg?'afectaría a '+reg+(reg===1?' componente':' componentes'):'ninguno por ahora')+'</small></div><button type="button" class="act-sw" id="act-sw" role="switch" aria-checked="'+(ACT.ign?'true':'false')+'" aria-label="Ignorar regalos y accesorios sin SKU" onclick="actIgnorar(this.getAttribute(\'aria-checked\')!==\'true\')"></button></div>'+
        (otras.length?'<button type="button" class="act-dis" id="act-dis" aria-expanded="'+(ACT.catAbierto?'true':'false')+'" aria-controls="act-cats" onclick="actCats()"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>Por categoría <span>· '+otras.length+' más</span></button>':'')+
      '</div>'+
      '<div class="act-cats'+(ACT.catAbierto?' on':'')+'" id="act-cats">'+filas+'</div></div></section>';
}
function renderActivacion(){
  var root=document.getElementById('activacion-root'); if(!root) return;
  root.innerHTML='<div class="act-wrap">'+_actTopHtml()+'<div id="act-lista"></div></div>';
  _actLista(); _actVivoUi(); _actListenersUI();
}
/* cierre de menús y panel de filtros al hacer clic fuera o con Escape (se registra una sola vez) */
function _actListenersUI(){
  if(ACT._lui) return; ACT._lui=true;
  document.addEventListener('click',function(){ _actCerrarMenus(); if(ACT.pop) actPopCerrar(); if(ACT.almPop) actAlmCerrar(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ if(document.getElementById('act-tada')){ actTadaCerrar(); return; } _actCerrarMenus(); if(ACT.pop) actPopCerrar(); if(ACT.almPop) actAlmCerrar(); } });
}
function _actCerrarMenus(){ Array.prototype.forEach.call(document.querySelectorAll('.act-menu.on'),function(m){ m.classList.remove('on'); }); }
function actMenu(e,k){ e.stopPropagation(); var m=document.getElementById('act-mn-'+k), on=m&&!m.classList.contains('on'); _actCerrarMenus(); if(on) m.classList.add('on'); }
function actReglas(){
  ACT.reglasAbierto=!ACT.reglasAbierto;
  var e=document.getElementById('act-rl-ed'), b=document.getElementById('act-rl-b');
  if(e) e.classList.toggle('on',ACT.reglasAbierto); if(b){ b.setAttribute('aria-expanded',ACT.reglasAbierto?'true':'false'); b.textContent=ACT.reglasAbierto?'Cerrar':'Editar reglas'; }
}
function _actResumenReglas(){
  var c=document.getElementById('act-rs-c'), r=document.getElementById('act-rs-r'), g=document.getElementById('act-rs-g');
  if(c) c.textContent=_actNeed('CERVEZAS')+' '+_actUni(_actModo('CERVEZAS')); if(r) r.textContent=_actNeed('*')+' '+_actUni(_actModo('*')); if(g) g.textContent=ACT.ign?'se ignoran':'se evalúan';
}
function _actFlash(){ var e=document.getElementById('act-saved'); if(!e) return; e.classList.add('on'); clearTimeout(ACT._ft); ACT._ft=setTimeout(function(){ e.classList.remove('on'); },1400); }
/* − / + de las reglas: guarda en este navegador y recalcula sin redibujar la parte superior */
function actStep(btn,d){
  var st=btn.closest('.act-step'), k=st.getAttribute('data-k'), out=st.querySelector('output');
  var v=Math.max(0,Math.min(99,(parseInt(out.textContent,10)||0)+d)); out.textContent=v;
  if(_actModo(k)==='u'){ ACT.umbralU[k]=v; _actGuardar('umbralu',ACT.umbralU); } else { ACT.umbral[k]=v; _actGuardar('umbral',ACT.umbral); } _actCalcular();
  if(k==='*'){ Array.prototype.forEach.call(document.querySelectorAll('.act-cat .act-step'),function(s){ s.querySelector('output').textContent=_actNeed(s.getAttribute('data-k')); }); }
  _actResumenReglas(); _actLista(); _actFlash();
}
/* cambiar entre packs y unidades de una categoría (o de «Resto») */
function actModo(btn,m){
  var k=btn.closest('.act-md').getAttribute('data-k'); if(_actModo(k)===m) return;
  ACT.modo[k]=m; _actGuardar('modo',ACT.modo); _actCalcular(); renderActivacion(); _actFlash();
}
function actCats(){
  ACT.catAbierto=!ACT.catAbierto;
  var b=document.getElementById('act-dis'), c=document.getElementById('act-cats');
  if(b) b.setAttribute('aria-expanded',ACT.catAbierto?'true':'false'); if(c) c.classList.toggle('on',ACT.catAbierto);
}
function _actRiel(x){ var a=x.v.accion; if(x.r.id!==undefined&&ACT.recien[x.r.id]) return 'ok'; if(a==='apagar'||a==='falta') return 'no'; if(a==='encender'||a==='hay') return 'si'; if(a==='revisar') return 'rv'; return 'nd'; }
function _actForzHtml(x){ var f=x.v.forz; if(!f) return ''; var on=f.a==='on'; return '<span class="act-fo'+(on?' on':'')+'" title="'+(on?'Encendido':'Apagado')+' por ti'+(f.u?' ('+esc(f.u)+')':'')+'. Manda sobre el stock hasta que lo quites.">'+(on?'Encendido':'Apagado')+' manual · '+esc(f.m)+'</span>'; }
function _actPillHtml(x){ var n=x.r.on===null||x.r.on===undefined; return '<span class="act-on '+(n?'nd':x.r.on?'si':'no')+'">'+(n?'Sin dato':x.r.on?'Activo en Tada':'Apagado en Tada')+'</span>'; }
function _actElegible(x){ return x.r.id!==undefined&&!ACT.recien[x.r.id]&&(ACT.filtro==='obs'?!!x.r.obs:!x.r.obs); }
/* «Marcar como apagados/encendidos» solo en esas dos pestañas y para códigos con esa propuesta */
function _actMarcable(x){ return (ACT.filtro==='apagar'||ACT.filtro==='encender')&&(x.v.accion==='apagar'||x.v.accion==='encender'); }
function _actChkHtml(x){ return _actElegible(x)?'<input type="checkbox" class="act-chk" aria-label="Seleccionar" '+(ACT.sel[x.r.id]?'checked':'')+' onchange="actSel('+x.r.id+',this.checked)">':''; }
function _actAccionHtml(x){
  var v=x.v, a=ACT_ACC[v.accion], id=x.r.id, rc=id!==undefined&&ACT.recien[id], h='';
  var hecho=x.r.cuando?'<span class="act-done">'+(x.r.on===false?'Apagado':'Encendido')+' ✓ '+esc(x.r.quien||'')+' · '+_actHora(x.r.cuando)+'</span>':'';
  if(rc) h='<span class="act-a a-si">'+(x.r.on===false?'Apagado':'Encendido')+' ✓</span>'+hecho+'<button class="btn btn-ghost btn-sm" onclick="actDeshacer('+id+')">Deshacer</button>';
  else if(id!==undefined&&v.accion==='apagar') h='<button class="btn btn-primary btn-sm act-go" onclick="actMarcar('+id+',false)">Ya lo apagué</button>';
  else if(id!==undefined&&v.accion==='encender') h='<button class="btn btn-primary btn-sm act-go" onclick="actMarcar('+id+',true)">Ya lo encendí</button>';
  else h='<span class="act-a '+a[1]+'">'+a[0]+'</span>'+hecho;
  var i=ACT.ev.indexOf(x), k=id!==undefined?id:'i'+i;
  return h+'<div class="act-mw"><button type="button" class="act-ico" aria-label="Más acciones" aria-haspopup="menu" onclick="actMenu(event,\''+k+'\')"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>'+
    '<div class="act-menu" id="act-mn-'+k+'" role="menu" onclick="event.stopPropagation()"><button type="button" role="menuitem" onclick="actEditar('+i+')">Editar componentes</button>'+(x.v.forz?'<button type="button" role="menuitem" onclick="actForzarQuitar('+i+')">Quitar '+(x.v.forz.a==='on'?'encendido':'apagado')+' manual</button>':'')+(!x.v.forz||x.v.forz.a==='on'?'<button type="button" role="menuitem" onclick="actForzar('+i+',\'off\')">Apagar por un motivo…</button>':'')+(!x.v.forz||x.v.forz.a!=='on'?'<button type="button" role="menuitem" onclick="actForzar('+i+',\'on\')">Encender por un motivo…</button>':'')+(id!==undefined?'<button type="button" role="menuitem" class="dg" onclick="actObsoleto('+id+',true)">Marcar obsoleto</button>':'')+'</div></div>';
}
function _actFilaObsHtml(x){
  var id=x.r.id;
  return '<div class="act-r" data-id="'+(id===undefined?'':id)+'" data-r="nd"><div class="act-k">'+_actChkHtml(x)+'</div>'+
    '<div class="act-d">'+esc(x.r.d)+'<small>'+(x.r.p?'S/ '+esc(x.r.p)+' · ':'')+'<span class="act-on nd">Obsoleto</span></small></div>'+
    '<div class="act-cs"><div class="act-cp ig"><span class="n">Ya no se vende · desde '+_actHora(x.r.obsCuando)+(x.r.obsQuien?' · marcado por '+esc(x.r.obsQuien):'')+'</span><em></em></div></div>'+
    '<div class="act-bs"><button class="btn btn-ghost btn-sm" onclick="actObsoleto('+id+',false)">Restaurar</button></div></div>';
}
function _actFilaHtml(x){
  if(x.r.obs) return _actFilaObsHtml(x);
  var id=x.r.id, rc=id!==undefined&&ACT.recien[id];
  return '<div class="act-r'+(rc?' act-ok':'')+'" data-id="'+(id===undefined?'':id)+'" data-r="'+_actRiel(x)+'">'+
    '<div class="act-k">'+_actChkHtml(x)+'</div>'+
    '<div class="act-d">'+esc(x.r.d)+'<small>'+(x.r.p?'S/ '+esc(x.r.p)+' · ':'')+_actPillHtml(x)+_actForzHtml(x)+'</small></div>'+
    '<div class="act-cs">'+x.v.comps.map(_actCompHtml).join('')+'</div>'+
    '<div class="act-bs">'+_actAccionHtml(x)+'</div></div>';
}
function _actSegs(c){
  var seg=[['todos','Todos',c.todos]];
  if(c.hay||c.falta) seg.push(['falta','Falta stock',c.falta],['hay','Hay stock',c.hay]);
  if(c.apagar||c.encender||c.sin||!(c.hay||c.falta)) seg.push(['apagar','Apagar',c.apagar],['encender','Encender',c.encender]);
  seg.push(['revisar','Revisar',c.revisar]);
  if(c.sin||!(c.hay||c.falta)) seg.push(['sin','Sin cambio',c.sin]);
  seg.push(['obs','Obsoletos',c.obs]);
  return seg;
}
/* opciones de categoría y marca con cuántos códigos tiene cada una (la marca depende de la categoría elegida) */
function _actOpcionesCM(){
  var cats={}, marcas={};
  ACT.ev.forEach(function(x){
    if(x.r.obs) return;
    x.cats.forEach(function(k){ if(!ACT.fmarca||x.marcas.indexOf(ACT.fmarca)>=0) cats[k]=(cats[k]||0)+1; });
    if(!ACT.fcat||x.cats.indexOf(ACT.fcat)>=0) x.marcas.forEach(function(k){ marcas[k]=(marcas[k]||0)+1; });
  });
  return { cats:cats, marcas:marcas };
}
function _actFiltrosCM(){
  var o=_actOpcionesCM(), ck=Object.keys(o.cats).sort(), mk=Object.keys(o.marcas).sort(), n=(ACT.fcat?1:0)+(ACT.fmarca?1:0);
  var opt=function(m,k,sel){ return '<option value="'+esc(k)+'"'+(k===sel?' selected':'')+'>'+esc(k)+' ('+m[k]+')</option>'; };
  return '<div class="act-fw'+(n?' has':'')+'"><button type="button" class="btn btn-ghost" id="act-fb" aria-expanded="'+(ACT.pop?'true':'false')+'" aria-controls="act-pop" onclick="actPop(event)">Filtros</button><span class="act-bd">'+n+'</span>'+
    '<div class="act-pop'+(ACT.pop?' on':'')+'" id="act-pop" role="dialog" aria-label="Filtros" onclick="event.stopPropagation()">'+
      '<label for="act-fc">Categoría</label><select class="inp filter-select" id="act-fc" onchange="actFcat(this.value)"><option value="">Todas las categorías</option>'+ck.map(function(k){ return opt(o.cats,k,ACT.fcat); }).join('')+'</select>'+
      '<label for="act-fm">Marca</label><select class="inp filter-select" id="act-fm" onchange="actFmarca(this.value)"><option value="">Todas las marcas</option>'+mk.map(function(k){ return opt(o.marcas,k,ACT.fmarca); }).join('')+'</select>'+
      '<div class="act-pop-f"><button type="button" class="btn btn-ghost btn-sm" onclick="actLimpiarCM()">Quitar filtros</button><button type="button" class="btn btn-primary btn-sm" onclick="actPopCerrar()">Listo</button></div></div></div>';
}
function actPop(e){ e.stopPropagation(); _actCerrarMenus(); ACT.pop=!ACT.pop; var p=document.getElementById('act-pop'), b=document.getElementById('act-fb'); if(p) p.classList.toggle('on',ACT.pop); if(b) b.setAttribute('aria-expanded',ACT.pop?'true':'false'); }
function actPopCerrar(){ ACT.pop=false; var p=document.getElementById('act-pop'), b=document.getElementById('act-fb'); if(p) p.classList.remove('on'); if(b) b.setAttribute('aria-expanded','false'); }
function actFcat(v){ ACT.fcat=v; if(ACT.fmarca&&_actOpcionesCM().marcas[ACT.fmarca]===undefined) ACT.fmarca=''; ACT.sel={}; ACT.max=120; _actLista(); }
function actFmarca(v){ ACT.fmarca=v; if(ACT.fcat&&_actOpcionesCM().cats[ACT.fcat]===undefined) ACT.fcat=''; ACT.sel={}; ACT.max=120; _actLista(); }
function actLimpiarCM(){ ACT.fcat=''; ACT.fmarca=''; ACT.sel={}; ACT.max=120; _actLista(); }
function _actLista(){
  var el=document.getElementById('act-lista'); if(!el) return;
  if(!ACT.tada||!ACT.tada.length){ el.innerHTML='<div class="empty"><div style="font-size:14px;font-weight:600;color:var(--text2)">Carga la lista de Tada para empezar</div><div style="font-size:13px;color:var(--text3);max-width:420px;text-align:center">Descarga el inventario de Tada Delivery a CSV y súbelo aquí. Luego verás qué códigos conviene apagar o encender según tu stock.</div></div>'; return; }
  var c=_actConteos(), vis=_actVisibles(), todoSel=vis.some(_actElegible);
  var tono=function(k){ return (k==='apagar'||k==='falta')?' no':(k==='encender'||k==='hay')?' si':(k==='revisar')?' rv':''; };
  var h='<section class="sal2-pnl act-tb2" id="act-tb2"><div class="act-seg" role="group" aria-label="Estado">'+_actSegs(c).map(function(sg){ return '<button type="button" class="act-chip'+tono(sg[0])+(ACT.filtro===sg[0]?' on':'')+'" aria-pressed="'+(ACT.filtro===sg[0])+'" onclick="actFiltro(\''+sg[0]+'\')">'+sg[1]+' <i data-c="'+sg[0]+'">'+sg[2]+'</i></button>'; }).join('')+'</div>'+
    '<label class="act-srch"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input placeholder="Buscar por descripción, SKU o producto…" aria-label="Buscar" autocomplete="off" value="'+esc(ACT.q)+'" oninput="actBuscarQ(this.value)"></label>'+
    _actFiltrosCM()+
    ((ACT.filtro==='apagar'&&c.apagar>0)||(ACT.filtro==='encender'&&c.encender>0)?'<button type="button" class="btn btn-primary act-tadab" id="act-tadab" onclick="actTadaAbrir()">'+_actTadaBtnTxt()+'</button>':'')+
    '<span class="act-cnt" id="act-cnt">'+vis.length+' de '+c.todos+'</span>'+
    '<div class="act-selbar" id="act-sel"><b id="act-sel-n"></b><span class="act-sp"></span><button type="button" class="btn btn-ghost btn-sm" onclick="actSelCancelar()">Cancelar</button><div class="act-mw" id="act-sel-mw"><button type="button" class="btn btn-ghost btn-sm" aria-haspopup="menu" onclick="actMenu(event,\'sel\')">Más <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><div class="act-menu" id="act-mn-sel" role="menu"><button type="button" role="menuitem" id="act-sel-o" onclick="actObsoletoSel()">Marcar obsoleto</button><button type="button" role="menuitem" id="act-sel-f" onclick="actForzarSel(\'off\')">Apagar por un motivo</button><button type="button" role="menuitem" id="act-sel-e" onclick="actForzarSel(\'on\')">Encender por un motivo</button></div></div><button type="button" class="btn btn-ghost btn-sm" id="act-sel-b" onclick="actMarcarSel()">Solo registrar</button><button type="button" class="btn btn-primary btn-sm" id="act-sel-t" onclick="actTadaAbrir()">Activar en Tada</button><button type="button" class="btn btn-primary btn-sm" id="act-sel-r" onclick="actObsoletoSel()" style="display:none">Restaurar</button></div></section>'+
    ((ACT.filtro==='obs'||c.hay||c.falta)?'<div class="act-nota">'+(ACT.filtro==='obs'?'<b>Productos obsoletos:</b> ya no se venden. No entran en las propuestas de apagar o encender. Con «Restaurar» vuelven a la lista normal. Aplica a las tres sedes. ':'')+((c.hay||c.falta)?'<b>Esta sede aún no tiene el estado de Tada.</b> Cuando marques cada código como apagado o encendido aquí, se irá completando.':'')+'</div>':'')+
    '<div class="act-tb"><div class="act-th"><span class="act-k">'+(todoSel?'<input type="checkbox" class="act-chk" id="act-all" aria-label="Seleccionar todos" onchange="actSelTodos(this.checked)">':'')+'</span><span>Código de Tada</span><span>'+(ACT.filtro==='obs'?'Detalle':'Componentes y stock')+'</span><span></span></div><div id="act-rows">';
  vis.slice(0,ACT.max).forEach(function(x){ h+=_actFilaHtml(x); });
  if(vis.length>ACT.max) h+='<div class="act-mas"><button class="btn btn-ghost btn-sm" onclick="actMas()">Mostrar más ('+(vis.length-ACT.max)+' restantes)</button></div>';
  if(!vis.length) h+='<div class="act-mas" style="color:var(--text3)">Nada que mostrar con este filtro.</div>';
  el.innerHTML=h+'</div></div></div>';
  _actSelUi();
}
function _actHora(iso){ var d=new Date(iso); return isNaN(d)?'':d.toLocaleString('es-PE',{timeZone:'America/Lima',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}); }
/* actualiza contadores sin redibujar la lista (así las filas pueden animar) */
function _actContadores(){
  var c=_actConteos(), vis=_actVisibles();
  Array.prototype.forEach.call(document.querySelectorAll('#act-lista [data-n],#act-lista [data-c]'),function(e){ var k=e.getAttribute('data-n')||e.getAttribute('data-c'); if(c[k]!==undefined) e.textContent=c[k]; });
  var n=document.getElementById('act-cnt'); if(n) n.textContent=vis.length+' de '+c.todos;
}
function _actFilaSync(id){
  var x=ACT.ev.filter(function(e){ return e.r.id===id; })[0], el=document.querySelector('#act-lista .act-r[data-id="'+id+'"]'); if(!x||!el) return;
  el.classList.toggle('act-ok',!!ACT.recien[id]); el.setAttribute('data-r',_actRiel(x));
  el.querySelector('.act-bs').innerHTML=_actAccionHtml(x); el.querySelector('.act-k').innerHTML=_actChkHtml(x);
  var sm=el.querySelector('.act-d small'); if(sm) sm.innerHTML=(x.r.p?'S/ '+esc(x.r.p)+' · ':'')+_actPillHtml(x)+_actForzHtml(x);
  _actContadores(); _actSelUi();
}
/* selección múltiple */
function actSel(id,on){ if(on) ACT.sel[id]=true; else delete ACT.sel[id]; _actSelUi(); }
function actSelCancelar(){ ACT.sel={}; Array.prototype.forEach.call(document.querySelectorAll('#act-rows .act-chk'),function(c){ c.checked=false; }); var all=document.getElementById('act-all'); if(all) all.checked=false; _actSelUi(); }
function actSelTodos(on){ ACT.sel={}; if(on) _actVisibles().filter(_actElegible).forEach(function(x){ ACT.sel[x.r.id]=true; }); Array.prototype.forEach.call(document.querySelectorAll('#act-rows .act-chk'),function(c){ c.checked=!!on; }); _actSelUi(); }
function _actSelUi(){
  var n=Object.keys(ACT.sel).length, bar=document.getElementById('act-sel'); if(!bar) return;
  bar.classList.toggle('on',n>0);
  var t=document.getElementById('act-sel-n'); if(t) t.textContent=n+(n===1?' seleccionado':' seleccionados');
  /* barra simple: acción principal «Activar/Desactivar en Tada»; «Solo registrar» (sin tocar Tada) y el menú «Más» para lo poco usado */
  var f=ACT.filtro, ap=f==='apagar'||f==='encender', obs=f==='obs';
  var b=document.getElementById('act-sel-b'); if(b){ b.style.display=ap?'':'none'; b.title=(f==='encender'?'Marca estos códigos como encendidos en la app, sin tocar Tada':'Marca estos códigos como apagados en la app, sin tocar Tada'); b.setAttribute('aria-label',b.title); }
  var tt=document.getElementById('act-sel-t'); if(tt){ tt.style.display=ap?'':'none'; tt.textContent=_actTadaVerbo()+' en Tada'; }
  var mw=document.getElementById('act-sel-mw'); if(mw) mw.style.display=obs?'none':'';
  var sf=document.getElementById('act-sel-f'), se=document.getElementById('act-sel-e');   /* solo el «por un motivo» que no repite lo que ya propone la pestaña */
  if(sf) sf.style.display=(obs||f==='apagar')?'none':''; if(se) se.style.display=(obs||f==='encender')?'none':'';
  var o=document.getElementById('act-sel-o'); if(o) o.style.display=obs?'none':'';
  var r=document.getElementById('act-sel-r'); if(r) r.style.display=obs?'':'none';
  var tb=document.getElementById('act-tadab'); if(tb) tb.textContent=_actTadaBtnTxt();
  var all=document.getElementById('act-all'); if(all){ var tot=_actVisibles().filter(_actElegible).length; all.checked=n>0&&n>=tot; }
}
function actMarcarSel(){
  var ids=Object.keys(ACT.sel).map(Number).filter(function(id){ return ACT.ev.some(function(e){ return e.r.id===id&&_actMarcable(e); }); }), activo=ACT.filtro==='encender'; if(!ids.length) return;
  var go=function(){
    ACT.sel={}; ids.forEach(function(id){ actMarcar(id,activo,false,true); });
    showToast(ids.length+(ids.length===1?' código marcado':' códigos marcados')+(activo?' como encendidos':' como apagados'),'ok'); _actSelUi();
  };
  if(ids.length<5){ go(); return; }
  var ctx=(ACT.fcat?' · categoría '+ACT.fcat:'')+(ACT.fmarca?' · marca '+ACT.fmarca:'');
  _confirmDialog('Marcar '+ids.length+' códigos','Vas a marcar '+ids.length+' códigos como '+(activo?'encendidos':'apagados')+' en Tada'+ctx+'. Recuerda hacerlo también en Tada; aquí solo queda el registro. Cada uno se puede deshacer.',go,activo?'Marcar como encendidos':'Marcar como apagados');
}
/* marcar que ya se apagó / encendió el código en Tada (queda guardado con quién y cuándo) */
function actMarcar(id,activo,deshacer,silencioso){
  var r=ACT.tada.filter(function(x){ return x.id===id; })[0]; if(!r) return;
  var prev={ on:r.on, cuando:r.cuando, quien:r.quien }, ev=ACT.ev.filter(function(e){ return e.r===r; })[0], orig=ev?ev.v.accion:'';
  if(!deshacer) ACT.recien[id]=orig; else delete ACT.recien[id];
  delete ACT.sel[id];
  r.on=activo; r.cuando=deshacer?'':new Date().toISOString(); r.quien=deshacer?'':(S.usuario||'');
  ACT.local=Date.now(); _actCalcularFila(r); _actFilaSync(id);
  var volver=function(msg){ r.on=prev.on; r.cuando=prev.cuando; r.quien=prev.quien; if(deshacer) ACT.recien[id]=orig; else delete ACT.recien[id]; _actCalcularFila(r); _actFilaSync(id); showToast(msg,'err'); };
  google.script.run.withSuccessHandler(function(res){
    if(!res||!res.ok){ volver((res&&res.error)||'No se pudo guardar el cambio'); return; }
    if(!deshacer&&!silencioso) showToast((activo?'Marcado como encendido: ':'Marcado como apagado: ')+r.d.slice(0,60),'ok');
  }).withFailureHandler(function(e){ volver('No se pudo guardar: '+e.message); }).marcarTadaEstado(S.token,id,activo,!!deshacer);
}
function actDeshacer(id){ var r=ACT.tada.filter(function(x){ return x.id===id; })[0]; if(r) actMarcar(id,!r.on,true); }
function _actFmtP(n){ n=Math.round(n*100)/100; return String(n); }
function _actCorto(c){ return (c.desc||c.bees||c.txt)+(c.sinFrio?' [sin helado]':'')+' ('+(c.modo==='u'?c.units+' de '+c.need+' u.':c.units+' u. = '+_actFmtP(c.packs)+' de '+c.need+' packs')+')'; }
function _actCompHtml(c){
  if(c.ign) return '<div class="act-cp ig"><span class="n">'+esc(c.txt)+'</span><em>'+(c.auto?'Regalo, ignorado':'Ignorado')+'</em></div>';
  if(!c.sku) return '<div class="act-cp sn"><span class="n">'+esc(c.txt)+'</span><em class="w">Sin SKU · Edita para asignarlo</em></div>';
  if(c.noStock) return '<div class="act-cp sn"><span class="n">'+esc(c.bees||c.txt)+'</span><em class="w">SKU '+esc(c.sku)+' fuera del stock · Edita</em></div>';
  var f=c.need>0?Math.min(c.cant/c.need,1):1, tag=(c.tipo==='aprox'?'aprox.':c.tipo==='manual'?'manual':'')+(c.propio?((c.tipo==='aprox'||c.tipo==='manual')?' · ':'')+'mín. propio':'');
  var fz=c.frio?'<button type="button" class="act-fz'+(c.sinFrio?' off':'')+'" data-s="'+esc(c.sku)+'" aria-pressed="'+(!c.sinFrio)+'" title="Solo se vende helado. Pulsa para cambiar entre «hay helado» y «no hay helado»" onclick="actFrioTog(this.dataset.s)">'+(c.sinFrio?'Sin helado':'Helado')+'</button>':'';
  return '<div class="act-cp '+(c.ok?'ok':'no')+'" title="SKU '+esc(c.sku)+' · stock '+c.units+' u. · pack de '+c.pk+' u. · el código pide '+c.factor+' u."><span class="n">'+esc(c.desc||c.bees||c.txt)+fz+(tag?'<small>'+tag+'</small>':'')+'</span><span class="t"><i style="transform:scaleX('+f+')"></i></span><em>'+(c.modo==='u'?c.units+' / '+c.need+' u.':_actFmtP(c.packs)+' / '+c.need+' packs')+'<small>'+(c.modo==='u'?'por unidades':c.units+' u. · pack de '+c.pk)+'</small></em></div>';
}
function actFiltro(f){ ACT.filtro=f; ACT.recien={}; ACT.sel={}; ACT.max=120; _actLista(); }
function actBuscarQ(v){ ACT.q=v; ACT.max=120; _actLista(); var i=document.querySelector('#act-lista .act-srch input'); if(i){ i.focus(); var n=i.value.length; try{ i.setSelectionRange(n,n); }catch(e){} } }
function actMas(){ ACT.max+=200; _actLista(); }
function actIgnorar(on){ ACT.ign=!!on; _actGuardar('ign',ACT.ign); _actCalcular(); var sw=document.getElementById('act-sw'); if(sw) sw.setAttribute('aria-checked',ACT.ign?'true':'false'); _actResumenReglas(); _actLista(); _actFlash(); }

/* ── cargar CSV / Excel ── */
function _actCsv(txt){
  txt=String(txt).replace(/^﻿/,'');
  var primera=txt.split(/\r?\n/)[0]||'', sep=(primera.split(';').length>primera.split(',').length)?';':',';
  var rows=[], row=[], cur='', q=false, i, ch;
  for(i=0;i<txt.length;i++){
    ch=txt[i];
    if(q){ if(ch==='"'){ if(txt[i+1]==='"'){ cur+='"'; i++; } else q=false; } else cur+=ch; }
    else if(ch==='"') q=true;
    else if(ch===sep){ row.push(cur); cur=''; }
    else if(ch==='\n'||ch==='\r'){ if(ch==='\r'&&txt[i+1]==='\n') i++; row.push(cur); cur=''; if(row.length>1||row[0]!=='') rows.push(row); row=[]; }
    else cur+=ch;
  }
  if(cur!==''||row.length){ row.push(cur); rows.push(row); }
  return rows;
}
function _actFilas(rows){
  if(!rows.length) return [];
  var h=rows[0].map(function(x){ return _actNorm(x); }), id=-1, ie=-1, ip=-1;
  h.forEach(function(x,i){ if(id<0&&/descrip|producto|nombre/.test(x)) id=i; if(ie<0&&/estado|stock|disponib/.test(x)) ie=i; if(ip<0&&/precio/.test(x)) ip=i; });
  if(id<0) throw new Error('No encontré la columna de descripción. El encabezado debe decir «Descripcion en Tada».');
  if(ie<0) throw new Error('No encontré la columna de estado. El encabezado debe decir «Estado en Tada» (En stock / Fuera de stock).');
  return rows.slice(1).filter(function(r){ return String(r[id]||'').trim(); }).map(function(r){
    var e=_actNorm(r[ie]), on=/^(en stock|activo|si|1|true)/.test(e);
    return { d:String(r[id]).trim(), p:ip>=0?String(r[ip]||'').trim():'', on:on };
  });
}
function actCargar(file){
  if(!file) return;
  var fin=function(rows){
    try{
      var f=_actFilas(rows); if(!f.length) throw new Error('El archivo no tiene filas.');
      if(ACT.incl||!ACT.tada||!ACT.tada.length){   // aún no hay lista guardada: se carga completa
        google.script.run.withSuccessHandler(function(r){ if(r&&r.ok){ showToast(f.length+' códigos guardados','ok'); reloadPage('activacion'); } else showToast((r&&r.error)||'No se pudo guardar','err'); })
          .withFailureHandler(function(e){ showToast('No se pudo guardar: '+e.message,'err'); }).guardarTadaCatalogo(S.token,f,_actHoyLima());
        return;
      }
      _actAgregar(f);
    }catch(e){ showToast(e.message||'No se pudo leer el archivo','err'); }
  };
  var xl=/\.xlsx?$/i.test(file.name), rd=new FileReader();
  rd.onerror=function(){ showToast('No se pudo leer el archivo','err'); };
  if(xl){
    rd.onload=function(){ try{ var wb=XLSX.read(rd.result,{type:'array'}); fin(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''})); }catch(e){ showToast('No se pudo leer el Excel'+(/XLSX/.test(e.message)?' (se está preparando, inténtalo en unos segundos)':''),'err'); } };
    rd.readAsArrayBuffer(file);
  } else { rd.onload=function(){ fin(_actCsv(rd.result)); }; rd.readAsText(file,'utf-8'); }
}
/* agrega solo lo que no está (por descripción); lo que ya está no se toca */
function _actAgregar(filas){
  var ya={}; ACT.tada.forEach(function(r){ ya[_actNorm(r.d)]=1; });
  var nuevas=filas.filter(function(r){ return !ya[_actNorm(r.d)]; });
  if(!nuevas.length){ showToast('Todos esos códigos ya estaban en la lista. No se cambió nada.','ok'); return; }
  google.script.run.withSuccessHandler(function(r){
    if(!r||!r.ok){ showToast((r&&r.error)||'No se pudieron agregar','err'); return; }
    showToast(r.agregados+(r.agregados===1?' código agregado':' códigos agregados')+(r.existentes?' · '+r.existentes+' ya estaban':''),'ok'); reloadPage('activacion');
  }).withFailureHandler(function(e){ showToast('No se pudo guardar: '+e.message,'err'); }).agregarTadaCatalogo(S.token,nuevas);
}
function actAgregarUno(){
  var m=document.getElementById('act-mod'); if(m) m.remove();
  m=document.createElement('div'); m.id='act-mod'; m.className='act-mod'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true');
  m.innerHTML='<div class="act-mb"><h3>Agregar un código de Tada</h3><p class="act-p">Se agrega a la lista de las tres sedes. Los códigos que ya están no se cambian.</p>'+
    '<div class="act-ed" style="grid-template-columns:1fr"><label>Descripción tal como aparece en Tada<textarea class="inp" id="act-n-d" rows="2" placeholder="Ej: Cerveza Pilsen Callao Lata 355 ml pack x6"></textarea></label></div>'+
    '<div class="act-ed" style="grid-template-columns:1fr 1fr"><label>Precio S/ (opcional)<input class="inp" id="act-n-p" inputmode="decimal" placeholder="0.00"></label>'+
    '<label>Estado en Tada<select class="inp" id="act-n-e"><option value="1">Activo</option><option value="0">Apagado</option><option value="">Sin dato</option></select></label></div>'+
    '<div class="act-bt" style="margin-top:14px"><button class="btn btn-primary" onclick="actGuardarUno()">Agregar</button><button class="btn btn-ghost" onclick="actCerrarEd()">Cancelar</button></div></div>';
  document.body.appendChild(m); var d=document.getElementById('act-n-d'); if(d) d.focus();
}
function actGuardarUno(){
  var d=document.getElementById('act-n-d').value.trim(), p=document.getElementById('act-n-p').value.trim().replace(',','.'), e=document.getElementById('act-n-e').value;
  if(!d){ showToast('Escribe la descripción del código','err'); return; }
  if(p&&isNaN(parseFloat(p))){ showToast('El precio no es un número','err'); return; }
  actCerrarEd(); _actAgregar([{ d:d, p:p?parseFloat(p).toFixed(2):'', on:e===''?null:e==='1' }]);
}

/* ── editar los componentes de un código (a mano) ── */
function actEditar(i){
  var x=ACT.ev[i]; if(!x) return; ACT.edit=i;
  var v=x.v, m=document.getElementById('act-mod'); if(m) m.remove();
  var opts=Object.keys(ACT.stk).sort().map(function(k){ return '<option value="'+esc(k)+'">'+esc(ACT.stk[k].desc)+'</option>'; }).join('');
  var fila=function(c,j){ return '<div class="act-ed" data-pk="'+esc(c.pk||'')+'" data-x="'+(c.extra?1:0)+'">'+
      '<div class="act-ed-t">'+esc(c.txt)+(c.bees?'<small>Bees: '+esc(c.bees)+'</small>':'')+'</div>'+
      '<label>SKU<input class="inp" list="act-skus" value="'+esc(c.sku||'')+'" data-f="sku" placeholder="SKU"></label>'+
      '<label>Unidades<input class="inp" type="number" min="1" step="1" inputmode="numeric" value="'+esc(c.factor||1)+'" data-f="factor"></label>'+
      '<label class="act-ed-i"><input type="checkbox" data-f="ign" '+(c.ign&&!c.auto?'checked':'')+'> Ignorar</label>'+
      (c.extra?'<button type="button" class="btn btn-ghost btn-sm" onclick="this.closest(\'.act-ed\').remove()">Quitar</button>':'')+
      (!c.sku&&!c.extra?_actSugHtml(c.txt):'')+'</div>'; };
  m=document.createElement('div'); m.id='act-mod'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.className='act-mod';
  m.innerHTML='<div class="act-mb"><h3>Componentes del código</h3><p class="act-p">'+esc(x.r.d)+'</p>'+
    '<datalist id="act-skus">'+opts+'</datalist><div id="act-eds">'+v.comps.map(fila).join('')+'</div>'+
    '<button type="button" class="btn btn-ghost btn-sm" onclick="actAgregarComp()">+ Agregar componente (regalo, accesorio u otro SKU)</button>'+
    '<div class="act-bt" style="margin-top:14px"><button class="btn btn-primary" onclick="actGuardarEd()">Guardar</button><button class="btn btn-ghost" onclick="actCerrarEd()">Cancelar</button><button class="btn btn-ghost" onclick="actRestablecer()">Volver al automático</button></div></div>';
  document.body.appendChild(m);
  m._fila=fila;
}
function _actSugHtml(txt){
  var sg=_actSugerir(txt); if(!sg.length) return '<div class="act-sug">Sin sugerencias parecidas en el Maestro de Bees. Escribe el SKU a mano o marca «Ignorar».</div>';
  return '<div class="act-sug">Sugeridos: '+sg.map(function(x){ return '<button type="button" class="act-sg" data-sku="'+esc(x.sku)+'" data-f="'+x.factor+'" onclick="actPonerSug(this)" title="SKU '+esc(x.sku)+' · '+x.factor+' u.'+(x.st?'':' · no está en el stock de la sede')+'">'+esc(x.d)+(x.st?'':' ⚠')+'</button>'; }).join('')+'</div>';
}
function actPonerSug(b){
  var f=b.closest('.act-ed'); if(!f) return;
  f.querySelector('[data-f="sku"]').value=b.dataset.sku; f.querySelector('[data-f="factor"]').value=b.dataset.f;
}
function actAgregarComp(){
  var host=document.getElementById('act-eds'), m=document.getElementById('act-mod'); if(!host||!m) return;
  var d=document.createElement('div'); d.innerHTML=m._fila({ txt:'(agregado a mano)', pk:'', sku:'', factor:1, extra:true });
  host.appendChild(d.firstChild);
}
/* los modales se cierran con una salida corta (más rápida que la entrada); se les quitan los id al instante para que uno nuevo no choque con el que se va */
function _actModSalir(m){
  if(!m) return;
  m.removeAttribute('id'); Array.prototype.forEach.call(m.querySelectorAll('[id]'),function(e){ e.removeAttribute('id'); });
  m.classList.add('out'); setTimeout(function(){ if(m.parentNode) m.parentNode.removeChild(m); },170);
}
function actCerrarEd(){ _actModSalir(document.getElementById('act-mod')); ACT.edit=null; }
function actGuardarEd(){
  var x=ACT.ev[ACT.edit]; if(!x) return;
  var c={}, extra=[], bad='';
  document.querySelectorAll('#act-eds .act-ed').forEach(function(f){
    var sku=f.querySelector('[data-f="sku"]').value.trim(), fac=parseInt(f.querySelector('[data-f="factor"]').value,10)||1, ign=f.querySelector('[data-f="ign"]').checked;
    if(sku&&!ACT.stk[sku]) bad=sku;
    if(f.dataset.x==='1'){ if(sku) extra.push({ sku:sku, factor:fac }); }
    else c[f.dataset.pk]={ sku:sku, factor:fac, ign:ign };
  });
  if(bad){ showToast('El SKU '+bad+' no está en el stock de la sede','err'); return; }
  ACT.ov[_actNorm(x.r.d)]={ c:c, extra:extra }; _actGuardar('ov',ACT.ov);
  actCerrarEd(); _actCalcular(); _actLista(); showToast('Componentes guardados','ok');
}
function actRestablecer(){
  var x=ACT.ev[ACT.edit]; if(!x) return; delete ACT.ov[_actNorm(x.r.d)]; _actGuardar('ov',ACT.ov);
  actCerrarEd(); _actCalcular(); _actLista(); showToast('Vuelve a la detección automática','ok');
}

/* ── apagar o encender por un motivo: cualquier código se puede dejar apagado o encendido a mano (sin helado, ya llegó helado…) ── */
var ACT_MOT_OFF=['Sin helado','Producto dañado o vencido','Se acabó (no cuadra el sistema)','Promoción terminada','Otro motivo'];
var ACT_MOT_ON=['Ya hay helado','Llegó mercadería (no cuadra el sistema)','Promoción nueva','Pedido especial','Otro motivo'];
function _actForzarModal(keys,titulo,a){
  actForzarCerrar();
  var on=a==='on', mots=on?ACT_MOT_ON:ACT_MOT_OFF;
  var m=document.createElement('div'); m.id='act-fz'; m.className='act-mod'; m.setAttribute('role','dialog'); m.setAttribute('aria-label',on?'Encender por un motivo':'Apagar por un motivo');
  m.innerHTML='<div class="act-hc"><div class="act-hh"><b>'+(on?'Encender':'Apagar')+' por un motivo</b><button type="button" class="btn btn-ghost btn-sm" onclick="actForzarCerrar()">Cancelar</button></div><div class="act-tp">'+
    '<p><b>'+esc(titulo)+'</b></p><p class="act-tpn">'+(on?'Mientras esté encendido a mano, la app lo da por bueno aunque falte stock y aparecerá en <b>Encender</b> si sigue apagado en Tada.':'Mientras esté apagado a mano, la app nunca lo propondrá encender y aparecerá en <b>Apagar</b> si sigue activo en Tada.')+' Puedes quitarlo cuando quieras.</p>'+
    '<div class="act-mot" role="radiogroup" aria-label="Motivo">'+mots.map(function(t,i){ return '<label><input type="radio" name="act-mot" value="'+i+'"'+(i===0?' checked':'')+'><span>'+t+'</span></label>'; }).join('')+'<input class="inp" id="act-mot-o" type="text" maxlength="60" placeholder="Escribe el motivo" aria-label="Otro motivo" hidden></div>'+
    '<div class="act-tpb"><button type="button" class="btn btn-primary" onclick="actForzarOk(true)">'+(on?'Encender en Tada':'Apagar en Tada')+'</button><button type="button" class="btn btn-ghost" onclick="actForzarOk(false)">Solo registrar en la app</button></div><p class="act-tpn"><small>«'+(on?'Encender':'Apagar')+' en Tada» deja la regla guardada y lleva el cambio a Tada con la extensión (o el script). «Solo registrar» no toca Tada.</small></p></div></div>';
  m._keys=keys; m._a=on?'on':'off'; m.onclick=function(e){ if(e.target===m) actForzarCerrar(); };
  m.addEventListener('change',function(e){ if(e.target&&e.target.name==='act-mot'){ var o=document.getElementById('act-mot-o'); o.hidden=+e.target.value!==mots.length-1; if(!o.hidden) o.focus(); } });
  document.body.appendChild(m);
}
function actForzar(i,a){ var x=ACT.ev[i]; if(!x) return; _actForzarModal([_actNorm(x.r.d)],x.r.d,a); }
function actForzarSel(a){
  var ids=Object.keys(ACT.sel).map(Number); var keys=ACT.ev.filter(function(x){ return !x.r.obs&&ids.indexOf(x.r.id)>=0; }).map(function(x){ return _actNorm(x.r.d); });
  if(!keys.length) return; _actForzarModal(keys,keys.length+(keys.length===1?' código seleccionado':' códigos seleccionados'),a);
}
function actForzarCerrar(){ _actModSalir(document.getElementById('act-fz')); }
function actForzarOk(aTada){
  var m=document.getElementById('act-fz'); if(!m) return; var on=m._a==='on', mots=on?ACT_MOT_ON:ACT_MOT_OFF, r=m.querySelector('input[name=act-mot]:checked'), i=r?+r.value:0, mot=mots[i];
  if(i===mots.length-1){ mot=(document.getElementById('act-mot-o').value||'').trim(); if(!mot){ document.getElementById('act-mot-o').focus(); return; } }
  var keys=m._keys||[], t=new Date().toISOString();
  keys.forEach(function(k){ ACT.forzar[k]={ a:on?'on':'off', m:mot, t:t, u:S.usuario||'' }; });
  _actGuardar('forzar',ACT.forzar); ACT.sel={}; actForzarCerrar(); _actCalcular(); _actLista(); _actFlash();
  if(aTada){ actTadaAbrir({ keys:keys, acc:on?'encender':'apagar' }); return; }
  showToast(keys.length+(keys.length===1?' código':' códigos')+(on?' encendido':' apagado')+(keys.length===1?'':'s')+' a mano · '+mot+'. Los que siguen '+(on?'apagados':'activos')+' en Tada están en '+(on?'Encender':'Apagar')+'.','ok');
}
function actForzarQuitar(i){
  var x=ACT.ev[i]; if(!x) return; var on=x.v.forz&&x.v.forz.a==='on'; delete ACT.forzar[_actNorm(x.r.d)]; _actGuardar('forzar',ACT.forzar); _actCalcular(); _actLista(); _actFlash();
  showToast((on?'Encendido':'Apagado')+' manual quitado: vuelve a evaluarse por stock','ok');
}

/* ── producto obsoleto: ya no se vende; sale de las propuestas y queda en su propia sección (las 3 sedes) ── */
function actObsoleto(id,val){
  var r=ACT.tada.filter(function(x){ return x.id===id; })[0]; if(!r) return;
  var go=function(){
    var prev={ obs:r.obs, c:r.obsCuando, q:r.obsQuien };
    ACT.local=Date.now(); r.obs=!!val; r.obsCuando=val?new Date().toISOString():''; r.obsQuien=val?(S.usuario||''):'';
    delete ACT.sel[id]; delete ACT.recien[id]; _actCalcular(); renderActivacion();
    var volver=function(msg){ r.obs=prev.obs; r.obsCuando=prev.c; r.obsQuien=prev.q; _actCalcular(); renderActivacion(); showToast(msg,'err'); };
    google.script.run.withSuccessHandler(function(res){
      if(!res||!res.ok){ volver((res&&res.error)||'No se pudo guardar el cambio'); return; }
      showToast(val?'Marcado como obsoleto. Lo encuentras en «Obsoletos».':'Restaurado a la lista normal.','ok');
    }).withFailureHandler(function(e){ volver('No se pudo guardar: '+e.message); }).marcarTadaObsoleto(S.token,id,!!val);
  };
  if(val) _confirmDialog('Producto obsoleto','«'+String(r.d).slice(0,90)+'» se moverá a la sección Obsoletos y dejará de aparecer en las propuestas, en las tres sedes. Puedes restaurarlo cuando quieras.',go,'Marcar obsoleto'); else go();
}

/* obsoleto en bloque: lo seleccionado pasa a Obsoletos (o vuelve a la lista normal si se está en Obsoletos) */
function actObsoletoSel(){
  var val=ACT.filtro!=='obs', rs=Object.keys(ACT.sel).map(function(id){ return ACT.tada.filter(function(x){ return String(x.id)===id; })[0]; }).filter(Boolean);
  if(!rs.length) return;
  var go=function(){
    var now=new Date().toISOString(), fallos=0, cola=rs.slice(), activos=0, hechos=0;
    var prev=rs.map(function(r){ return { r:r, obs:r.obs, c:r.obsCuando, q:r.obsQuien }; });
    ACT.local=Date.now(); ACT.sel={};
    rs.forEach(function(r){ r.obs=val; r.obsCuando=val?now:''; r.obsQuien=val?(S.usuario||''):''; delete ACT.recien[r.id]; });
    _actCalcular(); renderActivacion();
    var fin=function(){
      if(hechos<rs.length) return;
      if(fallos){ _actCalcular(); renderActivacion(); showToast('No se pudieron guardar '+fallos+' de '+rs.length+'. Quedaron como estaban.','err'); }
      else showToast(rs.length+(rs.length===1?' código ':' códigos ')+(val?'marcados como obsoletos. Los encuentras en «Obsoletos».':'restaurados a la lista normal.'),'ok');
    };
    var siguiente=function(){
      while(activos<6&&cola.length){
        (function(r){
          activos++;
          var ok=function(res){ activos--; hechos++; if(!res||!res.ok){ fallos++; var p=prev.filter(function(q){ return q.r===r; })[0]; r.obs=p.obs; r.obsCuando=p.c; r.obsQuien=p.q; } fin(); siguiente(); };
          google.script.run.withSuccessHandler(ok).withFailureHandler(function(){ ok(null); }).marcarTadaObsoleto(S.token,r.id,val);
        })(cola.shift());
      }
    };
    siguiente();
  };
  if(val) _confirmDialog(rs.length===1?'Producto obsoleto':'Marcar '+rs.length+' como obsoletos','Se moverán a la sección Obsoletos y dejarán de aparecer en las propuestas, en las tres sedes. Puedes restaurarlos cuando quieras.',go,'Marcar obsoleto'); else go();
}

/* ── desactivar en Tada ──
   Con la extensión instalada: la app envía la lista, en Tada aparece un botón y al terminar el resultado vuelve solo.
   Sin extensión: se copia un script que se pega en la consola de Tada, y el resultado se pega aquí. */
function _actTadaAcc(){ return ACT._tadaOv?ACT._tadaOv.acc:(ACT.filtro==='encender'?'encender':'apagar'); }
function _actTadaVerbo(){ return _actTadaAcc()==='encender'?'Activar':'Desactivar'; }
function _actTadaBtnTxt(){ var n=Object.keys(ACT.sel).length, v=_actTadaVerbo(); return n?v+' en Tada · '+n+(n===1?' seleccionado':' seleccionados'):v+' en Tada · todos'; }
function _actTadaLista(){
  if(ACT._tadaOv){   /* lo que acaba de marcarse a mano: se lleva a Tada si todavía no coincide */
    var ov=ACT._tadaOv, enc=ov.acc==='encender', ks={}; ov.keys.forEach(function(k){ ks[k]=1; });
    return ACT.ev.filter(function(x){ return !x.r.obs&&ks[_actNorm(x.r.d)]; });   /* sin mirar el estado guardado: la extensión comprueba el interruptor real de Tada */
  }
  var haySel=Object.keys(ACT.sel).length>0;
  var enc=_actTadaAcc()==='encender';
  return _actVisibles().filter(function(x){ return enc?(x.v.accion==='encender'&&x.r.on===false):(x.v.accion==='apagar'&&x.r.on===true); }).filter(function(x){ return !haySel||ACT.sel[x.r.id]; });
}
function _actCopiar(txt){
  return new Promise(function(ok,no){
    var viejo=function(){ try{ var t=document.createElement('textarea'); t.value=txt; t.style.cssText='position:fixed;opacity:0'; document.body.appendChild(t); t.select(); var r=document.execCommand('copy'); t.remove(); r?ok():no(); }catch(e){ no(e); } };
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok,viejo); else viejo();
  });
}
/* mensajes de la extensión (solo de esta misma página) */
function _actTadaMensajes(){
  if(ACT._tadaMsg) return; ACT._tadaMsg=true;
  window.addEventListener('message',function(e){
    if(e.source!==window||e.origin!==location.origin||!e.data||typeof e.data.tipo!=='string') return;
    var d=e.data;
    if(d.tipo==='tada-ext-presente'){ var antes=ACT.ext; ACT.ext=true; if(!antes){ if(document.getElementById('act-tada')) actTadaAbrir(ACT._tadaOv); _actTadaPendiente(); } }
    else if(d.tipo==='tada-ext-lista-error'){ if(!ACT._envAck){ clearTimeout(ACT._envT); _actTadaSinRespuesta(); } }
    else if(d.tipo==='tada-ext-lista-ok'){ ACT._envAck=true; clearTimeout(ACT._envT); var m=document.getElementById('act-tada-m'); if(m) m.textContent='Enviado a Tada: '+d.n+(d.n===1?' código':' códigos')+'. Abre Tada → Inventario y pulsa el botón violeta «Desactivar en Tada».'; }
    else if(d.tipo==='tada-ext-resultado'&&d.resultado){ var n=_actTadaAplicar(d.resultado); window.postMessage({ tipo:'tada-ext-resultado-ok' },location.origin); var T=ACT._tadaTot||0, ac=d.resultado.accion==='encender'?'activados':'desactivados'; if(n) showToast(n+(n===1?' código marcado':' códigos marcados')+' como '+ac+' desde Tada','ok'); else if(T) showToast('Tada confirmó '+T+(T===1?' código':' códigos')+' '+ac+': ya estaban así en la app','ok'); else showToast('La app recibió el resultado de Tada pero no encontró esos códigos en la lista','err'); }
  });
  window.postMessage({ tipo:'tada-ext-ping' },location.origin);
}
function actTadaAbrir(ov){
  actTadaCerrar(); ACT._tadaOv=ov&&ov.keys?ov:null;
  var l=_actTadaLista(), haySel=!ACT._tadaOv&&Object.keys(ACT.sel).length>0, ext=!!ACT.ext, V=_actTadaVerbo();
  if(ACT._tadaOv&&!l.length){ var enc0=ACT._tadaOv.acc==='encender'; ACT._tadaOv=null; showToast('Guardado. En Tada ya estaban '+(enc0?'encendidos':'apagados')+': no hay nada que cambiar.','ok'); return; }
  window.postMessage({ tipo:'tada-ext-ping' },location.origin);
  if(!ext){ [500,1400].forEach(function(ms){ setTimeout(function(){ if(!ACT.ext) window.postMessage({ tipo:'tada-ext-ping' },location.origin); },ms); }); }   /* la extensión puede tardar en contestar */
  var m=document.createElement('div'); m.id='act-tada'; m.className='act-mod'; m.setAttribute('role','dialog'); m.setAttribute('aria-label',V+' en Tada');
  var cuerpo=ext
    ? '<ol><li>Pulsa <b>Enviar a Tada</b>.</li><li>Abre <b>Tada → Inventario</b>: aparece un botón violeta, <b>'+V+' en Tada</b>.</li><li>Pulsa el botón violeta y luego <b>'+V+'</b>: se hace directo, uno por uno.</li><li>Al terminar, los códigos se marcan solos aquí como '+(V==='Activar'?'activados':'desactivados')+'.</li></ol>'+
      '<div class="act-tpb"><button type="button" class="btn btn-primary" onclick="actTadaEnviar()"'+(l.length?'':' disabled')+'>Enviar a Tada</button><a class="btn btn-ghost" href="https://seller.tadadelivery.com.pe/v2/inventory" target="_blank" rel="noopener">Abrir Tada</a><small id="act-tada-m" role="status"></small></div>'
    : '<div class="act-tpn act-tpr0"><b>¿Ya tienes la extensión?</b> Si la instalaste o la recargaste con esta página abierta, la página aún no la ve. <button type="button" class="btn btn-primary btn-sm" onclick="actTadaRecargar()">Recargar y enviar</button></div>'+
      '<p class="act-tpn">Para hacerlo sin pegar nada, instala la extensión (una sola vez): <b>1)</b> <a href="data/tada-desactivar-extension.zip" download>descárgala</a> y descomprime la carpeta; <b>2)</b> en Chrome abre <b>chrome://extensions</b>, activa <b>Modo de desarrollador</b>; <b>3)</b> pulsa <b>Cargar descomprimida</b> y elige la carpeta; <b>4)</b> recarga esta página.</p>'+
      '<details class="act-tpd"><summary>O usa el script (sin instalar nada)</summary><ol><li>Pulsa <b>Copiar script</b>.</li><li>Abre <b>Tada → Inventario</b> (con tu sesión), pulsa <b>F12</b> y entra a la pestaña <b>Consola</b>.</li><li>Pega con <b>Ctrl+V</b> y <b>Enter</b>. Si Chrome pide escribir <b>allow pasting</b>, escríbelo y vuelve a pegar.</li><li>En el panel pulsa <b>'+V+'</b>: se hace directo.</li></ol>'+
      '<div class="act-tpb"><button type="button" class="btn btn-ghost" id="act-tada-c" onclick="actTadaCopiar()"'+(l.length?'':' disabled')+'>Copiar script</button><small id="act-tada-m" role="status"></small></div>'+
      '<div class="act-tpr"><label for="act-tada-r">Al terminar, pulsa «Copiar resultado» en Tada y pégalo aquí:</label><textarea id="act-tada-r" rows="3" placeholder="Pega aquí el resultado"></textarea><button type="button" class="btn btn-ghost btn-sm" onclick="actTadaResultado()">Marcar como desactivados</button></div></details>';
  m.innerHTML='<div class="act-hc"><div class="act-hh"><b>'+V+' en Tada</b><button type="button" class="btn btn-ghost btn-sm" onclick="actTadaCerrar()">Cerrar</button></div><div class="act-tp">'+
    '<p><b>'+l.length+(l.length===1?' código':' códigos')+'</b> '+(ACT._tadaOv?(l.length===1?'marcado por ti':'marcados por ti'):haySel?(l.length===1?'seleccionado':'seleccionados'):'de la pestaña '+(V==='Activar'?'Encender':'Apagar'))+' ('+(V==='Activar'?'apagados en Tada y con stock suficiente':'activos en Tada y sin stock suficiente')+'). '+(haySel||ACT._tadaOv?'':'Para enviar solo algunos, cierra esta ventana y marca sus casillas; en Tada también podrás desmarcar los que no quieras.')+'</p>'+cuerpo+'</div></div>';
  m.onclick=function(e){ if(e.target===m) actTadaCerrar(); };
  document.body.appendChild(m);
  if(ACT._tadaOv&&ext&&l.length) setTimeout(function(){ if(document.getElementById('act-tada')) actTadaEnviar(); },250);   /* con la extensión, se envía solo */
}
function actTadaCerrar(){ _actModSalir(document.getElementById('act-tada')); ACT._tadaOv=null; }
function actTadaEnviar(){
  var l=_actTadaLista(), men=document.getElementById('act-tada-m');
  if(!l.length){ if(men) men.textContent='No hay códigos para enviar con lo que está marcado o filtrado.'; return; }
  var pay={ tipo:'tada-ext-lista', accion:_actTadaAcc(), lista:l.map(function(x){ return x.r.d; }) };
  ACT._envPay=pay; ACT._envAck=false; clearTimeout(ACT._envT);
  if(men) men.textContent='Enviando…';
  window.postMessage(pay,location.origin);
  /* la extensión confirma cada envío; si no responde se reintenta una vez y luego se ofrece recargar */
  ACT._envT=setTimeout(function(){
    if(ACT._envAck) return;
    window.postMessage({ tipo:'tada-ext-ping' },location.origin); window.postMessage(pay,location.origin);
    ACT._envT=setTimeout(function(){ if(!ACT._envAck) _actTadaSinRespuesta(); },1500);
  },1200);
}
function _actTadaSinRespuesta(){
  var m=document.getElementById('act-tada-m'), pay=ACT._envPay;
  if(!m){ showToast('La extensión no respondió. Abre «Enviar a Tada» de nuevo; si sigue igual, recarga la página.','err'); return; }
  m.textContent='La extensión no responde (suele pasar después de recargarla). ';
  var b=document.createElement('button'); b.type='button'; b.className='btn btn-primary btn-sm'; b.textContent='Recargar y reenviar';
  b.onclick=function(){ try{ sessionStorage.setItem('act-tada-pend',JSON.stringify({ p:pay, t:Date.now() })); }catch(e){} location.reload(); };
  m.appendChild(b);
}
/* «Recargar y enviar»: recarga la página para que vea la extensión y, al presentarse, manda la lista de este momento */
function actTadaRecargar(){
  var l=_actTadaLista();
  try{ if(l.length) sessionStorage.setItem('act-tada-pend',JSON.stringify({ p:{ tipo:'tada-ext-lista', accion:_actTadaAcc(), lista:l.map(function(x){ return x.r.d; }) }, t:Date.now() })); }catch(e){}
  location.reload();
}
/* tras recargar por falta de respuesta, el envío pendiente sale solo en cuanto la extensión se presenta */
function _actTadaPendiente(){
  var s=null; try{ s=sessionStorage.getItem('act-tada-pend'); if(s) sessionStorage.removeItem('act-tada-pend'); }catch(e){}
  if(!s) return; var j; try{ j=JSON.parse(s); }catch(e){ return; }
  if(!j||!j.p||Date.now()-j.t>120000) return;
  ACT._envPay=j.p; ACT._envAck=false; window.postMessage(j.p,location.origin); showToast('Reenviando a Tada…','ok');
}
function actTadaCopiar(){
  var l=_actTadaLista(), men=document.getElementById('act-tada-m'); if(!l.length) return;
  if(men) men.textContent='Preparando…';
  fetch('data/tada_desactivar.js',{cache:'no-cache'}).then(function(r){ if(!r.ok) throw new Error('sin script'); return r.text(); }).then(function(t){
    var lista=JSON.stringify(l.map(function(x){ return x.r.d; })).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
    if(t.indexOf('/*__LISTA__*/[]')<0||t.indexOf("/*__ACCION__*/'apagar'")<0) throw new Error('script inválido');
    return _actCopiar(t.replace('/*__LISTA__*/[]',function(){ return lista; }).replace("/*__ACCION__*/'apagar'",function(){ return "'"+_actTadaAcc()+"'"; }));
  }).then(function(){ if(men) men.textContent='Copiado: '+l.length+(l.length===1?' código':' códigos')+'. Ahora pégalo en la consola de Tada.'; })
    .catch(function(){ if(men) men.textContent='No se pudo copiar. Recarga la página e inténtalo de nuevo.'; });
}
/* registra como apagados (con quién y cuándo) los códigos que Tada confirmó; devuelve cuántos */
function _actTadaAplicar(j){
  var enc=!!j&&j.accion==='encender', hechos={};
  (enc?(j.encendidos||[]).concat(j.yaEncendidos||[]):((j&&j.apagados)||[]).concat((j&&j.yaApagados)||[])).forEach(function(d){ if(typeof d==='string') hechos[d]=true; });
  var todos=(ACT.tada||[]).filter(function(r){ return hechos[r.d]&&r.id!==undefined; });
  var rs=todos.filter(function(r){ return enc?r.on!==true:r.on!==false; });
  rs.forEach(function(r){ actMarcar(r.id,enc,false,true); });
  /* los que la pantalla ya tenía así se reafirman en el servidor: si la pantalla iba desfasada (p. ej. tras activar y desactivar seguidos), no queda mal guardado */
  todos.filter(function(r){ return rs.indexOf(r)<0; }).forEach(function(r){ google.script.run.withSuccessHandler(function(){}).withFailureHandler(function(){}).marcarTadaEstado(S.token,r.id,enc,false); });
  ACT._tadaTot=todos.length;
  if(todos.length) setTimeout(function(){ _actSync('cat'); },3300);   /* se vuelve a leer del servidor para que la pantalla quede igual que lo guardado */
  return rs.length;
}
function actTadaResultado(){
  var ta=document.getElementById('act-tada-r'), men=document.getElementById('act-tada-m'), j;
  try{ j=JSON.parse((ta&&ta.value)||''); }catch(e){ if(men) men.textContent='El resultado no se entiende. Pulsa «Copiar resultado» en Tada y pégalo completo.'; return; }
  var n=_actTadaAplicar(j);
  if(!n){ if(men) men.textContent='No hay códigos para marcar con ese resultado.'; return; }
  showToast(n+(n===1?' código marcado':' códigos marcados')+' como apagados','ok'); actTadaCerrar();
}

/* ── exportar la propuesta ── */
function exportActivacion(){
  if(!ACT.ev.length){ showToast('Primero carga la lista de Tada','err'); return; }
  if(ACT.filtro==='obs'){
    var ob=_actVisibles(); if(!ob.length){ showToast('No hay productos obsoletos','err'); return; }
    _exportXLSX(['Código de Tada','Precio S/','Obsoleto desde','Marcado por'],ob,function(x){ return [x.r.d,x.r.p,_actHora(x.r.obsCuando),x.r.obsQuien||'']; },'Obsoletos','productos_obsoletos_tada'); return;
  }
  var f=_actVisibles().filter(function(x){ return ACT.filtro!=='todos'||x.v.accion==='apagar'||x.v.accion==='encender'||x.v.accion==='revisar'||x.v.accion==='falta'; });
  _exportXLSX(['Código de Tada','Precio S/','En Tada','Propuesta','Motivo','Componentes'],f,function(x){
    var a=ACT_ACC[x.v.accion][0], mot=x.v.forz?(x.v.forz.a==='on'?'Encendido':'Apagado')+' manual: '+x.v.forz.m:x.v.accion==='apagar'||x.v.accion==='ok_off'||x.v.accion==='falta'?x.v.falta.map(_actCorto).join(' | '):x.v.accion==='revisar'?x.v.sin+' componente(s) sin SKU':'';
    return [x.r.d,x.r.p,x.r.on===null||x.r.on===undefined?'Sin dato':x.r.on?'Activo':'Apagado',a,mot,x.v.comps.map(function(c){ return c.ign?c.txt+' [ignorado]':(c.sku?(c.desc||c.bees||c.txt)+' (SKU '+c.sku+', '+c.units+' u. = '+_actFmtP(c.packs)+' packs)':c.txt+' [sin SKU]'); }).join(' + ')];
  },'Activacion','activacion_codigos_tada');
}

/* ── actualización en vivo ──
   · Tiempo real: ventas, entradas, mermas y conteos de la sede, y el catálogo de Tada (otros equipos marcando
     apagado/obsoleto o agregando) llegan al instante por el canal de Supabase.
   · Red de seguridad: cada 15 s (catálogo) y 30 s (stock) mientras la pantalla está abierta y al volver a la pestaña.
   Si hay una ventana abierta o se está escribiendo en el buscador, la actualización espera. */
var ACT_VIVO_MS=15000;
function _actOcupado(){
  var a=document.activeElement, mc=document.getElementById('modal-confirm');
  return !!document.getElementById('act-mod')||(mc&&mc.style.display==='flex')||!!(a&&a.closest&&a.closest('#act-lista .act-srch'));
}
function _actFirmaCat(l){ return (l||[]).map(function(r){ return r.id+':'+(r.on===null?'n':r.on?1:0)+(r.obs?'o':'')+(r.cuando||''); }).join('|'); }
function _actFirmaStock(m){ return Object.keys(m).sort().map(function(k){ return k+':'+m[k].stock+':'+m[k].pk; }).join('|'); }
function _actVivoUi(){
  var e=document.getElementById('act-vivo'); if(!e) return;
  var hh=ACT.upd?ACT.upd.toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'';
  e.className='act-vivo'+(ACT.vivo?'':' off');
  e.textContent=(ACT.vivo?'En vivo':'Revisando cada 15 s')+(hh?' · '+hh:'');
  e.title=ACT.vivo?'Ventas, entradas, mermas, conteos y cambios del catálogo de Tada llegan al instante.':'Sin conexión en vivo: se revisa el catálogo cada 15 s y el stock cada 30 s.';
}
function _actSync(que){
  ACT._pend=ACT._pend||{};
  if(que==='todo'){ ACT._pend.cat=true; ACT._pend.stock=true; } else ACT._pend[que]=true;
  _actAgendar(que==='stock'?1500:100);
}
function _actAgendar(ms){ if(ACT._st) return; ACT._st=setTimeout(function(){ ACT._st=null; _actSyncRun(); },ms); }
function _actSyncRun(){
  var enPag=_actEnPag();
  if(!ACT.tada) return;
  if(enPag&&document.hidden){ ACT.sucio=true; return; }
  if(ACT.sync){ _actAgendar(1500); return; }
  var p=ACT._pend||{}; ACT._pend={}; if(!enPag) p.cat=false; if(!p.cat&&!p.stock) return;
  ACT.sync=true;
  var res={}, falta=(p.cat?1:0)+(p.stock?1:0);
  var fin=function(){
    if(--falta>0) return;
    ACT.sync=false; ACT.upd=new Date(); ACT.sucio=false;
    var cambio=false, stkCambio=false, antes=null;
    if(res.cat&&res.cat.ok&&res.cat.filas.length&&_actFirmaCat(res.cat.filas)!==_actFirmaCat(ACT.tada)&&!(Date.now()-(ACT.local||0)<3000)){ ACT.tada=res.cat.filas; ACT.fechaDb=res.cat.fecha||ACT.fechaDb; cambio=true; }
    if(res.st&&res.st.ok){
      var m={}, cs={}; res.st.data.forEach(function(x){ m[String(x.sku)]={ stock:Number(x.stock)||0, cat:x.categoria||'', marca:x.marca||'', desc:x.desc||'', pk:Math.max(1,Number(x.packs)||1) }; if(x.categoria) cs[x.categoria]=1; });
      if(_actFirmaStock(m)!==_actFirmaStock(ACT.stk)){ antes=_actSkuBase(); ACT.stk=m; ACT.cats=Object.keys(cs).sort(); cambio=true; stkCambio=true; }
    }
    if(cambio){
      _actCalcular();
      if(stkCambio) _actAlarmas(antes);
      if(!enPag){ ACT._pendDibujo=true; return; }
      if(_actOcupado()){ ACT._pendDibujo=true; ACT._pend.cat=ACT._pend.cat||p.cat; ACT._pend.stock=ACT._pend.stock||p.stock; ACT.upd=null; ACT.sync=false; _actAgendar(3000); return; }
      ACT._pendDibujo=false; renderActivacion();
    } else if(ACT._pendDibujo&&!_actOcupado()){ ACT._pendDibujo=false; renderActivacion(); }
    else _actVivoUi();
  };
  if(p.cat) google.script.run.withSuccessHandler(function(r){ res.cat=r; fin(); }).withFailureHandler(function(){ fin(); }).getTadaCatalogo(S.token);
  if(p.stock) google.script.run.withSuccessHandler(function(r){ res.st=r; fin(); }).withFailureHandler(function(){ fin(); }).getStock(S.token);
}
function _actVivoIniciar(){
  try{ if(window.TadaRealtime&&TadaRealtime.activacion) TadaRealtime.activacion(function(){ _actSync('stock'); },function(){ if(_actEnPag()) _actSync('cat'); },function(ok){ ACT.vivo=!!ok; _actVivoUi(); },function(){ _actSync(_actEnPag()?'todo':'stock'); _actReglasVivo(); },_actReglasVivo); }catch(e){}
  if(ACT._vivoOn) return; ACT._vivoOn=true;
  var n=0, nb=0;
  setInterval(function(){
    if(!_actEnPag()){ nb++; if(nb%3===0&&ACT.tada) _actSync('stock'); return; }   // fuera de la pantalla: red de seguridad cada 45 s solo del stock
    if(document.hidden) return;
    n++; _actSync(n%2===0?'todo':'cat');
  },ACT_VIVO_MS);
  document.addEventListener('visibilitychange',function(){ if(!document.hidden&&CURRENT_PAGE==='activacion') _actSync('todo'); });
  document.addEventListener('pointerdown',function(){ var ac=ACT._ac; if(ac&&ac.state==='suspended') ac.resume(); else if(!ac&&ACT.sonido) _actAudio(); if(ACT.cfg.voz&&!ACT._cal) _actCalienta(); },{passive:true});
  try{ if(window.speechSynthesis) window.speechSynthesis.addEventListener('voiceschanged',function(){ ACT._cal=false; }); }catch(e){}
  window.addEventListener('focus',function(){ if(CURRENT_PAGE==='activacion') _actSync('todo'); });
  _actTadaMensajes();
}
/* ── alarma de «sin stock»: cuando una salida, un M-T o un conteo deja un producto por debajo del mínimo ── */
function _actAudio(){
  try{ if(!ACT._ac){ var C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ACT._ac=new C(); } return ACT._ac; }catch(e){ return null; }
}
function _actSuena(tipo){
  if(!ACT.sonido) return; var ac=_actAudio(); if(!ac) return;
  var tono=function(){
    var t=ac.currentTime;
    (tipo==='bajo'?[0]:tipo==='hay'?[0,.2]:[0,.3,.6]).forEach(function(d,i){
      var o=ac.createOscillator(), g=ac.createGain(); o.type='sine'; o.frequency.value=tipo==='hay'?(i?880:660):(i%2?660:880);
      g.gain.setValueAtTime(.0001,t+d); g.gain.exponentialRampToValueAtTime(.35,t+d+.03); g.gain.exponentialRampToValueAtTime(.0001,t+d+.26);
      o.connect(g); g.connect(ac.destination); o.start(t+d); o.stop(t+d+.28);
    });
  };
  var chequeo=function(){ setTimeout(function(){ ACT.sinAudio=ac.state!=='running'; var h=document.getElementById('act-al-h'); if(h) h.style.display=ACT.sinAudio?'':'none'; },350); };
  if(ac.state==='running'){ tono(); ACT.sinAudio=false; } else { try{ ac.resume().then(function(){ tono(); chequeo(); }).catch(function(){ chequeo(); }); }catch(e){ chequeo(); } }
}
/* configuración de la alarma (se guarda en este navegador, por sede) */
function _actCfgCargar(){
  var c=_actLeer('alarma',null)||{}; var viejo=_actLeer('sonido',true)!==false;
  ACT.cfg={ sonido:c.sonido!==undefined?!!c.sonido:viejo, voz:c.voz!==false, notif:!!c.notif&&typeof Notification!=='undefined'&&Notification.permission==='granted', insistir:c.insistir!==false, previo:c.previo!==false, hay:c.hay!==false };
  ACT.sonido=ACT.cfg.sonido; ACT.hist=_actLeer('hist',[])||[];
}
function _actAlmTxt(){ return 'Alarma · '+(ACT.cfg.sonido?'con sonido':'sin sonido'); }
var ACT_ALM_OPC=[['sonido','Sonido','Tres tonos cuando un producto se queda sin stock'],['voz','Voz','Dice en voz alta qué producto se quedó sin stock'],['notif','Notificación del sistema','Aviso de Windows o del celular aunque estés en otra aplicación'],['insistir','Insistir hasta atenderla','Repite el sonido cada minuto hasta pulsar «Entendido»'],['previo','Aviso previo','Alerta amarilla cuando un producto está a un paso del mínimo'],['hay','Aviso de reposición','Alerta verde cuando vuelve el stock y hay códigos apagados para activar']];
function _actAlmPanel(){
  var f=ACT.cfg;
  return '<div class="act-pop act-alm'+(ACT.almPop?' on':'')+'" id="act-alm" role="dialog" aria-label="Alarma de sin stock" onclick="event.stopPropagation()">'+
    ACT_ALM_OPC.map(function(o){ return '<div class="act-al-r" onclick="this.querySelector(\'.act-sw\').click()"><div><b>'+o[1]+'</b><small>'+o[2]+'</small></div><button type="button" class="act-sw" data-k="'+o[0]+'" role="switch" aria-checked="'+(f[o[0]]?'true':'false')+'" aria-label="'+o[1]+'" onclick="event.stopPropagation();actCfg(\''+o[0]+'\')"></button></div>'; }).join('')+
    '<div class="act-pop-f"><button type="button" class="btn btn-ghost btn-sm" onclick="actHist()">Historial</button><button type="button" class="btn btn-primary btn-sm" onclick="actAlmProbar()">Probar alarma</button></div></div>';
}
function actAlmPop(e){ e.stopPropagation(); _actCerrarMenus(); if(ACT.pop) actPopCerrar(); ACT.almPop=!ACT.almPop; var p=document.getElementById('act-alm'), b=document.getElementById('act-snd'); if(p) p.classList.toggle('on',ACT.almPop); if(b) b.setAttribute('aria-expanded',ACT.almPop?'true':'false'); }
function actAlmCerrar(){ ACT.almPop=false; var p=document.getElementById('act-alm'), b=document.getElementById('act-snd'); if(p) p.classList.remove('on'); if(b) b.setAttribute('aria-expanded','false'); }
function _actCfgUi(){
  Array.prototype.forEach.call(document.querySelectorAll('#act-alm .act-sw'),function(b){ b.setAttribute('aria-checked',ACT.cfg[b.getAttribute('data-k')]?'true':'false'); });
  var b=document.getElementById('act-snd'); if(b) b.textContent=_actAlmTxt();
}
function actCfg(k){
  var on=!ACT.cfg[k];
  if(k==='notif'&&on){
    if(typeof Notification==='undefined'){ showToast('Este navegador no permite notificaciones','err'); return; }
    var fin=function(p){ if(p==='granted'){ ACT.cfg.notif=true; _actGuardar('alarma',ACT.cfg); _actCfgUi(); _actNotificar('Notificaciones activadas','Te avisaremos aunque estés en otra aplicación.','prueba'); } else { ACT.cfg.notif=false; _actCfgUi(); showToast('El navegador bloqueó las notificaciones. Permítelas en el candado de la barra de direcciones.','err'); } };
    if(Notification.permission==='granted') fin('granted'); else if(Notification.permission==='denied') fin('denied');
    else { try{ var r=Notification.requestPermission(function(p){ fin(p); }); if(r&&r.then) r.then(fin); }catch(e){ fin('denied'); } }
    return;
  }
  ACT.cfg[k]=on; if(k==='sonido') ACT.sonido=on; _actGuardar('alarma',ACT.cfg); _actCfgUi();
  if(k==='sonido'&&on) _actSuena(); if(k==='voz'&&on) _actHabla('Voz activada',true); if(k==='insistir') _actRepetirSync();
}
function actAlmProbar(){ _actSuena(); _actHabla(_actFraseVoz([{ n:'PILSEN CALLAO 630ML RT 12X1', cods:3, cant:2, need:3, modo:'p' }]),true); _actNotificar('Prueba de alarma','Así se verá una alarma de sin stock.','prueba'); }

/* voz, notificación del sistema, título y icono de la pestaña */
/* voces del navegador en español; se elige sola la más natural (las «Natural» de Edge y las de Google suenan mucho mejor que las básicas) */
function _actVoces(){ var v=[]; try{ v=window.speechSynthesis.getVoices()||[]; }catch(e){} return v.filter(function(x){ return /^es/i.test(x.lang); }); }
function _actVozPts(v){ var n=v.name+' '+v.lang, p=0; if(/natural/i.test(n)) p+=50; if(/online/i.test(n)) p+=20; if(/google/i.test(n)) p+=10; if(/es[-_](PE|MX|US|419|CO|AR|CL)/i.test(v.lang)) p+=5; else if(/es[-_]ES/i.test(v.lang)) p+=3; return p; }
function _actVozAuto(vs){ return vs.slice().sort(function(a,b){ return _actVozPts(b)-_actVozPts(a); })[0]||null; }
var ACT_VOZ_VEL=1.15, ACT_VOZ_LENTO=.9, ACT_VOZ_ORDEN=1.05;   /* voz fija: la mejor en español del navegador; «Sin stock» se dice más lento */
function _actVozElegida(){ return _actVozAuto(_actVoces()); }
/* la primera frase con una voz en red tarda varios segundos en empezar; una frase muda al primer clic deja la voz lista */
function _actCalienta(){
  if(ACT._cal||!window.speechSynthesis||!window.SpeechSynthesisUtterance) return; ACT._cal=true;
  try{ var v=_actVozElegida(); if(!v||v.localService) return; var u=new SpeechSynthesisUtterance('listo'); u.voice=v; u.lang=v.lang; u.volume=0; u.rate=2; window.speechSynthesis.speak(u); }catch(e){}
}
function _actHabla(partes,forzar){
  if((!ACT.cfg.voz&&!forzar)||!window.speechSynthesis||!window.SpeechSynthesisUtterance) return;
  if(typeof partes==='string') partes=[[partes,ACT_VOZ_VEL]];
  try{
    var v=_actVozElegida(), iniciado=false, loc=null; clearTimeout(ACT._vwd); window.speechSynthesis.cancel();
    var hablar=function(voz,vigilar){
      partes.forEach(function(x,i){
        var u=new SpeechSynthesisUtterance(x[0]);
        if(voz){ u.voice=voz; u.lang=voz.lang; } else u.lang='es-PE';
        u.rate=x[1]||ACT_VOZ_VEL; u.pitch=1;
        if(i===0){
          u.addEventListener('start',function(){ iniciado=true; });
          /* si la voz en red falla, se usa la local sin esperar */
          if(vigilar) u.addEventListener('error',function(e){ if(!iniciado&&e.error&&e.error!=='interrupted'&&e.error!=='canceled') respaldo(); });
        }
        window.speechSynthesis.speak(u);
      });
    };
    /* una alarma no puede esperar: si la voz en red tarda más de 1,5 s en empezar, se cambia a una voz del equipo */
    var respaldo=function(){ if(iniciado||!loc) return; clearTimeout(ACT._vwd); var l=loc; loc=null; try{ window.speechSynthesis.cancel(); }catch(e){} hablar(l,false); };
    if(v&&!v.localService){ loc=_actVoces().filter(function(x){ return x.localService; }).sort(function(a,b){ return _actVozPts(b)-_actVozPts(a); })[0]||null; if(loc) ACT._vwd=setTimeout(respaldo,1500); }
    hablar(v,true);
  }catch(e){}
}
/* ── cómo se dice el nombre de un producto ──
   Marcas en inglés y otros idiomas se escriben como suenan en español; las medidas y los números pasan a palabras. */
var ACT_PRON={
  /* cervezas y gaseosas */ pilsen:'pílsen', cusq:'cusqueña', cuqueña:'cusqueña', crital:'cristal', coronita:'coronita', budweiser:'bódwaiser', michelob:'míkelob', heineken:'jáineken', stella:'estela', artois:'artuá', leffe:'lef', sprite:'esprait', schweppes:'esuépes', fanta:'fanta', evervess:'éverves', pepsi:'pépsi', gatorade:'gatoréid', powerade:'paueréid', frugos:'frúgos', guaraná:'guaraná', ginger:'yínyer', ale:'eil', tonic:'tónic', club:'klab', soda:'soda', ice:'áis', zero:'cero', light:'láit',
  /* energizantes y rtd */ four:'for', loko:'loko', red:'red', bull:'bul', monster:'mónster', mike:'maik', mikes:'maiks', "mike's":'maiks', hard:'jard', lemonad:'limoneid', lemonade:'limoneid', maniak:'maniak', crazy:'créisi', wild:'uaild', fresh:'fresh', large:'larch', blue:'blu', black:'blak', green:'grin', pink:'pink', purple:'pérpol', ruby:'rubi', rose:'rosé', blonde:'blond', white:'uait', gold:'gold', golden:'gólden', big:'big', chill:'chil', cool:'kul', hot:'jot', sour:'sáuer', fruit:'fruta', twist:'tuist', apple:'ápol', passion:'pásion', strawberry:'estróberi', raspberry:'rásberi', blueberry:'blubéri', berries:'béris', watermelon:'uatermelón', citrus:'sítrus', cherry:'chéri', crush:'crash', cranberry:'cranbéri', crawberry:'cranbéri', tropical:'tropical', tamarind:'támarind', honey:'jani', spicy:'espáisi', peanut:'pínat', corn:'corn', pop:'pop', bbq:'barbacoa', snax:'esnacs', snack:'esnac', chips:'chips', cheetos:'chítos', lays:'léis', doritos:'doritos', picaras:'pícaras', halls:'jols', trident:'tráident', 'm&m’s':'eme y emes', "m&m's":'eme y emes', mule:'miul', mojito:'mojíto', spritz:'espritz', sex:'seks', beach:'bich', on:'on', the:'de', by:'bai', twist:'tuist', times:'taims', music:'miusic', yape:'yape', special:'espéshal', something:'sámzing', spirit:'espírit', wood:'uud', triple:'tríple', royale:'royal', milk:'milk', flying:'fláing', fish:'fish', fridge:'frich', shaker:'shéiker', mark:'mark', marketing:'márketing',
  /* licores */ russkaya:'ruskaya', smirnoff:'esmirnof', absolut:'ábsolut', vodka:'vodka', wasska:'uaska', gin:'yin', tanqueray:'tánkerei', beefeater:'bifíter', bombay:'bombéi', sapphire:'safáir', hendricks:'jéndriks', london:'lóndon', dry:'drai', jagermeister:'yégermáister', aperol:'aperol', johnnie:'yoni', walker:'uóker', jack:'yak', daniels:'dániels', old:'old', parr:'par', chivas:'chívas', regal:'rigal', label:'léibel', grants:'grans', ballantines:'balantains', bacardi:'bakardí', captain:'káptin', morgan:'mórgan', havana:'habana', cuervo:'cuervo', zacapa:'sacapá', botran:'botrán', whisky:'güisqui', whiskey:'güisqui', tequila:'tequila', jose:'josé', "bailey's":'béilis', baileys:'béilis', cinzano:'chinsano', riccadonna:'ricadona', asti:'asti', prosseco:'proseco', prosecco:'proseco', moscato:'moscato', primadonna:'primadona', rioja:'rioja', verdejo:'verdejo', tempranillo:'tempranillo', cabernet:'cabernét', sauvignon:'sovinión', sauvig:'sovinión', 'sauv.':'sovinión', merlot:'merló', syrah:'sirá', malbec:'malbec', blanc:'blan', sevilla:'sevilla', navarro:'navarro', correas:'correas', casillero:'casillero', diablo:'diablo', rueda:'rueda', trapiche:'trapiche', broquel:'broquel', riscal:'riscal', marques:'márques', estancia:'estáncia', mendoza:'mendoza', santiago:'santiago', queirolo:'keirolo', tabernero:'tabernero', intipalka:'intipalka', borgoña:'borgoña', mosto:'mosto', vat:'vat', yo:'años', hoso:'', ra:'', sg:'', cg:'', asa:'',
  /* otros */ lucky:'láki', strike:'estráik', marlboro:'marlboro', cajetilla:'cajetilla', mascar:'mascar', embolsado:'embolsado', picaras:'pícaras', extremas:'extremas', tada:'tada', casa:'casa', lan:'lan', ki:'ki', kaufmann:'káufman', garcia:'garcía', jarabe:'jarabe', eucalipto:'eucalipto', 'fuerte-lyptus':'fuerte eucalipto', 'quebranta+ginger':'quebranta yínyer', vegapink:'vega pink', viino:'vino', vina:'viña', viña:'viña', pina:'piña', colada:'colada', sandia:'sandía', pet:'pet', rtd:'erre te de', bot:'botella', unn:'unidades', und:'unidades', ret:'retornable', rt:'retornable', nr:'no retornable', nrb:'no retornable', al:'lata', lta:'lata', cp:'caja', pq:'pack', plg:'pulgadas', lts:'litros', lt:'litros', lt:'litros', kg:'kilos', gr:'gramos', g:'gramos', ml:'mililitros', cl:'centilitros', bl:'bolsa', onzas:'onzas'
};
var ACT_PRON_N={0:'cero',1:'uno',2:'dos',3:'tres',4:'cuatro',5:'cinco',6:'seis',7:'siete',8:'ocho',9:'nueve',10:'diez',11:'once',12:'doce',13:'trece',14:'catorce',15:'quince',16:'dieciséis',17:'diecisiete',18:'dieciocho',19:'diecinueve',20:'veinte',21:'veintiuno',22:'veintidós',23:'veintitrés',24:'veinticuatro',25:'veinticinco',26:'veintiséis',27:'veintisiete',28:'veintiocho',29:'veintinueve'};
function _actNumPal(n){
  if(ACT_PRON_N[n]!==undefined) return ACT_PRON_N[n];
  var D=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'], C=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
  if(n<100) return D[Math.floor(n/10)]+(n%10?' y '+ACT_PRON_N[n%10]:'');
  if(n===100) return 'cien';
  if(n<1000) return C[Math.floor(n/100)]+(n%100?' '+_actNumPal(n%100):'');
  if(n<1000000){ var m=Math.floor(n/1000); return (m===1?'mil':_actNumPal(m)+' mil')+(n%1000?' '+_actNumPal(n%1000):''); }
  return String(n);
}
function _actNombreVoz(n){
  var t=' '+String(n||'').toLowerCase().replace(/[’`]/g,"'").replace(/[()\[\]\/*;:]/g,' ').replace(/,/g,' ')+' ';
  /* presentaciones: 12x1, 6px1, x6, 24p → «pack de N»; 1x1 no se dice */
  t=t.replace(/([a-záéíóúñ])(\d)/g,'$1 $2');   /* «AFRUTADO750ML» → «AFRUTADO 750ML» */
  t=t.replace(/\b1\s*x\s*1\b/g,' ').replace(/\bx\s*1\b/g,' ').replace(/(\d+)\s*cp\b/g,' caja de $1 ').replace(/(\d+)\s*px\s*\d+/g,' pack de $1 ').replace(/(\d+)\s*x\s*\d+(?!\s*ml)/g,' pack de $1 ').replace(/(\d+)\s*p\b(?!\s*x)/g,' pack de $1 ')
     .replace(/\bx\s*(\d+)\s*(?:und|unid\w*)?\b/g,function(m,k){ return +k<=48?' pack de '+k+' ':' '+k+' '; }).replace(/\b(\d+)\s*und\b/g,' pack de $1 ');
  /* medidas */
  t=t.replace(/\b1[.,]5\s*(?:lts?|l|litros?)\b/g,' litro y medio ').replace(/\b1[.,]5\s*kg\b/g,' kilo y medio ')
     .replace(/(\d+(?:[.,]\d+)?)\s*(?:lts?|l|litros?)\b/g,'$1 litros').replace(/(\d+(?:[.,]\d+)?)\s*kg\b/g,'$1 kilos').replace(/(\d+(?:[.,]\d+)?)\s*(?:gr|g)\b/g,'$1 gramos')
     .replace(/(\d+)\s*ml\b/g,'$1 mililitros').replace(/(\d+)\s*yo\b/g,'$1 años').replace(/\b1\s*litro\b/g,' un litro');
  /* palabras y siglas */
  t=t.split(/\s+/).map(function(w){
    var k=w.replace(/[.\-–]+$/,''); if(!k) return '';
    if(Object.prototype.hasOwnProperty.call(ACT_PRON,k)) return ACT_PRON[k];
    return k;
  }).join(' ');
  /* números a palabras (decimales: «dos punto veinticinco») */
  t=t.replace(/\d+(?:[.,]\d+)?/g,function(m){
    var pt=m.split(/[.,]/), e=_actNumPal(+pt[0]);
    if(pt[1]!==undefined) e+=' punto '+(/^0/.test(pt[1])?pt[1].split('').map(function(d){ return ACT_PRON_N[+d]; }).join(' '):_actNumPal(+pt[1]));
    return e;
  });
  t=t.replace(/\buno (?=litros?|packs?|kilos?|gramos?|mililitros?|años?)/g,'un ').replace(/\bun litros\b/g,'un litro').replace(/\bpack de un\b/g,' ').replace(/\bpack pack de\b/g,'pack de').replace(/\bpack de pack de\b/g,'pack de').replace(/\s-\w\b/g,' ').replace(/(^|\s)(\S+) \2(?=\s|$)/g,'$1$2');
  return t.replace(/[.\-–+&]+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim().slice(0,90);
}
function _actNotificar(titulo,cuerpo,tag){
  if(!ACT.cfg.notif||typeof Notification==='undefined'||Notification.permission!=='granted') return;
  if(tag!=='prueba'&&!document.hidden&&document.hasFocus&&document.hasFocus()) return;   // si estás mirando la app, ya ves el aviso
  var op={ body:cuerpo, tag:'sin-stock-'+(tag||''), renotify:true, icon:'icons/icon-192.png', badge:'icons/icon-192.png', requireInteraction:tag!=='prueba' };
  try{
    if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(function(r){ if(r&&r.showNotification) r.showNotification(titulo,op); else new Notification(titulo,op); }).catch(function(){ try{ new Notification(titulo,op); }catch(e){} });
    else new Notification(titulo,op);
  }catch(e){}
}
function _actFavicon(n){
  var l=document.querySelector('link[rel~="icon"]'); if(!l) return;
  if(ACT._fav0===undefined) ACT._fav0=l.getAttribute('href');
  if(!n){ l.setAttribute('href',ACT._fav0); return; }
  var c=document.createElement('canvas'); c.width=c.height=64; var g=c.getContext('2d'), im=new Image();
  var pinta=function(){ g.fillStyle='#E5484D'; g.beginPath(); g.arc(46,18,17,0,7); g.fill(); g.fillStyle='#fff'; g.font='bold 24px sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(n>9?'9+':String(n),46,19); try{ l.setAttribute('href',c.toDataURL('image/png')); }catch(e){} };
  im.onload=function(){ g.drawImage(im,0,0,64,64); pinta(); }; im.onerror=pinta; im.src=ACT._fav0;
}
function _actPendSync(){
  var n=ACT.alarmas.length;
  if(ACT._tit0===undefined) ACT._tit0=document.title;
  if(n&&!ACT._titT){ ACT._titX=false; ACT._titT=setInterval(function(){ if(!ACT.alarmas.length||!document.hidden){ document.title=ACT._tit0; return; } ACT._titX=!ACT._titX; document.title=ACT._titX?'('+ACT.alarmas.length+') Desactivar códigos':ACT._tit0; },1000); }
  if(!n&&ACT._titT){ clearInterval(ACT._titT); ACT._titT=null; document.title=ACT._tit0; }
  if(ACT._favN!==n){ ACT._favN=n; _actFavicon(n); }
  _actRepetirSync();
}
/* insistir: mientras haya productos sin stock sin atender, se repite cada minuto */
function _actRepetirSync(){
  var hay=ACT.cfg.insistir&&ACT.alarmas.some(function(a){ return a.tipo==='sin'; });
  if(hay&&!ACT._repT) ACT._repT=setInterval(function(){
    var sin=ACT.alarmas.filter(function(a){ return a.tipo==='sin'; }); if(!sin.length||!ACT.cfg.insistir){ _actRepetirSync(); return; }
    _actSuena(); _actHabla(_actFraseVoz(sin)); _actNotificar(_actTit(sin)+' · '+sin.length+(sin.length===1?' producto':' productos'),sin.slice(0,3).map(function(a){ return a.n+' ('+_actQuedan(a)+')'; }).join(', '),'sin');
  },60000);
  if(!hay&&ACT._repT){ clearInterval(ACT._repT); ACT._repT=null; }
}
/* títulos: «Sin stock» solo si de verdad no queda nada; si quedan unidades pero bajo el mínimo, «Bajo el mínimo» */
function _actTit(l){ return l.every(function(a){ return a.cant<=0; })?'Sin stock':'Bajo el mínimo'; }
/* «Queda un pack» / «Quedan dos packs» (los números van en palabras para que la voz los diga con naturalidad) */
function _actQuedanVoz(a){
  var u=a.modo==='u'?['unidad','unidades']:['pack','packs'], n=a.cant;
  return n===1?'Queda '+(a.modo==='u'?'una':'un')+' '+u[0]+'.':'Quedan '+_actNumPal(n)+' '+u[1]+'.';
}
/* voz corta: lo primero es la orden (un poco más lenta), después el producto y cuánto queda */
function _actNombreVozCorto(n){
  var ps=_actNombreVoz(n).split(' '), m=-1, i;
  for(i=0;i<ps.length;i++){ if(/^(mililitros|litros|litro|gramos|kilos|kilo)$/.test(ps[i])){ m=i; break; } }
  var fin=Math.min(ps.length-1,5);
  if(m>=0){
    fin=m; if((ps[m]==='litro'||ps[m]==='kilo')&&ps[m+1]==='y'&&ps[m+2]==='medio') fin=m+2;
    var nx=ps[fin+1]; if(nx==='no'&&ps[fin+2]==='retornable') fin+=2; else if(nx&&/^(lata|botella|pet|retornable)$/.test(nx)) fin+=1;
  }
  return ps.slice(0,fin+1).join(' ').replace(/ mililitros\b/g,'');
}
function _actFraseVoz(l){
  var nom=function(x){ return _actNombreVozCorto(x.n); }, tot=l.reduce(function(t,x){ return t+(x.cods||0); },0), cero=l.every(function(a){ return a.cant<=0; });
  var orden=tot?'Desactivar '+(tot===1?'el código':_actNumPal(tot)+' códigos')+'.':'';
  if(l.length===1){ var x=l[0];
    if(x.cant<=0) return [['Sin stock.',ACT_VOZ_LENTO],[nom(x)+'.'+(orden?' '+orden:''),ACT_VOZ_VEL]];
    return [[orden||'Bajo el mínimo.',ACT_VOZ_ORDEN],[nom(x)+'. '+_actQuedanVoz(x),ACT_VOZ_VEL]];
  }
  var nombres=_actNumPal(l.length)+' productos: '+(l.length===2?l.map(nom).join(' y '):l.slice(0,2).map(nom).join(', ')+' y '+_actNumPal(l.length-2)+' más')+'.';
  return cero?[['Sin stock.',ACT_VOZ_LENTO],[nombres+(orden?' '+orden:''),ACT_VOZ_VEL]]:[[orden||'Bajo el mínimo.',ACT_VOZ_ORDEN],[nombres,ACT_VOZ_VEL]];
}


/* historial de alarmas (últimas 60, por sede) */
function _actHistAdd(a){
  ACT.hist.unshift({ sku:a.sku, n:a.n, u:a.u, cant:a.cant, need:a.need, modo:a.modo, cods:a.cods, tipo:a.tipo, t:a.t.toISOString() }); ACT.hist=ACT.hist.slice(0,60); _actGuardar('hist',ACT.hist);
}
function actHist(){
  actAlmCerrar();
  var m=document.getElementById('act-hist'); if(m) m.remove();
  var f=function(iso){ var d=new Date(iso); return isNaN(d)?'':d.toLocaleString('es-PE',{timeZone:'America/Lima',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}); };
  var filas=ACT.hist.length?ACT.hist.map(function(h){ return '<div class="act-hr '+(h.tipo==='bajo'?'bajo':h.tipo==='hay'?'hay':'sin')+'"><span class="d"></span><div><b>'+esc(h.n)+'</b><small>SKU '+esc(h.sku)+' · '+(h.tipo==='bajo'?'cerca del mínimo':h.tipo==='hay'?'volvió el stock':'sin stock')+' · '+_actQuedan(h)+(h.tipo==='bajo'?'':' · '+(h.tipo==='hay'?_actCodTxtH(h.cods):_actCodTxt(h.cods)))+'</small></div><span class="t">'+f(h.t)+'</span></div>'; }).join(''):'<div class="act-hv">Todavía no hubo alarmas en este navegador.</div>';
  m=document.createElement('div'); m.id='act-hist'; m.className='act-mod'; m.setAttribute('role','dialog'); m.setAttribute('aria-label','Historial de alarmas');
  m.innerHTML='<div class="act-hc"><div class="act-hh"><b>Historial de alarmas</b><button type="button" class="btn btn-ghost btn-sm" onclick="actHistCerrar()">Cerrar</button></div><div class="act-hl">'+filas+'</div>'+(ACT.hist.length?'<div class="act-hf"><button type="button" class="btn btn-ghost btn-sm" onclick="actHistBorrar()">Vaciar historial</button></div>':'')+'</div>';
  m.onclick=function(e){ if(e.target===m) actHistCerrar(); };
  document.body.appendChild(m);
}
function actHistCerrar(){ _actModSalir(document.getElementById('act-hist')); }
function actHistBorrar(){ ACT.hist=[]; _actGuardar('hist',ACT.hist); actHist(); }

/* estado por SKU según el stock (sin contar el factor del combo): sirve para saber cuál acaba de quedarse sin stock o cerca del mínimo */
function _actSkuBase(){
  var m={}; ACT.ev.forEach(function(x){ if(x.r.obs) return; x.v.comps.forEach(function(c){
    if(c.ign||!c.sku||c.noStock) return; var ok=c.cant>=c.need, cerca=ok&&c.cant<=c.need+1;
    if(!m[c.sku]) m[c.sku]={ ok:ok, cerca:cerca, n:c.desc||c.bees||c.txt, u:c.units, cant:c.cant, need:c.need, modo:c.modo }; else if(!ok){ m[c.sku].ok=false; m[c.sku].cerca=false; }
  }); });
  return m;
}
function _actAlarmas(antes){
  var ahora=_actSkuBase(), sin=[], bajo=[], hay=[];
  var codsDe=function(k,accs){ return ACT.ev.filter(function(x){ return !x.r.obs&&accs.indexOf(x.v.accion)>=0&&x.v.comps.some(function(c){ return c.sku===k; }); }).length; };
  Object.keys(ahora).forEach(function(k){
    var a0=antes&&antes[k]; if(!a0) return;
    var it=function(tipo,cods){ return { sku:k, n:ahora[k].n, u:ahora[k].u, cant:ahora[k].cant, need:ahora[k].need, modo:ahora[k].modo, cods:cods, tipo:tipo, t:new Date() }; };
    if(a0.ok&&!ahora[k].ok) sin.push(it('sin',codsDe(k,['apagar','falta'])));
    else if(ACT.cfg.previo&&a0.ok&&!a0.cerca&&ahora[k].cerca) bajo.push(it('bajo',0));
    else if(ACT.cfg.hay&&!a0.ok&&ahora[k].ok){ var c=codsDe(k,['encender']); if(c) hay.push(it('hay',c)); }   /* volvió el stock: solo avisa si hay códigos apagados en Tada que ya se pueden encender */
  });
  var todas=sin.concat(hay,bajo); if(!todas.length) return;
  todas.forEach(function(a){ ACT.alarmas=ACT.alarmas.filter(function(x){ return x.sku!==a.sku; }); ACT.alarmas.unshift(a); _actHistAdd(a); });
  var orden={ sin:0, hay:1, bajo:2 }; ACT.alarmas.sort(function(a,b){ return orden[a.tipo]-orden[b.tipo]; });
  if(sin.length){ _actSuena(); _actHabla(_actFraseVoz(sin)); _actNotificar(_actTit(sin)+' · '+sin.length+(sin.length===1?' producto':' productos'),sin.slice(0,3).map(function(a){ return a.n+' ('+_actQuedan(a)+')'; }).join(', '),'sin'); }
  else if(hay.length){ _actSuena('hay'); _actHabla(_actFraseVozHay(hay)); _actNotificar('Ya hay stock · '+hay.length+(hay.length===1?' producto':' productos'),hay.slice(0,3).map(function(a){ return a.n+' ('+_actCodTxtH(a.cods)+')'; }).join(', '),'hay'); }
  else { _actSuena('bajo'); _actHabla([['Cerca del mínimo.',ACT_VOZ_VEL],[_actNombreVoz(bajo[0].n)+'. '+_actQuedanVoz(bajo[0])+(bajo.length>1?' Y '+(bajo.length-1)+' más.':''),ACT_VOZ_VEL]]); _actNotificar('Cerca del mínimo · '+bajo.length+(bajo.length===1?' producto':' productos'),bajo.slice(0,3).map(function(a){ return a.n; }).join(', '),'bajo'); }
  _actPendSync();
  if(!_actEnPag()) _actGalMostrar();
}
/* voz de reposición: «Ya hay stock. <producto>. Activar tres códigos.» */
function _actFraseVozHay(l){
  var tot=l.reduce(function(t,x){ return t+(x.cods||0); },0), orden='Activar '+(tot===1?'el código':_actNumPal(tot)+' códigos')+'.', nom=function(x){ return _actNombreVozCorto(x.n); };
  if(l.length===1) return [['Ya hay stock.',ACT_VOZ_LENTO],[nom(l[0])+'. '+orden,ACT_VOZ_VEL]];
  return [['Ya hay stock.',ACT_VOZ_LENTO],[_actNumPal(l.length)+' productos: '+(l.length===2?l.map(nom).join(' y '):l.slice(0,2).map(nom).join(', ')+' y '+_actNumPal(l.length-2)+' más')+'. '+orden,ACT_VOZ_VEL]];
}
function _actAlarmaHtml(){
  if(!ACT.alarmas.length) return '';
  var sin=ACT.alarmas.filter(function(a){ return a.tipo==='sin'; }), hay=ACT.alarmas.filter(function(a){ return a.tipo==='hay'; }), bajo=ACT.alarmas.filter(function(a){ return a.tipo==='bajo'; }), totH=hay.reduce(function(t,x){ return t+x.cods; },0);
  var tot=sin.reduce(function(a,x){ return a+x.cods; },0), hh=function(d){ return d.toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit',hour12:false}); };
  var li=ACT.alarmas.slice(0,6).map(function(a){ return '<li class="'+(a.tipo==='sin'?'':a.tipo)+'"><b>'+esc(a.n)+'</b><small>SKU '+esc(a.sku)+' · '+_actQuedan(a)+' · '+(a.tipo==='sin'?_actCodTxt(a.cods):a.tipo==='hay'?_actCodTxtH(a.cods):'cerca del mínimo')+' · '+hh(a.t)+'</small></li>'; }).join('');
  var tit=sin.length?_actTit(sin)+' · '+sin.length+(sin.length===1?' producto':' productos'):hay.length?'Ya hay stock · '+hay.length+(hay.length===1?' producto':' productos'):'Cerca del mínimo · '+bajo.length+(bajo.length===1?' producto':' productos');
  var nueva=ACT.alarmas.some(function(a){ return !a.visto; }); ACT.alarmas.forEach(function(a){ a.visto=true; });
  var sub=sin.length?(tot?'Desactivar '+tot+(tot===1?' código':' códigos')+' en Tada':'Ningún código activo por desactivar')+(bajo.length?' · '+bajo.length+' cerca del mínimo':''):hay.length?'Activar '+totH+(totH===1?' código':' códigos')+' en Tada':'Están a un paso del mínimo';
  return '<section class="act-al'+(sin.length?'':hay.length?' hay':' bajo')+(nueva?' in':'')+'" id="act-al" role="alert"><div class="act-al-t"><b>'+tit+'</b><span>'+sub+'</span><span class="act-sp"></span>'+
    '<button type="button" class="btn btn-ghost btn-sm" onclick="actAlarmaVer()">Ver códigos</button><button type="button" class="btn btn-sm act-al-ok" onclick="actAlarmaCerrar()">Entendido</button></div><ul>'+li+(ACT.alarmas.length>6?'<li><small>y '+(ACT.alarmas.length-6)+' más</small></li>':'')+'</ul>'+
    '<div class="act-al-h" id="act-al-h" style="display:'+(ACT.sinAudio?'':'none')+'">El navegador bloqueó el sonido. Haz clic en cualquier parte de la página para activarlo.</div></section>';
}
function _actCodTxtH(n){ return 'activar '+n+(n===1?' código':' códigos'); }
function _actCodTxt(n){ return n?'desactivar '+n+(n===1?' código':' códigos'):'ningún código activo por desactivar'; }
function _actQuedan(a){ if(a.tipo==='hay'&&a.need!==undefined) return 'hay '+a.cant+' de '+a.need+(a.modo==='u'?' u.':' packs'); return a.need===undefined?'quedan '+a.u+' u.':(a.cant<=0?'sin stock':'quedan '+a.cant+' de '+a.need+(a.modo==='u'?' u.':' packs')); }
/* salir es más rápido que entrar: 150 ms de salida frente a 220 ms de entrada */
function _actSalida(e){ if(!e||e.classList.contains('out')) return; e.classList.add('out'); setTimeout(function(){ if(e.parentNode) e.parentNode.removeChild(e); },160); }
function _actGalQuitar(){ _actSalida(document.getElementById('act-gal')); }
function _actGalMostrar(){
  var a=ACT.alarmas; if(!a.length) return;
  var sin=a.filter(function(x){ return x.tipo==='sin'; }), hay=a.filter(function(x){ return x.tipo==='hay'; }), bajo=a.filter(function(x){ return x.tipo==='bajo'; }), tot=sin.reduce(function(t,x){ return t+x.cods; },0), totH=hay.reduce(function(t,x){ return t+x.cods; },0), e=document.getElementById('act-gal');
  if(e&&e.classList.contains('out')){ e.parentNode.removeChild(e); e=null; }
  if(!e){ e=document.createElement('div'); e.id='act-gal'; e.setAttribute('role','alert'); document.body.appendChild(e); void e.offsetWidth; e.classList.add('on'); }   /* la reflow fuerza el estado inicial; así también entra con la pestaña en segundo plano */
  e.classList.toggle('bajo',!sin.length&&!hay.length); e.classList.toggle('hay',!sin.length&&hay.length>0);
  e.innerHTML='<div class="g-t"><b>'+(sin.length?_actTit(sin)+' · '+sin.length+(sin.length===1?' producto':' productos'):hay.length?'Ya hay stock · '+hay.length+(hay.length===1?' producto':' productos'):'Cerca del mínimo · '+bajo.length+(bajo.length===1?' producto':' productos'))+'</b><button type="button" class="g-x" aria-label="Cerrar aviso" onclick="actGalCerrar()">×</button></div>'+
    '<div class="g-n">'+esc(a[0].n)+(a.length>1?' y '+(a.length-1)+' más':'')+'</div><small>'+_actQuedan(a[0])+(sin.length?(tot?' · desactivar '+tot+(tot===1?' código':' códigos'):''):hay.length&&totH?' · '+_actCodTxtH(totH):'')+'</small>'+
    '<button type="button" class="btn btn-sm act-al-ok" onclick="actGalVer()">Ver en Activación</button>';
}
function actGalCerrar(){ ACT.alarmas=[]; _actGalQuitar(); _actPendSync(); }
function actGalVer(){
  _actGalQuitar(); _actAlarmaFiltro(); navTo('activacion',document.getElementById('nav-activacion'));
}
function _actAlarmaFiltro(){
  var haySin=ACT.alarmas.some(function(a){ return a.tipo==='sin'; }), hayRep=!haySin&&ACT.alarmas.some(function(a){ return a.tipo==='hay'; });
  ACT.filtro=haySin?'apagar':hayRep?'encender':'todos'; ACT.q=ACT.alarmas.length===1?ACT.alarmas[0].sku:''; ACT.fcat=''; ACT.fmarca=''; ACT.recien={}; ACT.sel={}; ACT.max=120;
}
function actAlarmaCerrar(){ ACT.alarmas=[]; _actSalida(document.getElementById('act-al')); _actGalQuitar(); _actPendSync(); }
function actAlarmaVer(){
  _actAlarmaFiltro(); renderActivacion();
  var l=document.getElementById('act-lista'); if(l) l.scrollIntoView({block:'start',behavior:'smooth'});
}

/* al volver a la pantalla (navTo) se pone al día si quedó pendiente */
function actAlEntrar(){ _actTadaMensajes(); _actGalQuitar(); if(ACT.tada&&!ACT.sync) _actSync('todo'); }

/* ── submenú de Stock en el menú lateral ── */
function _setSbGrpStock(abrir){
  var g=document.getElementById('sb-grp-stock'); if(!g) return;
  g.classList.toggle('open',!!abrir);
  var h=document.getElementById('nav-stock-grp'); if(h) h.setAttribute('aria-expanded',abrir?'true':'false');
}
function toggleSbGrpStock(){ var g=document.getElementById('sb-grp-stock'); if(g) _setSbGrpStock(!g.classList.contains('open')); }
