/* ══════════════════════════════════════════════════════════════
   ACTIVACIÓN DE CÓDIGOS (Tada) — submenú de Stock
   Cruza la lista de productos de Tada con el Maestro de Bees (descripción -> SKU y unidades por pack)
   y con el stock de la sede, y propone qué códigos apagar o encender. No cambia nada en Tada.
   · Un código de Tada puede juntar varios productos ("A + B"): se apaga si falta aunque sea uno.
   · Se mide en packs disponibles: packs = stock del SKU / unidades que pide el código (factor de Bees).
   · Mínimo de packs por categoría (cervezas 4, el resto 1), editable.
   · Regalos y accesorios se deciden a mano: se pueden ignorar, o agregar/cambiar componentes de cada código.
   Lo que se carga y se edita queda guardado en este navegador, por sede.
   ══════════════════════════════════════════════════════════════ */
var ACT_LISTA_FECHA='02/12/2026';   // fecha en que se extrajo la lista que viene incluida en la app (data/tada_inventario.json)
var ACT={ recien:{}, incl:false, tada:null, ts:0, bees:[], stk:{}, cats:[], ov:{}, umbral:{}, ign:false, filtro:'todos', q:'', max:120, ev:[], edit:null };
var ACT_UMBRAL0={ 'CERVEZAS':4 };
var ACT_REGALO=/gratis|regalo|vasos?\b|shaker|dados|cooler|bolso|polo\b|abanico|gorra|wasska|bowl|sticker|chelerit/i;

/* ── almacenamiento local, por sede ── */
function _actSede(){ var e=document.getElementById('sb-sede'); return ((e&&e.textContent)||'sede').trim(); }
function _actKey(k){ return 'tada_act_'+_actSede()+'_'+k; }
function _actLeer(k,def){ try{ var v=localStorage.getItem(_actKey(k)); return v?JSON.parse(v):def; }catch(e){ return def; } }
function _actGuardar(k,v){ try{ localStorage.setItem(_actKey(k),JSON.stringify(v)); return true; }catch(e){ return false; } }

/* ── normalización de nombres ── */
function _actNorm(s){
  s=String(s==null?'':s);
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
  var ex={}, base={}, toks=[];
  ACT.bees.forEach(function(b){
    if(!b.sku) return;
    var k=_actNorm(b.descripcion), bk=_actSinPref(k), e={ d:b.descripcion, sku:String(b.sku), factor:Number(b.factor)||1, pref:_actPref(k), k:k, bk:bk };
    if(!ex[k]) ex[k]=e;
    (base[bk]||(base[bk]=[])).push(e);
    toks.push({ e:e, t:bk.split(' ').filter(function(x){ return x.length>1; }) });
  });
  ACT.bx={ ex:ex, base:base, toks:toks };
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
  B.toks.forEach(function(o){ var j=_actJaccard(tk,o.t); if(j>mj){ mj=j; mejor=o.e; } });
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
function _actNeed(cat){ var v=ACT.umbral[cat]; if(v===undefined||v===null||v==='') v=ACT_UMBRAL0[cat]; if(v===undefined) v=1; return Math.max(0,Number(v)||0); }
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
    c.units=s?Math.max(0,s.stock):0; c.packs=Math.floor(c.units/(c.factor||1)); c.need=_actNeed(c.cat); c.ok=c.packs>=c.need;
    if(!c.ok) falta.push(c);
  });
  var ok=!falta.length, on=row.on===true, accion;
  if(sin>0) accion='revisar';
  else if(row.on===null||row.on===undefined) accion=ok?'hay':'falta';   // la tienda aún no subió el estado de Tada
  else if(ok) accion=on?'ok_on':'encender'; else accion=on?'apagar':'ok_off';
  return { comps:comps, falta:falta, sin:sin, ok:ok, accion:accion };
}
var ACT_ACC={ hay:['Hay stock de todo','a-si'], falta:['Falta stock','a-no'], apagar:['Apagar','a-no'], encender:['Encender','a-si'], revisar:['Revisar','a-rv'], ok_on:['Activo · sin cambio','a-ok'], ok_off:['Apagado · sin cambio','a-ok'] };

/* ── carga de datos ── */
function loadActivacion(){
  if(!S||!S.token){ errBox('activacion-root','Sin sesión activa. Recarga la página.','activacion'); PAGE_LOADING['activacion']=false; return; }
  var t=(REQ_TOKEN.activacion=(REQ_TOKEN.activacion||0)+1), res={ st:null, bb:null, tc:null }, falta=3;
  var listo=function(){
    if(--falta>0||t!==REQ_TOKEN.activacion) return;
    PAGE_LOADING['activacion']=false;
    if(!res.st||!res.st.ok){ errBox('activacion-root',(res.st&&res.st.error)||'No se pudo leer el stock','activacion'); return; }
    if(!res.bb||!res.bb.ok){ errBox('activacion-root',(res.bb&&res.bb.error)||'No se pudo leer el Maestro de Bees','activacion'); return; }
    ACT.stk={}; var cs={};
    res.st.data.forEach(function(x){ ACT.stk[String(x.sku)]={ stock:Number(x.stock)||0, cat:x.categoria||'', desc:x.desc||'' }; if(x.categoria) cs[x.categoria]=1; });
    ACT.cats=Object.keys(cs).sort();
    ACT.bees=res.bb.data||[]; _actIndexar();
    ACT.tada=null; ACT.ts=0; ACT.fechaDb='';
    if(res.tc&&res.tc.ok&&res.tc.filas.length){ ACT.tada=res.tc.filas; ACT.fechaDb=res.tc.fecha||''; }
    ACT.ov=_actLeer('ov',{})||{}; ACT.umbral=_actLeer('umbral',{})||{}; ACT.ign=!!_actLeer('ign',false);
    ACT.max=120; ACT.incl=false;
    if(!ACT.tada){   // sin lista propia: se usa la que viene incluida en la app
      fetch('data/tada_inventario.json').then(function(r){ if(!r.ok) throw new Error('sin lista'); return r.json(); })
        .then(function(j){ ACT.tada=j.filas; ACT.ts=0; ACT.incl=true; if(j.fecha) ACT_LISTA_FECHA=j.fecha; })
        .catch(function(){ ACT.tada=null; })
        .then(function(){ _actCalcular(); renderActivacion(); });
      return;
    }
    _actCalcular(); renderActivacion();
  };
  google.script.run.withSuccessHandler(function(r){ res.st=r; listo(); }).withFailureHandler(function(e){ res.st={ ok:false, error:e.message }; listo(); }).getStock(S.token);
  google.script.run.withSuccessHandler(function(r){ res.bb=r; listo(); }).withFailureHandler(function(e){ res.bb={ ok:false, error:e.message }; listo(); }).getMaestroMBEES(S.token);
  google.script.run.withSuccessHandler(function(r){ res.tc=r; listo(); }).withFailureHandler(function(){ res.tc=null; listo(); }).getTadaCatalogo(S.token);   // si falla, se usa la lista incluida
}
function _actCalcular(){ ACT.ev=(ACT.tada||[]).map(function(r){ return { r:r, v:_actEvaluar(r) }; }); }

/* ── pantalla ── */
function _actFechaLinda(iso){ var m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m?m[3]+'/'+m[2]+'/'+m[1]:String(iso||''); }
function _actConteos(){ var c={ todos:ACT.ev.length, apagar:0, encender:0, revisar:0, sin:0, hay:0, falta:0 }; ACT.ev.forEach(function(x){ var a=x.v.accion; if(a==='apagar') c.apagar++; else if(a==='encender') c.encender++; else if(a==='revisar') c.revisar++; else if(a==='hay') c.hay++; else if(a==='falta') c.falta++; else c.sin++; }); return c; }
function _actVisibles(){
  var q=_actNorm(ACT.q), f=ACT.filtro;
  return ACT.ev.filter(function(x){
    var a=x.v.accion, rc=x.r.id!==undefined&&ACT.recien[x.r.id];
    if(f==='apagar'&&a!=='apagar'&&rc!=='apagar') return false; if(f==='encender'&&a!=='encender'&&rc!=='encender') return false; if(f==='revisar'&&a!=='revisar') return false; if(f==='hay'&&a!=='hay') return false; if(f==='falta'&&a!=='falta') return false;
    if(f==='sin'&&(a!=='ok_on'&&a!=='ok_off')) return false;
    if(q&&_actNorm(x.r.d).indexOf(q)<0) return false; return true; });
}
function renderActivacion(){
  var root=document.getElementById('activacion-root'); if(!root) return;
  var tienda=_actSede(), n=ACT.tada?ACT.tada.length:0;
  var fecha=ACT.ts?new Date(ACT.ts).toLocaleString('es-PE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'';
  var cats=ACT.cats.map(function(c){ return '<label class="act-um"><span>'+esc(c)+'</span><input type="number" min="0" step="1" inputmode="numeric" value="'+_actNeed(c)+'" onchange="actUmbral(this.dataset.c,this.value)" data-c="'+esc(c)+'" aria-label="Packs mínimos de '+esc(c)+'"></label>'; }).join('');
  root.innerHTML=
   '<div class="act-wrap">'+
    '<div class="act-top">'+
      '<div class="sal2-pnl act-box"><div class="act-h">Lista de Tada</div>'+
        '<p class="act-p">'+(n?'<b>'+n+' códigos</b> · '+(ACT.incl?'lista incluida en la app (extraída el '+ACT_LISTA_FECHA+'). Sube una nueva para actualizar el estado de Tada.':'guardados en Supabase'+(ACT.fechaDb?' · extraídos el '+_actFechaLinda(ACT.fechaDb):'')+' · tienda '+esc(tienda)):'Aún no hay lista. Sube el CSV o Excel con las columnas «Descripcion en Tada» y «Estado en Tada».')+'</p>'+
        '<div class="act-bt"><label class="btn btn-primary btn-sm act-file">'+(n?(ACT.incl?'Subir lista más reciente':'Cambiar lista'):'Cargar lista de Tada')+'<input type="file" id="act-file" accept=".csv,.xlsx,.xls,text/csv" style="display:none" onchange="actCargar(this.files[0]);this.value=\'\'"></label>'+''+'</div></div>'+
      '<div class="sal2-pnl act-box"><div class="act-h">Packs mínimos para dejar activo un código</div>'+
        '<p class="act-p">Un código queda activo si <b>todos</b> sus componentes tienen al menos esa cantidad de packs. Packs = stock del SKU ÷ unidades que pide el código.</p>'+
        '<div class="act-ums">'+cats+'</div>'+
        '<label class="act-chk"><input type="checkbox" '+(ACT.ign?'checked':'')+' onchange="actIgnorar(this.checked)"> Ignorar regalos y accesorios sin SKU (gratis, polo, vasos, shaker, dados, cooler, bolso, abanico…)</label></div>'+
    '</div>'+
    '<div id="act-lista"></div>'+
   '</div>';
  _actLista();
}
function _actLista(){
  var el=document.getElementById('act-lista'); if(!el) return;
  if(!ACT.tada||!ACT.tada.length){ el.innerHTML='<div class="empty"><div style="font-size:14px;font-weight:600;color:var(--text2)">Carga la lista de Tada para empezar</div><div style="font-size:13px;color:var(--text3);max-width:420px;text-align:center">Descarga el inventario de Tada Delivery a CSV y súbelo aquí. Luego verás qué códigos conviene apagar o encender según tu stock.</div></div>'; return; }
  var c=_actConteos(), vis=_actVisibles(), seg=[['todos','Todos',c.todos]];
  if(c.hay||c.falta) seg.push(['falta','Falta stock',c.falta],['hay','Hay stock',c.hay]);
  if(c.apagar||c.encender||c.sin||!(c.hay||c.falta)) seg.push(['apagar','Apagar',c.apagar],['encender','Encender',c.encender]);
  seg.push(['revisar','Revisar',c.revisar]);
  if(c.sin||!(c.hay||c.falta)) seg.push(['sin','Sin cambio',c.sin]);
  var h='<div class="sal2-pnl"><div class="sal2-fl"><div class="sal2-seg" role="group" aria-label="Filtrar">'+seg.map(function(s){ return '<button class="'+(ACT.filtro===s[0]?'on':'')+'" aria-pressed="'+(ACT.filtro===s[0])+'" onclick="actFiltro(\''+s[0]+'\')">'+s[1]+' <span>'+s[2]+'</span></button>'; }).join('')+'</div>'+
    '<div class="sal2-srch"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input placeholder="Buscar código de Tada…" aria-label="Buscar" autocomplete="off" value="'+esc(ACT.q)+'" oninput="actBuscarQ(this.value)"></div>'+
    '<span class="sal2-cnt">'+vis.length+' de '+c.todos+'</span></div>'+
    '<div class="act-nota">'+((c.hay||c.falta)?'<b>Esta sede aún no tiene el estado de Tada.</b> Sube su lista con «Cambiar lista» para ver qué apagar y qué encender. Mientras tanto se muestra si hay stock de todos los componentes. ':'')+'Es una propuesta: aquí no se cambia nada en Tada. «Apagar» = está activo en Tada pero falta stock. «Encender» = está apagado y ya hay stock de todo.</div>'+
    '<div class="act-tb"><div class="act-th"><span>Código de Tada</span><span>En Tada</span><span>Componentes y stock</span><span>Propuesta</span><span></span></div>';
  vis.slice(0,ACT.max).forEach(function(x){
    var v=x.v, a=ACT_ACC[v.accion], mot='';
    if(v.accion==='apagar') mot='Falta: '+v.falta.map(function(c){ return _actCorto(c); }).join(' · ');
    else if(v.accion==='encender'||v.accion==='hay') mot='Hay stock de todo';
    else if(v.accion==='falta') mot='Falta: '+v.falta.map(function(c){ return _actCorto(c); }).join(' · ');
    else if(v.accion==='revisar') mot=v.sin+(v.sin===1?' componente sin SKU':' componentes sin SKU');
    else if(v.accion==='ok_off'&&v.falta.length) mot='Sigue apagado: '+v.falta.map(function(c){ return _actCorto(c); }).join(' · ');
    var rc=x.r.id!==undefined&&ACT.recien[x.r.id], marca='', botones='', i=ACT.ev.indexOf(x);
    if(x.r.cuando) marca='<small class="act-mot act-hecho">'+(x.r.on===false?'Apagado':'Encendido')+' ✓ '+esc(x.r.quien||'')+' · '+_actHora(x.r.cuando)+'</small>';
    if(x.r.id!==undefined){
      if(rc) botones='<button class="btn btn-ghost btn-sm" onclick="actDeshacer('+x.r.id+')">Deshacer</button>';
      else if(v.accion==='apagar') botones='<button class="btn btn-primary btn-sm act-go" onclick="actMarcar('+x.r.id+',false)">Ya lo apagué</button>';
      else if(v.accion==='encender') botones='<button class="btn btn-primary btn-sm act-go" onclick="actMarcar('+x.r.id+',true)">Ya lo encendí</button>';
    }
    h+='<div class="act-r'+(rc?' act-ok':'')+'"><div class="act-d">'+esc(x.r.d)+(x.r.p?'<small>S/ '+esc(x.r.p)+'</small>':'')+'</div>'+
      '<div><span class="act-on '+(x.r.on===null||x.r.on===undefined?'nd':x.r.on?'si':'no')+'">'+(x.r.on===null||x.r.on===undefined?'Sin dato':x.r.on?'Activo':'Apagado')+'</span></div>'+
      '<div class="act-cs">'+v.comps.map(_actCompHtml).join('')+'</div>'+
      '<div><span class="act-a '+a[1]+'">'+a[0]+'</span><small class="act-mot">'+esc(mot)+'</small>'+marca+'</div>'+
      '<div class="act-bs">'+botones+'<button class="btn btn-ghost btn-sm" onclick="actEditar('+i+')">Editar</button></div></div>';
  });
  if(vis.length>ACT.max) h+='<div class="act-mas"><button class="btn btn-ghost btn-sm" onclick="actMas()">Mostrar más ('+(vis.length-ACT.max)+' restantes)</button></div>';
  if(!vis.length) h+='<div class="act-mas" style="color:var(--text3)">Nada que mostrar con este filtro.</div>';
  el.innerHTML=h+'</div></div>';
}
function _actHora(iso){ var d=new Date(iso); return isNaN(d)?'':d.toLocaleString('es-PE',{timeZone:'America/Lima',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}); }
/* marcar que ya se apagó / encendió el código en Tada (queda guardado con quién y cuándo) */
function actMarcar(id,activo,deshacer){
  var r=ACT.tada.filter(function(x){ return x.id===id; })[0]; if(!r) return;
  var prev={ on:r.on, cuando:r.cuando, quien:r.quien }, ev=ACT.ev.filter(function(e){ return e.r===r; })[0], orig=ev?ev.v.accion:'';
  if(!deshacer) ACT.recien[id]=orig; else delete ACT.recien[id];
  r.on=activo; r.cuando=deshacer?'':new Date().toISOString(); r.quien=deshacer?'':(S.usuario||'');
  _actCalcular(); _actLista();
  var volver=function(msg){ r.on=prev.on; r.cuando=prev.cuando; r.quien=prev.quien; if(deshacer) ACT.recien[id]=orig; else delete ACT.recien[id]; _actCalcular(); _actLista(); showToast(msg,'err'); };
  google.script.run.withSuccessHandler(function(res){
    if(!res||!res.ok){ volver((res&&res.error)||'No se pudo guardar el cambio'); return; }
    if(!deshacer) showToast((activo?'Marcado como encendido: ':'Marcado como apagado: ')+r.d.slice(0,60),'ok');
  }).withFailureHandler(function(e){ volver('No se pudo guardar: '+e.message); }).marcarTadaEstado(S.token,id,activo,!!deshacer);
}
function actDeshacer(id){ var r=ACT.tada.filter(function(x){ return x.id===id; })[0]; if(r) actMarcar(id,!r.on,true); }
function _actCorto(c){ return (c.desc||c.bees||c.txt)+' ('+c.packs+' de '+c.need+' packs)'; }
function _actCompHtml(c){
  if(c.ign) return '<div class="act-cp ig"><b>'+esc(c.txt)+'</b><span>Ignorado'+(c.auto?' (regalo)':'')+'</span></div>';
  if(!c.sku) return '<div class="act-cp sn"><b>'+esc(c.txt)+'</b><span>Sin SKU en el Maestro de Bees. Edita para asignarlo o ignorarlo.</span></div>';
  if(c.noStock) return '<div class="act-cp sn"><b>'+esc(c.bees||c.txt)+'</b><span>SKU '+esc(c.sku)+' no está en el stock de la sede. Edita para cambiarlo o ignorarlo.</span></div>';
  var tag=c.tipo==='aprox'?' · aprox.':c.tipo==='prefijo'?' · ×'+c.factor:c.tipo==='manual'?' · manual':'';
  return '<div class="act-cp '+(c.ok?'ok':'no')+'"><b>'+esc(c.desc||c.bees||c.txt)+'</b><span>SKU '+esc(c.sku)+' · stock '+c.units+' · '+c.packs+' packs (pide '+c.factor+' u. · mínimo '+c.need+')'+tag+'</span></div>';
}
function actFiltro(f){ ACT.filtro=f; ACT.recien={}; ACT.max=120; _actLista(); }
function actBuscarQ(v){ ACT.q=v; ACT.max=120; _actLista(); var i=document.querySelector('#act-lista .sal2-srch input'); if(i){ i.focus(); var n=i.value.length; try{ i.setSelectionRange(n,n); }catch(e){} } }
function actMas(){ ACT.max+=200; _actLista(); }
function actUmbral(cat,v){ ACT.umbral[cat]=Math.max(0,parseInt(v,10)||0); _actGuardar('umbral',ACT.umbral); _actCalcular(); _actLista(); showToast('Mínimo de '+cat+': '+ACT.umbral[cat]+' packs','ok'); }
function actIgnorar(on){ ACT.ign=!!on; _actGuardar('ign',ACT.ign); _actCalcular(); _actLista(); }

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
      ACT.tada=f; ACT.ts=Date.now(); ACT.incl=false; ACT.fechaDb=new Date().toLocaleDateString('en-CA',{timeZone:'America/Lima'});
      _actCalcular(); ACT.filtro='todos'; ACT.max=120; renderActivacion();
      google.script.run.withSuccessHandler(function(r){
        if(r&&r.ok) showToast(f.length+' códigos guardados en Supabase','ok'); else showToast((r&&r.error)||'Se cargó, pero no se pudo guardar en Supabase','err');
      }).withFailureHandler(function(e){ showToast('Se cargó, pero no se pudo guardar en Supabase: '+e.message,'err'); }).guardarTadaCatalogo(S.token,f,ACT.fechaDb);
    }catch(e){ showToast(e.message||'No se pudo leer el archivo','err'); }
  };
  var xl=/\.xlsx?$/i.test(file.name), rd=new FileReader();
  rd.onerror=function(){ showToast('No se pudo leer el archivo','err'); };
  if(xl){
    rd.onload=function(){ try{ var wb=XLSX.read(rd.result,{type:'array'}); fin(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''})); }catch(e){ showToast('No se pudo leer el Excel'+(/XLSX/.test(e.message)?' (se está preparando, inténtalo en unos segundos)':''),'err'); } };
    rd.readAsArrayBuffer(file);
  } else { rd.onload=function(){ fin(_actCsv(rd.result)); }; rd.readAsText(file,'utf-8'); }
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
function actCerrarEd(){ var m=document.getElementById('act-mod'); if(m) m.remove(); ACT.edit=null; }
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

/* ── exportar la propuesta ── */
function exportActivacion(){
  if(!ACT.ev.length){ showToast('Primero carga la lista de Tada','err'); return; }
  var f=_actVisibles().filter(function(x){ return ACT.filtro!=='todos'||x.v.accion==='apagar'||x.v.accion==='encender'||x.v.accion==='revisar'||x.v.accion==='falta'; });
  _exportXLSX(['Código de Tada','Precio S/','En Tada','Propuesta','Motivo','Componentes'],f,function(x){
    var a=ACT_ACC[x.v.accion][0], mot=x.v.accion==='apagar'||x.v.accion==='ok_off'||x.v.accion==='falta'?x.v.falta.map(_actCorto).join(' | '):x.v.accion==='revisar'?x.v.sin+' componente(s) sin SKU':'';
    return [x.r.d,x.r.p,x.r.on===null||x.r.on===undefined?'Sin dato':x.r.on?'Activo':'Apagado',a,mot,x.v.comps.map(function(c){ return c.ign?c.txt+' [ignorado]':(c.sku?(c.desc||c.bees||c.txt)+' (SKU '+c.sku+', '+c.packs+' packs)':c.txt+' [sin SKU]'); }).join(' + ')];
  },'Activacion','activacion_codigos_tada');
}

/* ── submenú de Stock en el menú lateral ── */
function _setSbGrpStock(abrir){
  var g=document.getElementById('sb-grp-stock'); if(!g) return;
  g.classList.toggle('open',!!abrir);
  var h=document.getElementById('nav-stock-grp'); if(h) h.setAttribute('aria-expanded',abrir?'true':'false');
}
function toggleSbGrpStock(){ var g=document.getElementById('sb-grp-stock'); if(g) _setSbGrpStock(!g.classList.contains('open')); }
