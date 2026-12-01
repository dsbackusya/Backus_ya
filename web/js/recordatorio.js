/* Recordatorio del conteo de licores y vinos.
   El temporizador de la barra superior se ve siempre (con sesión iniciada):
     · proximo : fuera del horario, cuenta hacia atrás hasta el martes a las 8:00 (hora de Lima)
     · espera  : martes 8:00 a 18:00, cuenta hacia atrás hasta el próximo aviso (cada 2 horas)
     · toca    : martes 8:00 a 18:00, llegó la hora y falta contar; cuenta hacia arriba
     · hecho   : ya hay conteo de hoy en la sede (tabla conteos, pantalla Conteo)
   La alarma (ventana con sonido) solo suena los martes de 8:00 a 18:00 y se detiene cuando ya hay conteo.
   Solo funciona con la app abierta. El navegador guarda la hora del próximo aviso y si ya se contó. */
(function(){
  var DIA=2, HORA_INI=8, HORA_FIN=18, CADA_MS=2*60*60*1000, LLAVE='tada_rec_conteo';
  var VERIF_ESPERA=5*60*1000, VERIF_TOCA=2*60*1000;
  var abierto=false, consultando=false, ultVerif=0, avisadoKey='', ultHtml='';

  function ahora(){ return window.REC_TEST_NOW ? new Date(window.REC_TEST_NOW) : new Date(); }
  function lima(){
    var p={}, d=ahora();
    new Intl.DateTimeFormat('en-US',{timeZone:'America/Lima',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
      .formatToParts(d).forEach(function(x){ p[x.type]=x.value; });
    var dias={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6};
    return { dia:dias[p.weekday], hora:parseInt(p.hour,10), fecha:p.year+'-'+p.month+'-'+p.day };
  }
  function inicioMs(fecha){ return new Date(fecha+'T0'+HORA_INI+':00:00-05:00').getTime(); }   // Perú no cambia de hora
  function leer(){ try{ return JSON.parse(localStorage.getItem(LLAVE)||'{}')||{}; }catch(e){ return {}; } }
  function guardar(o){ try{ localStorage.setItem(LLAVE,JSON.stringify(o)); }catch(e){} }
  function hmsd(s){ s=Math.max(0,Math.floor(s)); var d=Math.floor(s/86400), r=s%86400, h=Math.floor(r/3600), m=Math.floor(r%3600/60), x=r%60; function p(n){ return (n<10?'0':'')+n; } return (d?d+'d ':'')+p(h)+':'+p(m)+':'+p(x); }
  function hms(s){ s=Math.max(0,Math.floor(s)); var h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60; function p(n){ return (n<10?'0':'')+n; } return (h?p(h)+':':'')+p(m)+':'+p(x); }

  function sonar(){
    try{
      var C=window.AudioContext||window.webkitAudioContext; if(!C) return;
      var c=new C(), t=c.currentTime;
      [0,0.32,0.64].forEach(function(d){
        var o=c.createOscillator(), g=c.createGain();
        o.type='sine'; o.frequency.value=880; o.connect(g); g.connect(c.destination);
        g.gain.setValueAtTime(0.0001,t+d); g.gain.exponentialRampToValueAtTime(0.35,t+d+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t+d+0.25);
        o.start(t+d); o.stop(t+d+0.3);
      });
      setTimeout(function(){ try{ c.close(); }catch(e){} },1500);
    }catch(e){}
    try{ if(navigator.vibrate) navigator.vibrate([200,100,200,100,200]); }catch(e){}
  }

  /* ── acciones ── */
  function irConteo(){
    try{ var b=document.getElementById('nav-conteo'); if(typeof navTo==='function'&&b) navTo('conteo',b); if(typeof syncBottomNav==='function') syncBottomNav('conteo'); }catch(e){}
  }
  function postergar(){ var l=lima(); guardar({ fecha:l.fecha, prox:ahora().getTime()+CADA_MS }); avisadoKey=''; }
  function cerrarVentana(){ var m=document.getElementById('rec-conteo'); if(m) m.remove(); abierto=false; }
  window.recContar=function(){ postergar(); cerrarVentana(); irConteo(); pintar(); };
  window.recContarAhora=function(){ irConteo(); };      // desde el estado "espera": no cambia la hora del próximo aviso
  window.recMasTarde=function(){ postergar(); cerrarVentana(); pintar(); };

  function ventana(){
    if(abierto) return; abierto=true;
    var m=document.createElement('div');
    m.id='rec-conteo'; m.setAttribute('role','alertdialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-labelledby','rec-conteo-t');
    m.style.cssText='position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)';
    m.innerHTML=
      '<div style="width:100%;max-width:380px;padding:22px;border-radius:16px;background:var(--surface2,#222);color:var(--text,#fff);border:1px solid var(--border2,#444);box-shadow:0 16px 48px rgba(0,0,0,.5)">'+
        '<h2 id="rec-conteo-t" style="margin:0 0 8px;font:600 18px Inter,sans-serif">Toca el conteo de licores y vinos</h2>'+
        '<p style="margin:0 0 18px;font-size:14px;line-height:1.45;color:var(--text2,#bbb)">Hoy es martes y todavía no hay conteo registrado en esta sede.</p>'+
        '<div style="display:flex;flex-direction:column;gap:8px">'+
          '<button type="button" class="btn btn-primary" id="rec-ir" style="min-height:44px" onclick="recContar()">Realizar conteo</button>'+
          '<button type="button" class="btn btn-ghost" id="rec-mas" style="min-height:44px" onclick="recMasTarde()">Avisar más tarde</button>'+
        '</div></div>';
    document.body.appendChild(m);
    var b=document.getElementById('rec-ir'); if(b) b.focus();
    sonar();
  }

  /* ── barra superior ── */
  function chip(){
    var el=document.getElementById('rec-chip'); if(el) return el;
    var tb=document.body; if(!tb) return null;
    el=document.createElement('div'); el.id='rec-chip'; el.className='rec-chip'; el.setAttribute('role','status'); el.hidden=true;
    tb.appendChild(el); return el;
  }
  function html(h){ var el=chip(); if(!el) return; if(h===null){ if(!el.hidden){ el.hidden=true; el.innerHTML=''; ultHtml=''; } return; } if(h!==ultHtml){ el.innerHTML=h; ultHtml=h; } el.hidden=false; }
  function mostrarTiempo(txt){ var t=document.getElementById('rec-t'); if(t) t.textContent=txt; }

  /* estado actual a partir de lo guardado; devuelve 'oculto' | 'hecho' | 'espera' | 'toca' */
  function estado(l,e,t){
    if(e.fecha===l.fecha&&e.hecho) return 'hecho';
    if(e.fecha===l.fecha&&e.prox&&t<e.prox) return 'espera';
    return 'toca';
  }

  function pintar(){
    if(typeof S==='undefined'||!S||!S.token){ html(null); return; }
    var l=lima(), e=leer(), t=ahora().getTime();
    if(l.dia!==DIA||l.hora<HORA_INI||l.hora>=HORA_FIN){
      if(l.dia===DIA&&e.fecha===l.fecha&&e.hecho){ html('<div class="rec-p rec-ok"><i class="ti ti-check" aria-hidden="true"></i><span class="rec-lbl">Conteo de licores y vinos hecho'+(e.n?' · '+e.n+' líneas':'')+'</span></div>'); return; }
      var dias=(DIA-l.dia+7)%7, ini=inicioMs(l.fecha);
      if(dias===0&&t>=ini) dias=7;
      html('<div class="rec-p rec-prox"><i class="ti ti-clock" aria-hidden="true"></i><span class="rec-lbl">Próximo conteo de licores y vinos · martes 8:00 · en</span><b id="rec-t" class="rec-t"></b><button type="button" class="rec-b rec-b1" onclick="recContarAhora()">Contar<span class="rec-lbl"> ahora</span></button></div>');
      mostrarTiempo(hmsd((ini+dias*86400000-t)/1000));
      return;
    }
    var st=estado(l,e,t);
    if(st==='hecho'){
      html('<div class="rec-p rec-ok"><i class="ti ti-check" aria-hidden="true"></i><span class="rec-lbl">Conteo de licores y vinos hecho'+(e.n?' · '+e.n+' líneas':'')+'</span></div>');
      return;
    }
    if(st==='espera'){
      html('<div class="rec-p rec-esp"><i class="ti ti-clock" aria-hidden="true"></i><span class="rec-lbl">Licores y vinos · próximo aviso en</span><b id="rec-t" class="rec-t"></b><button type="button" class="rec-b rec-b1" onclick="recContarAhora()">Contar<span class="rec-lbl"> ahora</span></button></div>');
      mostrarTiempo(hms((e.prox-t)/1000));
      return;
    }
    var desde=(e.fecha===l.fecha&&e.prox)?e.prox:inicioMs(l.fecha);
    html('<div class="rec-p rec-toca"><i class="ti ti-bell-ringing" aria-hidden="true"></i><span class="rec-lbl">Toca contar licores y vinos · sin conteo hoy</span><b id="rec-t" class="rec-t"></b><button type="button" class="rec-b rec-b1" onclick="recContar()">Contar</button><button type="button" class="rec-b rec-b2" onclick="recMasTarde()">Más tarde</button></div>');
    mostrarTiempo('+'+hms((t-desde)/1000));
  }

  /* consulta si ya hay conteo de hoy en la sede y, si no, abre la ventana al llegar la hora */
  function verificar(){
    if(consultando||document.hidden) return;
    if(typeof S==='undefined'||!S||!S.token) return;
    var l=lima();
    if(l.dia!==DIA||l.hora<HORA_INI||l.hora>=HORA_FIN) return;
    var e=leer(), t=ahora().getTime(), st=estado(l,e,t);
    if(st==='hecho') return;
    if(t-ultVerif<(st==='toca'?VERIF_TOCA:VERIF_ESPERA)&&!(st==='toca'&&avisadoKey!==(e.prox||'ini'))) return;
    if(!(window.google&&google.script&&google.script.run)) return;
    consultando=true; ultVerif=t;
    google.script.run
      .withSuccessHandler(function(r){
        consultando=false;
        if(r&&r.expired) return;
        if(r&&r.ok&&r.data&&r.data.length){ guardar({ fecha:l.fecha, hecho:true, n:r.data.length }); pintar(); return; }  // ya hay conteo: no avisa más
        if(r&&r.ok){
          var e2=leer(), s2=estado(l,e2,ahora().getTime());
          if(s2==='toca'&&avisadoKey!==(e2.prox||'ini')){ avisadoKey=e2.prox||'ini'; ventana(); }
          pintar();
        }
      })
      .withFailureHandler(function(){ consultando=false; })   // sin red: se reintenta en el próximo ciclo
      .getConteo(S.token,0,false,null);
  }

  function ciclo(){
    pintar();
    if(!abierto&&!document.hidden){
      var l=lima(), e=leer(), t=ahora().getTime();
      if(l.dia===DIA&&l.hora>=HORA_INI&&l.hora<HORA_FIN&&estado(l,e,t)!=='hecho') verificar();
    }
  }

  setTimeout(ciclo,2000);
  setInterval(ciclo,1000);
  document.addEventListener('visibilitychange',function(){ ultVerif=0; ciclo(); });
  window.addEventListener('focus',function(){ ultVerif=0; ciclo(); });
  window.recordatorioConteo={ revisar:function(){ ultVerif=0; ciclo(); } };
})();
