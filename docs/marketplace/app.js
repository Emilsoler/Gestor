// Salones de venta: vidriera pública, panel de cada agencia y panel del administrador.
// Habla solo con su base ("marketplace-autos"); las reglas de quién ve qué están en la base.

import { VERSION_LEGAL, terminosHtml, privacidadHtml } from './legal.js?v=20261208h';
import { simularCredito, tasasDelCredito, tasaPara, anioMinimo } from './credito.js?v=20261208h';

const { url, key } = window.MARKET_CONFIG;
const sb = window.supabase.createClient(url, key);
const $main = document.getElementById('main');
const $nav = document.getElementById('nav');

const TIPOS = [['', 'Todos'], ['auto', 'Autos'], ['moto', 'Motos'], ['utilitario', 'Utilitarios'], ['maquinaria', 'Maquinaria agrícola']];
const ESTADOS_VEH = ['disponible', 'reservado', 'vendido', 'pausado'];
const MAX_FOTOS = 8;
// Cambió el 08/12/2026: el administrador de la plataforma también ve las consultas (para controlar que se atiendan).
const TEXTO_CONSENT = 'Acepto que mis datos (nombre, WhatsApp y DNI) se envíen a la agencia que publica este vehículo para que me contacte por esta consulta, y que el administrador de Salones de venta pueda verlos para controlar que la consulta se atienda';
const TEXTO_CONSENT_FIN = ' y, como pedí financiación, también a la Asociación Mutual Bell para que me contacte por un crédito prendario';
// Lo que se agrega al final del texto aceptado: deja constancia de la versión de la política leída.
const TEXTO_POLITICA = () => `. Leí la política de privacidad (versión ${VERSION_LEGAL}), que dice que mis datos se guardan en servidores en Brasil.`;
// Rubros de los "barrios". Solo las agencias publican vehículos (la base lo exige); el resto figura en la guía de servicios.
const RUBROS = [
  ['agencia', 'Agencia de autos', 'Agencias'],
  ['taller', 'Taller mecánico', 'Talleres'],
  ['repuestos', 'Casa de repuestos', 'Repuestos'],
  ['gomeria', 'Gomería', 'Gomerías'],
  ['grua', 'Grúa y auxilio', 'Auxilio'],
  ['lavadero', 'Lavadero', 'Lavaderos'],
  ['gestor', 'Gestoría del automotor', 'Gestorías'],
  ['productor', 'Productor de seguros', 'Seguros'],
];
// Íconos de línea (dorados en el diseño): tipos de vehículo y rubros de los barrios.
const ICONOS = {
  '': '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  auto: '<path d="M3 15l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v3H3z"/><path d="M5 13h14"/><circle cx="7.5" cy="18" r="1.7"/><circle cx="16.5" cy="18" r="1.7"/>',
  moto: '<circle cx="5.5" cy="16.5" r="3"/><circle cx="18.5" cy="16.5" r="3"/><path d="M5.5 16.5l4-6h5l4 6M13 10.5l2-4h3"/>',
  utilitario: '<path d="M2 16V7h11v9M13 10h4l3 3.5V16H2"/><circle cx="6.5" cy="17.5" r="1.7"/><circle cx="16.5" cy="17.5" r="1.7"/>',
  maquinaria: '<circle cx="7" cy="16" r="4"/><circle cx="18.5" cy="17" r="2.5"/><path d="M7 12V5h6l2 7h4.5v3.5M11 12h4"/>',
  agencia: '<path d="M3 9l2-5h14l2 5M4 9v11h16V9M3 9h18M9 20v-6h6v6"/>',
  taller: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5l-6 6 2.4 2.4 6-6a4 4 0 0 0 5-5.4l-2.4 2.4-2-.4-.4-2z"/>',
  repuestos: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  gomeria: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3v5.5M12 15.5V21M3 12h5.5M15.5 12H21"/>',
  grua: '<path d="M2 17V9h11v8M13 11h4l3 3v3h-2M13 17H9"/><path d="M4 9l5-5 3 3"/><circle cx="6" cy="18" r="1.7"/><circle cx="16" cy="18" r="1.7"/>',
  lavadero: '<path d="M12 3s5.5 6.2 5.5 10.2a5.5 5.5 0 0 1-11 0C6.5 9.2 12 3 12 3z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/>',
  gestor: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 15h7M9 19h4"/>',
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
  productor: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-4.5"/>',
  anio: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  km: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/><circle cx="12" cy="17" r="1.3"/>',
  comb: '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M6.5 8h6M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  caja: '<circle cx="6" cy="5.5" r="1.6"/><circle cx="12" cy="5.5" r="1.6"/><circle cx="18" cy="5.5" r="1.6"/><circle cx="6" cy="18.5" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/><path d="M6 7v10M12 7v10M18 7v5H6"/>',
  color: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
  foto: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2z"/>',
  llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l2 2"/>',
};
const ico = (k, clase = 'ico') => `<svg class="${clase}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[k] || ICONOS['']}</svg>`;
// Sin fotos: la silueta del vehículo sola en el escenario, bajo el reflector.
const sinFoto = (tipo, extra = '') => `<div class="sinfoto ${extra}"><span class="sf-haz"></span>${ico(tipo, 'ico sf-silueta')}<span class="sf-piso"></span><span class="sf-txt">Fotos en camino</span></div>`;
const rubroNombre = (r) => (RUBROS.find((x) => x[0] === r) || [, r])[1];
const SERVICIOS = RUBROS.filter((r) => r[0] !== 'agencia');
const CON_MATRICULA = ['gestor', 'productor'];
const CON_24H = ['grua', 'gomeria', 'taller'];
const TERMINOS_COMERCIO = 'Declaro que los datos de mi comercio son reales y que atiendo yo a quien me contacte: la plataforma solo muestra mis datos. Autorizo a mostrar el logo y los datos comerciales.';
const TERMINOS_AGENCIA = 'Declaro que los vehículos que publique son de mi agencia o los vendo por cuenta de sus dueños, que los datos y fotos son reales, y que la plataforma solo los exhibe: la venta la hago yo. Autorizo a mostrar el logo y los datos comerciales de la agencia.';

let sesion = null;          // usuario logueado (o null)
let miComercio = null;      // la agencia del usuario
let soyAdmin = false;
let cacheVidriera = null;
let financista = null;      // condiciones de la Mutual (tabla financistas)

// ───────── utilidades ─────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => new Intl.NumberFormat('es-AR').format(n);
const precio = (v) => (!v.mostrar_precio || v.precio == null) ? 'Consultar precio' : (v.moneda === 'USD' ? 'US$ ' : '$ ') + num(Math.round(v.precio));
const fecha = (f) => new Date(f).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// Celulares de Argentina para WhatsApp: 549 + característica + número (sin 0 ni 15 adelante).
const wa = (tel, texto) => {
  let n = soloNumeros(tel).replace(/^0+/, '');
  if (!n.startsWith('54')) n = '549' + n;
  return 'https://wa.me/' + n + (texto ? '?text=' + encodeURIComponent(texto) : '');
};
const soloNumeros = (s) => String(s || '').replace(/\D/g, '');
const tipoNombre = (t) => (TIPOS.find((x) => x[0] === t) || [, t])[1].replace(/s$/, '').replace('Maquinaria agrícola', 'Maquinaria');
const portada = (fotos) => {
  const f = (fotos || []).slice().sort((a, b) => (b.portada - a.portada) || (a.orden - b.orden));
  return f[0]?.url || '';
};
const uso = (v) => v.tipo === 'maquinaria' ? (v.horas_uso != null ? num(v.horas_uso) + ' h de uso' : '') : (v.km != null ? num(v.km) + ' km' : '');

// ───────── financiación ─────────
const pctTxt = (x) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(x) + '\u00a0%';
const pesos = (n) => '$\u00a0' + num(Math.round(n));
async function traerFinancista() {
  if (financista) return financista;
  const { data } = await sb.from('financistas').select('*').eq('id', 'mutual-bell').eq('activo', true).maybeSingle();
  financista = data || null;
  return financista;
}
// Lo máximo que financia sobre el precio publicado (null si el vehículo no entra: sin precio, en dólares, maquinaria o muy viejo).
function montoFinanciable(v, f = financista) {
  if (!f || !v.mostrar_precio || v.moneda !== 'ARS' || !(v.precio > 0) || v.tipo === 'maquinaria') return null;
  const anio = new Date().getFullYear();
  if (!v.anio || v.anio < anioMinimo(f, anio)) return null;
  let m = Math.floor(v.precio * f.pct_financiable / 100);
  if (Number(f.monto_maximo) > 0) m = Math.min(m, Number(f.monto_maximo));
  const paso = Math.max(1, Number(f.redondeo) || 1);
  m = Math.floor(m / paso) * paso;
  return m > 0 && m >= Number(f.monto_minimo || 0) ? m : null;
}
function simular(v, monto, cuotas, f = financista) {
  const sim = simularCredito({ capital: monto, cuotas, g: f.gastos, tasa: tasaPara(v.anio, f, new Date().getFullYear()) });
  return sim && { ...sim, ...tasasDelCredito(sim) };
}
function financiaHtml(v) {
  const m = montoFinanciable(v); if (!m) return '';
  const s = simular(v, m, financista.plazo_max); if (!s) return '';
  return `<div class="financia"><span class="fin-quien">Financia Mutual Bell</span>
    <span class="fin-cuota">Hasta ${pesos(m)} en <b>${s.cuotas} cuotas</b> de <b class="nw">${pesos(s.cuota)}</b></span>
    <span class="fin-tasas"><b>CFT ${pctTxt(s.cft)}</b> · TNA ${pctTxt(s.tna)}</span></div>`;
}

function aviso(texto, mal = false) {
  const a = document.getElementById('aviso');
  a.textContent = texto; a.className = 'aviso' + (mal ? ' mal' : ''); a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { a.hidden = true; }, 3500);
}
function errorTexto(e) {
  const m = e?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos.';
  if (/already registered/i.test(m)) return 'Ese email ya tiene cuenta: entrá con tu contraseña.';
  if (/Password should be/i.test(m)) return 'La contraseña tiene que tener al menos 6 caracteres.';
  if (/row-level security/i.test(m)) return 'No tenés permiso para hacer eso.';
  return m;
}
function logoAg(c, clase = 'logo-ag') {
  if (c?.logo_url) return `<img class="${clase}" src="${esc(c.logo_url)}" alt="${esc(c.nombre)}">`;
  const ini = (c?.nombre || '?').split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="${clase} txt">${esc(ini)}</span>`;
}

// Achica la foto antes de subirla (más rápido en el celular y menos espacio).
async function achicar(file, lado = 1600) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.82));
}
async function subir(bucket, carpeta, file) {
  const blob = await achicar(file, bucket === 'logos' ? 600 : 1600);
  const ruta = `${carpeta}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(bucket).upload(ruta, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return sb.storage.from(bucket).getPublicUrl(ruta).data.publicUrl;
}
function rutaDe(bucket, publicUrl) {
  const marca = `/object/public/${bucket}/`;
  const i = publicUrl.indexOf(marca);
  return i < 0 ? null : decodeURIComponent(publicUrl.slice(i + marca.length));
}

// ───────── sesión ─────────
async function cargarSesion() {
  const { data } = await sb.auth.getSession();
  sesion = data.session?.user || null;
  miComercio = null; soyAdmin = false;
  if (sesion) {
    const [c, a] = await Promise.all([
      sb.from('usuarios_comercio').select('rol, comercios(*)').eq('user_id', sesion.id).limit(1),
      sb.from('admins').select('user_id').eq('user_id', sesion.id),
    ]);
    miComercio = c.data?.[0]?.comercios || null;
    soyAdmin = (a.data || []).length > 0;
  }
}

function pintarNav(ruta) {
  const enlaces = [['inicio', 'Vidriera'], ['servicios', 'Servicios'], ['panel', sesion ? (miComercio?.rubro === 'agencia' ? 'Mi agencia' : 'Mi comercio') : 'Soy comercio']];
  if (soyAdmin) enlaces.push(['admin', 'Administrar']);
  $nav.innerHTML = enlaces.map(([h, t]) => `<a href="#${h}" class="${ruta === h ? 'activo' : ''}">${t}</a>`).join('')
    + (sesion ? '<a href="#salir">Salir</a>' : '');
}

// ───────── rutas ─────────
async function ruta() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'inicio';
  if (h === 'salir') { await sb.auth.signOut(); await cargarSesion(); location.hash = 'inicio'; return; }
  const [base, id] = h.split('/');
  pintarNav(base === 'auto' || base === 'salon' ? 'inicio' : base);
  window.scrollTo(0, 0);
  try {
    if (base === 'auto' && id) return await verFicha(id);
    if (base === 'panel') return await verPanel(id || '');
    if (base === 'servicios') return await verServicios(id || '');
    if (base === 'salon' && id) return await verSalon(id);
    if (base === 'admin') return await verAdmin(id || 'comercios');
    if (base === 'legal') return verLegal(id || 'terminos');
    return await verVidriera();
  } catch (e) {
    console.error(e);
    $main.innerHTML = `<p class="vacio">No se pudo abrir esta parte. ${esc(errorTexto(e))}</p>`;
  }
}

// ───────── vidriera ─────────
const filtro = { tipo: '', texto: '', ciudad: '', tope: '' };

async function traerVidriera() {
  traerFinancista();
  const { data, error } = await sb.from('vehiculos')
    .select('id,tipo,marca,modelo,version,anio,km,horas_uso,combustible,caja,precio,moneda,mostrar_precio,estado,created_at,comercios(id,nombre,ciudad,logo_url,estado),fotos(url,orden,portada)')
    .in('estado', ['disponible', 'reservado'])
    .order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  await traerFinancista();
  return (data || []).filter((v) => v.comercios?.estado === 'activo');
}

async function verVidriera() {
  if (!cacheVidriera) { $main.innerHTML = '<p class="cargando">Abriendo los salones…</p>'; cacheVidriera = await traerVidriera(); }
  const ciudades = [...new Set(cacheVidriera.map((v) => v.comercios.ciudad))].sort();
  // El telón se abre solo la primera vez que se entra; al volver de una ficha ya está abierto.
  const abrir = !verVidriera.abierto; verVidriera.abierto = true;
  $main.innerHTML = `
    <section class="escenario ${abrir ? 'abrir' : ''}">
      <div class="esc-foto"></div><div class="esc-haz"></div>
      <div class="telon izq"></div><div class="telon der"></div>
      <div class="esc-texto">
        <p class="esc-sub">Bell Ville y zona</p>
        <h1 class="bronce">Salones de venta</h1>
        <p class="esc-lema">Los vehículos de las agencias de la zona, bajo un mismo reflector.</p>
      </div>
    </section>
    <div class="palco">
      <div class="tipos" id="fTipo">${TIPOS.map(([t, n]) => `<button type="button" class="tipo ${t === filtro.tipo ? 'activo' : ''}" data-t="${t}">${ico(t || '')}<span>${n}</span></button>`).join('')}</div>
      <div class="filtros">
        <label class="buscar">${ico('lupa')}<input type="search" id="fTexto" placeholder="Marca, modelo o versión" value="${esc(filtro.texto)}" aria-label="Buscar"></label>
        <select id="fCiudad" aria-label="Ciudad"><option value="">Todas las ciudades</option>${ciudades.map((c) => `<option ${c === filtro.ciudad ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <input type="number" id="fTope" inputmode="numeric" placeholder="Precio hasta $" value="${esc(filtro.tope)}" aria-label="Precio hasta">
      </div>
    </div>
    ${salonesHtml(cacheVidriera)}
    <p class="contador" id="contador"></p>
    <div class="tarjetas" id="tarjetas"></div>`;
  const repintar = () => pintarTarjetas();
  document.getElementById('fTexto').addEventListener('input', (e) => { filtro.texto = e.target.value; repintar(); });
  document.getElementById('fCiudad').addEventListener('change', (e) => { filtro.ciudad = e.target.value; repintar(); });
  document.getElementById('fTope').addEventListener('input', (e) => { filtro.tope = e.target.value; repintar(); });
  document.getElementById('fTipo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    filtro.tipo = b.dataset.t;
    document.querySelectorAll('#fTipo .tipo').forEach((x) => x.classList.toggle('activo', x === b));
    repintar();
  });
  repintar();
}

// Las agencias que tienen algo publicado, cada una con su "puerta" al salón.
function salonesHtml(vehiculos, actual = '') {
  const ags = [...new Map(vehiculos.map((v) => [v.comercios.id, v.comercios])).values()].filter((a) => a.id !== actual).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!ags.length) return '';
  const n = (id) => vehiculos.filter((v) => v.comercios.id === id).length;
  return `<section class="salones"><h2 class="titulo-d">${actual ? 'Otros salones' : 'Los salones'}</h2>
    <div class="puertas">${ags.map((a) => `<a class="puerta" href="#salon/${a.id}">${logoAg(a, 'logo-ag grande')}<b>${esc(a.nombre)}</b><small>${esc(a.ciudad)} · ${n(a.id)} ${n(a.id) === 1 ? 'vehículo' : 'vehículos'}</small></a>`).join('')}</div></section>`;
}
const tarjetaHtml = (v) => {
  const f = portada(v.fotos);
    return `<a class="tarj" href="#auto/${v.id}">
      <div class="foto" ${f ? `data-bg="${esc(f)}"` : ''}>${f ? '' : `${sinFoto(v.tipo)}`}
        <span class="cono"></span>
        ${v.estado === 'reservado' ? '<span class="sello">Reservado</span>' : ''}</div>
      <div class="cuerpo">
        <div class="tit"><small>${esc(v.marca)}</small>${esc(v.modelo)}</div>
        <div class="ver">${esc(v.version || tipoNombre(v.tipo))}</div>
        <div class="ver">${[v.anio, uso(v)].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="entrada"><span>Precio</span><b>${esc(precio(v))}</b></div>
        ${financiaHtml(v)}
        <div class="ag">${logoAg(v.comercios)}<span><i>Presenta</i>${esc(v.comercios.nombre)} · ${esc(v.comercios.ciudad)}</span></div>
      </div></a>`;
};

function pintarTarjetas() {
  const t = filtro.texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
  const tope = Number(filtro.tope) || 0;
  const lista = cacheVidriera.filter((v) => {
    if (filtro.tipo && v.tipo !== filtro.tipo) return false;
    if (filtro.ciudad && v.comercios.ciudad !== filtro.ciudad) return false;
    if (tope && v.mostrar_precio && v.moneda === 'ARS' && v.precio > tope) return false;
    const h = `${v.marca} ${v.modelo} ${v.version || ''} ${v.anio || ''}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return t.every((p) => h.includes(p));
  });
  document.getElementById('contador').textContent = lista.length === 1 ? '1 vehículo' : `${lista.length} vehículos`;
  document.getElementById('tarjetas').innerHTML = lista.length ? lista.map(tarjetaHtml).join('') : '<p class="vacio telon-vacio">El escenario está vacío con estos filtros. Probá con otros.</p>';
}

// ───────── salón de una agencia ─────────
// El escenario con el logo de la agencia en un atril bajo el reflector, y sus vehículos detrás.
function atrilHtml(c) {
  const contenido = c.logo_url ? `<img src="${esc(c.logo_url)}" alt="${esc(c.nombre)}">` : `<span class="bronce">${esc(c.nombre)}</span>`;
  return `<div class="atril"><svg class="patas" viewBox="0 0 200 200" aria-hidden="true"><defs>
      <linearGradient id="nogal" x1="0" x2="1"><stop offset="0" stop-color="#2a1a0e"/><stop offset=".5" stop-color="#5b3a1f"/><stop offset="1" stop-color="#22150b"/></linearGradient>
      <linearGradient id="laton" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#F7DFA6"/><stop offset="1" stop-color="#8a5f2a"/></linearGradient></defs>
      <path d="M100 0L100 186" stroke="#1a1009" stroke-width="7"/>
      <path d="M96 0L26 196M104 0L174 196" stroke="url(#nogal)" stroke-width="9" stroke-linecap="round"/>
      <path d="M58 104h84" stroke="url(#laton)" stroke-width="4"/>
      <circle cx="26" cy="195" r="4" fill="url(#laton)"/><circle cx="174" cy="195" r="4" fill="url(#laton)"/></svg>
    <div class="tabla ${c.logo_url ? '' : 'sin-logo'}">${contenido}</div><div class="repisa"></div></div>`;
}

async function verSalon(id) {
  if (!cacheVidriera) { $main.innerHTML = '<p class="cargando">Abriendo el salón…</p>'; cacheVidriera = await traerVidriera(); }
  const suyos = cacheVidriera.filter((v) => v.comercios.id === id);
  const { data: c, error } = await sb.from('comercios').select('id,nombre,ciudad,direccion,whatsapp,horario,logo_url,verificado,estado,rubro').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!c || c.estado !== 'activo' || c.rubro !== 'agencia') { $main.innerHTML = '<p class="vacio">Este salón no está abierto. <a href="#inicio">Ver todos los salones</a></p>'; return; }
  $main.innerHTML = `
    <a class="volver" href="#inicio">← Todos los salones</a>
    <section class="escenario salon abrir">
      <div class="esc-foto"></div><div class="esc-haz"></div>
      <div class="telon izq"></div><div class="telon der"></div>
      ${atrilHtml(c)}
    </section>
    <div class="palco cartel">
      <p class="esc-sub">El salón de</p>
      <h1 class="bronce">${esc(c.nombre)}</h1>
      <p class="nota">${esc([c.direccion, c.ciudad].filter(Boolean).join(', '))}${c.horario ? ` · ${esc(c.horario)}` : ''} ${c.verificado ? '<span class="etq verif">Verificada</span>' : ''}</p>
      <div class="fila-btn centro-f mt8"><a class="btn wa chico" href="${esc(wa(c.whatsapp, `Hola ${c.nombre}, vi su salón en Salones de venta y quería consultar.`))}" target="_blank" rel="noopener">Escribir por WhatsApp</a></div>
    </div>
    <p class="contador">${suyos.length === 1 ? '1 vehículo en este salón' : `${suyos.length} vehículos en este salón`}</p>
    <div class="tarjetas">${suyos.length ? suyos.map(tarjetaHtml).join('') : '<p class="vacio">Este salón todavía no tiene vehículos a la vista.</p>'}</div>
    ${salonesHtml(cacheVidriera, id)}`;
}

// ───────── guía de servicios ─────────
async function verServicios(rubro) {
  if (rubro && !SERVICIOS.some((r) => r[0] === rubro)) rubro = '';
  $main.innerHTML = '<p class="cargando">Abriendo la guía…</p>';
  const { data, error } = await sb.from('comercios')
    .select('id,rubro,nombre,logo_url,ciudad,direccion,whatsapp,horario,zona,matricula,verificado,descripcion,atiende_24h')
    .eq('estado', 'activo').neq('rubro', 'agencia').order('verificado', { ascending: false }).order('nombre');
  if (error) throw error;
  const cuenta = (r) => data.filter((c) => c.rubro === r).length;
  const lista = rubro ? data.filter((c) => c.rubro === rubro) : data;
  $main.innerHTML = `
    <section class="escenario barrio">
      <div class="esc-texto">
        <p class="esc-sub">El barrio del automotor</p>
        <h1 class="bronce">Servicios</h1>
        <p class="esc-lema">Talleres, repuestos, gomerías, auxilio, lavaderos, gestorías y seguros de la zona.</p>
      </div>
    </section>
    <nav class="medallas" aria-label="Rubros">
      <a class="medalla ${rubro ? '' : 'activo'}" href="#servicios">${ico('')}<span>Todos</span><small>${data.length}</small></a>
      ${SERVICIOS.map(([r, , plural]) => `<a class="medalla ${r === rubro ? 'activo' : ''} ${r === 'grua' ? 'roja' : ''}" href="#servicios/${r}">${ico(r)}<span>${plural}</span><small>${cuenta(r)}</small></a>`).join('')}
    </nav>
    <div class="servicios">${lista.length ? lista.map((c) => `
      <article class="serv ${c.rubro === 'grua' ? 'roja' : ''}"><span class="serv-sello">${ico(c.rubro)}</span>
        <div class="serv-cab">${logoAg(c)}<div><b>${esc(c.nombre)}</b>
          <div class="serv-rubro">${ico(c.rubro)}${esc(rubroNombre(c.rubro))}</div></div>
          ${c.verificado ? '<span class="etq verif">Verificado</span>' : ''}</div>
        ${c.atiende_24h ? '<div class="h24">Atiende las 24 h</div>' : ''}
        ${c.descripcion ? `<p class="m0 pre">${esc(c.descripcion)}</p>` : ''}
        <div class="nota mt6">${esc([c.direccion, c.ciudad].filter(Boolean).join(', '))}${c.zona ? ` · Cubre: ${esc(c.zona)}` : ''}</div>
        ${c.horario ? `<div class="nota">${esc(c.horario)}</div>` : ''}
        ${c.matricula ? `<div class="nota">Matrícula: ${esc(c.matricula)}</div>` : ''}
        <div class="fila-btn mt8"><a class="btn wa chico" href="${esc(wa(c.whatsapp, `Hola ${c.nombre}, te encontré en Salones de venta y quería consultarte.`))}" target="_blank" rel="noopener">${ico('wa')}Escribir por WhatsApp</a></div>
      </article>`).join('') : `<p class="vacio">Todavía no hay ${rubro ? esc(SERVICIOS.find((r) => r[0] === rubro)[2].toLowerCase()) : 'comercios'} en la guía. ¿Tenés uno? <a href="#panel">Sumalo a la guía</a>.</p>`}</div>`;
}

// ───────── ficha ─────────
async function verFicha(id) {
  $main.innerHTML = '<p class="cargando">Abriendo…</p>';
  const { data: v, error } = await sb.from('vehiculos')
    .select('*,comercios(id,nombre,ciudad,direccion,whatsapp,horario,logo_url,verificado,estado),fotos(url,orden,portada)')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!v || !['disponible', 'reservado'].includes(v.estado) || v.comercios?.estado !== 'activo') {
    $main.innerHTML = '<p class="vacio">Este vehículo ya no está publicado. <a href="#inicio">Ver la vidriera</a></p>'; return;
  }
  const fotos = (v.fotos || []).slice().sort((a, b) => (b.portada - a.portada) || (a.orden - b.orden));
  const c = v.comercios;
  const nombre = `${v.marca} ${v.modelo}`;
  const datos = [
    ['Tipo', tipoNombre(v.tipo), v.tipo], ['Año', v.anio, 'anio'], [v.tipo === 'maquinaria' ? 'Horas de uso' : 'Kilómetros', v.tipo === 'maquinaria' ? (v.horas_uso != null ? num(v.horas_uso) : '') : (v.km != null ? num(v.km) : ''), 'km'],
    ['Combustible', v.combustible, 'comb'], ['Caja', v.caja, 'caja'], ['Color', v.color, 'color'],
  ].filter((d) => d[1] !== null && d[1] !== undefined && d[1] !== '');
  $main.innerHTML = `
    <a class="volver" href="#inicio">← Volver a los salones</a>
    <div class="ficha">
      <div>
        <div class="marco"><div class="escena-gal"><div class="galeria" id="gal">${fotos.length ? fotos.map((f, i) => `<img src="${esc(f.url)}" alt="${esc(nombre)} foto ${i + 1}" ${i ? 'loading="lazy"' : ''}>`).join('') : sinFoto(v.tipo, 'sinfoto-g')}</div>
          ${fotos.length > 1 ? `<button class="flecha izq" id="gAnt" type="button" aria-label="Foto anterior">‹</button><button class="flecha der" id="gSig" type="button" aria-label="Foto siguiente">›</button><span class="gal-num" id="gNum">1 / ${fotos.length}</span>` : ''}</div>
          ${fotos.length > 1 ? `<div class="miniaturas" id="gMini">${fotos.map((f, i) => `<button type="button" class="mini-f ${i ? '' : 'activo'}" data-g="${i}" data-bg="${esc(f.url)}" aria-label="Ver foto ${i + 1}"></button>`).join('')}</div>` : ''}</div>
        <section class="programa-mano"><h3 class="pm-tit"><span>Programa</span></h3>
          <dl class="programa">${datos.map(([k, val, ic]) => `<div>${ico(ic)}<dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl></section>
        ${v.comentario ? `<blockquote class="nota-agencia"><h3 class="titulo-d">Palabras de la agencia</h3><p class="m0 pre">${esc(v.comentario)}</p></blockquote>` : ''}
      </div>
      <div>
        <div class="caja">
          ${v.estado === 'reservado' ? '<span class="sello fijo">Reservado</span>' : ''}
          <p class="esc-sub">${esc(v.marca)}</p>
          <h1 class="titulo-ficha">${esc(v.modelo)}</h1>
          <div class="nota">${esc(v.version || '')}</div>
          <div class="entrada grande"><span>Precio</span><b>${esc(precio(v))}</b></div>
          <div class="agencia"><small class="presenta">Presenta</small>${logoAg(c)}<div><b>${esc(c.nombre)}</b> ${c.verificado ? '<span class="etq verif">Verificada</span>' : ''}<div class="nota">${esc([c.direccion, c.ciudad].filter(Boolean).join(', '))}</div>${c.horario ? `<div class="nota">${esc(c.horario)}</div>` : ''}<a class="nota" href="#salon/${c.id}">Ver todo su salón →</a></div></div>
          <div id="simulador"></div>
          <form id="fConsulta" class="talon" novalidate>
            <div class="talon-cab"><span>Admisión</span><h3>Me interesa</h3><small>La agencia te escribe por WhatsApp</small></div>
            <div class="campo"><label for="cNombre">Nombre y apellido</label><input type="text" id="cNombre" autocomplete="name" required maxlength="80"></div>
            <div class="grilla2">
              <div class="campo"><label for="cWa">WhatsApp</label><input type="tel" id="cWa" autocomplete="tel" inputmode="tel" placeholder="3534 123456" required></div>
              <div class="campo"><label for="cDni">DNI (opcional)</label><input type="text" id="cDni" inputmode="numeric" maxlength="10"></div>
            </div>
            <div class="campo"><label for="cMsg">Mensaje (opcional)</label><textarea id="cMsg" maxlength="500" placeholder="¿Toman usado? ¿Cuándo lo puedo ver?"></textarea></div>
            <label class="check"><input type="checkbox" id="cFin"> Quiero que me contacten por financiación de la Mutual Bell</label>
            <label class="check"><input type="checkbox" id="cOk"> <span>Acepto que mis datos se envíen para responder esta consulta.</span></label>
            <details class="letra-chica"><summary>Leer lo que acepto</summary><p id="cOkTexto">${esc(TEXTO_CONSENT + TEXTO_POLITICA())}</p>
              <p>Ver <a href="#legal/privacidad" target="_blank" rel="noopener">política de privacidad</a> y <a href="#legal/terminos" target="_blank" rel="noopener">términos</a>.</p></details>
            <p class="error" id="cErr" hidden></p>
            <button class="btn oro ancho" type="submit">Enviar consulta a la agencia</button>
          </form>
          <p class="nota mt12">También podés escribirle directo: <a href="${esc(wa(c.whatsapp, `Hola, vi el ${nombre} ${v.anio || ''} en Salones de venta y quiero más información.`))}" target="_blank" rel="noopener">WhatsApp de la agencia</a> (${esc(c.whatsapp)}).</p>
        </div>
      </div>
    </div>`;

  const gal = document.getElementById('gal');
  if (fotos.length > 1) {
    const ir = (d) => gal.scrollTo({ left: gal.clientWidth * (Math.round(gal.scrollLeft / gal.clientWidth) + d), behavior: 'smooth' });
    document.getElementById('gAnt').onclick = () => ir(-1);
    document.getElementById('gSig').onclick = () => ir(1);
    const minis = [...document.querySelectorAll('#gMini .mini-f')];
    minis.forEach((m) => m.addEventListener('click', () => gal.scrollTo({ left: gal.clientWidth * +m.dataset.g, behavior: 'smooth' })));
    gal.addEventListener('scroll', () => {
      const i = Math.round(gal.scrollLeft / gal.clientWidth);
      document.getElementById('gNum').textContent = `${i + 1} / ${fotos.length}`;
      minis.forEach((m, j) => m.classList.toggle('activo', j === i));
    }, { passive: true });
    gal.tabIndex = 0;
    gal.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') ir(-1); if (e.key === 'ArrowRight') ir(1); });
  }
  await traerFinancista();
  pintarSimulador(v);
  const fin = document.getElementById('cFin');
  const textoConsent = () => TEXTO_CONSENT + (fin.checked ? TEXTO_CONSENT_FIN : '') + TEXTO_POLITICA();
  fin.addEventListener('change', () => { document.getElementById('cOkTexto').textContent = textoConsent(); });

  document.getElementById('fConsulta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('cErr'); err.hidden = true;
    const nombreC = document.getElementById('cNombre').value.trim();
    const tel = soloNumeros(document.getElementById('cWa').value);
    const dni = soloNumeros(document.getElementById('cDni').value);
    const falta = !nombreC ? 'Escribí tu nombre.' : (tel.length < 8 ? 'Revisá el número de WhatsApp.' : (dni && !/^\d{7,8}$/.test(dni) ? 'Revisá el DNI.' : (!document.getElementById('cOk').checked ? 'Para enviar la consulta tenés que aceptar que la agencia te contacte.' : '')));
    if (falta) { err.textContent = falta; err.hidden = false; return; }
    const btn = e.submitter || e.target.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Enviando…';
    const { error: er } = await sb.rpc('enviar_consulta', {
      p_vehiculo: v.id, p_nombre: nombreC, p_whatsapp: tel, p_dni: dni || null,
      p_mensaje: document.getElementById('cMsg').value, p_financiacion: fin.checked, p_consentimiento: textoConsent(),
    });
    if (er) { err.textContent = errorTexto(er); err.hidden = false; btn.disabled = false; btn.textContent = 'Enviar consulta a la agencia'; return; }
    e.target.outerHTML = `<div class="ok-caja"><b>¡Listo! La consulta le llegó a ${esc(c.nombre)}.</b><br>Te van a escribir al WhatsApp que dejaste${fin.checked ? '. La Mutual Bell también te contacta por la financiación' : ''}.</div>`;
  });
}

// El simulador de la ficha: plazo y monto, con cuota, total, TNA, TEA y CFT y la leyenda legal.
function pintarSimulador(v) {
  const caja = document.getElementById('simulador'); if (!caja) return;
  const max = montoFinanciable(v);
  if (!max) {
    caja.innerHTML = `<div class="financ"><span class="fin-quien">Financia Mutual Bell</span><p class="m0">¿Necesitás financiación? Marcalo en la consulta y la Asociación Mutual Bell te contacta por un crédito prendario (para asociados, sujeto a aprobación).</p></div>`;
    return;
  }
  const f = financista, paso = Math.max(1, Number(f.redondeo) || 1);
  const plazos = [...new Set([6, 12, 18, 24, 36, 48, f.plazo_max].filter((n) => n <= f.plazo_max))].sort((a, b) => a - b);
  let plazo = f.plazo_max, monto = max;
  const pintar = () => {
    const s = simular(v, monto, plazo);
    caja.innerHTML = `<div class="financ simu">
      <span class="fin-quien">Financia Mutual Bell · simulá tu cuota</span>
      <label for="sMonto">Monto a financiar (hasta ${pesos(max)})</label>
      <input type="range" id="sMonto" min="${paso}" max="${max}" step="${paso}" value="${monto}">
      <div class="s-monto">${pesos(monto)}</div>
      <div class="plazos" role="group" aria-label="Cantidad de cuotas">${plazos.map((n) => `<button type="button" class="plazo ${n === plazo ? 'activo' : ''}" data-n="${n}">${n}</button>`).join('')}<span>cuotas</span></div>
      ${s ? `<div class="s-res"><div><small>Cuota</small><b>${pesos(s.cuota)}</b></div><div class="cft"><small>CFT</small><b>${pctTxt(s.cft)}</b></div></div>
      <p class="s-det">${s.cuotas} cuotas mensuales · Total ${pesos(s.totalCredito)} · TNA ${pctTxt(s.tna)} · TEA ${pctTxt(s.tea)} · Gastos de otorgamiento ${pesos(s.gastos)}</p>` : ''}
      <p class="s-ley">${esc(f.leyenda)} CFT expresado en tasa efectiva anual, sin IVA.</p>
    </div>`;
    caja.querySelector('#sMonto').addEventListener('input', (e) => { monto = Number(e.target.value); const r = simular(v, monto, plazo); caja.querySelector('.s-monto').textContent = pesos(monto); if (r) { caja.querySelector('.s-res').innerHTML = `<div><small>Cuota</small><b>${pesos(r.cuota)}</b></div><div class="cft"><small>CFT</small><b>${pctTxt(r.cft)}</b></div>`; caja.querySelector('.s-det').textContent = `${r.cuotas} cuotas mensuales · Total ${pesos(r.totalCredito)} · TNA ${pctTxt(r.tna)} · TEA ${pctTxt(r.tea)} · Gastos de otorgamiento ${pesos(r.gastos)}`; } });
    caja.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => { plazo = Number(b.dataset.n); pintar(); }));
  };
  pintar();
}

// ───────── panel de la agencia ─────────
async function verPanel(pestana) {
  if (!sesion) return pintarIngreso();
  if (!miComercio) return pintarAltaAgencia();
  const c = miComercio;
  if (!(await legalesAlDia(c.id))) return pintarReaceptar(c);
  const esAgencia = c.rubro === 'agencia';
  if (!pestana || (!esAgencia && pestana !== 'datos')) pestana = esAgencia ? 'vehiculos' : 'datos';
  const tabs = esAgencia ? [['vehiculos', 'Mis vehículos'], ['consultas', 'Consultas'], ['datos', 'Mis datos']] : [['datos', 'Mis datos']];
  $main.innerHTML = `
    <header class="camarin"><div class="camarin-espejo">${logoAg(c, 'logo-ag camarin-logo')}</div>
      <div class="camarin-txt"><p class="esc-sub">Camarín de</p><h1 class="bronce">${esc(c.nombre)}</h1>
      <div class="nota">${esc(rubroNombre(c.rubro))} · ${esc(c.ciudad)} · <span class="etq ${c.estado}">${esc(c.estado)}</span></div></div></header>
    ${c.estado === 'pendiente' ? (esAgencia ? '<div class="estado-ag pendiente">Tu agencia está en revisión. Ya podés cargar tus vehículos: se van a ver en la vidriera apenas la habilitemos.</div>' : '<div class="estado-ag pendiente">Tu comercio está en revisión: aparece en la guía de servicios apenas lo habilitemos.</div>') : ''}
    ${c.estado === 'pausado' ? (esAgencia ? '<div class="estado-ag pausado">Tu agencia está pausada: tus vehículos no se ven en la vidriera.</div>' : '<div class="estado-ag pausado">Tu comercio está pausado: no aparece en la guía.</div>') : ''}
    <nav class="pestanas entradas">${tabs.map(([t, n]) => `<a class="pase ${t === pestana || (pestana.startsWith('editar') && t === 'vehiculos') ? 'activo' : ''}" href="#panel/${t}">${ico({ vehiculos: 'auto', consultas: 'wa', datos: 'llave' }[t])}<span>${n}</span></a>`).join('')}</nav>
    <div id="panelCuerpo"><p class="cargando">Cargando…</p></div>`;
  const cuerpo = document.getElementById('panelCuerpo');
  if (pestana === 'consultas') return pintarConsultas(cuerpo);
  if (pestana === 'datos') return pintarDatosAgencia(cuerpo);
  if (pestana === 'nuevo') return pintarEditorVehiculo(cuerpo, null);
  if (pestana.startsWith('editar:')) return pintarEditorVehiculo(cuerpo, pestana.slice(7));
  return pintarMisVehiculos(cuerpo);
}

// ───────── términos y privacidad ─────────
const DOCS_LEGALES = ['terminos', 'privacidad', 'uso_de_logo'];
async function aceptarLegales(comercioId) {
  const { error } = await sb.from('aceptaciones').insert(DOCS_LEGALES.map((documento) => ({ comercio_id: comercioId, documento, version: VERSION_LEGAL })));
  if (error) throw error;
}
async function legalesAlDia(comercioId) {
  const { data, error } = await sb.from('aceptaciones').select('documento').eq('comercio_id', comercioId).eq('version', VERSION_LEGAL);
  if (error) return true;   // si no se puede leer, no se traba el panel
  const hechos = new Set((data || []).map((a) => a.documento));
  return DOCS_LEGALES.every((d) => hechos.has(d));
}
function pintarReaceptar(c) {
  $main.innerHTML = `
    <div class="caja ancho560">
      <h1>Actualizamos los términos</h1>
      <p>Para seguir usando el panel de ${esc(c.nombre)}, leé y aceptá los <a href="#legal/terminos" target="_blank" rel="noopener">términos y condiciones</a> y la <a href="#legal/privacidad" target="_blank" rel="noopener">política de privacidad</a> (versión ${esc(VERSION_LEGAL)}).</p>
      <label class="check"><input type="checkbox" id="rOk"> <span>Leí y acepto los términos y condiciones y la política de privacidad. Autorizo a mostrar el logo y los datos comerciales.</span></label>
      <p class="error" id="rErr" hidden></p>
      <button class="btn azul ancho" id="rBtn" type="button">Aceptar y seguir</button>
    </div>`;
  document.getElementById('rBtn').addEventListener('click', async () => {
    const err = document.getElementById('rErr'); err.hidden = true;
    if (!document.getElementById('rOk').checked) { err.textContent = 'Tenés que tildar la casilla.'; err.hidden = false; return; }
    try { await aceptarLegales(c.id); ruta(); } catch (e) { err.textContent = errorTexto(e); err.hidden = false; }
  });
}
function verLegal(cual) {
  $main.innerHTML = `<article class="legal caja ancho760">${cual === 'privacidad' ? privacidadHtml() : terminosHtml()}
    <p class="legal-otro"><a href="#legal/${cual === 'privacidad' ? 'terminos' : 'privacidad'}">${cual === 'privacidad' ? 'Ver términos y condiciones' : 'Ver política de privacidad'}</a> · <a href="#inicio">Volver a los salones</a></p></article>`;
}

function pintarIngreso() {
  let modo = 'entrar';
  const pintar = () => {
    $main.innerHTML = `
      <div class="boleteria ancho420">
        <div class="marquesina"><span class="esc-sub">Entrada de artistas</span><h1 class="bronce">${modo === 'entrar' ? 'Boletería' : 'Nueva función'}</h1></div>
        <div class="ventanilla">
        <h2 class="vent-tit">${modo === 'entrar' ? 'Entrar a mi comercio' : 'Crear la cuenta de mi comercio'}</h2>
        <p class="nota centro">${modo === 'entrar' ? 'Agencias, talleres, repuestos, gomerías, auxilio, lavaderos, gestorías y seguros.' : 'Creá tu usuario; después cargás los datos de tu comercio.'}</p>
        <form id="fIngreso" novalidate>
          <div class="campo"><label for="iEmail">Email</label><input type="email" id="iEmail" autocomplete="email" required></div>
          <div class="campo"><label for="iClave">Contraseña</label><input type="password" id="iClave" autocomplete="${modo === 'entrar' ? 'current-password' : 'new-password'}" minlength="6" required></div>
          <p class="error" id="iErr" hidden></p>
          <button class="btn azul ancho" type="submit">${modo === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
        </form>
        <p class="nota centro mt12"><a href="#" id="iCambio">${modo === 'entrar' ? '¿Primera vez? Crear la cuenta de mi comercio' : 'Ya tengo cuenta: entrar'}</a></p>
        </div>
      </div>`;
    document.getElementById('iCambio').onclick = (e) => { e.preventDefault(); modo = modo === 'entrar' ? 'crear' : 'entrar'; pintar(); };
    document.getElementById('fIngreso').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('iEmail').value.trim(), clave = document.getElementById('iClave').value;
      const err = document.getElementById('iErr'); err.hidden = true;
      if (!email || clave.length < 6) { err.textContent = 'Completá el email y una contraseña de al menos 6 caracteres.'; err.hidden = false; return; }
      const btn = e.target.querySelector('button'); btn.disabled = true;
      let r = modo === 'crear' ? await sb.auth.signUp({ email, password: clave }) : await sb.auth.signInWithPassword({ email, password: clave });
      if (!r.error && modo === 'crear' && !r.data.session) r = await sb.auth.signInWithPassword({ email, password: clave });
      if (r.error) { err.textContent = errorTexto(r.error); err.hidden = false; btn.disabled = false; return; }
      await cargarSesion(); ruta();
    });
  };
  pintar();
}

function camposAgencia(c = {}, rubro = c.rubro || 'agencia') {
  const ag = rubro === 'agencia';
  return `
    <div class="campo"><label for="aNombre">Nombre ${ag ? 'de la agencia' : 'del comercio'}</label><input type="text" id="aNombre" value="${esc(c.nombre)}" maxlength="80" required></div>
    <div class="grilla2">
      <div class="campo"><label for="aCiudad">Ciudad</label><input type="text" id="aCiudad" value="${esc(c.ciudad || 'Bell Ville')}" required></div>
      <div class="campo"><label for="aWa">WhatsApp ${ag ? 'de ventas' : 'para clientes'}</label><input type="tel" id="aWa" value="${esc(c.whatsapp)}" inputmode="tel" required></div>
    </div>
    <div class="campo"><label for="aDir">Dirección</label><input type="text" id="aDir" value="${esc(c.direccion)}"></div>
    <div class="campo"><label for="aHor">Horario</label><input type="text" id="aHor" value="${esc(c.horario)}" placeholder="Lun a vie 8 a 12 y 16 a 20 · Sáb 9 a 13"></div>
    ${ag ? '' : `<div class="campo"><label for="aDesc">Qué servicios ofrecés</label><textarea id="aDesc" maxlength="600" placeholder="Ej.: mecánica general, frenos, tren delantero, service de motos">${esc(c.descripcion)}</textarea></div>
    <div class="campo"><label for="aZona">Zona que cubrís (opcional)</label><input type="text" id="aZona" value="${esc(c.zona)}" placeholder="Bell Ville y 50 km"></div>`}
    ${CON_MATRICULA.includes(rubro) ? `<div class="campo"><label for="aMat">Matrícula</label><input type="text" id="aMat" value="${esc(c.matricula)}"></div>` : ''}
    ${CON_24H.includes(rubro) ? `<label class="check"><input type="checkbox" id="a24" ${c.atiende_24h ? 'checked' : ''}> Atiendo urgencias las 24 h</label>` : ''}
    <div class="campo"><span class="rotulo">Logo</span>
      <label class="subir-logo" for="aLogo"><span class="logo-prev" id="aLogoPrev" ${c.logo_url ? `data-bg="${esc(c.logo_url)}"` : ''}>${c.logo_url ? '' : ico('foto')}</span>
        <span><b id="aLogoTxt">${c.logo_url ? 'Cambiar el logo' : 'Elegir el logo'}</b><small>Una imagen JPG o PNG, mejor si es cuadrada.</small></span></label>
      <input class="oculto-arch" type="file" id="aLogo" accept="image/*"></div>`;
}
// Muestra el logo elegido en el retrato antes de guardarlo.
function prepararLogo() {
  const inp = document.getElementById('aLogo'); if (!inp) return;
  inp.addEventListener('change', () => {
    const f = inp.files[0]; if (!f) return;
    const prev = document.getElementById('aLogoPrev');
    prev.innerHTML = ''; prev.style.backgroundImage = `url("${URL.createObjectURL(f)}")`;
    document.getElementById('aLogoTxt').textContent = f.name;
  });
}
function leerAgencia() {
  const val = (id) => document.getElementById(id);
  const d = {
    nombre: document.getElementById('aNombre').value.trim(), ciudad: document.getElementById('aCiudad').value.trim(),
    whatsapp: soloNumeros(document.getElementById('aWa').value), direccion: document.getElementById('aDir').value.trim() || null,
    horario: document.getElementById('aHor').value.trim() || null,
  };
  if (val('aDesc')) d.descripcion = val('aDesc').value.trim() || null;
  if (val('aZona')) d.zona = val('aZona').value.trim() || null;
  if (val('aMat')) d.matricula = val('aMat').value.trim() || null;
  if (val('a24')) d.atiende_24h = val('a24').checked;
  return d;
}

function pintarAltaAgencia(rubro = '') {
  if (!rubro) {
    $main.innerHTML = `
      <div class="caja ancho560">
        <h1>¿Qué tipo de comercio tenés?</h1>
        <p class="nota">Las agencias publican sus vehículos en la vidriera; los demás aparecen en la guía de servicios.</p>
        <div class="rubros">${RUBROS.map(([r, n]) => `<button class="medalla" type="button" data-rubro="${r}">${ico(r)}<span>${esc(n)}</span></button>`).join('')}</div>
      </div>`;
    $main.querySelectorAll('[data-rubro]').forEach((b) => b.addEventListener('click', () => pintarAltaAgencia(b.dataset.rubro)));
    return;
  }
  const ag = rubro === 'agencia';
  $main.innerHTML = `
    <div class="caja ancho560">
      <a href="#panel" class="volver" id="aOtro">← Elegir otro tipo</a>
      <h1>Datos de tu ${ag ? 'agencia' : 'comercio'}</h1>
      <p class="nota">${esc(rubroNombre(rubro))}. Es lo que va a ver la gente en ${ag ? 'la vidriera' : 'la guía de servicios'}.</p>
      <form id="fAlta" novalidate>
        ${camposAgencia({}, rubro)}
        <label class="check"><input type="checkbox" id="aTerm"> <span>${esc(ag ? TERMINOS_AGENCIA : TERMINOS_COMERCIO)} Acepto los <a href="#legal/terminos" target="_blank" rel="noopener">términos y condiciones</a> y la <a href="#legal/privacidad" target="_blank" rel="noopener">política de privacidad</a>.</span></label>
        <p class="error" id="aErr" hidden></p>
        <button class="btn azul ancho" type="submit">Dar de alta ${ag ? 'la agencia' : 'el comercio'}</button>
      </form>
    </div>`;
  document.getElementById('aOtro').onclick = (e) => { e.preventDefault(); pintarAltaAgencia(); };
  prepararLogo();
  document.getElementById('fAlta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = leerAgencia(), err = document.getElementById('aErr'); err.hidden = true;
    const falta = !d.nombre ? 'Falta el nombre.' : !d.ciudad ? 'Falta la ciudad.' : d.whatsapp.length < 8 ? 'Revisá el WhatsApp.' : !document.getElementById('aTerm').checked ? 'Tenés que aceptar las condiciones.' : '';
    if (falta) { err.textContent = falta; err.hidden = false; return; }
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      const { data: c, error } = await sb.from('comercios').insert({ ...d, rubro }).select().single();
      if (error) throw error;
      await aceptarLegales(c.id);
      const archivo = document.getElementById('aLogo').files[0];
      if (archivo) {
        const logo = await subir('logos', c.id, archivo);
        await sb.from('comercios').update({ logo_url: logo }).eq('id', c.id);
      }
      await cargarSesion();
      if (ag) { location.hash = 'panel/nuevo'; aviso('Agencia creada. Ya podés cargar tu primer vehículo.'); }
      else { location.hash = 'panel/datos'; ruta(); aviso('Comercio creado. Aparece en la guía apenas lo habilitemos.'); }
    } catch (er) { err.textContent = errorTexto(er); err.hidden = false; btn.disabled = false; btn.textContent = ag ? 'Dar de alta la agencia' : 'Dar de alta el comercio'; }
  });
}

async function pintarDatosAgencia(cuerpo) {
  cuerpo.innerHTML = `<form id="fDatos" class="caja ancho560i" novalidate>${camposAgencia(miComercio)}<p class="error" id="aErr" hidden></p><button class="btn azul" type="submit">Guardar cambios</button></form>`;
  prepararLogo();
  document.getElementById('fDatos').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = leerAgencia(), err = document.getElementById('aErr'); err.hidden = true;
    if (!d.nombre || !d.ciudad || d.whatsapp.length < 8) { err.textContent = 'Completá nombre, ciudad y WhatsApp.'; err.hidden = false; return; }
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try {
      const archivo = document.getElementById('aLogo').files[0];
      if (archivo) {
        const viejo = miComercio.logo_url && rutaDe('logos', miComercio.logo_url);
        d.logo_url = await subir('logos', miComercio.id, archivo);
        if (viejo) await sb.storage.from('logos').remove([viejo]);
      }
      const { error } = await sb.from('comercios').update(d).eq('id', miComercio.id);
      if (error) throw error;
      await cargarSesion(); cacheVidriera = null; aviso('Datos guardados.'); ruta();
    } catch (er) { err.textContent = errorTexto(er); err.hidden = false; btn.disabled = false; }
  });
}

async function pintarMisVehiculos(cuerpo) {
  const { data, error } = await sb.from('vehiculos').select('id,tipo,marca,modelo,version,anio,km,horas_uso,precio,moneda,mostrar_precio,estado,fotos(url,orden,portada)')
    .eq('comercio_id', miComercio.id).order('created_at', { ascending: false });
  if (error) throw error;
  cuerpo.innerHTML = `
    <div class="barra"><span class="nota">${data.length} publicados</span><a class="btn oro" href="#panel/nuevo">+ Publicar vehículo</a></div>
    <div class="caja">${data.length ? data.map((v) => {
      const f = portada(v.fotos);
      return `<div class="fila" data-id="${v.id}">
        <div class="mini" ${f ? `data-bg="${esc(f)}"` : ''}></div>
        <div class="info"><b>${esc(v.marca)} ${esc(v.modelo)}</b> <span class="nota">${esc(v.anio || '')}</span><div class="nota">${esc(v.version || '')}</div><div>${esc(precio(v))} · <span class="nota">${(v.fotos || []).length} fotos</span></div></div>
        <div class="acciones">
          <select data-estado aria-label="Estado">${ESTADOS_VEH.map((s) => `<option value="${s}" ${s === v.estado ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
          <a class="btn claro chico" href="#panel/editar:${v.id}">Editar</a>
          <button class="btn peligro chico" data-borrar type="button">Borrar</button>
        </div></div>`;
    }).join('') : '<p class="vacio">Todavía no publicaste vehículos.</p>'}</div>`;
  cuerpo.querySelectorAll('[data-estado]').forEach((s) => s.addEventListener('change', async () => {
    const id = s.closest('.fila').dataset.id;
    const { error: er } = await sb.from('vehiculos').update({ estado: s.value }).eq('id', id);
    if (er) aviso(errorTexto(er), true); else { cacheVidriera = null; aviso('Estado actualizado.'); }
  }));
  cuerpo.querySelectorAll('[data-borrar]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = '¿Seguro? Tocá de nuevo'; setTimeout(() => { b.dataset.seguro = ''; b.textContent = 'Borrar'; }, 4000); return; }
      const id = b.closest('.fila').dataset.id;
      const v = data.find((x) => x.id === id);
      const rutas = (v.fotos || []).map((f) => rutaDe('fotos', f.url)).filter(Boolean);
      const { error: er } = await sb.from('vehiculos').delete().eq('id', id);
      if (er) return aviso(errorTexto(er), true);
      if (rutas.length) await sb.storage.from('fotos').remove(rutas);
      cacheVidriera = null; aviso('Vehículo borrado.'); pintarMisVehiculos(cuerpo);
    });
  });
}

async function pintarEditorVehiculo(cuerpo, id) {
  let v = { tipo: 'auto', moneda: 'ARS', mostrar_precio: true, estado: 'disponible', fotos: [] };
  if (id) {
    const { data, error } = await sb.from('vehiculos').select('*,fotos(id,url,orden,portada)').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) { cuerpo.innerHTML = '<p class="vacio">No se encontró el vehículo.</p>'; return; }
    v = data;
  }
  let fotos = (v.fotos || []).slice().sort((a, b) => (b.portada - a.portada) || (a.orden - b.orden)).map((f) => ({ ...f, viejo: true }));
  const quitadas = [];
  const opciones = (lista, actual) => ['', ...lista].map((o) => `<option value="${esc(o)}" ${o === (actual || '') ? 'selected' : ''}>${o || '—'}</option>`).join('');
  cuerpo.innerHTML = `
    <form id="fVeh" class="caja ancho760" novalidate>
      <h2>${id ? 'Editar vehículo' : 'Publicar vehículo'}</h2>
      <div class="campo"><span class="rotulo">Tipo</span><div class="tipos-ed" id="vTipo">${TIPOS.slice(1).map(([t, n]) => `<button type="button" class="medalla ${t === v.tipo ? 'activo' : ''}" data-t="${t}">${ico(t)}<span>${n.replace('Maquinaria agrícola', 'Maquinaria')}</span></button>`).join('')}</div></div>
      <div class="grilla3">
        <div class="campo"><label for="vMarca">Marca</label><input type="text" id="vMarca" value="${esc(v.marca)}" required></div>
        <div class="campo"><label for="vModelo">Modelo</label><input type="text" id="vModelo" value="${esc(v.modelo)}" required></div>
        <div class="campo"><label for="vAnio">Año</label><input type="number" id="vAnio" value="${esc(v.anio)}" inputmode="numeric" min="1950" max="2100"></div>
      </div>
      <div class="campo"><label for="vVersion">Versión</label><input type="text" id="vVersion" value="${esc(v.version)}" placeholder="Ej.: 1.8 XEI CVT"></div>
      <div class="grilla3">
        <div class="campo" id="cKm"><label for="vKm">Kilómetros</label><input type="number" id="vKm" value="${esc(v.km)}" inputmode="numeric" min="0"></div>
        <div class="campo" id="cHoras"><label for="vHoras">Horas de uso</label><input type="number" id="vHoras" value="${esc(v.horas_uso)}" inputmode="numeric" min="0"></div>
        <div class="campo"><label for="vComb">Combustible</label><select id="vComb">${opciones(['Nafta', 'Diésel', 'GNC', 'Híbrido', 'Eléctrico'], v.combustible)}</select></div>
        <div class="campo"><label for="vCaja">Caja</label><select id="vCaja">${opciones(['Manual', 'Automática'], v.caja)}</select></div>
        <div class="campo"><label for="vColor">Color</label><input type="text" id="vColor" value="${esc(v.color)}"></div>
      </div>
      <div class="grilla3">
        <div class="campo"><label for="vPrecio">Precio</label><input type="number" id="vPrecio" value="${esc(v.precio)}" inputmode="numeric" min="0"></div>
        <div class="campo"><label for="vMoneda">Moneda</label><select id="vMoneda"><option value="ARS" ${v.moneda === 'ARS' ? 'selected' : ''}>Pesos</option><option value="USD" ${v.moneda === 'USD' ? 'selected' : ''}>Dólares</option></select></div>
        <div class="campo"><label for="vEstado">Estado</label><select id="vEstado">${ESTADOS_VEH.map((s) => `<option value="${s}" ${s === v.estado ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
      </div>
      <label class="check"><input type="checkbox" id="vMostrar" ${v.mostrar_precio ? 'checked' : ''}> Mostrar el precio en la vidriera (si no, dice "Consultar precio")</label>
      <div class="campo"><label for="vCom">Comentarios</label><textarea id="vCom" maxlength="1500" placeholder="Único dueño, service al día, toma usado…">${esc(v.comentario)}</textarea></div>
      <div class="campo"><span class="rotulo">Fotos · hasta ${MAX_FOTOS}</span>
        <label class="foyer" id="vZona" for="vArch">${ico('foto')}<b>Arrastrá las fotos acá o tocá para elegirlas</b><small>La primera es la portada: la marcamos con la estrella dorada.</small></label>
        <input class="oculto-arch" type="file" id="vArch" accept="image/*" multiple>
        <div class="fotos-ed" id="vFotos"></div>
      </div>
      <p class="error" id="vErr" hidden></p>
      <div class="fila-btn"><button class="btn azul" type="submit">${id ? 'Guardar cambios' : 'Publicar'}</button><a class="btn claro" href="#panel/vehiculos">Cancelar</a></div>
    </form>`;

  let tipo = v.tipo;
  const ajustarTipo = () => {
    document.getElementById('cKm').classList.toggle('oculto', tipo === 'maquinaria');
    document.getElementById('cHoras').classList.toggle('oculto', tipo !== 'maquinaria');
  };
  ajustarTipo();
  document.getElementById('vTipo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    tipo = b.dataset.t; document.querySelectorAll('#vTipo .medalla').forEach((x) => x.classList.toggle('activo', x === b)); ajustarTipo();
  });

  const pintarFotos = () => {
    document.getElementById('vFotos').innerHTML = fotos.map((f, i) => `
      <div class="foto-ed ${i === 0 ? 'portada' : ''}" data-bg="${esc(f.url)}" data-i="${i}">${i ? '' : '<span class="estrella">★ Portada</span>'}
        <button type="button" class="quitar" data-q="${i}" aria-label="Quitar foto">✕</button>
        ${i ? `<button type="button" class="hacer" data-p="${i}">Portada</button>` : ''}
      </div>`).join('');
  };
  pintarFotos();
  document.getElementById('vFotos').addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]'), p = e.target.closest('[data-p]');
    if (q) { const [f] = fotos.splice(+q.dataset.q, 1); if (f.viejo) quitadas.push(f); else URL.revokeObjectURL(f.url); pintarFotos(); }
    if (p) { const [f] = fotos.splice(+p.dataset.p, 1); fotos.unshift(f); pintarFotos(); }
  });
  const sumarFotos = (lista) => {
    const nuevos = [...lista].filter((f) => f.type.startsWith('image/'));
    const lugar = MAX_FOTOS - fotos.length;
    if (nuevos.length > lugar) aviso(`Se agregan ${Math.max(lugar, 0)}: el máximo es ${MAX_FOTOS} fotos.`, true);
    nuevos.slice(0, Math.max(lugar, 0)).forEach((file) => fotos.push({ file, url: URL.createObjectURL(file) }));
    pintarFotos();
  };
  document.getElementById('vArch').addEventListener('change', (e) => { sumarFotos(e.target.files); e.target.value = ''; });
  // En la computadora también se pueden soltar las fotos arrastrándolas.
  const zona = document.getElementById('vZona');
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove('encima')));
  zona.addEventListener('drop', (e) => { e.preventDefault(); sumarFotos(e.dataTransfer.files); });

  document.getElementById('fVeh').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('vErr'); err.hidden = true;
    const val = (i) => document.getElementById(i).value.trim();
    const n = (i) => (val(i) === '' ? null : Number(val(i)));
    const datos = {
      tipo, origen: 'libre', marca: val('vMarca'), modelo: val('vModelo'), version: val('vVersion') || null, anio: n('vAnio'),
      km: tipo === 'maquinaria' ? null : n('vKm'), horas_uso: tipo === 'maquinaria' ? n('vHoras') : null,
      combustible: val('vComb') || null, caja: val('vCaja') || null, color: val('vColor') || null,
      precio: n('vPrecio'), moneda: val('vMoneda'), mostrar_precio: document.getElementById('vMostrar').checked,
      estado: val('vEstado'), comentario: val('vCom') || null,
    };
    const falta = !datos.marca ? 'Falta la marca.' : !datos.modelo ? 'Falta el modelo.'
      : (datos.anio && (datos.anio < 1950 || datos.anio > 2100)) ? 'Revisá el año.'
      : (datos.mostrar_precio && !datos.precio) ? 'Poné el precio o destildá "Mostrar el precio".'
      : !fotos.length ? 'Agregá al menos una foto.' : '';
    if (falta) { err.textContent = falta; err.hidden = false; return; }
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Guardando fotos…';
    try {
      let vid = id;
      if (id) {
        const { error } = await sb.from('vehiculos').update(datos).eq('id', id); if (error) throw error;
      } else {
        const { data, error } = await sb.from('vehiculos').insert({ ...datos, comercio_id: miComercio.id }).select('id').single(); if (error) throw error;
        vid = data.id;
      }
      // fotos: subir las nuevas, borrar las quitadas y guardar el orden
      for (const f of fotos) if (!f.viejo) f.url = await subir('fotos', `${miComercio.id}/${vid}`, f.file);
      if (quitadas.length) {
        await sb.from('fotos').delete().in('id', quitadas.map((f) => f.id));
        await sb.storage.from('fotos').remove(quitadas.map((f) => rutaDe('fotos', f.url)).filter(Boolean));
      }
      for (const [i, f] of fotos.entries()) {
        const fila = { orden: i, portada: i === 0 };
        const r = f.viejo ? await sb.from('fotos').update(fila).eq('id', f.id) : await sb.from('fotos').insert({ ...fila, vehiculo_id: vid, url: f.url });
        if (r.error) throw r.error;
      }
      cacheVidriera = null;
      aviso(id ? 'Cambios guardados.' : (miComercio.estado === 'activo' ? 'Publicado en la vidriera.' : 'Guardado. Se verá cuando habilitemos tu agencia.'));
      location.hash = 'panel/vehiculos';
    } catch (er) { err.textContent = errorTexto(er); err.hidden = false; btn.disabled = false; btn.textContent = id ? 'Guardar cambios' : 'Publicar'; }
  });
}

async function pintarConsultas(cuerpo) {
  const { data, error } = await sb.from('consultas')
    .select('id,mensaje,pide_financiacion,estado,created_at,vehiculos(id,marca,modelo,anio),clientes(nombre,whatsapp,dni)')
    .eq('comercio_id', miComercio.id).order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  cuerpo.innerHTML = `<div class="cartas">${data.length ? data.map((q) => {
    const auto = q.vehiculos ? `${q.vehiculos.marca} ${q.vehiculos.modelo} ${q.vehiculos.anio || ''}`.trim() : 'Vehículo borrado';
    const saludo = `Hola ${q.clientes?.nombre?.split(' ')[0] || ''}, te escribo de ${miComercio.nombre} por tu consulta del ${auto}.`;
    return `<div class="consulta carta ${q.estado}" data-id="${q.id}">${q.estado === 'nueva' ? '<span class="lacre" aria-hidden="true">N</span>' : ''}
      <div class="cab-c"><div><b>${esc(q.clientes?.nombre)}</b> <span class="etq ${q.estado}">${esc(q.estado)}</span> ${q.pide_financiacion ? '<span class="etq mutual">Pide financiación</span>' : ''}</div><span class="nota">${esc(fecha(q.created_at))}</span></div>
      <div class="nota">Por: ${q.vehiculos ? `<a href="#auto/${q.vehiculos.id}">${esc(auto)}</a>` : esc(auto)}${q.clientes?.dni ? ` · DNI ${esc(q.clientes.dni)}` : ''}</div>
      ${q.mensaje ? `<p class="cita pre">“${esc(q.mensaje)}”</p>` : ''}
      <div class="fila-btn mt8">
        <a class="btn wa chico" href="${esc(wa(q.clientes?.whatsapp, saludo))}" target="_blank" rel="noopener">${ico('wa')}Escribir por WhatsApp</a>
        <span class="nota">${esc(q.clientes?.whatsapp)}</span>
        <select data-est aria-label="Estado de la consulta" class="sel-chico">${['nueva', 'contactada', 'cerrada'].map((s) => `<option value="${s}" ${s === q.estado ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
      </div></div>`;
  }).join('') : '<p class="vacio caja">Todavía no recibiste consultas. Cuando alguien toque "Me interesa" en uno de tus vehículos, aparece acá.</p>'}</div>`;
  cuerpo.querySelectorAll('[data-est]').forEach((s) => s.addEventListener('change', async () => {
    const { error: er } = await sb.from('consultas').update({ estado: s.value }).eq('id', s.closest('.consulta').dataset.id);
    if (er) aviso(errorTexto(er), true); else { aviso('Consulta actualizada.'); pintarConsultas(cuerpo); }
  }));
}

// ───────── administrador ─────────
// El palco del director: arriba de todo el administrador, con las cifras que importan a la vista.
const palcoDirector = (cifras) => `<header class="camarin director"><div class="camarin-espejo"><span class="logo-ag camarin-logo txt">${ico('llave')}</span></div>
  <div class="camarin-txt"><p class="esc-sub">Palco del director</p><h1 class="bronce">Administrar</h1>
  <div class="cifras">${cifras.map(([n, t, alerta]) => `<span class="cifra ${alerta && n ? 'alerta' : ''}"><b>${n}</b>${t}</span>`).join('')}</div></div></header>`;
async function verAdmin(pestana) {
  if (!soyAdmin) { $main.innerHTML = '<p class="vacio">Esta parte es solo para el administrador.</p>'; return; }
  const tabs = `<nav class="pestanas entradas">${[['comercios', 'Comercios', 'agencia'], ['consultas', 'Consultas', 'wa'], ['financiacion', 'Financiación', 'llave']].map(([t, n, i]) => `<a class="pase ${t === pestana ? 'activo' : ''}" href="#admin/${t}">${ico(i)}<span>${n}</span></a>`).join('')}</nav>`;
  if (pestana === 'consultas') return verAdminConsultas(tabs);
  if (pestana === 'financiacion') return verAdminFinanciacion(tabs);
  const { data, error } = await sb.from('comercios').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  const pend = data.filter((c) => c.estado === 'pendiente').length;
  const orden = { pendiente: 0, activo: 1, pausado: 2 };
  const lista = data.slice().sort((a, b) => (orden[a.estado] ?? 3) - (orden[b.estado] ?? 3));
  $main.innerHTML = `${palcoDirector([[data.length, 'comercios'], [data.filter((c) => c.estado === 'activo').length, 'habilitados'], [pend, 'esperan habilitación', true]])}${tabs}
    <div class="elenco">${lista.length ? lista.map((c) => `
      <article class="fila ficha-elenco ${c.estado}" data-id="${c.id}">
        ${c.estado === 'pendiente' ? '<span class="cinta">Nuevo</span>' : ''}
        <div class="fe-cab">${logoAg(c, 'logo-ag grande')}<div class="info"><b>${esc(c.nombre)}</b>
          <div class="serv-rubro">${ico(c.rubro)}${esc(rubroNombre(c.rubro))}</div></div></div>
        <div class="fe-etq"><span class="etq ${c.estado}">${esc(c.estado)}</span> ${c.verificado ? '<span class="etq verif">Verificada</span>' : ''}</div>
        <div class="nota">${esc([c.direccion, c.ciudad].filter(Boolean).join(', '))}</div>
        <div class="nota">WhatsApp ${esc(c.whatsapp)}</div>
        <div class="acciones">
          ${c.estado !== 'activo' ? '<button class="btn azul chico" data-acc="activo" type="button">Habilitar</button>' : '<button class="btn claro chico" data-acc="pausado" type="button">Pausar</button>'}
          <button class="btn claro chico" data-ver="${c.verificado ? '0' : '1'}" type="button">${c.verificado ? 'Quitar verificación' : 'Verificar'}</button>
        </div></article>`).join('') : '<p class="vacio caja">Todavía no se registró ningún comercio.</p>'}</div>`;
  $main.querySelectorAll('[data-acc],[data-ver]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('.fila').dataset.id;
    const cambio = b.dataset.acc ? { estado: b.dataset.acc } : { verificado: b.dataset.ver === '1' };
    const { error: er } = await sb.from('comercios').update(cambio).eq('id', id);
    if (er) aviso(errorTexto(er), true); else { cacheVidriera = null; aviso('Listo.'); verAdmin('comercios'); }
  }));
}

// Todas las consultas de todas las agencias, solo para mirar: el estado lo cambia cada agencia.
async function verAdminConsultas(tabs) {
  const { data, error } = await sb.from('consultas')
    .select('id,mensaje,pide_financiacion,estado,created_at,vehiculos(id,marca,modelo,anio),comercios(nombre,whatsapp),clientes(nombre,whatsapp,dni)')
    .order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  const nuevas = data.filter((q) => q.estado === 'nueva').length;
  $main.innerHTML = `${palcoDirector([[data.length, data.length === 1 ? 'consulta' : 'consultas'], [data.filter((q) => q.pide_financiacion).length, 'piden financiación'], [nuevas, 'sin contestar', true]])}${tabs}
    <div class="cartas">${data.length ? data.map((q) => {
      const auto = q.vehiculos ? `${q.vehiculos.marca} ${q.vehiculos.modelo} ${q.vehiculos.anio || ''}`.trim() : 'Vehículo borrado';
      return `<div class="consulta carta ${q.estado}">${q.estado === 'nueva' ? '<span class="lacre" aria-hidden="true">N</span>' : ''}
        <div class="cab-c"><div><b>${esc(q.clientes?.nombre)}</b> <span class="etq ${q.estado}">${esc(q.estado)}</span> ${q.pide_financiacion ? '<span class="etq mutual">Pide financiación</span>' : ''}</div><span class="nota">${esc(fecha(q.created_at))}</span></div>
        <div class="nota">A: <b>${esc(q.comercios?.nombre)}</b> · Por: ${q.vehiculos ? `<a href="#auto/${q.vehiculos.id}">${esc(auto)}</a>` : esc(auto)}</div>
        <div class="nota">WhatsApp ${esc(q.clientes?.whatsapp)}${q.clientes?.dni ? ` · DNI ${esc(q.clientes.dni)}` : ''}</div>
        ${q.mensaje ? `<p class="cita pre">“${esc(q.mensaje)}”</p>` : ''}
        <div class="fila-btn mt8"><a class="btn claro chico" href="${esc(wa(q.comercios?.whatsapp, `Hola ${q.comercios?.nombre || ''}, te escribo de Salones de venta por la consulta de ${q.clientes?.nombre?.split(' ')[0] || 'un cliente'} sobre el ${auto}.`))}" target="_blank" rel="noopener">Escribirle a la agencia</a></div>
      </div>`;
    }).join('') : '<p class="vacio caja">Todavía no llegó ninguna consulta.</p>'}</div>`;
}

// Las condiciones de la Mutual que usa la vidriera (cuota y CFT). Los gastos se cambian por la base.
async function verAdminFinanciacion(tabs) {
  financista = null;
  const f = await traerFinancista();
  if (!f) { $main.innerHTML = `${palcoDirector([])}${tabs}<p class="vacio">No hay condiciones cargadas.</p>`; return; }
  const tasasTxt = (f.tasas || []).map((t) => `${t.desde}=${t.tasa}`).join('; ');
  $main.innerHTML = `${palcoDirector([[`${f.pct_financiable} %`, 'del precio'], [f.plazo_max, 'cuotas máx.'], [f.activo ? 'Sí' : 'No', 'se muestra']])}${tabs}
    <form id="fFin" class="caja contrato ancho560i" novalidate>
      <div class="contrato-cab"><span class="fin-quien">Asociación Mutual Bell</span><h2>Condiciones de financiación</h2></div>
      <p class="nota m0">Las condiciones con las que la vidriera calcula la cuota y el CFT de cada vehículo. Hoy son las mismas del cotizador para agencias.</p>
      <div class="grilla2 mt12">
        <div class="campo"><label for="fPct">% del precio que financia</label><input type="number" id="fPct" value="${esc(f.pct_financiable)}" step="1" min="1" max="100"></div>
        <div class="campo"><label for="fMax">Monto máximo ($)</label><input type="number" id="fMax" value="${esc(f.monto_maximo ?? '')}" step="1000"></div>
        <div class="campo"><label for="fPlazo">Cuotas máximas</label><input type="number" id="fPlazo" value="${esc(f.plazo_max)}" min="1" max="120"></div>
        <div class="campo"><label for="fAnio">Modelos desde el año</label><input type="number" id="fAnio" value="${esc(f.anio_minimo ?? '')}"></div>
      </div>
      <div class="campo"><label for="fTasas">Tasa mensual según el año del modelo</label><input type="text" id="fTasas" value="${esc(tasasTxt)}" placeholder="2021=5; 2018=6; 2014=7"></div>
      <div class="campo"><label for="fBase">Tasa mensual para los modelos más viejos (%)</label><input type="number" id="fBase" value="${esc(f.tasa_mensual)}" step="0.1"></div>
      <div class="campo"><label for="fLey">Leyenda legal</label><textarea id="fLey" maxlength="600">${esc(f.leyenda)}</textarea></div>
      <label class="check"><input type="checkbox" id="fAct" ${f.activo ? 'checked' : ''}> Mostrar la financiación en la vidriera</label>
      <p class="error" id="fErr" hidden></p>
      <button class="btn oro" type="submit">Guardar condiciones</button>
    </form>`;
  document.getElementById('fFin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('fErr'); err.hidden = true;
    const tasas = document.getElementById('fTasas').value.split(/[;,]/).map((x) => x.trim()).filter(Boolean).map((x) => { const [d, t] = x.split('=').map((y) => Number(y.replace(',', '.'))); return { desde: d, tasa: t }; });
    if (tasas.some((t) => !(t.desde > 1900) || !(t.tasa >= 0))) { err.textContent = 'Revisá las tasas: tienen que ir como 2021=5; 2018=6.'; err.hidden = false; return; }
    const cambio = {
      pct_financiable: Number(document.getElementById('fPct').value), monto_maximo: Number(document.getElementById('fMax').value) || null,
      plazo_max: Number(document.getElementById('fPlazo').value), anio_minimo: Number(document.getElementById('fAnio').value) || null,
      tasas, tasa_mensual: Number(document.getElementById('fBase').value), leyenda: document.getElementById('fLey').value.trim(),
      activo: document.getElementById('fAct').checked,
    };
    if (!(cambio.pct_financiable > 0 && cambio.pct_financiable <= 100) || !(cambio.plazo_max >= 1 && cambio.plazo_max <= 120) || !cambio.leyenda) { err.textContent = 'Revisá el porcentaje, las cuotas y la leyenda.'; err.hidden = false; return; }
    const { error } = await sb.from('financistas').update(cambio).eq('id', f.id);
    if (error) { err.textContent = errorTexto(error); err.hidden = false; return; }
    financista = null; cacheVidriera = null; aviso('Condiciones guardadas.'); verAdminFinanciacion(tabs);
  });
}

// Las fotos de fondo se ponen por código (la política de seguridad no deja estilos escritos en el HTML).
const ponerFondos = (raiz) => raiz.querySelectorAll?.('[data-bg]').forEach((el) => { el.style.backgroundImage = `url("${el.dataset.bg.replace(/"/g, '%22')}")`; el.removeAttribute('data-bg'); });
new MutationObserver((cambios) => cambios.forEach((c) => c.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.dataset?.bg) ponerFondos(n.parentNode); else ponerFondos(n); } }))).observe(document.body, { childList: true, subtree: true });

// ───────── arranque ─────────
window.addEventListener('hashchange', ruta);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { sesion = null; miComercio = null; soyAdmin = false; } });
await cargarSesion();
ruta();
