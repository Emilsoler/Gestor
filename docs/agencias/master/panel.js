// Pantallas del panel máster: lo que la Mutual administra del cotizador para agencias
// (docs/agencias/). Acá solo se arma el HTML y se leen los formularios; los datos los trae datos.js y los
// eventos están en app.js (acciones `ag-…`). Las agencias usan el cotizador con su propia cuenta; la Mutual
// decide desde acá, con su sesión de siempre.
import { esLogo, iniciales } from '../perfil.js?v=20261218a';
import { icono, rotuloMenu } from '../iconos.js?v=20261218a';
import { esc, plata, cuantos } from '../../cobranzas/textos.js';
// Los casilleros de documentos y los nombres de las categorías son los del cotizador (un solo lugar).
import { CATEGORIAS, DOCS, docsSinAdjuntar, dniDelCuit, evaluarControl, verificacionVieja } from '../solicitud.js?v=20261221a';
import { faltanFormularios, textoVencimientos, conDomicilioDelDeudor, montoDelContrato } from './prendaforms.js?v=20261218a';
import { faltanAsentimiento } from './asentimiento.js?v=20261218a';
import { faltanRecibo } from './recibo.js?v=20261218a';
import { faltanFirmantes, firmantesDe } from './anexos.js?v=20261218a';
import { cuentasInternas } from './interna.js?v=20261218a';
import { htmlEstadisticas } from './estadisticas.js?v=20261218a';

// La fila fija de las ventas en la Mutual (migración 0057). Las pantallas de «Nuevo crédito» y «Cotización rápida»
// las pasa app.js: así este archivo no arrastra la conexión con la base.
export const MOSTRADOR = '00000000-0000-0000-0000-000000000000';
export const TABS_AGENCIAS = [['nuevo', 'Nuevo crédito'], ['directo', 'Prenda directa'], ['rapida', 'Cotización rápida'], ['vehiculos', 'Vehículos'], ['solicitudes', 'Solicitudes'], ['chats', 'Chats'], ['parametros', 'Parámetros'], ['agencias', 'Agencias'], ['cotizaciones', 'Cotizaciones'], ['estadisticas', 'Estadísticas']];

/** El color del BCRA como un círculo (pedido de la persona, nov 2026: sin el texto de lo que vio la agencia).
 *  Sin antecedentes va en amarillo, como la agencia lo ve («Sujeto a revisión»); el nombre queda para lectores de pantalla. */
const SEM = {
  verde: ['verde', 'Verde'],
  amarillo: ['amarillo', 'Amarillo'],
  sin_datos: ['amarillo', 'Sin antecedentes'],
  rojo: ['rojo', 'Rojo'],
};
export const circulo = (s) => { const [c, nombre] = SEM[s] || ['', String(s ?? '')]; return `<span class="sem-punto ${c}" role="img" aria-label="BCRA: ${esc(nombre)}" title="${esc(nombre)}"></span>`; };
const ESTADO = { pendiente: ['Recibida', 't-prom'], en_analisis: ['En análisis', 't-prom'], aprobada: ['Aprobada', 't-plan'], rechazada: ['Rechazada', 't-mal'] };

const etiqueta = ([texto, clase]) => `<span class="tag ${clase}">${esc(texto)}</span>`;
// El mismo sello que ve la agencia (pedido de la persona, 03/12/2026); «Recibida» sigue con el cartelito.
const SELLOS = { aprobada: ['aprobado', 'Aprobada'], en_analisis: ['en-revision', 'En análisis'], rechazada: ['rechazado', 'Rechazada'] };
const estadoSolicitud = (e) => (SELLOS[e]
  ? `<img class="ag-sello" src="../img/sello-${SELLOS[e][0]}.png" alt="${SELLOS[e][1]}" title="${SELLOS[e][1]}">`
  : etiqueta(ESTADO[e] || [e, '']));
const cuitLindo = (c) => (/^\d{11}$/.test(String(c)) ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : String(c ?? ''));
const anioTxt = (a) => (a === '0km' ? '0 km' : String(a ?? ''));
const pct = (n) => `${(Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const fechaHora = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const tamano = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const fila = (t, v) => `<tr><td>${t}</td><td class="num">${v}</td></tr>`;

/** "1,2" o "1.2" → 1.2; "13.000" → 13000; vacío → null; si no es un número, NaN. */
export function numero(s) {
  let t = String(s ?? '').trim().replace(/\s|\$|%/g, '');
  if (t === '') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
/** Para mostrar en un campo: decimales con coma, sin separador de miles. */
const enCampo = (v) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));

/** [1,2,…,24] → "1-24"; [12,18,24] → "12, 18, 24". */
export function plazosTexto(xs) {
  const v = [...new Set((xs || []).map(Number))].sort((a, b) => a - b), out = [];
  for (let i = 0; i < v.length; i++) {
    let j = i;
    while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    out.push(j - i >= 2 ? `${v[i]}-${v[j]}` : v.slice(i, j + 1).join(', '));
    i = j;
  }
  return out.join(', ');
}

const GASTOS = [
  ['sellado', 'Sellado (% del total del crédito)'], ['arancel', 'Arancel (% del total del crédito)'], ['arancelMin', 'Arancel mínimo ($)'],
  ['contratos', 'Contratos y administrativos ($)'], ['envio', 'Envío de documentación ($)'],
  ['redondeo', 'Redondeo de gastos ($; vacío = automático)'], ['seguro', 'Seguro de vida (% del capital por cuota)'],
  ['administrativos', 'Gastos administrativos ($ por cuota)'], ['cuotaSocial', 'Cuota social ($ por cuota)'], ['igr', 'IGR (% de los intereses)'],
];

/** El formulario de parámetros como texto, para atarlo a S (así sobrevive a los redibujos). */
export function parametrosEnTexto(j = {}) {
  const g = j.gastos || {}, p = {
    habilitado: !!j.habilitado, pct_financiable: enCampo(j.pct_financiable), tasa_mensual: enCampo(j.tasa_mensual), plazos: plazosTexto(j.plazos),
    tasas: (j.tasas || []).map((t) => `${t.desde}=${enCampo(t.tasa)}`).join('; '), anio_minimo: enCampo(j.anio_minimo),
    antiguedad_max: enCampo(j.antiguedad_max), monto_minimo: enCampo(j.monto_minimo), monto_maximo: enCampo(j.monto_maximo),
    redondeo: enCampo(j.redondeo), tope_diario: enCampo(j.tope_diario), relacion_max: enCampo(j.relacion_max ?? 45),
    leyenda: j.leyenda || '', contacto: j.contacto || '', chat_habilitado: !!j.chat_habilitado, ayuda: j.ayuda || '',
  };
  for (const [k] of GASTOS) p['g_' + k] = enCampo(g[k]);
  // Firmas de las hojas del contrato (migración 0065): solo si la base ya tiene la columna; si no, no se mandan al guardar.
  if (j && 'firmantes' in j) {
    const f = firmantesDe(j.firmantes);
    Object.assign(p, { conFirmantes: true, f_nombre: f.presidente.nombre, f_cargo: f.presidente.cargo, f_dni: f.presidente.dni,
      f_c1_nombre: f.certifican[0].nombre, f_c1_dni: f.certifican[0].dni, f_c2_nombre: f.certifican[1].nombre, f_c2_dni: f.certifican[1].dni });
  }
  return p;
}

/** Del formulario a la fila de ajustes_agencias: { fila } o { error: 'texto' }. */
export function leerParametros(p) {
  const plazos = [];
  for (const parte of String(p.plazos || '').split(/[,;]+/)) {
    const m = parte.trim().match(/^(\d+)\s*(?:-|a|al)\s*(\d+)$/i);
    if (m) { for (let n = Math.min(+m[1], +m[2]); n <= Math.max(+m[1], +m[2]) && plazos.length < 200; n++) plazos.push(n); }
    else for (const n of parte.split(/[^\d]+/).filter(Boolean).map(Number)) plazos.push(n);
  }
  const tasas = [];
  for (const parte of String(p.tasas || '').split(/[;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = parte.match(/^(\d{4})\s*[=:]\s*([\d.,]+)\s*%?$/);
    const t = m ? numero(m[2]) : NaN;
    if (!m || !(t >= 0)) return { error: 'Las tasas por modelo van así: 2021=5; 2018=6; 2014=7 (desde ese año, esa tasa).' };
    tasas.push({ desde: +m[1], tasa: t });
  }
  const g = {};
  for (const [k] of GASTOS) g[k] = k === 'redondeo' ? numero(p['g_' + k]) : numero(p['g_' + k]) ?? 0;
  const fila = {
    habilitado: !!p.habilitado,
    pct_financiable: numero(p.pct_financiable), tasa_mensual: numero(p.tasa_mensual),
    plazos: [...new Set(plazos.filter((n) => n >= 1 && n <= 120))].sort((a, b) => a - b),
    anio_minimo: numero(p.anio_minimo), tasas: tasas.sort((x, y) => y.desde - x.desde),
    antiguedad_max: numero(p.antiguedad_max), monto_minimo: numero(p.monto_minimo) ?? 0, monto_maximo: numero(p.monto_maximo),
    redondeo: numero(p.redondeo) || 1, tope_diario: numero(p.tope_diario) || 300, relacion_max: numero(p.relacion_max) ?? 45,
    leyenda: String(p.leyenda || '').trim(), contacto: String(p.contacto || '').trim(), gastos: g,
    chat_habilitado: !!p.chat_habilitado, ayuda: String(p.ayuda || '').trim(),
  };
  if (p.conFirmantes) {
    const t = (k) => String(p[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    fila.firmantes = { presidente: { nombre: t('f_nombre'), cargo: t('f_cargo'), dni: t('f_dni') },
      certifican: [{ nombre: t('f_c1_nombre'), dni: t('f_c1_dni') }, { nombre: t('f_c2_nombre'), dni: t('f_c2_dni') }] };
  }
  if (!fila.plazos.length) return { error: 'Escribí al menos un plazo (por ejemplo: 12, 18, 24 o 1-24).' };
  const malos = Object.entries({ ...fila, ...g }).filter(([, x]) => typeof x === 'number' && Number.isNaN(x));
  if (malos.length || fila.pct_financiable == null || fila.tasa_mensual == null) return { error: 'Hay un número mal escrito: revisá los campos (usá coma para los decimales).' };
  if (!(fila.relacion_max > 0 && fila.relacion_max <= 100)) return { error: 'La relación cuota/ingreso tiene que estar entre 1 y 100 %.' };
  if (fila.ayuda.length > 12000) return { error: `La hoja de respuestas del chat tiene ${fila.ayuda.length.toLocaleString('es-AR')} caracteres y el máximo es 12.000.` };
  return { fila };
}

/** Pendientes primero; dentro de cada grupo, la más nueva arriba. */
/** Abiertas: las que la Mutual todavía tiene que resolver (recién recibidas o ya en análisis). */
/** Los vendedores de una agencia (migración 0042): el titular primero. */
const vendedoresDe = (A, agenciaId) => (A.vendedores || []).filter((v) => v.agencia_id === agenciaId);
/** El vendedor de una solicitud, cotización o chat; vacío si la agencia tiene una sola cuenta (el titular), para no repetir su nombre. */
function quienEs(A, x) {
  const v = (A.vendedores || []).find((y) => y.id === x.vendedor_id);
  if (!v) return '';
  return v.titular && vendedoresDe(A, v.agencia_id).length <= 1 ? '' : v.nombre;
}

export const solicitudAbierta = (x) => x.estado === 'pendiente' || x.estado === 'en_analisis';
const pendientes = (xs) => xs.filter(solicitudAbierta);

// ---- Checklist de documentos (18/12/2026) ---------------------------------------------------------------------------------
const CLASE_TXT = { dni: 'DNI', servicio: 'Impuesto o servicio', titulo: 'Título del automotor', recibo: 'Recibo de sueldo', constancia: 'Constancia de inscripción',
  pagos_mono: 'Pago del monotributo', ddjj_iva: 'DDJJ de IVA', ddjj_ganancias: 'DDJJ de Ganancias', estatuto: 'Estatuto', acta: 'Acta', balance: 'Balance', otro: 'Otro documento', ilegible: 'No se lee' };
// estado → [ícono, clase, texto para lectores de pantalla]
const ESTADO_CHK = {
  ok: ['✅', 'ok', 'Está'], parcial: ['⚠️', 'parcial', 'Está incompleto'], revisar: ['⚠️', 'parcial', 'Revisar'], falta: ['❌', 'falta', 'Falta'],
  tildado: ['✅', 'ok', 'Lo tildó la agencia'], no_tildado: ['❌', 'falta', 'La agencia no lo tildó'], sin_dato: ['➖', 'sin', 'Sin dato'],
};

/** Lo que Claude vio en cada archivo, plegado: sirve para entender por qué algo figura como faltante. */
function detalleVerificacion(v) {
  const filas = (v.archivos || []).map((a) => {
    const qué = (a.docs || []).map((d) => `${CLASE_TXT[d.clase] || d.clase}${d.lado ? ` (${d.lado})` : ''}${d.cantidad > 1 ? ` × ${d.cantidad}` : ''}`).join(', ') || 'Sin documentos reconocidos';
    return `<li><span class="mono">${esc(a.nombre)}</span> → ${esc(qué)}${a.nota ? ` <span class="hint">· ${esc(a.nota)}</span>` : ''}</li>`;
  }).join('');
  return `<details class="ag-mas"><summary>Qué vio Claude en cada archivo</summary><ul class="ag-chk-vio">${filas}</ul></details>`;
}

function checklist(x, est) {
  if (x.agencia_id === MOSTRADOR) return ''; // las ventas en la Mutual no pasan por la lista de la agencia
  const v = x.verificacion && Array.isArray(x.verificacion.archivos) ? x.verificacion : null;
  const n = Array.isArray(x.archivos) ? x.archivos.length : 0;
  const items = evaluarControl(x, v, x.checklist, x.archivos);
  const estado = est.verif?.get(x.id);
  const viejos = Array.isArray(x.archivos) && x.archivos.some((a) => a?.slot && a.slot !== 'documentacion');
  const origen = v ? `Verificado por Claude el ${esc(fechaHora(v.momento))}`
    : viejos ? 'Según los casilleros que usó la agencia al cargar'
      : x.checklist ? 'Lo que tildó la agencia (todavía sin verificar)' : 'Sin datos: esta solicitud no trae la lista de la agencia';
  const lista = items.map((it) => {
    const [ico, clase, leyenda] = ESTADO_CHK[it.estado] || ESTADO_CHK.sin_dato;
    let nota = it.detalle;
    if (v && it.estado === 'falta' && it.agencia === true) nota = 'La agencia dice que lo subió, pero Claude no lo encontró.';
    else if (!v && it.estado === 'tildado') nota = 'Lo tildó la agencia, sin verificar';
    else if (!v && it.estado === 'no_tildado') nota = 'La agencia no lo tildó';
    return `<li class="ag-chk-it ${clase}"><span class="ag-chk-ico" role="img" aria-label="${esc(leyenda)}">${ico}</span><span><b>${esc(it.t)}</b>${nota ? ` <span class="hint">${esc(nota)}</span>` : ''}</span></li>`;
  }).join('');
  const sinLeer = v && Number(v.sin_leer) > 0 ? `<p class="aviso-chico" role="status">No se pudieron revisar ${esc(cuantos(Number(v.sin_leer), 'archivo', 'archivos'))} (son demasiados o no se pudieron abrir): mirá a mano esos documentos.</p>` : '';
  const vieja = v && verificacionVieja(x) ? '<p class="aviso-chico" role="status">Cambió la cantidad de archivos desde que se verificó: volvé a verificar.</p>' : '';
  const error = estado?.error ? `<p class="aviso-chico" role="alert">${esc(estado.error)}</p>` : '';
  const boton = !n ? '<p class="hint m0">La solicitud no trae archivos para verificar.</p>'
    : estado?.cargando ? '<p class="hint m0" role="status">Claude está mirando los archivos… puede tardar hasta un minuto.</p>'
      : `<div class="actions"><button class="btn small" data-a="ag-verificar" data-id="${esc(x.id)}">${v ? 'Verificar de nuevo' : 'Verificar con Claude'}</button></div>
        <p class="hint m0">Claude mira los archivos solo para decir de qué tipo es cada uno; no se guardan imágenes. Es una ayuda: revisá antes de aprobar.</p>`;
  return `<div class="ag-checklist"><div class="ag-chk-cab"><b>Checklist de documentos</b> <span class="hint">${origen}</span></div>
    <ul class="ag-chk-lista">${lista}</ul>${sinLeer}${vieja}${error}${v ? detalleVerificacion(v) : ''}${boton}</div>`;
}

function documentos(x, docs) {
  const n = Array.isArray(x.archivos) ? x.archivos.length : 0;
  // Los documentos no son obligatorios para enviar: la Mutual ve cuáles faltan, para pedirlos por otra vía.
  const vacios = docsSinAdjuntar(x);
  const sin = vacios.length ? `<p class="aviso-chico" role="status"><b>Sin adjuntar:</b> ${esc(vacios.map((k) => DOCS[k]?.titulo || k).join('; '))}.</p>` : '';
  if (!n) return sin;
  let D = docs.get(x.id);
  if (D?.lista && D.lista.length !== n) D = null; // la agencia sumó otros: hay que pedirlos de nuevo
  const pdf = `<button class="btn" data-a="ag-pdf" data-id="${esc(x.id)}">Descargar todo en un PDF</button>`;
  if (!D || D.error) {
    return `${sin}${D?.error ? `<p class="aviso-chico" role="alert">${esc(D.error)}</p>` : ''}
      <div class="actions"><button class="btn" data-a="ag-docs" data-id="${esc(x.id)}">Ver documentos (${n})</button>${pdf}</div>`;
  }
  if (D.cargando) return '<p class="hint m0">Buscando los documentos…</p>';
  const grupos = Object.keys(DOCS).map((k) => [k, D.lista.filter((a) => a.slot === k)]).filter(([, xs]) => xs.length);
  return `${sin}<div class="ag-docs"><b>Documentos</b>${grupos.map(([k, xs]) => `<div><span class="hint">${esc(DOCS[k].titulo)}</span><ul>${xs.map((a) =>
    `<li>${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.nombre)}</a>` : esc(a.nombre)} <span class="hint">${tamano(a.tamano)}${(x.archivos || []).some((o) => o?.mutual && o.nombre === a.nombre && o.subido === a.subido) ? ' · cargado por la Mutual' : x.enviada && x.agencia_id !== MOSTRADOR && new Date(a.subido) > new Date(x.enviada) ? ' · agregado después' : ''}</span></li>`).join('')}</ul></div>`).join('')}
    <p class="hint m0">Los enlaces vencen a los 15 minutos. Si uno vence, <button class="btn small" data-a="ag-docs" data-id="${esc(x.id)}">pedilos de nuevo</button>.</p>
    <div class="actions">${pdf}</div></div>`;
}

// ---- Bandeja de entrada (22/12/2026, pedido de la persona: las solicitudes se le perdían) ----------------------------------
// Un renglón por solicitud, como un mail. Entrada: las recibidas y todo lo que tenga algo sin leer, en cualquier estado.
const DIAS_AVISO = 2; // desde cuándo se marca que una abierta espera respuesta
export const CARPETAS = [
  ['entrada', 'Entrada', (x, nueva) => nueva || x.estado === 'pendiente'], ['analisis', 'En análisis', (x) => x.estado === 'en_analisis'],
  ['aprobadas', 'Aprobadas', (x) => x.estado === 'aprobada'], ['rechazadas', 'Rechazadas', (x) => x.estado === 'rechazada'], ['todas', 'Todas', () => true],
];
/** Los archivos que la agencia sumó después de enviarla. */
export const agregados = (x) => (x.agencia_id === MOSTRADOR || !x.enviada || !Array.isArray(x.archivos) ? []
  : x.archivos.filter((a) => a?.subido && !a.mutual && new Date(a.subido) > new Date(x.enviada)));
const llego = (x) => x.novedad || x.enviada || x.momento;
/** Las solicitudes de una carpeta, la última que se movió primero. */
export function deCarpeta(solicitudes, carpeta, sinLeer = []) {
  const va = (CARPETAS.find(([k]) => k === carpeta) || CARPETAS[0])[2];
  return solicitudes.filter((x) => va(x, sinLeer.includes(x.id))).sort((a, b) => new Date(llego(b)) - new Date(llego(a)));
}
/** Hoy, la hora; antes, el día (como en el mail). */
function cuando(s, ahora = new Date()) {
  const d = new Date(s);
  if (isNaN(d)) return '';
  if (d.toDateString() === ahora.toDateString()) return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', ...(d.getFullYear() === ahora.getFullYear() ? {} : { year: '2-digit' }) });
}
function filaBandeja(x, A, est, nueva) {
  const n = agregados(x).length, dias = Math.floor((Date.now() - new Date(x.enviada || x.momento)) / 86400000);
  const marcas = [
    x.estado === 'pendiente' && nueva && !n ? etiqueta(['Nueva', 't-plan']) : etiqueta(ESTADO[x.estado] || [x.estado, '']),
    n ? `<span class="tag ${nueva ? 't-sumo' : ''}">Agregó ${esc(cuantos(n, 'documento', 'documentos'))}</span>` : '',
    pedidoVigente(x) ? '<span class="tag t-prom">Esperando documentos</span>' : '',
    solicitudAbierta(x) && dias >= DIAS_AVISO ? `<span class="tag t-mal">Hace ${dias} días sin resolver</span>` : '',
  ].join('');
  return `<li><button class="bj-fila${nueva ? ' nueva' : ''}" type="button" data-a="ag-sol-abrir" data-id="${esc(x.id)}">
    <span class="bj-punto">${nueva ? '<span class="solo-lector">Sin leer. </span>' : ''}</span>${logoSolicitud(x, est.logos)}
    <span class="bj-cuerpo"><span class="bj-quien">${esc(x.agencia)}${quienEs(A, x) ? ` · ${esc(quienEs(A, x))}` : ''}</span>
      <span class="bj-cliente">${esc(x.denominacion || cuitLindo(x.cuit))}</span>
      <span class="bj-credito">${esc(x.vehiculo)} ${esc(anioTxt(x.anio))} · ${plata(x.monto)} en ${esc(x.cuotas)} cuotas</span>
      <span class="bj-marcas">${marcas}</span></span>
    <span class="bj-hora">${esc(cuando(llego(x)))}</span></button></li>`;
}
function bandeja(A, est) {
  const sinLeer = est.bandeja?.sin_leer || [];
  const abierta = est.abierta && A.solicitudes.find((x) => x.id === est.abierta);
  if (abierta) {
    return `<div class="actions bj-barra"><button class="btn" id="solVolver" data-a="ag-sol-volver">← Volver a la bandeja</button>
      ${est.bandeja ? '<button class="btn" data-a="ag-sol-noleida">Marcar como no leída</button>' : ''}</div>${solicitud(abierta, A, est, est.notas)}`;
  }
  const carpeta = est.carpeta || 'entrada', xs = deCarpeta(A.solicitudes, carpeta, sinLeer);
  const teclas = CARPETAS.map(([k, t]) => {
    const n = k === 'entrada' || k === 'analisis' ? deCarpeta(A.solicitudes, k, sinLeer).length : 0;
    return `<button class="bj-carpeta" type="button" data-a="ag-carpeta" data-carpeta="${k}" aria-pressed="${k === carpeta}">${t}${n ? ` (${n})` : ''}</button>`;
  }).join('');
  const nada = carpeta === 'entrada' ? '<div class="empty"><b>La bandeja está al día</b>Cuando una agencia mande una solicitud o le agregue documentos, aparece acá.</div>'
    : '<div class="empty"><b>No hay solicitudes en esta carpeta</b></div>';
  return `<div class="bj-carpetas" role="group" aria-label="Carpetas">${teclas}</div>
    ${xs.length ? `<ul class="bj-lista">${xs.map((x) => filaBandeja(x, A, est, sinLeer.includes(x.id))).join('')}</ul>` : nada}`;
}
/** Lo que se le pidió a la agencia y todavía no mandó. */
const pedidoVigente = (x) => (x.pedido_docs && !x.pedido_docs.respondido && ['pendiente', 'en_analisis', 'aprobada'].includes(x.estado) ? x.pedido_docs : null);
/** «Pedir documentación» (22/12/2026): la agencia recibe el aviso y lo adjunta en la misma solicitud. */
function pedirDocs(x, est) {
  if (x.agencia_id === MOSTRADOR || !('pedido_docs' in x) || !['pendiente', 'en_analisis', 'aprobada'].includes(x.estado)) return '';
  const P = pedidoVigente(x), id = esc(x.id);
  if (P) {
    return `<div class="ag-bloque bj-pedido"><span class="ag-rotulo">Documentación pedida</span>
      <div class="ag-notas">${esc(P.texto)}</div><div class="hint">Esperando a la agencia · pedida el ${esc(fechaHora(P.momento))}</div>
      <div class="actions"><button class="btn small" data-a="ag-pedir-quitar" data-id="${id}">Quitar el pedido</button></div></div>`;
  }
  return `<div class="ag-bloque"><label class="f">Pedir documentación a la agencia<textarea data-k="ag.pedidos.${id}" rows="2" maxlength="500" placeholder="Ej.: falta el recibo de sueldo de noviembre">${esc(est.pedidos?.[x.id] || '')}</textarea></label>
    <div class="actions"><button class="btn" data-a="ag-pedir" data-id="${id}">Pedir documentación</button></div></div>`;
}
/** En la solicitud abierta: qué documentos llegaron después de enviarla. */
function avisoAgregados(x) {
  const xs = agregados(x);
  return xs.length ? `<div class="bj-agregados"><b>La agencia agregó ${esc(cuantos(xs.length, 'documento', 'documentos'))} después de enviarla</b>
    <ul>${xs.map((a) => `<li>${esc(a.nombre || 'Archivo')} <span class="hint">${esc(fechaHora(a.subido))}</span></li>`).join('')}</ul></div>` : '';
}

/**
 * Una solicitud, resumida para decidir (pedido de la persona, nov 2026): arriba y en grande la agencia; después el cliente
 * con su CUIT y el BCRA; el crédito con qué parte del valor del vehículo se presta; y el trabajo y los ingresos. Lo que
 * hace falta recién después de aprobar (DNI, domicilio, estado civil, celular, CBU, total y tasa) queda plegado.
 */
function solicitud(x, A, est, notas) {
  const b = A.bcra.get(x.consulta), motivos = Array.isArray(b?.motivos) ? b.motivos : [], d = x.datos || {};
  const dniCuit = dniDelCuit(x.cuit), pend = solicitudAbierta(x);
  const pctValor = Number(d.pct_valor) > 0 ? ` <span class="hint">(${esc(Number(d.pct_valor).toLocaleString('es-AR', { maximumFractionDigits: 1 }))} % del valor del vehículo)</span>` : '';
  const trabajo = [x.categoria ? CATEGORIAS[x.categoria] || x.categoria : '', d.actividad || ''].filter(Boolean);
  return `<section class="card ag-sol" id="sol-${esc(x.id)}">
    <div class="card-cab"><div class="ag-quien">${logoSolicitud(x, est.logos)}<div><div class="ag-agencia">${esc(x.agencia)}${quienEs(A, x) ? ` <span class="hint">· ${esc(quienEs(A, x))}</span>` : ''}</div><div class="hint">${esc(fechaHora(x.enviada || x.momento))}</div></div></div>
      ${estadoSolicitud(x.estado)}</div>
    <div class="ag-bloque"><span class="ag-rotulo">Cliente</span>
      <b class="ag-nombre">${esc(x.denominacion || cuitLindo(x.cuit))}</b>
      <div>CUIT ${esc(cuitLindo(x.cuit))} · ${circulo(x.semaforo)}</div>
      ${motivos.length ? `<div class="hint">${esc(motivos.join(' · '))}</div>` : ''}</div>
    <div class="ag-bloque"><span class="ag-rotulo">Crédito</span>
      <div><b>${plata(x.monto)}</b>${pctValor}</div>
      <div>${x.cuotas} cuotas de <b>${plata(x.cuota)}</b></div>
      <div class="hint">${esc(x.vehiculo)} (${esc(anioTxt(x.anio))})</div></div>
    <div class="ag-bloque"><span class="ag-rotulo">Trabajo e ingresos</span>
      ${trabajo.length ? `<div>${esc(trabajo.join(' · '))}${d.monotributo_categoria ? ` · <b>Categoría ${esc(d.monotributo_categoria)}</b>` : ''}</div>` : ''}
      ${x.ingreso ? `<div>Declara <b>${plata(x.ingreso)}</b> por mes · la cuota es el ${pct(x.relacion)}</div>` : `<div class="hint">${x.agencia_id === MOSTRADOR ? 'Venta en la Mutual: no se cargan ingresos' : 'No declaró ingresos'}</div>`}</div>
    ${d.notas ? `<div class="ag-bloque"><span class="ag-rotulo">Notas y aclaraciones de la agencia</span><div class="ag-notas">${esc(d.notas)}</div></div>` : ''}
    <details class="ag-mas"><summary>Más datos del cliente y del crédito</summary>
      <div class="ag-tabla"><table class="tabla"><tbody>
        ${b ? fila('Deuda informada · entidades', `${plata(b.deuda_total)} · ${esc(b.entidades)}`) : ''}
        ${fila('Total · tasa mensual', `${plata(x.total)} · ${pct(x.tasa)}`)}
        ${d.persona === 'juridica' ? fila('Persona jurídica · representante', `${esc(d.representante_nombre || '')} · DNI ${esc(d.representante_dni ? Number(d.representante_dni).toLocaleString('es-AR') : '')} · ${esc(d.representante_cargo || '')}`) : ''}
        ${d.dni ? fila('DNI', `${esc(Number(d.dni).toLocaleString('es-AR'))}${dniCuit && dniCuit !== d.dni ? ' <span class="tag t-mal">no coincide con el CUIL</span>' : ''}`) : ''}
        ${d.domicilio ? fila(d.persona === 'juridica' ? 'Sede social' : 'Domicilio real', esc(d.domicilio)) : ''}
        ${d.nacionalidad || d.nacimiento ? fila('Nacionalidad · nacimiento', `${esc(d.nacionalidad || '')} · ${esc(String(d.nacimiento || '').split('-').reverse().join('/'))}`) : ''}
        ${d.dom_provincia ? fila('Localidad · departamento · provincia · CP', esc([d.dom_localidad, d.dom_departamento, d.dom_provincia, d.dom_cp].filter(Boolean).join(' · '))) : ''}
        ${d.estado_civil ? fila('Estado civil', d.estado_civil === 'casado' ? `Casado/a · ${esc(d.matrimonio_lugar || '')}, ${esc(String(d.matrimonio_fecha || '').split('-').reverse().join('/'))}` : 'Soltero/a') : ''}
        ${d.estado_civil === 'casado' && d.conyuge_nombre ? fila('Cónyuge', `${esc(d.conyuge_nombre)} · DNI ${esc(Number(d.conyuge_dni).toLocaleString('es-AR'))} · ${esc(d.conyuge_nacionalidad || '')} · nació el ${esc(String(d.conyuge_nacimiento || '').split('-').reverse().join('/'))} · ${esc(d.conyuge_domicilio || '')}`) : ''}
        ${x.cliente ? fila('Celular', esc(x.cliente)) : ''}
        ${d.cbu ? fila('CBU o CVU', `<span class="mono">${esc(d.cbu)}</span>`) : (d.alias ? '' : fila('CBU o CVU', '<span class="hint">No lo informó la agencia</span>'))}
        ${d.alias ? fila('Alias', `<span class="mono">${esc(d.alias)}</span>`) : ''}
        ${d.cuenta === 'propia' ? fila('Cuenta', 'Propia del cliente') : ''}
        ${d.cuenta === 'terceros' ? fila('Cuenta', `<span class="tag t-prom">De un tercero</span> ${esc(d.cuenta_titular || '')} · ${esc(cuitLindo(d.cuenta_cuit || ''))}${d.cuenta_relacion ? ` · ${esc(d.cuenta_relacion)}` : ''}`) : ''}
      </tbody></table></div></details>
    ${dniCuit && d.dni && dniCuit !== d.dni ? '<p class="aviso-chico m0">El DNI que cargó la agencia no coincide con el CUIL.</p>' : ''}
    ${avisoAgregados(x)}
    ${checklist(x, est)}
    ${documentos(x, est.docs)}
    ${pedirDocs(x, est)}
    ${pend ? `<label class="f">Nota para la agencia (opcional)<input data-k="ag.notas.${esc(x.id)}" value="${esc(notas[x.id] || '')}" maxlength="500" autocomplete="off"></label>
      <div class="actions">${x.estado === 'pendiente' ? `<button class="btn" data-a="ag-resolver" data-id="${esc(x.id)}" data-estado="en_analisis">Pasar a en análisis</button>` : ''}
        <button class="btn primary" data-a="ag-resolver" data-id="${esc(x.id)}" data-estado="aprobada">Aprobar</button>
        <button class="btn" data-a="ag-resolver" data-id="${esc(x.id)}" data-estado="rechazada">Rechazar</button>
        ${est.borrar === x.id ? '' : `<button class="btn" data-a="ag-borrar-preguntar" data-id="${esc(x.id)}">Eliminar</button>`}</div>`
      : `<p class="hint m0">${esc(x.resuelto_por || '')} · ${esc(fechaHora(x.resuelto))}${x.nota ? ` · «${esc(x.nota)}»` : ''}
        <button class="btn small" data-a="ag-resolver" data-id="${esc(x.id)}" data-estado="pendiente">Volver a recibida</button>
        ${est.borrar === x.id ? '' : `<button class="btn small" data-a="ag-borrar-preguntar" data-id="${esc(x.id)}">Eliminar</button>`}</p>`}
    ${x.estado === 'aprobada' ? htmlGenerarBloque(x, est) : ''}
    ${est.borrar === x.id ? `<div class="aviso-chico ag-borrar" role="alert"><span>¿Eliminar la solicitud de ${esc(x.denominacion || cuitLindo(x.cuit))}? Se borran también sus documentos y no se puede deshacer desde la app.</span>
      <div class="actions"><button class="btn danger small" data-a="ag-borrar" data-id="${esc(x.id)}">Sí, eliminar</button><button class="btn small" data-a="ag-borrar-no" data-id="${esc(x.id)}">No</button></div></div>` : ''}
  </section>`;
}

// ---- Documentación del Registro del Automotor (Formulario 03 y contratos de prenda) --------------------------------------
const OPC_EC = [['', '—'], ['soltero', 'Soltero/a'], ['casado', 'Casado/a'], ['viudo', 'Viudo/a'], ['divorciado', 'Divorciado/a']];
// [ruta dentro de los datos, rótulo, tipo (t texto, d fecha, n número, s lista, c casilla)]
const GEN_PRENDA = [
  ['Datos del contrato', [['fecha', 'Fecha', 'd'], ['lugar', 'Lugar', 't'], ['cuotas', 'Cantidad de cuotas', 'n'], ['cuota', 'Valor de la cuota ($)', 'n']]],
  ['Deudor', [['deudor.nombre', 'Apellido y nombre', 't'], ['deudor.dni', 'DNI', 't'], ['deudor.nacionalidad', 'Nacionalidad', 't'], ['deudor.nacimiento', 'Fecha de nacimiento', 'd'], ['deudor.estadoCivil', 'Estado civil', 's'], ['conyuge.nombre', 'Cónyuge (si es casado/a)', 't'],
    ['deudor.calle', 'Calle', 't'], ['deudor.numero', 'Número', 't'], ['deudor.piso', 'Piso', 't'], ['deudor.dep', 'Depto.', 't'], ['deudor.cp', 'Código postal', 't'], ['deudor.localidad', 'Localidad', 't'], ['deudor.partido', 'Departamento', 't'], ['deudor.provincia', 'Provincia', 't']]],
  ['Vehículo (del título del automotor)', [['vehiculo.dominio', 'Dominio', 't'], ['vehiculo.marca', 'Marca', 't'], ['vehiculo.tipo', 'Tipo', 't'], ['vehiculo.modelo', 'Modelo', 't'], ['vehiculo.marcaMotor', 'Marca del motor', 't'], ['vehiculo.motor', 'N° de motor', 't'], ['vehiculo.marcaChasis', 'Marca del chasis', 't'], ['vehiculo.chasis', 'N° de chasis', 't']]],
];
// Solo con la PRENDA de un deudor casado/a: lo que lleva el asentimiento conyugal y no está en los otros grupos.
const GEN_ASENTIMIENTO = ['Asentimiento conyugal (sale junto con la PRENDA, en otro PDF)', [['asentimiento.lugar', 'Lugar del matrimonio', 't'], ['asentimiento.fecha', 'Fecha del matrimonio', 'd'], ['conyuge.dni', 'DNI del cónyuge', 't'], ['conyuge.domicilio', 'Domicilio del cónyuge', 't'], ['vehiculo.anio', 'Año del vehículo', 't']]];
// El tercer elemento (true) deja el grupo plegado: son datos que casi siempre son los mismos y vienen ya cargados.
const GEN_CONTRATOS = [
  ['Datos del contrato', [['fecha', 'Fecha', 'd'], ['lugar', 'Lugar', 't'], ['cuotas', 'Cantidad de cuotas', 'n'], ['cuota', 'Valor de la cuota ($)', 'n'], ['tna', 'Interés anual (TNA %)', 'n']]],
  ['Condiciones fijas (ya cargadas: tocá para cambiarlas)', [['primerVto', 'Vencimiento de la primera cuota (hoy + 37 días)', 'd'],
    ['clase', 'Prenda', 's:clase'], ['pagares', 'Pagarés', 's:pagares'], ['concepto', 'Concepto de la deuda', 't'], ['lugarPago', 'Lugar de pago', 't'], ['inspeccion', 'Derechos de inspección del acreedor', 't'], ['gravamenes', 'Gravámenes', 't'],
    ['punitorioAnual', 'Interés punitorio anual (original)', 'n'], ['punitorioMensual', 'Interés punitorio mensual (copia)', 'n'], ['basePct', '% de la deuda como base (copia)', 'n']], true],
  ['Deudor', [['deudor.nombre', 'Apellido y nombre', 't'], ['deudor.dni', 'DNI', 't'], ['deudor.nacionalidad', 'Nacionalidad', 't'], ['deudor.nacimiento', 'Fecha de nacimiento (para la edad)', 'd'], ['deudor.estadoCivil', 'Estado civil', 's'], ['deudor.profesion', 'Profesión', 't'],
    ['deudor.calle', 'Calle', 't'], ['deudor.numero', 'Número', 't'], ['deudor.localidad', 'Localidad (ciudad)', 't']]],
  ['Domicilio constituido y dónde están los bienes (si queda vacío, se usa el domicilio del deudor)', [['domicilioLegal.calle', 'Domicilio constituido: calle', 't'], ['domicilioLegal.numero', 'Número', 't'],
    ['ubicacion.provincia', 'Bienes: provincia', 't'], ['ubicacion.departamento', 'Departamento', 't'], ['ubicacion.cuartel', 'Cuartel, distrito o pedanía', 't'], ['ubicacion.calle', 'Calle', 't'], ['ubicacion.numero', 'Número', 't']], true],
  ['Cónyuge (copia no negociable): sin cónyuge sale con «-»; si el deudor es casado/a, completalo', [['conyuge.nombre', 'Apellido y nombre', 't'], ['conyuge.estadoCivil', 'Estado civil', 't'], ['conyuge.profesion', 'Profesión', 't'], ['conyuge.nacionalidad', 'Nacionalidad', 't'], ['conyuge.edad', 'Edad', 't'], ['conyuge.domicilio', 'Domicilio', 't'], ['conyuge.dni', 'DNI', 't']], true],
  ['Vehículo (del título del automotor)', [['vehiculo.dominio', 'Dominio', 't'], ['vehiculo.marca', 'Marca', 't'], ['vehiculo.tipo', 'Tipo', 't'], ['vehiculo.modelo', 'Modelo', 't'], ['vehiculo.anio', 'Año', 't'], ['vehiculo.marcaMotor', 'Marca del motor', 't'], ['vehiculo.motor', 'N° de motor', 't'], ['vehiculo.marcaChasis', 'Marca del chasis', 't'], ['vehiculo.chasis', 'N° de chasis', 't']]],
  ['Seguro (ya cargado con «-»: tocá para cambiarlo)', [['seguro.suma', 'Suma asegurada', 't'], ['seguro.contra', 'Contra', 't'], ['seguro.compania', 'Compañía', 't'], ['seguro.calle', 'Calle', 't'], ['seguro.numero', 'Número', 't'], ['seguro.poliza', 'Póliza N°', 't'], ['seguro.venceDia', 'Vence (día y mes)', 't'], ['seguro.venceMes', 'Año', 't'], ['seguro.poder', 'Queda en poder de', 't']], true],
  // Solicitud de ayuda económica y recibo (09/12/2026): salen con los CONTRATOS, en otro PDF. Asociado, fecha y cuotas son los de arriba.
  ['Solicitud de ayuda económica y recibo (salen con los CONTRATOS, en otro PDF: dos hojas A4 comunes)', [['monto', 'Ayuda económica: capital ($)', 'n'],
    ['deposito.cbu', 'CBU o CVU', 't'], ['deposito.alias', 'Alias', 't'], ['deposito.banco', 'Banco', 't'], ['deposito.cta', 'N° de cuenta (CTA)', 't'], ['deposito.titular', 'Titular de la cuenta', 't']]],
  // Hoja interna de la Mutual (09/12/2026): última hoja del PDF de los CONTRATOS. Los gastos salen del crédito; se pueden corregir.
  ['Hoja interna de la Mutual (última hoja del PDF de los CONTRATOS): gastos de prenda', [['concesionario', 'Concesionario', 't'], ['liquidacion.sellado', 'Sellado ($)', 'n'],
    ['liquidacion.arancel', 'Arancel ($)', 'n'], ['liquidacion.contratos', 'Contrato / F03 ($)', 'n'], ['liquidacion.tfb', 'TFB / Cancelación ($)', 'n'],
    ['liquidacion.envio', 'Envío ($)', 'n'], ['liquidacion.gestoria', 'Gestoría ($)', 'n'], ['liquidacion.redondeo', 'Redondeo ($)', 'n']]],
];
const OPC_GEN = { clase: [['', '—'], ['fija', 'Fija'], ['flotante', 'Flotante']], pagares: [['', '—'], ['con', 'Con pagarés'], ['sin', 'Sin pagarés (el contrato)']] };

/** Los dos botones de una solicitud aprobada, y debajo la pantalla de revisión del que se abrió. */
function htmlGenerarBloque(x, est) {
  const g = est.gen && est.gen.id === x.id ? est.gen : null;
  return `<div class="ag-gen"><b class="ag-rotulo">Documentación para el Registro del Automotor</b>
    <div class="actions"><button class="btn primary ag-gen-btn" data-a="ag-gen-abrir" data-id="${esc(x.id)}" data-tipo="prenda">Generar PRENDA</button>
      <button class="btn primary ag-gen-btn" data-a="ag-gen-abrir" data-id="${esc(x.id)}" data-tipo="contratos">Generar CONTRATOS</button></div>
    <p class="hint m0">PRENDA es el Formulario 03. CONTRATOS saca el contrato de prenda original y la copia no negociable: se imprime solo lo escrito, sobre los formularios oficiales en blanco. Al final del mismo PDF van la hoja a continuación, el anexo para salvar correcciones y la hoja interna de la Mutual (tres hojas A4 comunes), y en otro PDF la solicitud de ayuda económica con el recibo.</p>
    ${g ? htmlGenerar(g) : ''}</div>`;
}

function campoGen(g, [ruta, rotulo, tipo]) {
  const v = ruta.split('.').reduce((o, k) => (o == null ? undefined : o[k]), g.p) ?? '', k = `ag.gen.p.${ruta}`;
  if (tipo === 's') return `<label class="f">${esc(rotulo)}<select data-k="${esc(k)}" data-re="1">${OPC_EC.map(([a, b]) => `<option value="${a}"${v === a ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  if (tipo.startsWith('s:')) return `<label class="f">${esc(rotulo)}<select data-k="${esc(k)}">${OPC_GEN[tipo.slice(2)].map(([a, b]) => `<option value="${a}"${v === a ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  return `<label class="f">${esc(rotulo)}<input data-k="${esc(k)}" value="${esc(v)}"${tipo === 'd' ? ' type="date"' : ''}${tipo === 'n' ? ' inputmode="decimal"' : ''} autocomplete="off"></label>`;
}

/** Pantalla de revisión: todo lo que va a salir impreso, editable, con la lista de lo que falta. */
export function htmlGenerar(g) {
  const casado = g.tipo === 'prenda' && g.p.deudor?.estadoCivil === 'casado';
  const grupos = g.tipo !== 'prenda' ? GEN_CONTRATOS : casado ? [...GEN_PRENDA, GEN_ASENTIMIENTO] : GEN_PRENDA;
  return `<div class="ag-gen-panel"><div class="card-cab"><h4>${g.tipo === 'prenda' ? 'Formulario 03 (PRENDA)' : 'Contrato de prenda y copia no negociable'}</h4><button class="btn small" data-a="ag-gen-cerrar">Cerrar</button></div>
    <p class="hint">Revisá los datos. Lo que dejes vacío sale en blanco, para completar a mano. Lo que no está en la solicitud (dominio, motor, chasis…) se lee del título del automotor.</p>
    ${htmlLectura(g)}
    ${grupos.map(([t, cs, plegado]) => plegado
      ? `<details class="ag-gen-grupo ag-gen-plegado"><summary>${esc(t)}</summary><div class="grid2">${cs.map((c) => campoGen(g, c)).join('')}</div></details>`
      : `<fieldset class="ag-gen-grupo"><legend>${esc(t)}</legend><div class="grid2">${cs.map((c) => campoGen(g, c)).join('')}</div></fieldset>`).join('')}
    <div id="genFaltan">${htmlFaltanGen(g)}</div>
    <fieldset class="ag-gen-grupo"><legend>Ajuste de la impresora</legend>
      <div class="grid2"><label class="f">Correr a la derecha (mm)<input data-k="ag.gen.dx" value="${esc(g.dx ?? '')}" inputmode="decimal" autocomplete="off"></label>
      <label class="f">Correr hacia abajo (mm)<input data-k="ag.gen.dy" value="${esc(g.dy ?? '')}" inputmode="decimal" autocomplete="off"></label></div>
      <p class="hint m0">Sirve para corregir lo que tu impresora corre el papel. Se recuerda en este dispositivo.</p>
      <div class="actions"><button class="btn" data-a="ag-gen-prueba">Imprimir hoja de prueba</button></div>
      <p class="hint m0">Baja un PDF con tres hojas (Formulario 03, contrato y copia), cada una del tamaño del formulario, con cruces a 12 mm de los bordes y reglas de 100 y 200 mm. Imprimila al 100 %, sin «ajustar a la página», y medí con una regla.</p></fieldset>
    <div class="actions"><button class="btn primary" data-a="ag-gen-pdf" data-id="${esc(g.id)}">${casado ? 'Descargar PRENDA y asentimiento' : g.tipo === 'prenda' ? 'Descargar PDF para imprimir' : 'Descargar CONTRATOS y recibo'}</button>
    </div></div>`;
}

/** Los archivos que carga la Mutual por si la agencia no los subió (23/12/2026): quedan elegidos hasta tocar «Leer», que los guarda. */
export const GRUPOS_MUTUAL = [['titulo', 'Título del auto'], ['dni', 'DNI (frente y dorso)']];
function htmlPropios(g) {
  const P = g.propios, fijo = g.leyendo ? ' disabled' : '';
  const caja = ([k, t]) => `<div class="dir-canasta" data-gencanasta="${k}"><b>${esc(t)}</b>
    <p class="hint m0">Arrastrá acá el PDF o la foto JPG.</p>
    <div class="actions">
      <label class="btn small dir-elegir">📎 Adjuntar archivo<input class="dir-oculto" type="file" accept="application/pdf,image/jpeg,.pdf,.jpg,.jpeg" multiple data-genfile="${k}" aria-label="Adjuntar ${esc(t)}"${fijo}></label>
      <label class="btn small dir-elegir">📷 Tomar foto<input class="dir-oculto" type="file" accept="image/*" capture="environment" data-genfile="${k}" aria-label="Tomar foto: ${esc(t)}"${fijo}></label>
    </div>
    ${P[k].length ? `<ul class="dir-archivos">${P[k].map((f, i) => `<li><span>${esc(f.name)}</span><button class="btn small" data-a="ag-gen-quitar" data-g="${k}" data-i="${i}"${fijo}>Quitar</button></li>`).join('')}</ul>` : ''}</div>`;
  return `<b>¿La agencia no subió el título o el DNI? Cargalos vos</b>
    <div class="dir-canastas">${GRUPOS_MUTUAL.map(caja).join('')}</div>
    ${P.preparando ? '<p class="hint m0" role="status">Preparando los archivos…</p>' : ''}
    ${P.error ? `<p class="aviso-chico" role="alert">${esc(P.error)}</p>` : ''}
    ${P.guardados ? `<p class="hint m0" role="status">${P.guardados === 1 ? 'Se guardó 1 archivo tuyo' : `Se guardaron ${P.guardados} archivos tuyos`} en la solicitud.</p>` : ''}`;
}

/** El botón «Leer documentos» y lo que dejó la última lectura, para revisar contra los originales. */
export function htmlLectura(g) {
  const l = g.lectura;
  const lista = (xs) => `<ul class="m0">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const nuevos = GRUPOS_MUTUAL.reduce((n, [k]) => n + g.propios[k].length, 0);
  return `<div class="ag-gen-leer">${htmlPropios(g)}
    <div class="actions"><button class="btn${nuevos ? ' primary' : ''}" data-a="ag-gen-leer" data-id="${esc(g.id)}"${g.leyendo || g.propios.preparando ? ' disabled' : ''}>${g.leyendo ? esc(g.progreso || 'Leyendo los documentos…') : l && !nuevos ? 'Leer de nuevo los documentos' : 'Leer título y DNI de los documentos'}</button></div>
    <p class="hint m0">Lee el título del automotor y el DNI, los que subió la agencia y los que cargues acá (que quedan guardados en la solicitud), y completa lo que esté vacío. Es una ayuda: revisá cada dato contra el original antes de imprimir.</p>
    ${g.lecturaError ? `<p class="aviso-chico" role="alert">${esc(g.lecturaError)}</p>` : ''}
    ${l ? `<div class="ag-gen-leido" role="status">
      ${l.puestos.length ? `<p class="m0"><b>Se completó, leído del título (revisalo):</b></p>${lista(l.puestos)}` : '<p class="hint m0">No hubo nada nuevo para completar.</p>'}
      ${l.difs.length ? `<p class="aviso-chico" role="alert"><b>No coincide con lo que ya estaba escrito (no se cambió):</b></p>${lista(l.difs)}` : ''}
      ${l.avisos.length ? `<p class="aviso-chico" role="alert"><b>Revisá:</b></p>${lista(l.avisos)}` : ''}
      <p class="hint m0">Se leyeron ${l.leidos} ${l.leidos === 1 ? 'archivo' : 'archivos'}${l.omitidos ? `; ${l.omitidos} quedaron afuera por el tamaño o la cantidad` : ''}.</p></div>` : ''}</div>`;
}

export function htmlFaltanGen(g) {
  const f = faltanFormularios({ ...conDomicilioDelDeudor(g.p), vencimientos: g.p.vencimientos || textoVencimientos(g.p) }, { soloF03: g.tipo === 'prenda' });
  const a = g.tipo === 'prenda' && g.p.deudor?.estadoCivil === 'casado' ? faltanAsentimiento(g.p) : [];
  const r = g.tipo === 'prenda' ? [] : faltanRecibo(g.p);
  const fh = g.tipo === 'prenda' ? [] : faltanFirmantes(g.firmantes);
  const aviso = (t, xs) => (xs.length ? `<p class="aviso-chico" role="status"><b>${t}:</b> ${esc(xs.join(', '))}.</p>` : '');
  const total = montoDelContrato(g.p);
  const monto = total ? `<p class="m0" role="status">Monto que sale impreso (cuotas × valor de la cuota): <b>$ ${total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></p>` : '';
  // Hoja interna: total de gastos, sobre (sellado, arancel y gestoría) y caja (el resto); si recalculados no dan la cuota, se avisa.
  const li = g.p.liquidacion || {}, ci = cuentasInternas(li), $ = (n) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const interna = g.tipo === 'prenda' ? '' : `<p class="m0" role="status">Hoja interna: gastos de prenda <b>${$(ci.total)}</b> · sobre <b>${$(ci.sobre)}</b> · caja Coty <b>${$(ci.caja)}</b></p>`
    + (li.coincide === false ? '<p class="aviso-chico" role="status"><b>Revisá los gastos de la hoja interna:</b> salen de los parámetros de hoy y así no dan la cuota aprobada (pudieron cambiar desde que se otorgó el crédito).</p>' : '');
  // El banco sale del CBU (lista de bancos del BCRA) cuando la agencia no lo escribió: se avisa para revisarlo.
  const banco = g.tipo !== 'prenda' && g.bancoPuesto && g.p.deposito?.banco ? '<p class="hint m0">El banco del recibo salió de las tres primeras cifras del CBU (lista de bancos del BCRA). Revisalo.</p>' : '';
  return monto + interna + banco + (f.length || a.length || r.length || fh.length ? aviso('Va a salir en blanco', f) + aviso('En el asentimiento va a salir en blanco', a) + aviso('En la solicitud y el recibo va a salir en blanco', r)
    + aviso('En las firmas de las dos hojas comunes del contrato va a salir en blanco (se cargan en Parámetros)', fh) : '<p class="hint m0">No falta ningún dato.</p>');
}

/**
 * Toda la vista. `est`: { tab, msg, docs: Map(id → {cargando}|{lista}|{error}), notas: {id: texto}, p: parámetros en texto,
 * alta: {email, nombre, notas} }.
 */
// ───────────────────────── Logos ─────────────────────────
const SIN_ID = '00000000-0000-0000-0000-000000000000'; // las ventas de la propia Mutual: no es una agencia con cotizador
const miniLogo = (x, logo) => `<span class="ag-logo">${esLogo(logo) ? `<img src="${logo}" alt="" width="46" height="46">` : esc(iniciales(x.nombre))}</span>`;
/** El logo al lado del nombre en cada solicitud; las ventas de la Mutual llevan su escudo y una agencia sin logo, las iniciales. */
const logoSolicitud = (x, logos) => (x.agencia_id === SIN_ID ? '<span class="ag-logo"><img src="../logo.svg" alt="" width="46" height="46"></span>'
  : miniLogo({ nombre: x.agencia }, logos?.[x.agencia_id]));
function botonesLogo(x, est) {
  if (x.id === SIN_ID || !est.logos) return '';
  const tiene = esLogo(est.logos[x.id]);
  const quitar = !tiene ? '' : `<button class="btn small" data-a="ag-logo-quitar" data-id="${esc(x.id)}">${est.logoBorrar === x.id ? 'Confirmar: quitar el logo' : 'Quitar logo'}</button>`;
  return `<div class="ag-logo-botones"><label class="btn small">${tiene ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/png,image/jpeg,image/webp" data-logofile="${esc(x.id)}" aria-label="Logo de ${esc(x.nombre)}"></label>${quitar}</div>`;
}
/** La ficha de la agencia cuyo logo se tocó: datos, pausar o activar, logo y sus vendedores. Va fuera de la grilla, que se
 *  repinta sola cada 30 s: así no se pierde el selector de archivo del logo mientras está abierto. */
export function htmlFichaAgencia(A, est) {
  const x = A.agencias.find((y) => y.id === est.agElegida && y.id !== SIN_ID);
  if (!x) return '';
  // Con una sola cuenta (el titular) no se repite nada; con más, cada vendedor en su renglón, para pausarlo por separado.
  const vs = vendedoresDe(A, x.id);
  const vendedores = vs.length <= 1 ? '' : `<ul class="ag-ficha-vend">${vs.map((v) => `<li><div><b>${esc(v.nombre)}</b>${v.titular ? ' <span class="hint">(titular)</span>' : ''}<br><span class="hint">${esc(v.email)}</span></div>
    ${v.activo ? '<span class="tag t-plan">Activo</span>' : '<span class="tag t-mal">Pausado</span>'}<button class="btn small" data-a="ag-vend-activo" data-id="${esc(v.id)}" data-valor="${v.activo ? '0' : '1'}">${v.activo ? 'Pausar' : 'Activar'}</button></li>`).join('')}</ul>`;
  return `<section class="card ag-ficha" id="agFicha"><div class="card-cab"><h3>${esc(x.nombre)} ${x.activa ? '<span class="tag t-plan">Activa</span>' : '<span class="tag t-mal">Pausada</span>'}</h3><button class="btn small" data-a="ag-elegir" data-id="${esc(x.id)}">Cerrar</button></div>
    <div class="ag-con-logo">${miniLogo(x, est.logos?.[x.id])}<div><span class="hint">${esc(x.email)}</span>${x.notas ? `<br><span class="hint">${esc(x.notas)}</span>` : ''}</div></div>
    <div class="actions">${x.activa ? `<button class="btn small primary" data-a="ag-chat-agencia" data-id="${esc(x.id)}">Chat</button>` : ''}<button class="btn small" data-a="ag-activa" data-id="${esc(x.id)}" data-valor="${x.activa ? '0' : '1'}">${x.activa ? 'Pausar agencia' : 'Activar agencia'}</button></div>
    ${botonesLogo(x, est)}${vendedores}</section>`;
}

/** Antes de guardar, cómo va a quedar en el círculo. */
function htmlLogoNuevo(L) {
  if (!L || !esLogo(L.url)) return '';
  const modo = (k, t) => `<button class="btn small${L.modo === k ? ' primary' : ''}" data-a="ag-logo-modo" data-modo="${k}" aria-pressed="${L.modo === k}">${t}</button>`;
  return `<section class="card ag-logo-nuevo" id="logoNuevo"><div class="card-cab"><h3>Logo de ${esc(L.nombre)}</h3></div>
    <p class="m0">Así se va a ver en su cotizador. Revisalo antes de guardar.</p>
    <span class="ag-logo grande"><img src="${L.url}" alt="Vista previa del logo" width="132" height="132"></span>
    <div class="actions">${modo('llenar', 'Llenar el círculo')}${modo('entero', 'Logo entero')}</div>
    <div class="actions"><button class="btn primary" data-a="ag-logo-guardar">Guardar logo</button><button class="btn" data-a="ag-logo-cancelar">Cancelar</button></div></section>`;
}

/** La barra de solapas: siempre arriba y en el mismo lugar, también mientras se cargan los datos. */
export function htmlPestanas(A, est) {
  return `<nav class="tabs menu" role="tablist" aria-label="Panel máster">${TABS_AGENCIAS.map(([k, l]) => {
    if (!A) return `<button role="tab" data-a="ag-tab" data-tab="${k}" aria-selected="${est.tab === k}">${icono(k)}${rotuloMenu(esc(l))}</button>`;
    const n = k === 'solicitudes' ? (est.bandeja ? est.pend : pendientes(A.solicitudes).length) : k === 'agencias' ? A.agencias.filter((x) => x.activa).length : k === 'chats' ? est.chat?.atencion || 0 : 0;
    const extra = (k === 'solicitudes' || k === 'chats') && n ? ` (${n})` : k === 'agencias' ? ` (${n}/30)` : '';
    return `<button role="tab" data-a="ag-tab" data-tab="${k}" aria-selected="${est.tab === k}">${icono(k)}${rotuloMenu(esc(l + extra))}</button>`;
  }).join('')}</nav>`;
}

export function htmlAgencias(A, est) {
  const msg = est.msg ? `<p class="aviso-chico" role="status">${esc(est.msg)}</p>` : '';
  let cuerpo;
  if (est.tab === 'directo') {
    cuerpo = est.vistas.directa(est.dir, A.ajustes);
  } else if (est.tab === 'rapida') {
    cuerpo = est.vistas.rapida(est.rap, A);
  } else if (est.tab === 'vehiculos') {
    cuerpo = est.vistas.vehiculos(est.veh, A.ajustes);
  } else if (est.tab === 'chats') {
    cuerpo = htmlChats(est.chat || {}, A.ajustes, A, est.logos, est.conx);
  } else if (est.tab === 'parametros') {
    const p = est.p, campo = (k, t, extra = '') => `<label class="f">${esc(t)}<input data-k="ag.p.${k}" value="${esc(p[k] ?? '')}"${/inputmode=/.test(extra) ? '' : ' inputmode="decimal"'} autocomplete="off"${extra}></label>`; // con dos inputmode valdría el primero
    cuerpo = `<section class="card">
      <div class="card-cab"><h3>Parámetros del crédito</h3></div>
      <label class="ag-check"><input type="checkbox" data-k="ag.p.habilitado" ${p.habilitado ? 'checked' : ''}> Cotizador habilitado para las agencias</label>
      <label class="ag-check"><input type="checkbox" data-k="ag.p.chat_habilitado" ${p.chat_habilitado ? 'checked' : ''}> Chat con la Mutual (botón «M») habilitado para las agencias</label>
      <div class="grid2">
        ${campo('pct_financiable', '% del valor del vehículo que se financia')}
        ${campo('plazos', 'Plazos en cuotas (ej.: 12, 18, 24 o un rango: 1-24)', ' inputmode="text"')}
        ${campo('tasas', 'Tasa mensual según el modelo (desde el año = tasa %)', ' inputmode="text" placeholder="2021=5; 2018=6; 2014=7"')}
        ${campo('tasa_mensual', 'Tasa mensual (%) si el modelo no entra en ningún tramo')}
        ${campo('anio_minimo', 'Modelo más viejo que se financia (año; vacío = sin tope)', ' inputmode="numeric"')}
        ${campo('antiguedad_max', 'Antigüedad máxima del vehículo (años; vacío = sin tope)')}
        ${campo('relacion_max', 'Relación cuota / ingreso máxima (%)')}
        ${campo('monto_minimo', 'Monto mínimo ($)')}
        ${campo('monto_maximo', 'Monto máximo ($; vacío = sin tope)')}
        ${campo('redondeo', 'Redondear el máximo hacia abajo a ($)')}
        ${campo('tope_diario', 'Tope de cotizaciones por agencia y por día')}
      </div>
      <div class="card-cab"><h3>Gastos (como el simulador interno)</h3></div>
      <div class="grid2">${GASTOS.map(([k, t]) => campo('g_' + k, t)).join('')}</div>
      <label class="f">Leyenda al pie de cada cotización<textarea data-k="ag.p.leyenda" maxlength="1000" rows="3">${esc(p.leyenda || '')}</textarea></label>
      <label class="f">Contacto de la Mutual (opcional; sale en la cotización)<input data-k="ag.p.contacto" value="${esc(p.contacto || '')}" maxlength="300" autocomplete="off"></label>
      <div class="card-cab"><h3>Firmas de las hojas del contrato</h3></div>
      ${p.conFirmantes ? `<p class="hint m0">Salen impresas en la «Hoja a continuación» y en el «Anexo para salvar correcciones», al final del PDF de los CONTRATOS.</p>
      <div class="grid2">
        ${campo('f_nombre', 'Firma por la Mutual: apellido y nombre', ' inputmode="text" maxlength="80"')}
        ${campo('f_cargo', 'Su cargo', ' inputmode="text" maxlength="80" placeholder="Presidente"')}
        ${campo('f_dni', 'Su DNI', ' inputmode="numeric" maxlength="80"')}
        ${campo('f_c1_nombre', 'Certifica (izquierda): apellido y nombre', ' inputmode="text" maxlength="80"')}
        ${campo('f_c1_dni', 'Su DNI', ' inputmode="numeric" maxlength="80"')}
        ${campo('f_c2_nombre', 'Certifica (derecha): apellido y nombre', ' inputmode="text" maxlength="80"')}
        ${campo('f_c2_dni', 'Su DNI', ' inputmode="numeric" maxlength="80"')}
      </div>` : '<p class="hint m0">Para cargar acá quién firma por la Mutual y quiénes certifican falta activar un cambio en la base (migración 0065).</p>'}
      <div class="card-cab"><h3>Hoja de respuestas del chat</h3></div>
      <label class="f">Lo que sabe el asistente que les contesta a las agencias primero<textarea data-k="ag.p.ayuda" maxlength="12000" rows="16">${esc(p.ayuda || '')}</textarea></label>
      <p class="hint m0">El asistente contesta solo con esto y con los datos que la agencia ya ve (plazos, relación cuota/ingreso, tope diario y contacto). Si algo no está acá, ofrece hablar con vos. No le pongas valores de vehículos, el % del valor que se financia ni tasas por año: la agencia podría deducir la valuación.</p>
      ${msg}
      <div class="actions"><button class="btn primary" data-a="ag-param-guardar">Guardar parámetros</button></div>
    </section>`;
  } else if (est.tab === 'agencias') {
    const al = est.alta;
    const nueva = est.nueva ? `<section class="card ag-nueva"><div class="card-cab"><h3>${est.nueva.vendedor ? 'Vendedor creado' : 'Agencia creada'}: ${esc(est.nueva.nombre)}</h3></div>
        <p class="m0">Pasale estos datos ${est.nueva.vendedor ? 'al vendedor' : 'a la agencia'}. <b>La contraseña se muestra una sola vez</b>: si cerrás esta pantalla, no se puede volver a ver.</p>
        <dl class="ag-acceso"><dt>Usuario</dt><dd class="mono">${esc(est.nueva.email)}</dd><dt>Contraseña provisoria</dt><dd class="mono">${esc(est.nueva.clave)}</dd></dl>
        <p class="hint m0">Cuando entre por primera vez, el cotizador le va a pedir que elija su propia contraseña.</p>
        <div class="actions"><button class="btn primary" data-a="ag-copiar-acceso">Copiar los datos para enviar</button><button class="btn" data-a="ag-listo">Listo, ya los copié</button></div>
      </section>` : '';
    cuerpo = `${nueva}${htmlLogoNuevo(est.logo)}${htmlFichaAgencia(A, est)}${htmlConectadas(est.conx, est.logos, { agencias: A.agencias, elegida: est.agElegida })}
      ${msg}
      <section class="card"><div class="card-cab"><h3>Agregar una agencia</h3></div>
        <ol class="campos">
          <li>Completá esto y tocá «Crear agencia» (hasta 30 activas): se crea su cuenta con una contraseña provisoria que vas a ver una sola vez.</li>
          <li>Pasásela a la agencia: al entrar, va a tener que elegir su propia contraseña.</li>
        </ol>
        <div class="grid2">
          <label class="f">Nombre de la agencia<input data-k="ag.alta.nombre" value="${esc(al.nombre || '')}" maxlength="120" autocomplete="off"></label>
          <label class="f">Email de la cuenta<input type="email" data-k="ag.alta.email" value="${esc(al.email || '')}" autocomplete="off"></label>
          <label class="f">Notas<input data-k="ag.alta.notas" value="${esc(al.notas || '')}" maxlength="500" autocomplete="off"></label>
        </div>
        <div class="actions"><button class="btn primary" data-a="ag-crear">Crear agencia</button><button class="btn" data-a="ag-alta">Ya tiene cuenta: solo habilitar</button></div>
      </section>
      <section class="card"><div class="card-cab"><h3>Agregar un vendedor a una agencia</h3></div>
        <p class="hint m0">Cada vendedor entra con su propio usuario y ve solo lo suyo: sus cotizaciones, sus solicitudes y su chat. Pausar la agencia los pausa a todos.</p>
        <div class="grid2">
          <label class="f">Agencia<select data-k="ag.vend.agencia"><option value="">Elegí la agencia…</option>${A.agencias.filter((x) => x.activa).map((x) => `<option value="${esc(x.id)}"${(est.vend || {}).agencia === x.id ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
          <label class="f">Nombre del vendedor<input data-k="ag.vend.nombre" value="${esc((est.vend || {}).nombre || '')}" maxlength="120" autocomplete="off"></label>
          <label class="f">Email de la cuenta<input type="email" data-k="ag.vend.email" value="${esc((est.vend || {}).email || '')}" autocomplete="off"></label>
        </div>
        <div class="actions"><button class="btn primary" data-a="ag-vend-crear">Crear vendedor</button></div>
      </section>`;
  } else if (est.tab === 'cotizaciones') {
    const pide = (est.borrarCot || '') !== '';
    // Los tildados que ya no están en la lista (por ejemplo, borrados desde otro lado) no cuentan.
    const sel = est.selCot || new Set(), vistos = new Set(A.cotizaciones.map((x) => String(x.id)));
    const nSel = [...sel].filter((i) => vistos.has(i)).length, todas = vistos.size > 0 && nSel === vistos.size;
    const filas = A.cotizaciones.map((x) => `<tr${sel.has(String(x.id)) ? ' class="ag-sel"' : ''}><td class="ag-chk"><input type="checkbox" data-a="ag-cot-sel" data-id="${esc(x.id)}" aria-label="Elegir esta cotización"${sel.has(String(x.id)) ? ' checked' : ''}></td><td>${esc(fechaHora(x.momento))}</td><td>${esc(x.agencia)}${quienEs(A, x) ? `<br><span class="hint">${esc(quienEs(A, x))}</span>` : ''}</td><td class="mono">${x.cuit ? esc(cuitLindo(x.cuit)) : '<span class="hint">—</span>'}</td><td>${esc(x.vehiculo)} <span class="hint">${esc(anioTxt(x.anio))}</span></td>
      <td class="num ag-importe">${plata(x.monto)}</td><td class="num">${x.cuotas} × <span class="ag-importe">${plata(x.cuota)}</span></td>
      <td class="ag-acc"><div><button class="btn small ag-btn-ver" data-a="ag-cot-ver" data-id="${esc(x.id)}">Ver</button><button class="btn small ag-btn-eliminar" data-a="ag-cot-preguntar" data-id="${esc(x.id)}">Eliminar</button></div></td></tr>`).join('');
    // Detalle de lo que la agencia cotizó: son los datos que guarda el registro (no hay valor del vehículo ni CODIA).
    const v = A.cotizaciones.find((x) => String(x.id) === String(est.verCot || ''));
    const detalle = !v ? '' : `<div class="ag-ver"><div class="card-cab"><h4 class="m0">Cotización de ${esc(v.agencia)}</h4><button class="btn small" data-a="ag-cot-ver-no">Cerrar</button></div>
      <dl class="ag-ver-datos">
        <dt>Fecha</dt><dd>${esc(fechaHora(v.momento))}</dd>
        <dt>Agencia</dt><dd>${esc(v.agencia)}${quienEs(A, v) ? ` · ${esc(quienEs(A, v))}` : ''}</dd>
        <dt>CUIT del cliente</dt><dd class="mono">${v.cuit ? esc(cuitLindo(v.cuit)) : '—'}</dd>
        <dt>Vehículo</dt><dd>${esc(v.vehiculo)} ${esc(anioTxt(v.anio))}</dd>
        <dt>Monto del crédito</dt><dd>${plata(v.monto)}</dd>
        <dt>Cuotas</dt><dd>${v.cuotas} × ${plata(v.cuota)}</dd>
        <dt>Total a pagar</dt><dd>${plata(Number(v.cuotas) * Number(v.cuota))}</dd>
      </dl></div>`;
    const pregunta = est.borrarCot === 'todas' ? '¿Eliminar todas las cotizaciones de la lista?'
      : est.borrarCot === 'sel' ? (nSel === 1 ? '¿Eliminar la cotización tildada?' : `¿Eliminar las ${nSel} cotizaciones tildadas?`)
      : '¿Eliminar esta cotización?';
    const aviso = !pide ? '' : `<div class="aviso-chico ag-borrar" role="alert"><span>${pregunta} Es solo un registro y no se puede deshacer. Si es de hoy, la agencia recupera ese lugar en su tope diario.</span>
      <div class="actions"><button class="btn danger small" data-a="ag-cot-borrar" data-id="${esc(est.borrarCot)}">Sí, eliminar</button><button class="btn small" data-a="ag-cot-no">No</button></div></div>`;
    cuerpo = `<section class="card"><div class="card-cab"><h3>Cotizaciones de las agencias</h3><span class="hint">Las últimas 200</span></div>
      ${aviso}${detalle}
      ${A.cotizaciones.length ? `<div class="ag-tabla"><table class="tabla ag-cotiz"><thead><tr><th class="ag-chk"><input type="checkbox" data-a="ag-cot-sel-todas" aria-label="Elegir todas las cotizaciones"${todas ? ' checked' : ''}></th><th>Fecha</th><th>Agencia</th><th>CUIT</th><th>Vehículo</th><th class="num">Monto</th><th class="num">Cuotas</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>
        <div class="actions"><button class="btn small danger" data-a="ag-cot-preguntar" data-id="sel"${nSel ? '' : ' disabled'}>Eliminar seleccionadas${nSel ? ` (${nSel})` : ''}</button><button class="btn small" data-a="ag-cot-preguntar" data-id="todas">Eliminar todas</button></div>
        ${nSel ? '' : '<p class="hint m0">Tildá los casilleros de la izquierda para elegir cuáles eliminar.</p>'}`
        : '<p class="hint m0">Todavía no hay cotizaciones.</p>'}
      <p class="hint m0">Se guarda el CUIT que la agencia consultó. No se guarda el valor del vehículo.</p></section>`;
  } else if (est.tab === 'estadisticas') {
    cuerpo = htmlEstadisticas(est.est, { logos: est.logos });
  } else {
    cuerpo = `${msg}${bandeja(A, est)}`;
  }
  return `<div class="ag">${cuerpo}</div>`;
}


// ───────────────────────── Chats (botón «M» del cotizador) ─────────────────────────
const ESTADO_CHAT = { bot: ['Con el asistente', ''], espera: ['Esperando tu respuesta', 't-prom'], humano: ['En conversación', 't-plan'], cerrado: ['Cerrada', 't-mal'] };
const DE_CHAT = { agencia: 'Agencia', bot: 'Asistente', mutual: 'Vos' };
const corto = (t, n = 110) => { const x = String(t ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

/** Los avisos al celular: qué pasa en este dispositivo (est.push) y qué se puede hacer. */
function htmlAvisos(C) {
  const st = C.push || 'cargando';
  const cuerpo = {
    cargando: '<p class="hint m0">Revisando si este dispositivo recibe avisos…</p>',
    no: '<p class="m0">Este dispositivo no puede recibir avisos desde acá. <b>En el iPhone</b>: abrí el panel máster en Safari, tocá Compartir → «Agregar a pantalla de inicio» y entrá desde ese ícono (hace falta iOS 16.4 o más nuevo).</p>',
    denegado: '<p class="m0">Los avisos están bloqueados para esta app. Activalos en <b>Ajustes del iPhone → Notificaciones → Máster Bell</b> y volvé acá.</p>',
    inactivo: '<p class="m0">Activalos para que te suene el celular cuando una agencia quiera hablar con vos, aunque no tengas la app abierta.</p><div class="actions"><button class="btn primary" data-a="ag-push-activar">Activar avisos en este celular</button></div>',
    error: '<p class="m0">No pude revisar los avisos. Cerrá el panel del todo y volvé a abrirlo.</p>',
    activo: '<p class="m0">Los avisos están activados en este dispositivo.</p><div class="actions"><button class="btn" data-a="ag-push-probar">Mandarme un aviso de prueba</button><button class="btn" data-a="ag-push-quitar">Desactivar</button></div>',
  }[st] || '';
  return `<section class="card"><div class="card-cab"><h3>Avisos al celular</h3></div>${cuerpo}${C.pushMsg ? `<p class="aviso-chico" role="status">${esc(C.pushMsg)}</p>` : ''}
    <p class="hint m0">Si el aviso no llega, igual ves el pedido acá, en las conversaciones.</p></section>`;
}

function htmlHilo(C) {
  const c = C.hilo;
  if (!c) return '';
  const [t, clase] = ESTADO_CHAT[c.estado] || [c.estado, ''];
  const abierta = c.estado !== 'cerrado';
  const cuerpoMsg = (m) => `<p>${esc(m.texto)}</p>`;
  const msgs = (C.mensajes || []).map((m) => `<div class="ag-msg ${esc(m.de)}"><span class="ag-msg-de">${esc(DE_CHAT[m.de] || m.de)} · ${esc(fechaHora(m.momento))}</span>${cuerpoMsg(m)}</div>`).join('');
  return `<section class="card ag-hilo"><div class="card-cab"><h3>${esc(c.agencia)} <span class="tag ${clase}">${esc(t)}</span></h3><button class="btn small" data-a="ag-chat-volver">← Todas las conversaciones</button></div>
    <div class="ag-msgs" id="agMsgs" role="log">${msgs || '<p class="hint m0">Todavía no hay mensajes.</p>'}</div>
    ${abierta ? `<label class="f">Tu respuesta<textarea data-k="ag.chat.texto" id="agChatTexto" rows="3" maxlength="1500" placeholder="Escribí la respuesta para la agencia">${esc(C.texto || '')}</textarea></label>
      <div class="actions"><button class="btn primary" data-a="ag-chat-enviar" data-id="${esc(c.id)}"${C.enviando ? ' disabled' : ''}>Enviar respuesta</button><button class="btn" data-a="ag-chat-cerrar" data-id="${esc(c.id)}">Cerrar la conversación</button></div>`
      : '<p class="hint m0">La conversación está cerrada. Si la agencia vuelve a escribir, se abre una nueva.</p>'}
    ${C.borrar
      ? `<div class="aviso-chico ag-borrar" role="alert"><span>¿Eliminar la conversación con ${esc(c.agencia)}? Se borran todos sus mensajes y no se puede deshacer.</span>
        <div class="actions"><button class="btn danger small" data-a="ag-chat-borrar" data-id="${esc(c.id)}">Sí, eliminar</button><button class="btn small" data-a="ag-chat-borrar-no">No</button></div></div>`
      : `<div class="actions"><button class="btn danger small" data-a="ag-chat-borrar-preguntar" data-id="${esc(c.id)}">Eliminar conversación</button></div>`}
    ${C.error ? `<p class="aviso-chico" role="alert">${esc(C.error)}</p>` : ''}</section>`;
}

/** Las tarjetas de «Nueva conversación»: una por vendedor activo de las agencias activas, por nombre de agencia. */
export function destinatariosChat(A) {
  return (A?.agencias || []).filter((x) => x.activa).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')).flatMap((x) => {
    const todos = vendedoresDe(A, x.id);
    return todos.filter((v) => v.activo).map((v) => ({ id: v.id, agencia: x, vendedor: todos.length > 1 ? v.nombre : '', nombre: todos.length > 1 ? `${x.nombre} (${v.nombre})` : String(x.nombre) }));
  });
}

/** El formulario para escribirle primero a una o varias agencias: se tocan sus tarjetas (con el logo), o «Seleccionar
 *  todas», y se escribe el mensaje. Hay una tarjeta por vendedor activo; con más de uno en la agencia, abajo dice cuál es. */
function htmlNuevoChat(C, A, logos, conx) {
  const N = C.nuevo;
  if (!N) return '';
  const todos = destinatariosChat(A);
  const elegidos = todos.filter((d) => N.sel.includes(d.id));
  const quieto = N.enviando ? ' disabled' : '';
  // El punto es de cada vendedor, porque el mensaje le llega a ese usuario.
  const conectado = (id) => (conx?.filas ? conx.filas.some((f) => f.vendedor_id === id && f.conectado) : null);
  const tarjetas = todos.map((d) => `<button type="button" class="ag-dest" data-a="ag-chat-destino" data-id="${esc(d.id)}" aria-pressed="${N.sel.includes(d.id)}"${quieto}>
      ${logoConPunto(d.agencia, logos?.[d.agencia.id], conectado(d.id))}<span class="ag-dest-nombre">${esc(d.agencia.nombre)}</span>${d.vendedor ? `<span class="ag-dest-vend">${esc(d.vendedor)}</span>` : ''}</button>`).join('');
  // Escribir en una conversación que espera respuesta la da por atendida: antes de mandar a varias se avisa cuáles son.
  const esperan = elegidos.filter((d) => (C.lista || []).some((c) => c.vendedor_id === d.id && c.estado !== 'cerrado' && (c.estado === 'espera' || c.sin_leer_mutual)));
  const pie = N.confirmar && !N.enviando
    ? `<div class="aviso-chico ag-borrar" role="alert"><span>¿Mandar este mensaje a ${elegidos.length} destinatarios? Cada uno lo recibe en su conversación, y el asistente deja de contestarle ahí hasta que la cierres.${esperan.length
      ? ` <b>Ojo:</b> ${esc(esperan.map((d) => d.nombre).join(', '))} ${esperan.length === 1 ? 'tiene' : 'tienen'} algo sin atender y va a dejar de figurar como pendiente.` : ''}</span>
      <div class="actions"><button class="btn primary" data-a="ag-chat-confirmar">Sí, enviar a ${elegidos.length}</button><button class="btn" data-a="ag-chat-no-enviar">No, volver</button></div></div>`
    : `<div class="actions"><button class="btn primary" data-a="ag-chat-iniciar"${quieto}>${N.enviando && elegidos.length > 1 ? `Enviando ${N.van} de ${N.total}…` : elegidos.length > 1 ? `Enviar a ${elegidos.length}` : 'Enviar'}</button><button class="btn" data-a="ag-chat-nuevo"${quieto}>Cancelar</button></div>
      ${N.enviando && N.total > 1 ? '<p class="hint m0" role="status">No cierres esta pantalla hasta que termine.</p>' : ''}`;
  return `<div class="ag-nuevo-chat">
    <span class="ag-dest-tit" id="agDestTit">Para: tocá una o varias agencias${elegidos.length ? ` · <b>${cuantos(elegidos.length, 'elegida', 'elegidas')}</b>` : ''}</span>
    ${tarjetas ? `<label class="ag-check"><input type="checkbox" data-a="ag-chat-todas"${elegidos.length === todos.length ? ' checked' : ''}${quieto}> Seleccionar todas (${todos.length})</label>
    <div class="ag-dests" role="group" aria-labelledby="agDestTit">${tarjetas}</div>` : '<p class="hint m0">No hay agencias activas.</p>'}
    <label class="f">Mensaje<textarea data-k="ag.chat.nuevo.texto" rows="3" maxlength="1500" placeholder="Escribí lo que querés decirle a las agencias elegidas"${N.enviando ? ' readonly' : ''}>${esc(N.texto || '')}</textarea></label>
    ${N.error ? `<p class="aviso-chico" role="alert">${esc(N.error)}</p>` : ''}
    ${pie}</div>`;
}

export function htmlChats(C, ajustes, A, logos, conx) {
  if (C.hilo) return htmlHilo(C);
  const apagado = ajustes && !ajustes.chat_habilitado;
  const filas = (C.lista || []).map((x) => {
    const [t, clase] = ESTADO_CHAT[x.estado] || [x.estado, ''];
    const u = x.ultimo;
    const punto = x.sin_leer_mutual ? '<span class="sem-punto rojo" role="img" aria-label="Sin leer"></span>' : '';
    const confirmar = C.borrarFila === x.id;
    return `<div class="ag-chat-item"><button class="ag-chat-fila${x.estado === 'espera' ? ' espera' : ''}" data-a="ag-chat-abrir" data-id="${esc(x.id)}">
      <span class="ag-chat-quien"><b>${esc(x.agencia)}</b>${x.vendedor && x.vendedor !== x.agencia ? ` <span class="hint">${esc(x.vendedor)}</span>` : ''} ${punto}<span class="tag ${clase}">${esc(t)}</span></span>
      <span class="ag-chat-ultimo">${u ? `<span class="hint">${esc(DE_CHAT[u.de] || '')}:</span> ${esc(corto(u.texto))}` : ''}</span>
      <span class="hint">${esc(fechaHora(x.actualizado))}</span></button>
      ${confirmar
        ? `<div class="aviso-chico ag-borrar" role="alert"><span>¿Eliminar la conversación con ${esc(x.agencia)}? No se puede deshacer.</span><div class="actions"><button class="btn danger small" data-a="ag-chat-borrar-fila" data-id="${esc(x.id)}">Sí, eliminar</button><button class="btn small" data-a="ag-chat-borrar-fila-no">No</button></div></div>`
        : `<button class="btn small ag-chat-x" data-a="ag-chat-borrar-fila-preguntar" data-id="${esc(x.id)}" aria-label="Eliminar la conversación con ${esc(x.agencia)}">Eliminar</button>`}</div>`;
  }).join('');
  return `${htmlAvisos(C)}
    <section class="card"><div class="card-cab"><h3>Conversaciones con las agencias</h3><div class="actions"><button class="btn small primary" data-a="ag-chat-nuevo">${C.nuevo ? 'Cancelar' : 'Nueva conversación'}</button><button class="btn small" data-a="ag-recargar">Actualizar</button></div></div>
      ${htmlNuevoChat(C, A, logos, conx)}
      ${apagado ? '<p class="aviso-chico m0">El chat está apagado: las agencias no ven el botón «M». Se prende en Parámetros → «Chat con la Mutual».</p>' : ''}
      ${C.error ? `<p class="aviso-chico" role="alert">${esc(C.error)}</p>` : ''}
      ${filas ? `<div class="ag-chats">${filas}</div>` : '<p class="hint m0">Todavía no hay conversaciones. Cuando una agencia te escriba desde el botón «M», aparece acá.</p>'}
    </section>`;
}

// ───────────────────────── Agencias conectadas (migración 0051) ─────────────────────────

/** Agrupa los renglones de `agencias_conectadas()` por agencia: está conectada si algún vendedor suyo lo está.
 *  Las conectadas van primero (por nombre) y después las demás, la que estuvo más hace menos arriba. */
export function resumenConectadas(filas) {
  const por = new Map();
  for (const f of filas || []) {
    const g = por.get(f.agencia_id) || { id: f.agencia_id, nombre: String(f.agencia || ''), vendedores: [], conectada: false, hace: null };
    g.vendedores.push(f);
    if (f.conectado) g.conectada = true;
    if (f.hace_seg != null && (g.hace == null || f.hace_seg < g.hace)) g.hace = f.hace_seg;
    por.set(f.agencia_id, g);
  }
  const todas = [...por.values()];
  const conectadas = todas.filter((g) => g.conectada).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const otras = todas.filter((g) => !g.conectada).sort((a, b) => (a.hace ?? Infinity) - (b.hace ?? Infinity) || a.nombre.localeCompare(b.nombre, 'es'));
  return { conectadas, otras, total: todas.length };
}

/** «hace 5 min», «hace 3 h», «hace 2 días»; null si nunca entró. */
export function haceTexto(seg) {
  if (seg == null) return 'todavía no entró';
  if (seg < 3600) return `hace ${Math.max(1, Math.round(seg / 60))} min`;
  if (seg < 86400) return `hace ${Math.round(seg / 3600)} h`;
  const d = Math.round(seg / 86400);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** El logo con su punto arriba a la derecha: verde si está conectada, rojo si no. Sin el dato (`conectada` vacío), el logo solo. */
const logoConPunto = (x, logo, conectada, detalle = '') => {
  if (conectada == null) return miniLogo(x, logo);
  const texto = detalle || (conectada ? 'Conectada ahora' : 'No está conectada');
  return `<span class="ag-logo-punto">${miniLogo(x, logo)}<span class="ag-punto ${conectada ? 'verde' : 'roja'}" role="img" aria-label="${esc(texto)}" title="${esc(texto)}"></span></span>`;
};

/** Los logos de las agencias, siempre a la vista, cada uno con su punto (pedido de la persona del 30/11/2026: sin lista desplegable
 *  ni lista con renglones). Van por nombre, así no cambian de lugar al conectarse. `C = { filas }`. Lleva `id="agConx"` para repintarlo solo.
 *  Sin `gestion` (Solicitudes) son las activas y, sin filas (la base todavía no lo tiene), no se muestra nada. Con
 *  `gestion = { agencias, elegida }` (solapa Agencias) están todas, también las pausadas, y cada logo es un botón que abre su ficha:
 *  no depende de las filas, porque es la única forma de llegar a «Pausar», «Activar» y el logo. */
export function htmlConectadas(C, logos, gestion) {
  const filas = C?.filas;
  if (!filas && !gestion) return '';
  const R = resumenConectadas(filas), n = R.conectadas.length;
  const titulo = !filas ? 'Agencias' : n === 0 ? 'Ninguna agencia conectada' : n === 1 ? '1 agencia conectada' : `${n} agencias conectadas`;
  const enLinea = new Map([...R.conectadas, ...R.otras].map((g) => [g.id, g]));
  // Con más de una cuenta en la agencia, se dice cuáles de sus vendedores están (con una sola, el nombre sería el de la agencia otra vez).
  const quien = (g) => (g.vendedores.length > 1 ? g.vendedores.filter((v) => v.conectado).map((v) => v.vendedor).join(', ') : '');
  const detalle = (g) => `${g.nombre}: ${g.conectada ? `conectada ahora${quien(g) ? ` (${quien(g)})` : ''}` : haceTexto(g.hace)}`;
  const todas = gestion ? gestion.agencias.filter((x) => x.id !== SIN_ID) : [...enLinea.values()];
  const tarjetas = [...todas].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')).map((x) => {
    const pausada = gestion && !x.activa;
    const g = pausada ? null : enLinea.get(x.id);
    const texto = pausada ? `${x.nombre}: pausada` : g ? detalle(g) : x.nombre;
    const dentro = `${logoConPunto(x, logos?.[x.id], g ? g.conectada : null, texto)}<span class="ag-conx-nombre">${esc(x.nombre)}</span>${pausada ? '<span class="tag t-mal">Pausada</span>' : ''}`;
    return gestion
      ? `<li><button type="button" class="ag-conx-item ag-conx-boton${pausada ? ' pausada' : ''}" data-a="ag-elegir" data-id="${esc(x.id)}" aria-pressed="${gestion.elegida === x.id}" title="${esc(texto)}">${dentro}</button></li>`
      : `<li class="ag-conx-item" title="${esc(texto)}">${dentro}</li>`;
  }).join('');
  const colores = filas ? 'verde: usando el cotizador ahora · rojo: no' : '';
  const ayuda = gestion ? `${gestion.agencias.filter((x) => x.activa && x.id !== SIN_ID).length} de 30 activas` : colores;
  return `<section class="card ag-conx" id="agConx"><div class="card-cab"><h3>${titulo}</h3><span class="hint">${ayuda}</span></div>
    ${gestion ? `<p class="hint m0">Tocá un logo para chatear con la agencia, pausarla o cambiar su logo.${colores ? ` ${colores[0].toUpperCase()}${colores.slice(1)}.` : ''}</p>` : ''}
    ${tarjetas ? `<ul class="ag-conx-logos">${tarjetas}</ul>` : `<p class="hint m0">Todavía no hay agencias${gestion ? '' : ' activas'}.</p>`}</section>`;
}
