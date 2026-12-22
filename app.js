/* MisPagosVP — app de cada persona */
(function () {
  'use strict';
  var API = window.MP_API;
  var $ = function (id) { return document.getElementById(id); };
  var DATA = null, ROL = 0, COMP = {}, SEC = 'ses';   // COMP: comprobante elegido por rol · SEC: pestaña visible
  var TITULO = { PAC: 'Psicoterapia', SUP: 'Supervisiones', ESA: 'Formación' }, ORDEN = { PAC: 0, SUP: 1, ESA: 2 };

  // ---------- enlace personal (token)
  var TOKEN = '', COMO = null;   // COMO: la dirección ve la app como otra persona (solo lectura)
  (function () { var u = new URLSearchParams(location.search); if (u.get('como') && u.get('c')) COMO = { k: u.get('como'), c: u.get('c') }; })();
  if (!COMO) try {
    var q = new URLSearchParams(location.search).get('t');
    // En iPhone el enlace queda en la dirección: «Agregar a pantalla de inicio» guarda esa dirección y la app instalada no comparte datos con Safari
    var IOS0 = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (q) { localStorage.setItem('mp_token', q); if (!IOS0) history.replaceState(null, '', location.pathname); }
    TOKEN = q || localStorage.getItem('mp_token') || '';
    if (IOS0 && TOKEN) {   // el ícono instalado abre directamente con el enlace personal
      if (!q) history.replaceState(null, '', location.pathname + '?t=' + encodeURIComponent(TOKEN));
      try {
        var mf = { name: 'VernetO', short_name: 'VernetO', lang: 'es', start_url: location.origin + location.pathname + '?t=' + encodeURIComponent(TOKEN),
          scope: location.origin + location.pathname, display: 'standalone', background_color: '#f4f1ec', theme_color: '#2f5d55',
          icons: [{ src: location.origin + location.pathname + 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: location.origin + location.pathname + 'icon-512.png', sizes: '512x512', type: 'image/png' }] };
        var lm = document.querySelector('link[rel="manifest"]');
        if (lm) lm.href = URL.createObjectURL(new Blob([JSON.stringify(mf)], { type: 'application/manifest+json' }));
      } catch (x) { }
    }
  } catch (e) { TOKEN = new URLSearchParams(location.search).get('t') || ''; }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, mon) {
    v = Math.round(Number(v || 0) * 100) / 100;
    var s = Math.abs(v).toLocaleString('es-AR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (v < 0 ? '-' : '') + (mon === 'USD' ? 'USD ' : mon === 'EUR' ? '€ ' : '$') + s;
  }
  function num(v) { var t = String(v || '').trim(); if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); return Number(t) || 0; }
  function hoyISO() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function ddmm(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function menosUnDia(iso) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 1); return ddmm(d.toISOString().slice(0, 10)); }

  // Indicador de "procesando": aro de colores girando en el centro y cursor de espera mientras el servidor responde.
  var ESPERA = (function () {
    var n = 0, el = null, t = null;
    function crear() {
      if (el) return;
      var st = document.createElement('style');
      st.textContent = '#espera-vp{position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(255,255,255,.35)}' +
        '#espera-vp.on{display:flex}' +
        '#espera-vp .aro{width:64px;height:64px;border-radius:50%;background:conic-gradient(#2e9d5b,#f28c28,#7b4bb7,#2e9d5b);' +
        '-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px));mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px));' +
        'animation:espera-giro .9s linear infinite}' +
        '#espera-vp .txt{font:600 15px system-ui,sans-serif;color:#222;background:#fff;padding:5px 14px;border-radius:14px;box-shadow:0 1px 5px rgba(0,0,0,.18)}' +
        '@keyframes espera-giro{to{transform:rotate(360deg)}}' +
        'html.espera-vp,html.espera-vp *{cursor:wait!important}';
      document.head.appendChild(st);
      el = document.createElement('div'); el.id = 'espera-vp'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="aro"></div><div class="txt">Procesando…</div>';
      document.body.appendChild(el);
    }
    return {
      inicio: function () {
        try { crear(); } catch (e) { return; }
        n++; document.documentElement.classList.add('espera-vp');
        clearTimeout(t); t = setTimeout(function () { if (n > 0) el.classList.add('on'); }, 150);
      },
      fin: function () {
        n = Math.max(0, n - 1);
        if (!n) { clearTimeout(t); if (el) el.classList.remove('on'); document.documentElement.classList.remove('espera-vp'); }
      }
    };
  })();
  function conEspera(pr) { ESPERA.inicio(); return pr.then(function (d) { ESPERA.fin(); return d; }, function (e) { ESPERA.fin(); throw e; }); }
  function llamar(params) {
    return conEspera(fetch(API + '?' + new URLSearchParams(params).toString(), { method: 'GET' }).then(function (r) { return r.json(); }));
  }
  var ACTUALIZANDO = false;   // se muestran los datos guardados de la última visita mientras llegan los nuevos
  function enviar(body) {
    if (ACTUALIZANDO && !/^consigna(Pdf)?$/.test(body.a)) return Promise.resolve({ ok: false, error: 'Espera unos segundos: estamos actualizando tus datos.' });
    if (COMO && !/^consigna(Pdf)?$/.test(body.a)) return Promise.resolve({ ok: false, error: 'Vista de la dirección: aquí no se registran cambios.' });
    if (COMO) body.k = COMO.k;
    return conEspera(fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }));
  }

  // ---------- carga
  function cargar() {
    if (!TOKEN && !COMO) {
      $('vista').innerHTML = '<div class="card"><h2>Enlace personal</h2><p>Para ver tu cuenta, abre el enlace personal que te envió el Lic. Vernet por WhatsApp. Después de abrirlo una vez, puedes instalar la app y entrar directamente.</p></div>';
      return;
    }
    var mostrar = function (d) {
      d.roles.sort(function (a, b) { return ORDEN[a.sistema] - ORDEN[b.sistema]; });
      DATA = d; $('saludo').textContent = 'Hola, ' + d.nombre.split(' ')[0];
      if (ROL >= d.roles.length) ROL = 0;
      pintarTabs(); pintar();
    };
    var clave = 'mp_ultimo_' + TOKEN, previo = null;
    if (!COMO) try { previo = JSON.parse(localStorage.getItem(clave) || 'null'); } catch (e) { previo = null; }
    var pedido = COMO ? { a: 'estadoComo', k: COMO.k, cod: COMO.c } : { a: 'estado', t: TOKEN };
    if (previo && previo.ok) {   // se ve al instante lo de la última visita; arriba, un aro indica que se está actualizando
      ACTUALIZANDO = true; mostrar(previo); avisoActualizando(true);
      fetch(API + '?' + new URLSearchParams(pedido).toString()).then(function (r) { return r.json(); }).then(function (d) {
        ACTUALIZANDO = false; avisoActualizando(false);
        if (!d.ok) throw new Error(d.error);
        try { localStorage.setItem(clave, JSON.stringify(d)); } catch (e) { }
        mostrar(d);
      }).catch(function (e) {
        ACTUALIZANDO = false; avisoActualizando(false);
        try { localStorage.removeItem(clave); } catch (x) { }
        $('vista').innerHTML = '<div class="aviso bad">' + esc(e.message || e) + '</div><button class="btn sec" id="reint">Reintentar</button>';
        $('reint').onclick = function () { $('vista').innerHTML = '<div class="vacio">Cargando…</div>'; cargar(); };
      });
      return;
    }
    llamar(pedido).then(function (d) {
      if (!d.ok) throw new Error(d.error);
      if (!COMO) try { localStorage.setItem(clave, JSON.stringify(d)); } catch (e) { }
      mostrar(d);
    }).catch(function (e) {
      $('vista').innerHTML = '<div class="aviso bad">' + esc(e.message || e) + '</div><button class="btn sec" id="reint">Reintentar</button>';
      $('reint').onclick = function () { $('vista').innerHTML = '<div class="vacio">Cargando…</div>'; cargar(); };
    });
  }
  function avisoActualizando(on) {
    var el = $('actualizando-vp');
    if (!on) { if (el) el.remove(); document.documentElement.classList.remove('espera-vp'); return; }
    if (el) return;
    el = document.createElement('div'); el.id = 'actualizando-vp'; el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:8px;background:#fff;padding:6px 14px;border-radius:18px;box-shadow:0 1px 6px rgba(0,0,0,.2);font:600 14px system-ui,sans-serif;color:#222';
    el.innerHTML = '<span style="width:20px;height:20px;border-radius:50%;background:conic-gradient(#2e9d5b,#f28c28,#7b4bb7,#2e9d5b);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));animation:espera-giro .9s linear infinite"></span>Actualizando…';
    if (!document.getElementById('kf-giro-vp')) { var st = document.createElement('style'); st.id = 'kf-giro-vp'; st.textContent = '@keyframes espera-giro{to{transform:rotate(360deg)}}'; document.head.appendChild(st); }
    document.body.appendChild(el); document.documentElement.classList.add('espera-vp');
  }
  // supervisiones de una institución o de otra persona (p. ej., «Gambia»): se nombran por su cuenta
  function etiqueta(r) {
    var n = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); };
    return r.sistema === 'SUP' && r.nombre && n(r.nombre) !== n(DATA.nombre) ? r.nombre : TITULO[r.sistema];
  }
  function pintarTabs() {
    var t = $('tabs');
    if (DATA.roles.length < 2) { t.classList.add('oculto'); return; }
    t.classList.remove('oculto');
    t.innerHTML = DATA.roles.map(function (r, i) {
      var et = etiqueta(r);
      return '<button data-i="' + i + '" class="' + (i === ROL ? 'on' : '') + '">' + et + '</button>';
    }).join('');
    t.querySelectorAll('button').forEach(function (b) { b.onclick = function () { ROL = +b.getAttribute('data-i'); SEC = 'ses'; pintarTabs(); pintar(); window.scrollTo(0, 0); }; });
  }
  function pintar() {
    var r = DATA.roles[ROL];
    REDUCIDO = !!r.reducido;
    $('titulo').textContent = etiqueta(r);
    var esEsa = r.sistema === 'ESA';
    $('logo').classList.toggle('oculto', !esEsa);
    document.querySelectorAll('.school,.brand').forEach(function (x) { x.classList.toggle('oculto', esEsa); });
    $('vista').innerHTML = (COMO ? '<div class="aviso warn" style="margin-bottom:12px"><b>Vista de la dirección.</b> Así ve la app ' + esc(DATA.nombre) + '. Solo lectura: los botones no registran cambios.</div>' : ayudaIphone()) +
      (DATA.equipo && !COMO ? '<a class="btn" href="' + esc(DATA.equipo) + '" target="_blank" rel="noopener" style="display:block;text-align:center;background:#FF7F50;border-color:#FF7F50;color:#fff;margin-bottom:12px">VernetO Académico</a>' : '') +
      mensajesHtml() + (r.sistema === 'ESA' ? carpetaAsocHtml(r) + vistaEsa(r) : vistaSes(r)) + '<div class="small muted" style="text-align:center;margin:18px 0 6px">VernetO · versión 40</div>';
    enlazarFormulario(r);
    enlazarSecciones(r);
  }

  // ---------- Pacientes y supervisados
  function chipSes(s, mon) {
    var c = s.estado === 'Pagada' ? 'c-ok' : s.estado === 'Sin cargo' ? 'c-grey' : (s.estado === 'Pago parcial' || s.estado === 'A pagar') ? 'c-warn' : 'c-bad';
    return '<span class="chip ' + c + '">' + esc(s.estado) + '</span>' + (s.enRevision > 0 ? '<br><span class="small muted">en revisión ' + esc(fmt(s.enRevision, mon)) + '</span>' : '');
  }
  function vistaSes(r) {
    var mon = r.moneda, sup = r.sistema === 'SUP', palabra = sup ? 'supervisión' : 'sesión';
    var proximas = r.proximas || (r.proxima ? [r.proxima] : []);
    // ---- Pestañas
    var h = '<div class="secs">' +
      '<button data-s="ses" class="s-ses' + (SEC === 'ses' ? ' on' : '') + '">' + (sup ? 'Supervisiones' : 'Sesiones') + '</button>' +
      '<button data-s="pag" class="s-pag' + (SEC === 'pag' ? ' on' : '') + '">Pagos' + (r.impagas ? ' <span class="punto"></span>' : '') + '</button>' +
      '<button data-s="acu" class="s-acu' + (SEC === 'acu' ? ' on' : '') + '">Acuerdos</button></div>';

    // ---- 1. Sesiones
    h += '<div class="panel p-ses' + (SEC === 'ses' ? '' : ' oculto') + '" id="p-ses">';
    var deudas = r.sesiones.filter(function (s) { return s.resta > 0.005; });
    if (deudas.length) {
      var totDeuda = deudas.reduce(function (a, s) { return a + s.resta; }, 0);
      h += '<div class="deuda"><h2>' + (sup ? 'Supervisiones' : 'Sesiones') + ' en deuda</h2>' + deudas.map(function (s) {
        return '<div class="dl"><span>' + esc(s.fechaTxt) + (s.disponible <= 0.005 ? ' <span class="small">(pago en revisión)</span>' : '') + '</span><span>' + esc(fmt(s.resta, mon)) + '</span></div>';
      }).join('') + '<div class="dl tot"><span>Total adeudado</span><span>' + esc(fmt(totDeuda, mon)) + '</span></div>' +
        '<button class="btn-deuda" id="ir-pagar">Ir a pagar</button></div>';
    }
    if (r.reducido) h += '<div class="aviso warn"><b>' + (sup ? 'Tus supervisiones están' : 'Tu proceso está') + ' en pausa.</b> Aquí puedes ver tu estado de cuenta y los mensajes del Lic. Vernet. Cuando quieras retomar, escríbele.</div>';
    else if (!proximas.length) h += '<div class="prox"><h2>Tu próxima ' + palabra + '</h2><div class="hora">Todavía no hay una próxima ' + palabra + ' confirmada.</div></div>';
    proximas.forEach(function (p, i) {
      var larga = p.larga || r.proximaLarga || '';
      var pagada = p.resta <= 0.005 || p.valor === 0, enRev = !pagada && p.disponible <= 0.005;
      h += '<div class="prox"><h2>' + (i === 0 ? 'Tu próxima ' + palabra : 'Siguiente ' + palabra) + '</h2>' +
        '<div class="dia">' + esc(larga.charAt(0).toUpperCase() + larga.slice(1)) + '</div>' +
        '<div class="hora">' + esc(p.hora) + ' h <span style="font-weight:400;font-size:15px">(hora de Buenos Aires)</span></div>' +
        '<div class="dur">Duración: ' + (r.duracion || 50) + ' minutos</div>' +
        '<div class="det">' + (p.valor === 0 ? 'Sin cargo' : pagada ? 'Ya está paga. ¡Gracias!' : 'Valor ' + esc(p.valorTxt) + ' · abonar antes de la sesión' +
          (p.pagado > 0 ? ' · falta ' + esc(p.restaTxt) : '')) + (enRev ? ' · pago en revisión' : '') + '</div>' +
        '<div class="lugar">' + (r.direccion ? 'Si vienes presencial, te espero en ' + esc(r.direccion) + '.<br>' : '') +
        'Recuerda confirmar si nos conectamos por Meet o Zoom.</div>';
      if (p.enlaces && p.enlaces.length) h += '<div class="enl">' + p.enlaces.map(function (e) {
        return '<a class="btn-enl" href="' + esc(e.url) + '" target="_blank" rel="noopener">Entrar por ' + esc(e.tipo) + '</a>';
      }).join('') + '</div>';
      h += pagada || enRev ? '<button class="btn-prox" disabled>' + (enRev ? 'Pago en revisión' : p.valor === 0 ? 'Sin cargo' : 'Ya está paga') + '</button>'
        : '<button class="btn-prox" data-pagar="' + esc(p.clave) + '">Pagar esta ' + palabra + '</button>';
      h += '</div>';
    });
    h += tarjetaAvisos(r) + '</div>';

    // ---- 2. Pagos
    h += '<div class="panel p-pag' + (SEC === 'pag' ? '' : ' oculto') + '" id="p-pag">';
    if (r.impagas) {
      h += '<div class="aviso bad"><b>Tienes ' + r.impagas + (r.impagas > 1 ? ' sesiones impagas' : ' sesión impaga') + '.</b>' +
        (r.sinRegistrar && r.sinRegistrar < r.impagas ? ' ' + r.sinRegistrar + ' sin pago registrado.' : (r.sinRegistrar ? ' Aún no registraste el pago.' : ' Ya registraste el pago: está en revisión.')) + '</div>';
    }
    if (r.enRevision > 0) h += '<div class="aviso warn">Pagos en revisión: <b>' + esc(r.enRevisionTxt) + '</b>. Se descuentan cuando el Lic. Vernet los confirma.</div>';
    h += '<div class="card"><h2>Estado de cuenta</h2><div class="big ' + (r.saldo > 0 ? 'bad' : 'ok') + '">' +
      (r.saldo > 0 ? 'Debes ' + esc(r.saldoTxt) : r.saldo < 0 ? 'A favor ' + esc(r.saldoTxt) : 'Al día') + '</div>' +
      (r.valorSesionTxt ? '<div class="muted" style="margin-top:6px">Valor de tu ' + palabra + ': <b>' + esc(r.valorSesionTxt) + '</b></div>' : '') +
      (r.credito > 0 ? '<div class="aviso ok" style="margin:10px 0 0">Tienes <b>' + esc(r.creditoTxt) + '</b> a favor. Puedes usarlo para pagar una ' + palabra + ': elige "Saldo a favor" como medio de pago.</div>' : '') + '</div>';
    h += '<div class="card"><h2>Últimas ' + (sup ? 'supervisiones' : 'sesiones') + '</h2>';
    if (!r.sesiones.length) h += '<div class="vacio">Todavía no hay ' + (sup ? 'supervisiones' : 'sesiones') + ' registradas.</div>';
    r.sesiones.slice().reverse().forEach(function (s) {
      h += '<div class="row"><div class="l"><b>' + esc(s.fechaTxt) + '</b><br><span class="small muted">' + esc(s.asistencia) + '</span>' +
        (s.estado === 'Pago parcial' ? '<br><span class="small">Pagaste ' + esc(s.pagadoTxt) + ' · falta ' + esc(s.restaTxt) + '</span>' : '') +
        '</div><div class="r">' + (s.valor ? esc(s.valorTxt) : '—') + '<br>' + chipSes(s, mon) + '</div></div>';
    });
    h += '</div>';
    h += datosPago(r);
    var pagables = r.sesiones.filter(function (s) { return s.disponible > 0.005; }), vistas = {};
    pagables.forEach(function (s) { vistas[s.clave] = 1; });
    proximas.forEach(function (s) { if (s.disponible > 0.005 && !vistas[s.clave]) { s.futura = true; pagables.push(s); vistas[s.clave] = 1; } });
    h += '<div class="card" id="form"><h2>Registrar un pago</h2>';
    h += '<div class="small muted">' + (pagables.length ? 'Marca la ' + palabra + ' o las que pagas. Si pagas solo una parte, cambia el monto. Si pagas de más, la diferencia queda a tu favor.' :
      'No tienes ' + (sup ? 'supervisiones' : 'sesiones') + ' pendientes de pago.') + ' También puedes hacer un <b>pago a cuenta</b> (adelanto o abono): queda como saldo a favor y se descuenta de tus próximas ' + (sup ? 'supervisiones' : 'sesiones') + '.</div><div style="margin-top:6px">';
    pagables.forEach(function (s, i) {
      h += '<div class="pick"><input type="checkbox" id="ck-' + i + '" data-clave="' + esc(s.clave) + '" data-max="' + s.disponible + '"' + (s.futura ? '' : ' checked') + '>' +
        '<label class="d" for="ck-' + i + '" style="margin:0;color:var(--ink);font-weight:500"><b>' + esc(ddmm(s.fecha)) + '</b>' + (s.futura ? ' (próxima)' : '') + '<br><span class="small muted">' +
        (s.enRevision > 0 || s.pagado > 0 ? 'Pendiente ' + esc(fmt(s.disponible, mon)) : esc(s.valorTxt)) + '</span></label>' +
        '<div class="m"><input id="mt-' + i + '" inputmode="decimal" aria-label="Monto para el ' + esc(ddmm(s.fecha)) + '" value="' + String(s.disponible).replace('.', ',') + '"></div></div>';
    });
    h += '<div class="pick"><input type="checkbox" id="ck-cta"' + (pagables.length ? '' : ' checked') + '>' +
      '<label class="d" for="ck-cta" style="margin:0;color:var(--ink);font-weight:500"><b>Pago a cuenta</b><br><span class="small muted">Adelanto o abono · queda a tu favor</span></label>' +
      '<div class="m"><input id="mt-cta" inputmode="decimal" aria-label="Monto del pago a cuenta" placeholder="Monto"></div></div>';
    h += '</div><div class="total"><span>Total</span><span id="total"></span></div>' + camposComunes(r);
    h += '</div>' + revisiones(r) + '</div>';

    // ---- 3. Acuerdos
    h += '<div class="panel p-acu' + (SEC === 'acu' ? '' : ' oculto') + '" id="p-acu">' + terminosAbiertos(r) + '</div>';
    return h;
  }
  function terminosAbiertos(r) {
    if (!r.terminos) return '<div class="card"><div class="vacio">Sin acuerdos cargados.</div></div>';
    var t = r.terminos.split(/\n+/).map(function (p) { return p.replace(/^\s*[-•]\s*/, '').trim(); }).filter(Boolean)
      .map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    return '<div class="card"><h2>Términos y condiciones (encuadre)</h2><ul class="vinetas">' + t + '</ul></div>';
  }
  function mostrarSeccion(sec) {
    SEC = sec;
    document.querySelectorAll('.secs button, .btn-avisos').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-s') === sec); });
    if (sec === 'avi' && DATA) { var rr = DATA.roles[ROL]; if (rr.contenidos) marcarLeidos(rr.contenidos.avisos || []); }
    ['ses', 'pag', 'acu', 'cur', 'cro', 'mod', 'avi'].forEach(function (k) { var p = $('p-' + k); if (p) p.classList.toggle('oculto', k !== sec); });
  }
  function enlazarSecciones(r) {
    document.querySelectorAll('[data-amb]').forEach(function (b) { b.onclick = function () { AMB = b.getAttribute('data-amb'); try { localStorage.setItem('mp_amb', AMB); } catch (e) { } if (SEC === 'pag' || SEC === 'avi') SEC = 'cur'; pintar(); }; });
    document.querySelectorAll('.secs button, .btn-avisos').forEach(function (b) { b.onclick = function () { mostrarSeccion(b.getAttribute('data-s')); window.scrollTo(0, 0); }; });
    if ($('ir-pagar')) $('ir-pagar').onclick = function () { mostrarSeccion('pag'); $('form').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    document.querySelectorAll('[data-irtrab]').forEach(function (b) { b.onclick = function () { mostrarSeccion('mod'); var t = $('mod-trabajos'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
    document.querySelectorAll('[data-irpagar]').forEach(function (b) { b.onclick = function () { mostrarSeccion('pag'); $('form').scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
    document.querySelectorAll('[data-pagar]').forEach(function (b) {
      b.onclick = function () {
        var cl = b.getAttribute('data-pagar');
        mostrarSeccion('pag');
        document.querySelectorAll('.pick input[type=checkbox]').forEach(function (c) { c.checked = c.getAttribute('data-clave') === cl; });
        var c0 = document.querySelector('.pick input[type=checkbox]'); if (c0) c0.dispatchEvent(new Event('change'));
        $('form').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
  }

  // ---------- Estudiantes ESA.VP
  function vistaEsa(r) {
    var cn0 = r.contenidos || {}, tiene = (cn0.estudiante && cn0.estudiante !== 'No') || (cn0.avanzado && cn0.avanzado !== 'No');
    // Formación básica y Avanzado: si la persona está en los dos, elige cuál ver; cada recuadro trae su ámbito
    var amb = cn0.ambitos || {}, lista = ['basica', 'avanzado'].filter(function (k) { return amb[k]; }), dos = lista.length > 1;
    if (lista.indexOf(AMB) < 0) AMB = lista[0] || 'basica';
    var deAmb = function (x) { return !dos || !x.ambito || x.ambito === 'ambos' || x.ambito === AMB; };
    var sinRecuadro = function (x) { return !/^\s*trabajos (pendientes|y entregas)\b/i.test(x.titulo || ''); };   // estos dos recuadros ya no van en «Curso»
    var unico = function () { var vistos = {}; return function (x) { var k = [x.titulo, x.texto, x.boton, x.enlace, x.copiar].join('|'); if (vistos[k]) return false; vistos[k] = 1; return true; }; };   // un recuadro idéntico se muestra una sola vez
    var cn = { curso: (cn0.curso || []).filter(deAmb).filter(sinRecuadro).filter(unico()), cronograma: (cn0.cronograma || []).filter(deAmb).filter(unico()), avisos: cn0.avisos || [] };
    var mods = (cn0.modulos || []).filter(unico()), verMod = mods.length && (AMB === 'basica' || !amb.basica);
    if (r.reducido && !r.equipo) return vistaEsaReducida(r);
    if (!tiene) return r.equipo ? '<div class="card"><div class="vacio">Todavía no hay contenidos asignados a tu acceso.</div></div>' : pagosEsa(r, true);
    var avisos = cn.avisos || [], leidos = avisosLeidos(), nuevos = avisos.filter(function (a) { return leidos.indexOf(a.id) < 0; }).length;
    if (!PRIMERA_ESA) { PRIMERA_ESA = true; if (nuevos) SEC = 'avi'; }
    if (['cur', 'cro', 'mod', 'pag', 'avi'].indexOf(SEC) < 0 || (SEC === 'avi' && !avisos.length) || (SEC === 'pag' && r.equipo) || (SEC === 'mod' && !verMod)) SEC = 'cur';
    var deuda = r.deudas.length || r.matricula > 0 || r.saldoAnterior > 0;
    var h = '';
    var NOMAMB = { basica: 'Básica', avanzado: 'Avanzada' };
    if (dos) h += '<div class="tabs ambitos">' + lista.map(function (k) { return '<button data-amb="' + k + '" class="' + (AMB === k ? 'on' : '') + '">' + NOMAMB[k] + '</button>'; }).join('') + '</div>';
    if (avisos.length) h += '<button data-s="avi" class="btn-avisos' + (SEC === 'avi' ? ' on' : '') + '">Avisos' +
      (nuevos ? ' <span class="nuevos" id="avi-n">' + nuevos + (nuevos > 1 ? ' nuevos' : ' nuevo') + '</span>' : '') + '</button>';
    var cr0 = cn.cronograma.filter(function (x) { return x.clases && x.clases.color; })[0], colSem = COLORES[(cr0 && cr0.clases.color) || ''] || COLORES.violeta;
    h += '<div class="secs">' +
      '<button data-s="cur" class="s-ses' + (SEC === 'cur' ? ' on' : '') + '">Curso</button>' +
      (verMod ? '<button data-s="mod" class="s-mod' + (SEC === 'mod' ? ' on' : '') + '">Módulos</button>' : '') +
      '<button data-s="cro" class="s-cro' + (SEC === 'cro' ? ' on' : '') + '" style="--cc:' + colSem[0] + ';--cc-s:' + colSem[1] + ';--cc-t:' + colSem[2] + '">Semestre</button>' +
      (r.equipo ? '' : '<button data-s="pag" class="s-pag' + (SEC === 'pag' ? ' on' : '') + '">Pagos' + (deuda ? ' <span class="punto"></span>' : '') + '</button>') + '</div>';
    h += '<div class="panel p-ses' + (SEC === 'cur' ? '' : ' oculto') + '" id="p-cur">' + estatusHtml(r) +
      (cn.curso.length ? cn.curso.map(function (c) { return recuadro(c, AMB === 'basica' ? cn0.academico : null); }).join('') : '<div class="card"><div class="vacio">Pronto encontrarás aquí la información de tu curso.</div></div>') +
      tarjetaAvisos(r) + '</div>';
    if (verMod) h += '<div class="panel p-mod' + (SEC === 'mod' ? '' : ' oculto') + '" id="p-mod">' + panelModulos(mods, cn0.academico) + '</div>';
    h += '<div class="panel p-acu' + (SEC === 'cro' ? '' : ' oculto') + '" id="p-cro">' +
      (cn.cronograma.length ? cn.cronograma.map(function (c) { return c.clases || c.error ? cronograma(c) : recuadro(c); }).join('') : '<div class="card"><div class="vacio">El cronograma estará disponible pronto.</div></div>') + '</div>';
    if (avisos.length) h += '<div class="panel p-avi' + (SEC === 'avi' ? '' : ' oculto') + '" id="p-avi">' + avisos.map(function (a) {
      return '<div class="card aviso-c">' + '<div class="small muted">' + esc(a.fechaTxt) + '</div><h3>' + esc(a.titulo) + '</h3>' +
        (a.imagen ? '<img src="' + esc(a.imagen) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
        (a.texto ? '<div class="terms">' + a.texto.split(/\n+/).map(function (p) { return '<p>' + enlazar(p) + '</p>'; }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    if (SEC === 'avi') marcarLeidos(avisos);
    if (!r.equipo) h += '<div class="panel p-pag' + (SEC === 'pag' ? '' : ' oculto') + '" id="p-pag">' + pagosEsa(r, false) + '</div>';
    return h;
  }
  // ---------- encabezado de la pestaña «Curso»: condición en la Escuela, colaboración en el equipo y grupos con acceso
  function estatusHtml(r) {
    var e = r.estatus || {}; if (!e.tipo && !e.rol && !(e.grupos || []).length) return '';
    var h = '<div class="card" style="border-left:6px solid #7b4bb7"><h2>Tu estatus en la Escuela</h2>';
    if (e.tipo) h += '<div>Eres integrante de la Escuela en condición de <b>' + esc(e.tipo) + '</b>' + (e.condicion ? ', actualmente <b>' + esc(e.condicion) + '</b>' : '') + '.</div>';
    if (e.rol) h += '<div style="margin-top:6px">Colaboras como <b>' + esc(e.rol) + '</b>.</div>';
    if ((e.grupos || []).length) h += '<div style="margin-top:6px">Tienes acceso a: ' + e.grupos.map(function (g) { return '<span style="display:inline-block;margin:3px 4px 0 0;padding:2px 10px;border-radius:12px;background:#efe8fa;color:#4b2a85;font-size:.9em">' + esc(g) + '</span>'; }).join('') + '</div>';
    return h + '</div>';
  }
  // ---------- carpeta «Asociado» del legajo (certificados del Avanzado y credenciales)
  function carpetaAsocHtml(r) {
    var u = r.contenidos && r.contenidos.carpetaAsociado; if (!u || r.equipo) return '';
    return '<div class="card"><h2>Mi carpeta de Asociado</h2><div class="small">Aquí encontrarás tus certificados del Entrenamiento Avanzado y tus credenciales.</div>' +
      '<a class="btn" style="margin-top:8px" href="' + esc(u) + '" target="_blank" rel="noopener">Abrir mi carpeta</a></div>';
  }
  // ---------- ESA.VP en modo reducido («No activo»): estado de cuenta, avance y avisos generales; sin clases, cronogramas, bibliotecas ni entregas
  function vistaEsaReducida(r) {
    var cn0 = r.contenidos || {}, ac = cn0.academico, avisos = cn0.avisos || [], leidos = avisosLeidos();
    var nuevos = avisos.filter(function (a) { return leidos.indexOf(a.id) < 0; }).length;
    if (!PRIMERA_ESA) { PRIMERA_ESA = true; if (nuevos) SEC = 'avi'; }
    if (['mod', 'pag', 'avi'].indexOf(SEC) < 0 || (SEC === 'mod' && !ac) || (SEC === 'avi' && !avisos.length)) SEC = ac ? 'mod' : 'pag';
    var deuda = r.deudas.length || r.matricula > 0 || r.saldoAnterior > 0;
    var h = '<div class="aviso warn"><b>Tu participación en la Escuela está en pausa (no activo).</b> Aquí puedes ver tu estado de cuenta' + (ac ? ', tu avance' : '') +
      ' y los mensajes de la escuela. Para avanzar con tu formación debes estar activo: escríbele al Lic. Vernet para retomar.</div>';
    if (avisos.length) h += '<button data-s="avi" class="btn-avisos' + (SEC === 'avi' ? ' on' : '') + '">Avisos' +
      (nuevos ? ' <span class="nuevos" id="avi-n">' + nuevos + (nuevos > 1 ? ' nuevos' : ' nuevo') + '</span>' : '') + '</button>';
    h += '<div class="secs">' + (ac ? '<button data-s="mod" class="s-mod' + (SEC === 'mod' ? ' on' : '') + '">Módulos</button>' : '') +
      '<button data-s="pag" class="s-pag' + (SEC === 'pag' ? ' on' : '') + '">Pagos' + (deuda ? ' <span class="punto"></span>' : '') + '</button></div>';
    if (ac) h += '<div class="panel p-mod' + (SEC === 'mod' ? '' : ' oculto') + '" id="p-mod">' + panelModulos([], ac) + '</div>';
    if (avisos.length) h += '<div class="panel p-avi' + (SEC === 'avi' ? '' : ' oculto') + '" id="p-avi">' + avisos.map(function (a) {
      return '<div class="card aviso-c">' + '<div class="small muted">' + esc(a.fechaTxt) + '</div><h3>' + esc(a.titulo) + '</h3>' +
        (a.imagen ? '<img src="' + esc(a.imagen) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
        (a.texto ? '<div class="terms">' + a.texto.split(/\n+/).map(function (p) { return '<p>' + enlazar(p) + '</p>'; }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    if (SEC === 'avi') marcarLeidos(avisos);
    h += '<div class="panel p-pag' + (SEC === 'pag' ? '' : ' oculto') + '" id="p-pag">' + pagosEsa(r, true) + '</div>';
    return h;
  }
  var LEGAJO_TXT = 'Aquí tienes la carpeta de tu legajo, donde encontrarás todos los trabajos y documentos que se generen a lo largo de tu formación.';
  function legajo(ac) {
    if (!ac) return '';
    return ac.legajo ? '<div class="legajo"><div class="small">' + LEGAJO_TXT + '</div><a class="btn" href="' + esc(ac.legajo) + '" target="_blank" rel="noopener">Abrir mi legajo</a></div>'
      : '<div class="legajo small muted">Tu legajo estará disponible pronto.</div>';
  }
  function recuadro(c, ac) {
    var h = '<div class="card">' + (c.titulo ? '<h2>' + esc(c.titulo) + '</h2>' : '');
    if (c.texto) h += '<div class="terms">' + c.texto.split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>';
    if (c.copiar) h += c.copiar.split(/\s*·\s*/).map(function (parte) {
      var i = parte.indexOf(':'), et = i > 0 ? parte.slice(0, i).trim() : '', val = i > 0 ? parte.slice(i + 1).trim() : parte.trim();
      return '<div class="cuenta"><div style="min-width:0">' + (et ? '<span class="small muted">' + esc(et) + '</span><br>' : '') + '<span class="num">' + esc(val) + '</span></div>' +
        '<button class="copiar" data-copiar="' + esc(val) + '">Copiar</button></div>';
    }).join('');
    if (/^#pagar/.test(c.enlace || '')) h += '<button class="btn" data-irpagar="1" style="display:block;width:100%">' + esc(c.boton || 'Registrar un pago') + '</button>';
    else if (/^#trabajos/.test(c.enlace || '')) h += ac ? '<button class="btn" data-irtrab="1" style="display:block;width:100%">' + esc(c.boton || 'Ir a mis trabajos') + '</button>' : '';
    else if (c.enlace) h += '<a class="btn" style="display:block;text-align:center;text-decoration:none" href="' + esc(c.enlace) + '" target="_blank" rel="noopener">' + esc(c.boton || 'Abrir') + '</a>';
    else if (c.boton) h += '<div class="small muted" style="margin-top:10px">' + esc(c.boton) + ': enlace disponible pronto.</div>';
    if (ac && /^trabajos/i.test(c.titulo || '')) h += legajo(ac);
    return h + '</div>';
  }
  var PRIMERA_ESA = false, AMB = 'basica', REDUCIDO = false;
  try { AMB = localStorage.getItem('mp_amb') || 'basica'; } catch (e) { }
  function avisosLeidos() { try { return JSON.parse(localStorage.getItem('mp_leidos_' + TOKEN) || '[]'); } catch (e) { return []; } }
  function marcarLeidos(avisos) {
    try { localStorage.setItem('mp_leidos_' + TOKEN, JSON.stringify(avisos.map(function (a) { return a.id; }))); } catch (e) { }
    setTimeout(function () { var n = $('avi-n'); if (n) n.remove(); }, 1500);
  }
  function enlazar(t) { return esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'); }
  var DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  function fechaCorta(c) {
    if (!c.fecha) return esc(c.fechaTxt);
    var d = new Date(c.fecha + 'T12:00:00'); return DIAS_C[d.getDay()] + ' ' + c.fecha.slice(8, 10) + '/' + c.fecha.slice(5, 7);
  }
  function detalleClase(c) {
    var g = function (tit, l) { return l && l.length ? '<div class="cl-g"><span class="small muted">' + tit + '</span><div>' + l.map(function (x) { return '<a class="lnk" href="' + esc(x.u) + '" target="_blank" rel="noopener">' + esc(x.t || tit) + '</a>'; }).join('') + '</div></div>' : ''; };
    var h = '<div class="cl-mat">' + esc(c.materia || '') + '</div>' + (c.datos || []).map(function (d) { return '<div class="small"><span class="muted">' + esc(d.k) + ':</span> ' + esc(d.v) + '</div>'; }).join('') + g('Lecturas', c.lecturas) + g('Material', c.material) + g('Crónica', c.cronica) + g('Video', c.video) + g('Docentes', c.plan);
    if (!(c.lecturas.length || c.material.length || c.cronica.length || c.video.length || (c.plan || []).length) && !c.feriado) h += '<div class="small muted">Todavía no hay materiales cargados para esta clase.</div>';
    return h;
  }
  var COLORES = { verde: ['#2e7d4f', '#e6f2ea', '#23613d'], azul: ['#2563a8', '#e5eef9', '#1d4f87'], rojo: ['#c0392b', '#fbe9e7', '#9a2d22'],
    violeta: ['#6b4aa0', '#f1ecf8', '#5b3c88'], naranja: ['#e07a1f', '#fdf0e4', '#a9590f'], amarillo: ['#c99a06', '#fbf3d6', '#8a6a04'] };
  function cronograma(card) {
    var c3 = COLORES[(card.clases && card.clases.color) || ''] || COLORES.violeta;
    return '<div class="crono" style="--cc:' + c3[0] + ';--cc-s:' + c3[1] + ';--cc-t:' + c3[2] + '">' + cronogramaFechas(card) + '</div>';
  }
  // ---------------------------------------------------------------- Módulos del Eje B
  var MOD_ABIERTO = {};
  var MOD_BOTON = { B1: 'mb-b1', B2: 'mb-b2', B3: 'mb-b3', B4: 'mb-b4' };
  function botonMod(card) {
    var cod = card.modulo, ab = !!MOD_ABIERTO[cod], nombre = card.titulo.replace(/^\s*B\d\.?\s*/i, '');
    return '<button class="mod-btn ' + (MOD_BOTON[cod] || 'mb-b1') + (ab ? ' abierto' : '') + '" data-mod="' + esc(cod) + '"><span>' + esc(cod + '. ' + nombre).toUpperCase() + '</span><span class="socio-x">▾</span></button>' +
      '<div class="socio-cont' + (ab ? '' : ' oculto') + '" id="mod-' + esc(cod) + '" style="--mc:' + ({ B1: '#9fd5d1', B2: '#b39ddb', B3: '#eb636b', B4: '#ffbd59' }[cod] || '#9fd5d1') + '">';
  }
  function anios(v) { return (String(v || '').match(/\b(19|20)\d{2}\b/g) || []).filter(function (a, i, l) { return l.indexOf(a) === i; }); }
  function parrafos(t) { return t ? '<div class="terms">' + t.split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>' : ''; }
  function estadoMod(card, tot) {
    var c = card.completado || '';
    if (/^s[ií]/i.test(c)) return '<div class="aviso ok" style="margin-top:8px">Módulo aprobado y confirmado por la dirección.</div>';
    if (/^revisar/i.test(c)) return '<div class="aviso warn" style="margin-top:8px">' + (card.tipo === 'asistencia' ? 'Anotaste todos los encuentros.' : 'Completaste todas las clases.') + ' La dirección revisará y confirmará el módulo.</div>';
    return '';
  }
  var SEM_TONO = { Verde: ['#6ADC8B', '#E3F8EA'], Azul: ['#99E5FF', '#E6F8FF'], Rojo: ['#F99B9B', '#FDE6E6'], Violeta: ['#B5A6F5', '#EEEAFD'] };
  function hecho(e) { return /^(Aprobado|Reconocido|No aplica)$/.test(e); }
  function chip(e) { return '<span class="est est-' + ({ Aprobado: 'ok', Reconocido: 'ok', 'No aplica': 'ok', 'En curso': 'cur' }[e] || 'pen') + '">' + esc(e || 'Pendiente') + '</span>'; }
  function caja(id, titulo, estilo, cuerpo) {
    var ab = !!MOD_ABIERTO[id];
    return '<button class="mod-btn sem-btn' + (ab ? ' abierto' : '') + '" data-mod="' + esc(id) + '" style="' + estilo + '"><span>' + esc(titulo) + '</span><span class="socio-x">▾</span></button>' +
      '<div class="socio-cont' + (ab ? '' : ' oculto') + '" id="mod-' + esc(id) + '">' + cuerpo + '</div>';
  }
  var CONSIGNAS = [];
  function estadoEntrega(t) {
    var e = t.entrega; if (!e) return '';
    if (e.estado === 'Rehacer' && !hecho(t.estado)) return '<div class="small ent-mal">Debes rehacer este trabajo' + (e.nota ? ': ' + esc(e.nota) : '.') + '</div>';
    if (e.estado === 'Por revisar') return '<div class="small ent-ok">Entregado el ' + esc(e.fecha) + ' · en revisión.</div>';
    if (e.estado === 'Aprobado') return '<div class="small ent-ok">Aprobado el ' + esc(e.revision || e.fecha) + '.</div>';
    return '';
  }
  function botonesTrabajo(t) {
    var h = ''; if (REDUCIDO) return h;
    if (CONSIGNAS.indexOf(t.id) >= 0) h += '<button class="btn-ent btn-cons" data-consigna="' + esc(t.id) + '">Leer consigna</button>';
    if (t.puedeSubir) h += '<button class="btn-ent" data-entregar="' + esc(t.id) + '">Entregar</button>';
    return h;
  }
  function filaTrabajo(t, pre) {
    var enRev = t.entrega && t.entrega.estado === 'Por revisar' && !hecho(t.estado);
    return '<div class="trab"><div class="trab-t">' + pre + '<b>' + esc(t.nombre) + '</b>' + (t.fecha ? '<div class="small muted">Fecha de entrega: ' + esc(t.fecha) + '</div>' : '') + estadoEntrega(t) + '</div>' +
      '<div class="trab-e">' + (enRev ? '<span class="est est-cur">En revisión</span>' : chip(t.estado)) + botonesTrabajo(t) + '</div></div>';
  }
  function correlativo(lista, nombre) {
    var act = lista.filter(function (x) { return !hecho(x.estado); })[0], hechas = lista.filter(function (x) { return hecho(x.estado); }).length;
    var h = '<div class="card">';
    h += act ? filaTrabajo(act, '<div class="small muted">Nivel ' + act.nivel + ' de ' + lista.length + ' · ' + esc(act.rol) + '</div>') : '<div class="aviso ok">Aprobaste todas las ' + nombre + '.</div>';
    return h + '<div class="small muted" style="margin-top:8px">' + hechas + ' de ' + lista.length + ' aprobadas. Se habilitan de a una, en orden.</div></div>';
  }
  function panelModulos(mods, ac) {
    CONSIGNAS = (ac && ac.consignas) || [];
    var ab = !!MOD_ABIERTO.pensum;
    var h = caja('pensum', 'Pensum ESA.VP 2026', 'background:#2F4F4F;color:#fff', '<div class="card"><a href="pensum.jpg" target="_blank" rel="noopener"><img class="pensum" src="pensum.jpg" alt="Pensum ESA.VP 2026: ejes teóricos y ejes de formación"></a>' +
      '<div class="small muted" style="margin-top:4px">Toca la imagen para verla completa.</div></div>');
    mods.forEach(function (m) { if (!m.modulo) h += recuadro(m); });
    if (mods.length) h += '<div class="card sec-tit" id="mod-asinc"><h2>Módulos asincrónicos</h2><div class="small">Los módulos del Eje B (Aplicaciones) no siguen el cronograma de clases: los cursas a tu propio ritmo, en cualquier momento de tu formación.</div></div>';
    mods.forEach(function (m) { if (m.modulo) h += modulo(m); });
    if (!ac) return h;
    h += '<div class="card sec-tit"><h2>Ejes de formación</h2><div class="small">A continuación puedes seguir el avance de cada uno de los semestres que cursarás a lo largo de tu formación: los módulos de cada color y su estado.</div></div>';
    ac.semestres.forEach(function (s) {
      var t = SEM_TONO[s.color] || ['#ddd', '#f5f5f5'];
      var c = '<div class="card sem-card" style="border-left:6px solid ' + t[0] + '"><div class="small muted">' + (s.cursado ? 'Cursado: ' + esc(s.cursado) : 'Todavía no lo cursaste') + '</div>' +
        s.modulos.map(function (m) {
          var b = /^B/.test(m.cod), pend = b && !hecho(m.estado) && !REDUCIDO;
          return '<div class="sem-mod"><div><b>' + esc(m.cod) + '.</b> ' + esc(m.nombre) +
            (pend ? '<div class="small muted">Puedes cursar este módulo a tu propio ritmo. <a href="#" data-ir-mod="' + esc(m.cod) + '">Ir al módulo</a></div>' : '') + '</div>' + chip(m.estado) + '</div>';
        }).join('') + '</div>';
      h += caja('sem-' + s.color, 'Semestre ' + s.color, 'background:' + t[0], c);
    });
    if (REDUCIDO) h += '<div class="card sec-tit" id="mod-trabajos"><h2>Trabajos y entregas</h2><div class="aviso warn" style="margin:6px 0 0">Las consignas, las entregas y los módulos asincrónicos están desactivados. Para avanzar con tu formación debes estar activo en la Escuela.</div></div>';
    else h += '<div class="card sec-tit" id="mod-trabajos"><h2>Trabajos y entregas</h2><div class="small">En estos cuatro apartados están los trabajos escritos de cada semestre, las prácticas supervisadas, la acreditación de cada rol y la tesis con las pasantías. ' +
      'En cada uno puedes leer y descargar la consigna, hacer tu entrega y seguir su revisión: en revisión, aprobado o para rehacer. Revisar tu avance y hacer tus entregas a tiempo es tu responsabilidad; así vas completando tu formación.</div></div>';
    h += caja('trab', 'Trabajos escritos', 'background:#cfd8d6', '<div class="card">' + ac.trabajos.map(function (x) {
      return filaTrabajo(x, '<span class="punto-sem" style="background:' + (SEM_TONO[x.color] || ['#ccc'])[0] + '"></span><span class="small muted">' + esc(x.color) + ' · </span>');
    }).join('') + '</div>');
    h += caja('prac', 'Prácticas supervisadas', 'background:#cfd8d6', correlativo(ac.practicas, 'prácticas supervisadas'));
    h += caja('acre', 'Acreditación del rol', 'background:#cfd8d6', correlativo(ac.acreditaciones, 'acreditaciones del rol'));
    h += caja('tesis', 'Tesis de Psicodrama', 'background:#cfd8d6', '<div class="card">' +
      (ac.pasantia ? filaTrabajo(ac.pasantia, '<div class="small muted">Optativas, a definir con el Director.</div>') : '<div class="sem-mod"><div><b>Pasantías</b><div class="small muted">Optativas, a definir con el Director.</div></div>' + chip(ac.pasantias) + '</div>') +
      ac.tesis.map(function (x) {
        return x.id ? filaTrabajo(x, '') : '<div class="sem-mod"><div>' + esc(x.nombre) + (x.fecha ? '<div class="small muted">Fecha de aplicación: ' + esc(x.fecha) + '</div>' : '') + '</div>' + chip(x.estado) + '</div>';
      }).join('') + '</div>');
    h += '<div class="card">' + legajo(ac).replace('class="legajo"', 'class="legajo legajo-solo"') + '</div>';
    return h;
  }
  function modulo(card) {
    if (card.tipo === 'lecciones') return moduloLecciones(card);
    var h = botonMod(card) + '<div class="card mod-card">' + parrafos(card.texto);
    if (card.tipo === 'asistencia') {
      var f = card.fechas || {}, n = card.minimo || 4, apro = /^s[ií]/i.test(card.completado || '');
      if (card.puedeMarcar) {
        h += '<div class="mod-fechas">';
        for (var k = 1; k <= n; k++) {
          var v = f[k] || '', iso = /^\d{2}\/\d{2}\/\d{4}$/.test(v) ? v.slice(6) + '-' + v.slice(3, 5) + '-' + v.slice(0, 2) : '';
          h += '<label class="mod-fecha"><span>Encuentro ' + k + '</span><input type="date" data-asis="' + k + '" value="' + iso + '"' + (apro ? ' disabled' : '') + '></label>';
        }
        h += '</div><div class="small"><b>' + Object.keys(f).length + ' de ' + n + '</b> encuentros anotados</div>';
      }
      h += estadoMod(card);
    } else {
      var an = anios(card.completado);
      h += '<div class="mod-estado ' + (an.length ? 'ok' : 'pend') + '">Asistencia: ' + (an.length ? esc(an.join(', ')) : 'pendiente') + '</div>';
      if (an.length >= 2) h += '<div class="aviso ok" style="margin-top:8px">Módulo aprobado.</div>';
    }
    return h + '</div></div>';
  }
  function moduloLecciones(card) {
    var cod = card.modulo;
    var h = botonMod(card) + '<div class="card">' + parrafos(card.texto);
    if (card.error || !card.clases) return h + '<div class="aviso warn">' + esc(card.error ? card.error : 'Las clases de este módulo estarán disponibles pronto.') + '</div></div></div>';
    var cl = (card.clases.clases || []).filter(function (c) { return !c.feriado; }), hechas = card.hechas || [], comp = /^s[ií]/i.test(card.completado || '');
    var idL = function (c) { return String(c.n || c.materia || '').trim().slice(0, 60); };
    var nh = cl.filter(function (c) { return comp || hechas.indexOf(idL(c)) >= 0; }).length;
    if (card.puedeMarcar) h += '<div class="lec-prog"><div class="lec-bar"><span style="width:' + Math.round(100 * nh / Math.max(cl.length, 1)) + '%"></span></div><div class="small"><b>' + nh + ' de ' + cl.length + '</b> clases completadas</div></div>' + estadoMod(card);
    h += '</div>';
    h += cl.map(function (c) {
      var id = idL(c), ok = comp || hechas.indexOf(id) >= 0;
      var libros = (c.lecturas || []).concat(c.material || []), vids = c.video || [];
      return '<div class="card socio-clase' + (ok ? ' hecha' : '') + '"><h3>' + esc(c.n && !/^\s*clase\b/i.test(c.materia || '') ? 'Clase ' + c.n + ' · ' : '') + esc(c.materia || '') + '</h3>' +
        '<div class="socio-enl">' + libros.map(function (l) { return '<a class="lnk" href="' + esc(l.u) + '" target="_blank" rel="noopener">📖 ' + esc(l.t && !/^https?:/.test(l.t) ? l.t : 'Bibliografía') + '</a>'; }).join('') +
        vids.map(function (l) { return '<a class="lnk" href="' + esc(l.u) + '" target="_blank" rel="noopener">▶ Ver video</a>'; }).join('') +
        (!libros.length && !vids.length ? '<span class="small muted">Material disponible pronto.</span>' : '') + '</div>' +
        (card.puedeMarcar ? '<label class="socio-ck"><input type="checkbox" data-lec="' + esc(id) + '" data-m="' + esc(cod) + '"' + (ok ? ' checked' : '') + (comp ? ' disabled' : '') + '> Completada</label>' : '') + '</div>';
    }).join('');
    return h + '</div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-mod]'); if (!b) return;
    var cod = b.getAttribute('data-mod'); MOD_ABIERTO[cod] = !MOD_ABIERTO[cod];
    b.classList.toggle('abierto', MOD_ABIERTO[cod]); var c = $('mod-' + cod); if (c) c.classList.toggle('oculto', !MOD_ABIERTO[cod]);
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-ir-mod]'); if (!a) return;
    e.preventDefault(); var cod = a.getAttribute('data-ir-mod'); MOD_ABIERTO[cod] = true; pintar();
    var b = document.querySelector('[data-mod="' + cod + '"]'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  // ---------------------------------------------------------------- ventana: consigna y entrega de un trabajo
  function trabajoDe(id) {
    var ac = (DATA.roles[ROL].contenidos || {}).academico || {};
    return (ac.trabajos || []).concat(ac.practicas || [], ac.acreditaciones || [], ac.tesis || [], ac.pasantia ? [ac.pasantia] : []).filter(function (x) { return x.id === id; })[0];
  }
  function cerrarVentana() { var v = $('ventana'); if (v) v.remove(); document.body.classList.remove('sin-scroll'); }
  function abrirVentana(id, soloEntrega) {
    var t = trabajoDe(id); if (!t) return;
    VENTANA_ID = id;
    cerrarVentana();
    var v = document.createElement('div'); v.id = 'ventana'; v.className = 'ventana';
    var sube = t.puedeSubir;
    v.innerHTML = '<div class="ventana-c"><button class="ventana-x" data-cerrar="1" aria-label="Cerrar">✕</button>' +
      '<h2 id="v-tit">' + esc(t.nombre || 'Trabajo') + '</h2>' +
      (soloEntrega ? '' : '<div id="v-cons" class="consigna"><div class="small muted">Cargando la consigna…</div></div>' +
        (CONSIGNAS.indexOf(id) >= 0 ? '<button class="btn btn-sec2" id="v-pdf">Descargar consigna</button>' : '')) +
      (sube ? '<div class="v-ent"><h3>Entregar mi trabajo</h3>' +
        (id === 'TS' || id === 'TD' ? '<label class="small"><b>Título de tu tesis</b>' + (id === 'TS' ? '' : ' (si ya lo tienes)') + ' — es el que figurará en tu certificado<input type="text" id="v-titulo" maxlength="300" value="' + esc(((DATA.roles[ROL].contenidos || {}).academico || {}).tesisTitulo || '') + '"></label>' : '') +
        '<label class="small"><b>Archivos</b> (documentos y fotos, hasta 10 MB cada uno; los videos no se suben aquí)<input type="file" id="v-arch" multiple></label>' +
        '<label class="small"><b>Enlace del video de YouTube</b>' + (/^PS/.test(id) ? '' : ' (si corresponde)') + '<input type="url" id="v-video" placeholder="https://youtu.be/…"></label>' +
        '<button class="btn" id="v-enviar">Enviar entrega</button><div id="v-msg" class="small"></div></div>'
        : '<div class="small muted" style="margin-top:12px">' + (hecho(t.estado) ? 'Este trabajo ya está ' + (t.estado === 'Reconocido' ? 'reconocido.' : t.estado === 'No aplica' ? 'marcado como «No aplica».' : 'aprobado.') : t.entrega && t.entrega.estado === 'Por revisar' ? 'Ya entregaste este trabajo; la dirección lo está revisando.' : 'La entrega de este trabajo se habilita cuando corresponda en tu recorrido.') + '</div>') +
      '</div>';
    document.body.appendChild(v); document.body.classList.add('sin-scroll');
    if (soloEntrega) return;
    if (CONSIGNAS.indexOf(id) >= 0) enviar({ a: 'consigna', t: TOKEN, id: id }).then(function (d) {
      if (!d.ok) throw new Error(d.error);
      var c = $('v-cons'); if (!c) return;
      c.innerHTML = d.html + (d.general ? '<details class="v-gen"><summary>Requisitos generales para las entregas</summary>' + d.general + '</details>' : '');
      c.querySelectorAll('a').forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
    }).catch(function (err) { var c = $('v-cons'); if (c) c.innerHTML = '<div class="aviso warn">' + esc(err.message || 'No se pudo leer la consigna.') + '</div>'; });
    else $('v-cons').innerHTML = '<div class="small muted">La consigna de este trabajo estará disponible pronto.</div>';
  }
  function base64De(f) {
    return new Promise(function (ok, mal) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1]); }; fr.onerror = function () { mal(new Error('No se pudo leer ' + f.name)); }; fr.readAsDataURL(f); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-consigna]'); if (b) return abrirVentana(b.getAttribute('data-consigna'));
    var be = e.target.closest && e.target.closest('[data-entregar]'); if (be) return abrirVentana(be.getAttribute('data-entregar'), true);
    if (e.target.closest && (e.target.closest('[data-cerrar]') || e.target.id === 'ventana')) return cerrarVentana();
    if (e.target.id === 'v-pdf') {
      var bt = e.target; bt.disabled = true; bt.textContent = 'Preparando…';
      enviar({ a: 'consignaPdf', t: TOKEN, id: VENTANA_ID }).then(function (d) {
        if (!d.ok) throw new Error(d.error);
        var bin = atob(d.datos), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: 'application/pdf' })); a.download = d.nombre; document.body.appendChild(a); a.click(); a.remove();
        bt.disabled = false; bt.textContent = 'Descargar consigna';
      }).catch(function (err) { bt.disabled = false; bt.textContent = 'Descargar consigna'; alert(err.message || 'No se pudo descargar.'); });
    }
    if (e.target.id === 'v-enviar') {
      var bt2 = e.target, msg = $('v-msg'), fs = Array.prototype.slice.call(($('v-arch') || {}).files || []), video = (($('v-video') || {}).value || '').trim();
      if (!fs.length && !video) { msg.textContent = 'Elige al menos un archivo o pega el enlace.'; return; }
      var titulo = (($('v-titulo') || {}).value || '').trim();
      if (VENTANA_ID === 'TS' && !titulo) { msg.textContent = 'Escribe el título de tu tesis.'; return; }
      var vid = fs.filter(function (f) { return /^video\//.test(f.type) || /\.(mp4|mov|avi|mkv|webm|3gp|m4v|wmv)$/i.test(f.name); })[0];
      if (vid) { msg.textContent = vid.name + ' es un video: súbelo a YouTube y pega aquí el enlace.'; return; }
      if (video && !/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(video)) { msg.textContent = 'El video debe ser un enlace de YouTube.'; return; }
      var grande = fs.filter(function (f) { return f.size > 10 * 1024 * 1024; })[0];
      if (grande) { msg.textContent = grande.name + ' supera los 10 MB.'; return; }
      bt2.disabled = true; var hechos = [], id2 = VENTANA_ID;
      var paso = Promise.resolve();
      fs.forEach(function (f, i) {
        paso = paso.then(function () { msg.textContent = 'Subiendo ' + (i + 1) + ' de ' + fs.length + ': ' + f.name + '…'; return base64De(f); })
          .then(function (b64) { return enviar({ a: 'subir', t: TOKEN, id: id2, nombre: f.name, tipo: f.type, datos: b64 }); })
          .then(function (d) { if (!d.ok) throw new Error(d.error); hechos.push({ nombre: d.nombre, url: d.url }); });
      });
      paso.then(function () { msg.textContent = 'Registrando la entrega…'; return enviar({ a: 'entregar', t: TOKEN, id: id2, archivos: hechos, video: video, titulo: titulo }); })
        .then(function (d) {
          if (!d.ok) throw new Error(d.error);
          var t = trabajoDe(id2); if (t) { t.entrega = d.entrega; t.puedeSubir = false; } if (titulo && (id2 === 'TS' || id2 === 'TD')) ((DATA.roles[ROL].contenidos || {}).academico || {}).tesisTitulo = titulo;
          cerrarVentana(); pintar(); alert('¡Listo! Tu trabajo quedó entregado y guardado en tu legajo. La dirección recibió el aviso para revisarlo.');
        }).catch(function (err) { bt2.disabled = false; msg.textContent = err.message || 'No se pudo enviar. Inténtalo de nuevo.'; });
    }
  });
  var VENTANA_ID = '';
  function modDe(cod) { return ((DATA.roles[ROL].contenidos || {}).modulos || []).filter(function (x) { return x.modulo === cod; })[0]; }
  document.addEventListener('change', function (e) {
    var ck = e.target; if (!ck.matches || !ck.matches('input[data-lec]')) return;
    var cod = ck.getAttribute('data-m') || 'B1'; ck.disabled = true;
    enviar({ a: 'leccion', t: TOKEN, m: cod, n: ck.getAttribute('data-lec'), hecho: ck.checked }).then(function (d) {
      if (!d.ok) throw new Error(d.error);
      var cr = modDe(cod); if (cr) { cr.hechas = d.hechas; cr.completado = d.completado; }
      pintar();
    }).catch(function (err) { ck.checked = !ck.checked; ck.disabled = false; alert(err.message || 'No se pudo guardar.'); });
  });
  document.addEventListener('change', function (e) {
    var inp = e.target; if (!inp.matches || !inp.matches('input[data-asis]')) return;
    inp.disabled = true;
    enviar({ a: 'asistencia', t: TOKEN, m: 'B2', k: inp.getAttribute('data-asis'), fecha: inp.value }).then(function (d) {
      if (!d.ok) throw new Error(d.error);
      var cr = modDe('B2'); if (cr) { cr.fechas = d.fechas; cr.completado = d.completado; }
      pintar();
    }).catch(function (err) { inp.disabled = false; alert(err.message || 'No se pudo guardar.'); });
  });
  function cronogramaFechas(card) {
    var h = '<div class="card"><h2>' + esc(card.titulo || 'Cronograma') + '</h2>';
    if (card.texto) h += '<div class="terms">' + card.texto.split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>';
    if (card.error || !card.clases) return h + '<div class="aviso warn">' + esc(card.error || 'No se pudo leer el cronograma.') + '</div></div>';
    var cl = card.clases.clases || [], hoy = hoyISO(), dadas = cl.filter(function (c) { return c.fecha && c.fecha < hoy && !c.feriado; });
    var ult = dadas[dadas.length - 1], prox = cl.filter(function (c) { return c.fecha && c.fecha >= hoy && !c.feriado; })[0];
    h += '</div>';
    var destacado = function (tit, c, cls) { return c ? '<div class="card cl-dest ' + cls + '"><h2>' + tit + ' · ' + fechaCorta(c) + (c.fecha === hoy ? ' · hoy' : '') + '</h2>' + detalleClase(c) + '</div>' : ''; };
    h += destacado('Próxima clase', prox, 'cl-prox') + destacado('Última clase', ult, 'cl-ult');
    h += '<div class="card cl-lista"><h2>Cronograma completo</h2>' + cl.map(function (c, i) {
      var past = c.fecha && c.fecha < hoy, est = c.feriado ? ' cl-fer' : (c === prox ? ' cl-sig' : (past ? ' cl-pas' : ''));
      return '<div class="cl-item' + (i % 2 ? ' cl-alt' : '') + est + '"><button class="cl-row" data-cl="' + i + '"><span class="cl-f">' + fechaCorta(c) + '</span><span class="cl-t">' +
        esc(c.feriado && !c.materia ? 'Feriado' : (c.materia || '')) + '</span><span class="cl-x">▾</span></button><div class="cl-det oculto" id="cl-' + i + '">' + detalleClase(c) + '</div></div>';
    }).join('') + ((card.clases.notas || []).length ? '<div class="small muted" style="margin-top:10px">' + card.clases.notas.map(esc).join('<br>') + '</div>' : '') + '</div>';
    if (card.enlace && card.boton) h += '<a class="btn" href="' + esc(card.enlace) + '" target="_blank" rel="noopener">' + esc(card.boton) + '</a>';
    return h;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.cl-row'); if (!b) return;
    var d = $('cl-' + b.getAttribute('data-cl')); if (d) { d.classList.toggle('oculto'); b.classList.toggle('abierto'); }
  });
  function pagosEsa(r, conAvisos) {
    var h = conAvisos ? tarjetaAvisos(r) : '', c = r.mesActual, mon = r.moneda;
    if (r.deudas.length || r.matricula > 0 || r.saldoAnterior > 0) h += '<div class="aviso bad"><b>Tienes cuotas o cargos adeudados.</b> Revisa el detalle abajo.</div>';
    if (r.enRevision > 0) h += '<div class="aviso warn">Pagos en revisión: <b>' + esc(r.enRevisionTxt) + '</b>. Se descuentan cuando la escuela los confirma.</div>';
    if (c) {
      var cl = c.estado === 'PAGADO' ? 'c-ok' : c.estado === 'PENDIENTE' ? 'c-warn' : c.estado === 'SIN CUOTA' ? 'c-grey' : 'c-bad';
      h += '<div class="card"><h2>Mes en curso · ' + esc(c.mes) + '</h2><div class="row"><div class="l"><div class="big">' + esc(c.valorHoyTxt) + '</div>' +
        '<div class="small muted">Valor del mes a la fecha de hoy</div></div><div class="r"><span class="chip ' + cl + '">' + esc(c.estado) + '</span></div></div>';
      if (c.pagado > 0 && c.estado !== 'PAGADO') h += '<div class="small">Pagaste ' + esc(c.pagadoTxt) + ' · falta ' + esc(c.restaTxt) + '</div>';
      if (c.beneficio !== c.lista && c.estado !== 'SIN CUOTA') {
        h += c.enPlazo
          ? '<div class="promo">Valor con beneficio hasta el ' + esc(c.limiteTxt) + '. Desde el día siguiente: ' + esc(c.listaTxt) + '.</div>'
          : '<div class="promo">Valor promocional <s>' + esc(c.beneficioTxt) + '</s> válido hasta el ' + esc(c.limiteTxt) + ' (ya concluyó). Si tu transferencia fue hasta esa fecha, se toma ese valor.</div>';
      }
      if (c.libre) {
        var lb = c.libre;
        h += '<div class="promo">Valor Asociado Libre: <b>' + esc(lb.valorTxt) + '</b>. ' +
          (lb.elegido ? 'Este mes se cobra con ese valor. ' : '') +
          'Te ' + (lb.quedan === 1 ? 'queda 1 vez' : 'quedan ' + lb.quedan + ' veces') + ' de ' + lb.max + ' en ' + lb.anio + '.' +
          (lb.disponible ? ' Puedes usarlo este mes si pagas hasta el ' + esc(c.limiteTxt) + ': elígelo al registrar el pago.' :
            (!lb.elegido && lb.quedan > 0 && c.estado !== 'PAGADO' ? ' Se usa avisando y pagando hasta el día ' + esc(String(c.limiteTxt).slice(0, 2)) + ' del mes.' : '')) + '</div>';
      }
      var en = (r.encuentro || {})[c.mes];
      if (en) h += '<div class="promo">' + (en.ya ? 'Este mes incluye el encuentro: ' + esc(en.beneficioTxt) + ' hasta el ' + esc(en.limiteTxt) + ' (' + esc(en.listaTxt) + ' después).' :
        'Si asistes al encuentro de este mes, la cuota es ' + esc(en.beneficioTxt) + ' hasta el ' + esc(en.limiteTxt) + ' (' + esc(en.listaTxt) + ' después). Avísalo al registrar el pago.') + '</div>';
      h += '</div>';
    }
    h += '<div class="card"><h2>Meses en deuda</h2>';
    if (!r.deudas.length && !(r.matricula > 0) && !(r.saldoAnterior > 0)) h += '<div class="vacio" style="padding:14px">No tienes meses adeudados.</div>';
    r.deudas.forEach(function (x) {
      h += '<div class="row"><div class="l"><b>' + esc(x.mes) + '</b><br><span class="small muted">' + (x.fraccion ? 'Fracción pendiente (pagaste ' + esc(x.pagadoTxt) + ' de ' + esc(x.valorTxt) + ')' : 'Cuota completa') + '</span>' +
        (x.enRevision > 0 ? '<br><span class="small">En revisión ' + esc(fmt(x.enRevision, mon)) + '</span>' : '') + '</div><div class="r"><b>' + esc(x.restaTxt) + '</b></div></div>';
    });
    if (r.matricula > 0) h += '<div class="row"><div class="l"><b>Matrícula</b></div><div class="r"><b>' + esc(r.matriculaTxt) + '</b></div></div>';
    if (r.saldoAnterior > 0) h += '<div class="row"><div class="l"><b>Saldo anterior</b></div><div class="r"><b>' + esc(r.saldoAnteriorTxt) + '</b></div></div>';
    h += '<div class="total"><span>Monto a pagar hoy</span><span' + (r.montoAPagar > 0 ? ' style="color:var(--bad)"' : '') + '>' + esc(r.montoAPagarTxt) + '</span></div></div>';
    h += datosPago(r);
    h += '<div class="card" id="form"><h2>Registrar un pago</h2>';
    if (!r.opciones.length) h += '<div class="vacio">No tienes cuotas pendientes de pago.</div>';
    else {
      h += '<label for="f-mes">Qué pagas</label><select id="f-mes">' + r.opciones.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>' +
        (c && c.libre && c.libre.disponible ? '<label class="small" id="f-libre-box" style="display:flex;gap:10px;align-items:center;margin-top:12px;font-weight:600"><input type="checkbox" id="f-libre" style="width:22px;height:22px;flex:none">' +
          '<span>Pagar ' + esc(c.mes) + ' con el valor Asociado Libre (' + esc(c.libre.valorTxt) + '). Te ' + (c.libre.quedan === 1 ? 'queda 1 vez' : 'quedan ' + c.libre.quedan + ' veces') + ' este año.</span></label>' : '') +
        '<label class="small" id="f-enc-box" style="display:none;gap:10px;align-items:center;margin-top:12px;font-weight:600"><input type="checkbox" id="f-enc" style="width:22px;height:22px;flex:none"><span id="f-enc-t"></span></label>' +
        '<div id="f-otro-box" style="display:none"><label for="f-otro">¿Para qué es este pago?</label><input id="f-otro" maxlength="120" placeholder="Por ejemplo: taller de máscaras de marzo"></div>' +
        '<label for="f-monto">Monto (' + esc(mon) + ')</label><input id="f-monto" inputmode="decimal">' +
        '<div class="small muted" style="margin-top:6px">El valor se calcula con la fecha de la transferencia, no con la fecha en que registras el pago.</div>' + camposComunes(r);
    }
    h += '</div>' + terminos(r) + revisiones(r);
    return h;
  }

  // ---------- datos para pagar
  function etiquetaMedio(d) {   // igual que en el servidor: «Pago · PayPal» se muestra como «PayPal»
    var c = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, ''); };
    var m = String(d.medio || '').trim(), b = String(d.banco || '').trim();
    if (/^(transferencia|pago|deposito)$/.test(c(m))) return c(m) === 'transferencia' && b ? 'Transferencia ' + b : (b || m);
    return b && c(b) !== c(m) && c(m).indexOf(c(b)) < 0 ? m + ' (' + b + ')' : (m || b);
  }
  // Datos para pagar: una fila por medio; al tocarla se abren sus datos con el botón Copiar
  function datosPago(r) {
    if (!r.datosPago || !r.datosPago.length) return '';
    return '<div class="card"><h2>Datos para pagar</h2><div class="small muted" style="margin:-4px 0 6px">Toca un medio para ver sus datos y copiarlos.</div>' + r.datosPago.map(function (d, i) {
      var et = etiquetaMedio(d), av = d.aviso || d.enlace;
      return '<details class="dp"><summary><span class="dp-n"><b>' + esc(et) + '</b>' + (d.moneda && !/^todas$/i.test(d.moneda) ? ' <span class="small muted">' + esc(d.moneda) + '</span>' : '') + '</span>' +
        '<span class="dp-v small">Ver datos</span></summary><div class="dp-c">' +
        (d.titular ? '<div class="small muted">Titular: ' + esc(d.titular) + '</div>' : '') +
        (d.banco && et.indexOf(d.banco) < 0 ? '<div class="small muted">' + esc(d.banco) + '</div>' : '') +
        (d.cuenta ? '<div class="dp-cta"><span class="num">' + esc(d.cuenta) + '</span><button class="copiar" data-copiar="' + esc(d.cuenta) + '"' + (av ? ' data-av-dato="' + i + '"' : '') + '>Copiar</button></div>' : '') +
        (d.nota ? '<div class="small muted">' + esc(d.nota) + '</div>' : '') +
        (av ? '<a href="#" class="small" data-av-dato="' + i + '">Antes de pagar: ver aviso</a>' : '') +
        '</div></details>';
    }).join('') + '</div>';
  }
  // ---------- aviso emergente de un medio de pago (texto y enlace de la planilla «Datos de pago»; p. ej., calculadora de PayPal)
  function avisoEmergente(av) {
    if (!av || (!av.texto && !av.enlace)) return;
    if (!$('modal-vp-css')) {
      var st = document.createElement('style'); st.id = 'modal-vp-css';
      st.textContent = '.modal-vp{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:18px}' +
        '.modal-vp .modal-c{background:#fff;color:#222;border-radius:16px;max-width:420px;width:100%;padding:20px;box-shadow:0 8px 30px rgba(0,0,0,.3)}' +
        '.modal-vp h2{margin:0 0 10px;font-size:20px}.modal-vp .btn{display:block;text-align:center;text-decoration:none;margin-top:12px}';
      document.head.appendChild(st);
    }
    var d = document.createElement('div'); d.className = 'modal-vp';
    d.innerHTML = '<div class="modal-c" role="dialog" aria-modal="true" aria-label="Antes de pagar"><h2>Antes de pagar</h2>' +
      (av.texto ? '<div class="terms">' + av.texto.split(/\n+/).map(function (p) { return '<p>' + enlazar(p) + '</p>'; }).join('') + '</div>' : '') +
      (av.enlace ? '<a class="btn" href="' + esc(av.enlace) + '" target="_blank" rel="noopener">' + (/calculadora/i.test(av.enlace + ' ' + (av.texto || '')) ? 'Abrir la calculadora' : 'Abrir el enlace') + '</a>' : '') +
      '<button class="btn sec" data-cerrar-modal>Entendido</button></div>';
    d.addEventListener('click', function (e) { if (e.target === d || (e.target.closest && e.target.closest('[data-cerrar-modal]'))) d.remove(); });
    document.body.appendChild(d);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-av-dato]'); if (!a || !DATA) return;
    var d = (DATA.roles[ROL].datosPago || [])[+a.getAttribute('data-av-dato')];
    if (a.tagName === 'A') e.preventDefault();
    if (d) setTimeout(function () { avisoEmergente({ texto: d.aviso, enlace: d.enlace }); }, a.hasAttribute('data-copiar') ? 300 : 0);
  });
  document.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'f-medio' || !DATA) return;
    var av = (DATA.roles[ROL].avisosMedio || {})[e.target.value]; if (av) avisoEmergente(av);
  });
  // ---------- mensajes del Lic. Vernet (enviados desde VernetO Gestión)
  function msjOcultos() { try { return JSON.parse(localStorage.getItem('mp_msj_ocultos_' + TOKEN) || '[]'); } catch (e) { return []; } }
  function mensajesHtml() {
    var oc = msjOcultos(), l = (DATA.mensajes || []).filter(function (m) { return oc.indexOf(m.id) < 0; });
    return l.map(function (a) {
      return '<div class="card aviso-c" style="border-left:5px solid var(--accent, #2e9d5b)"><div class="small muted">Mensaje del Lic. Vernet · ' + esc(a.fechaTxt) + '</div><h3>' + esc(a.titulo) + '</h3>' +
        (a.imagen ? '<img src="' + esc(a.imagen) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
        (a.texto ? '<div class="terms">' + a.texto.split(/\n+/).map(function (p) { return '<p>' + enlazar(p) + '</p>'; }).join('') + '</div>' : '') +
        '<button class="btn sec" style="margin-top:8px" data-ocultar-msj="' + esc(a.id) + '">Leído, ocultar</button></div>';
    }).join('');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ocultar-msj]'); if (!b) return;
    var oc = msjOcultos(); oc.push(b.getAttribute('data-ocultar-msj'));
    try { localStorage.setItem('mp_msj_ocultos_' + TOKEN, JSON.stringify(oc.slice(-200))); } catch (x) { }
    var c = b.closest('.card'); if (c) c.remove();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copiar]'); if (!b) return;
    var t = b.getAttribute('data-copiar');
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = 'Copiar'; }, 1500); })
      .catch(function () { window.prompt('Copia el dato:', t); });
  });

  // ---------- ayuda para instalar en iPhone (solo si todavía no está instalada)
  function ayudaIphone() {
    if (!/iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)) return '';
    var safari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios|fbav|fban|instagram|whatsapp/i.test(navigator.userAgent);
    return '<details class="card" style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:600">📲 Instalar la app en tu iPhone</summary><ol class="small" style="margin:8px 0 0 18px;padding:0">' +
      (safari ? '' : '<li>Abre este enlace en <b>Safari</b>: toca los tres puntos o el ícono de la brújula y elige <b>Abrir en Safari</b>. (Desde WhatsApp también puedes mantener presionado el enlace y elegir <b>Abrir en Safari</b>).</li>') +
      '<li>Toca el botón <b>Compartir</b> (el cuadrado con una flecha hacia arriba), abajo en el centro o arriba a la derecha.</li>' +
      '<li>Desliza hacia abajo y toca <b>Agregar a pantalla de inicio</b>' + ' (si no lo ves, toca <b>Más</b> o <b>Editar acciones</b>).</li>' +
      '<li>Toca <b>Agregar</b>. Desde ahora abre la app con el ícono <b>VernetO</b>.</li></ol></details>';
  }
  // ---------- recordatorios (Firebase Cloud Messaging)
  var esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var instalada = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function avisosActivos() { try { return localStorage.getItem('mp_avisos') === TOKEN && Notification.permission === 'granted'; } catch (e) { return false; } }
  function tarjetaAvisos(r) {
    if (COMO) return '';
    if (avisosActivos()) return '<div class="small muted" id="avisos" style="margin:4px 0 14px">Recordatorios activados en este celular. <a href="#" id="probar">Enviar un aviso de prueba</a><div id="avisos-msj"></div></div>';
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      if (esIOS && !instalada) return '<div class="aviso warn">Para recibir recordatorios en iPhone, primero instala la app: toca <b>Compartir</b> y luego <b>Agregar a inicio</b>. Después ábrela desde el ícono.</div>';
      return '';
    }
    if (Notification.permission === 'denied') return '<div class="aviso warn">Los recordatorios están bloqueados en este celular. Puedes habilitarlos en los ajustes de notificaciones del navegador o de la app.</div>';
    return '<div class="card" id="avisos"><h2>Recordatorios</h2><div class="small muted">' + (r.sistema === 'ESA' ? 'Recibe un aviso el día 1 de cada mes y el último día del beneficio por pago puntual' : 'Recibe un aviso dos días antes de cada sesión') + ', aunque la app esté cerrada.</div>' +
      '<button class="btn" id="activar">Activar recordatorios</button><div id="avisos-msj"></div></div>';
  }
  function cargarScript(src) { return new Promise(function (ok, mal) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { mal(new Error('No se pudo cargar ' + src)); }; document.head.appendChild(s); }); }
  // Con la app abierta, Firebase no muestra el aviso solo: lo mostramos nosotros.
  var ESCUCHA = false;
  function prepararMensajeria() {
    return cargarScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js')
      .then(function () { return cargarScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js'); })
      .then(function () { return navigator.serviceWorker.register('sw.js'); })
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function (reg) {
        if (!firebase.apps.length) firebase.initializeApp(window.MP_FB);
        var m = firebase.messaging();
        if (!ESCUCHA) {
          ESCUCHA = true;
          m.onMessage(function (p) {
            var n = (p && p.notification) || {};
            reg.showNotification(n.title || 'VernetO', { body: n.body || '', icon: 'icon-192.png', badge: 'icon-192.png' });
          });
        }
        return { reg: reg, m: m };
      });
  }
  function escucharSiActivos() { if (avisosActivos()) prepararMensajeria().catch(function () { }); }
  function probarAviso(e) {
    if (e) e.preventDefault();
    var msj = function (t, c) { $('avisos-msj').innerHTML = '<div class="aviso ' + (c || 'warn') + '" style="margin-top:8px">' + t + '</div>'; };
    msj('Enviando…');
    prepararMensajeria().then(function () { return llamar({ a: 'probar', t: TOKEN }); }).then(function (d) {
      if (!d.ok) throw new Error(d.error);
      msj(esc(d.mensaje) + (d.enviados ? ' Si en unos segundos no aparece, revisa en los ajustes del celular que las notificaciones de VernetO (o de Chrome) estén permitidas.' : ''), d.enviados ? 'ok' : 'warn');
    }).catch(function (er) { msj(esc(er.message || er), 'bad'); });
  }
  function activarAvisos() {
    var caja = $('avisos'), msj = function (t, c) { $('avisos-msj').innerHTML = '<div class="aviso ' + (c || 'warn') + '" style="margin-top:12px">' + t + '</div>'; };
    caja.classList.add('cargando'); msj('Activando…');
    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('No se aceptaron las notificaciones. Si cambias de idea, vuelve a tocar el botón.');
      return prepararMensajeria().then(function (x) {
        return x.m.getToken({ vapidKey: window.MP_VAPID, serviceWorkerRegistration: x.reg });
      });
    }).then(function (fcm) {
      if (!fcm) throw new Error('El celular no entregó el permiso. Inténtalo de nuevo.');
      return enviar({ a: 'suscribir', t: TOKEN, fcm: fcm, plataforma: (esIOS ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Computadora') + (instalada ? ' (app instalada)' : '') });
    }).then(function (d) {
      caja.classList.remove('cargando');
      if (!d.ok) throw new Error(d.error);
      try { localStorage.setItem('mp_avisos', TOKEN); } catch (e) { }
      caja.innerHTML = '<div class="aviso ok" style="margin:0"><b>Recordatorios activados.</b> ' + (d.prueba ? 'Te enviamos un aviso de prueba.' : esc(d.mensaje)) + '</div>';
    }).catch(function (e) { caja.classList.remove('cargando'); msj(esc(e.message || e), 'bad'); });
  }

  // ---------- partes comunes
  function camposComunes(r) {
    return '<div class="two"><div><label for="f-fecha">Fecha de la transferencia</label><input type="date" id="f-fecha" max="' + hoyISO() + '" value="' + hoyISO() + '"></div>' +
      '<div><label for="f-medio">Medio de pago</label><select id="f-medio">' + r.medios.filter(function (m) { return !/saldo a favor/i.test(m); }).concat(r.medios.filter(function (m) { return /saldo a favor/i.test(m); })).map(function (m) { return '<option>' + esc(m) + '</option>'; }).join('') + '</select></div></div>' +
      '<label for="f-oper">N.º de operación</label><input id="f-oper" autocomplete="off" placeholder="Figura en el comprobante">' +
      '<label for="f-comp">Comprobante (foto o PDF)</label><input type="file" id="f-comp" accept="image/*,application/pdf">' +
      '<div class="small muted" id="f-comp-ayuda" style="margin-top:6px">Con el número de operación el comprobante es opcional, pero ayuda a confirmar más rápido. Sin número, es obligatorio.</div>' +
      '<label for="f-tit">Titular de la cuenta (solo si no eres tú)</label><input id="f-tit" autocomplete="off">' +
      '<label for="f-com">Comentario (opcional)</label><input id="f-com" autocomplete="off">' +
      '<button class="btn" id="f-enviar">Registrar pago</button><div id="f-msj"></div>';
  }
  function terminos(r) {
    if (!r.terminos) return '';
    var t = esc(r.terminos).split(/\n+/).map(function (p) { return '<p>' + p + '</p>'; }).join('');
    return '<div class="card"><details><summary>' + (r.sistema === 'ESA' ? 'Condiciones de pago' : 'Términos y condiciones (encuadre)') + '</summary><div class="terms">' + t + '</div></details></div>';
  }
  function revisiones(r) {
    if (!r.revisiones.length) return '';
    return '<div class="card"><h2>Pagos en revisión</h2>' + r.revisiones.map(function (x) {
      return '<div class="row"><div class="l">' + esc(x.detalle) + '<br><span class="small muted">Transferencia del ' + esc(x.fecha) + '</span></div><div class="r">' + esc(x.montoTxt) + '<br><span class="chip c-warn">En revisión</span></div></div>';
    }).join('') + '</div>';
  }
  function aviso(txt, tipo) { $('f-msj').innerHTML = txt ? '<div class="aviso ' + (tipo || 'ok') + '" style="margin-top:12px">' + txt + '</div>' : ''; }

  function enlazarFormulario(r) {
    if ($('activar')) $('activar').onclick = activarAvisos;
    if ($('probar')) $('probar').onclick = probarAviso;
    escucharSiActivos();
    if (!$('f-enviar')) return;
    var sistema = r.sistema;
    if (sistema === 'ESA') {
      var lb = r.mesActual && r.mesActual.libre && r.mesActual.libre.disponible ? r.mesActual.libre : null;
      var poner = function () {
        var esCur = lb && $('f-mes').value === r.mesActual.mes;
        if ($('f-libre-box')) { $('f-libre-box').style.display = esCur ? 'flex' : 'none'; if (!esCur) $('f-libre').checked = false; }
        var mes = $('f-mes').value, en = (r.encuentro || {})[mes], verEnc = !!(en && !en.ya);
        $('f-enc-box').style.display = verEnc ? 'flex' : 'none'; if (!verEnc) $('f-enc').checked = false;
        if (verEnc) $('f-enc-t').textContent = 'Este mes asisto al encuentro (cuota completa: ' + en.beneficioTxt + ' hasta el ' + en.limiteTxt + ', ' + en.listaTxt + ' después).';
        $('f-otro-box').style.display = mes === 'Otro pago' ? 'block' : 'none';
        var v = esCur && $('f-libre').checked ? lb.sugerido : (verEnc && $('f-enc').checked ? en.sugerido : r.sugerido[mes]);
        $('f-monto').value = v ? String(v).replace('.', ',') : '';
      };
      $('f-mes').onchange = poner; if ($('f-libre')) $('f-libre').onchange = poner; $('f-enc').onchange = poner; poner();
    } else {
      var sumar = function () {
        var t = 0;
        document.querySelectorAll('.pick input[type=checkbox]').forEach(function (c) { if (c.checked) t += num($(c.id.replace('ck-', 'mt-')).value); });
        $('total').textContent = fmt(t, r.moneda);
      };
      document.querySelectorAll('.pick input').forEach(function (x) { x.oninput = sumar; x.onchange = sumar; });
      $('mt-cta').oninput = function () { $('ck-cta').checked = num(this.value) > 0; sumar(); };
      sumar();
    }
    $('f-comp').onchange = function () {
      var f = this.files[0]; COMP[ROL] = null;
      if (!f) return;
      prepararArchivo(f).then(function (c) { COMP[ROL] = c; }).catch(function (e) { $('f-comp').value = ''; aviso(esc(e.message), 'bad'); });
    };
    $('f-enviar').onclick = function () { registrar(r, false); };
  }

  function prepararArchivo(f) {
    return new Promise(function (ok, mal) {
      if (f.type === 'application/pdf') {
        if (f.size > 8 * 1024 * 1024) return mal(new Error('El PDF es muy pesado (máximo 8 MB).'));
        var fr = new FileReader(); fr.onload = function () { ok({ tipo: f.type, datos: String(fr.result).split(',')[1] }); }; fr.onerror = function () { mal(new Error('No se pudo leer el archivo.')); };
        return fr.readAsDataURL(f);
      }
      if (!/^image\//.test(f.type)) return mal(new Error('El comprobante debe ser una foto o un PDF.'));
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        ok({ tipo: 'image/jpeg', datos: cv.toDataURL('image/jpeg', 0.82).split(',')[1] });
      };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('No se pudo abrir la imagen. Prueba con una captura de pantalla o un PDF.')); };
      img.src = url;
    });
  }

  function registrar(r, aceptarIncompleto) {
    var o = { a: 'declarar', t: TOKEN, sistema: r.sistema, codigo: r.codigo, fecha: $('f-fecha').value, medio: $('f-medio').value, oper: $('f-oper').value.trim(),
      titular: $('f-tit').value.trim(), comentario: $('f-com').value.trim(), comprobante: COMP[ROL] || null, aceptarIncompleto: aceptarIncompleto };
    if (!o.fecha) return aviso('Indica la fecha de la transferencia.', 'bad');
    if (o.fecha > hoyISO()) return aviso('La fecha de la transferencia no puede ser posterior a hoy.', 'bad');
    if (!/efectivo|saldo a favor/i.test(o.medio) && !o.oper && !o.comprobante) return aviso('Indica el número de operación o adjunta el comprobante.', 'bad');
    if ($('f-comp').files.length && !o.comprobante) return aviso('El comprobante todavía se está preparando. Espera un segundo y vuelve a tocar el botón.', 'warn');
    if (r.sistema === 'ESA') {
      o.mes = $('f-mes').value; o.monto = num($('f-monto').value);
      if ($('f-libre') && $('f-libre').checked && r.mesActual && o.mes === r.mesActual.mes) o.valor = 'Libre';
      if ($('f-enc').checked) o.encuentro = true;
      if (o.mes === 'Otro pago') { o.concepto = $('f-otro').value.trim(); if (!o.concepto) return aviso('Escribe para qué es este pago.', 'bad'); }
      if (!(o.monto > 0)) return aviso('Indica el monto.', 'bad');
    } else {
      o.items = [];
      var err = '';
      var cta = $('ck-cta');
      if (cta && cta.checked) {
        o.aCuenta = num($('mt-cta').value);
        if (!(o.aCuenta > 0)) return aviso('Indica el monto del pago a cuenta.', 'bad');
        if (/saldo a favor/i.test(o.medio)) return aviso('El saldo a favor se usa para pagar sesiones, no para un pago a cuenta.', 'bad');
      }
      document.querySelectorAll('.pick input[type=checkbox]').forEach(function (c) {
        if (!c.checked || c.id === 'ck-cta') return;
        var m = num($(c.id.replace('ck-', 'mt-')).value), max = Number(c.getAttribute('data-max'));
        if (!(m > 0)) err = 'Indica el monto de cada sesión marcada.';
        else if (/saldo a favor/i.test(o.medio) && m > max + 0.01) err = 'Con saldo a favor solo puedes cubrir lo pendiente de cada sesión (' + fmt(max, r.moneda) + ').';
        o.items.push({ clave: c.getAttribute('data-clave'), monto: m });
      });
      if (!o.items.length && !(o.aCuenta > 0)) return aviso('Marca la sesión o las sesiones que pagas, o indica un pago a cuenta.', 'bad');
      if (err) return aviso(esc(err), 'bad');
    }
    var form = $('form'); form.classList.add('cargando'); aviso('Enviando…', 'warn');
    enviar(o).then(function (d) {
      form.classList.remove('cargando');
      if (!d.ok) throw new Error(d.error);
      if (d.incompleto) {
        aviso('<b>' + esc(d.mensaje) + '</b><button class="btn warn" id="f-igual">Registrar igual (quedará incompleto)</button><button class="btn sec" id="f-corr">Corregir el monto</button>', 'warn');
        $('f-igual').onclick = function () { registrar(r, true); };
        $('f-corr').onclick = function () { $('f-monto').value = String(Math.round((o.monto + d.faltante) * 100) / 100).replace('.', ','); aviso(''); $('f-monto').focus(); };
        return;
      }
      COMP[ROL] = null;
      var msg = d.mensaje;
      cargarTrasRegistro(msg);
    }).catch(function (e) { form.classList.remove('cargando'); aviso(esc(e.message || 'No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.'), 'bad'); });
  }
  function cargarTrasRegistro(msg) {
    llamar({ a: 'estado', t: TOKEN }).then(function (d) {
      if (d.ok) { DATA = d; pintar(); try { localStorage.setItem('mp_ultimo_' + TOKEN, JSON.stringify(d)); } catch (e) { } }
      var v = $('vista'); v.insertAdjacentHTML('afterbegin', '<div class="aviso ok"><b>Listo.</b> ' + esc(msg) + '</div>'); window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ---------- instalar
  var evInst = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); evInst = e; if (TOKEN) $('instalar').classList.remove('oculto'); });
  $('instalar').onclick = function () { if (!evInst) return; evInst.prompt(); evInst.userChoice.then(function () { evInst = null; $('instalar').classList.add('oculto'); }); };
  window.addEventListener('appinstalled', function () { $('instalar').classList.add('oculto'); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });

  cargar();
})();
