// «Resumen» de la solapa Estadísticas del panel máster: cifras del período contra el anterior, qué hacer hoy, embudo por agencia,
// ranking con logos y mapa de calor de las horas en que se cotiza. Las cuentas están separadas del HTML (`calcularTablero`) para
// poder probarlas sin navegador. Todo se dibuja en SVG con atributos (la política de seguridad no deja estilos en línea).
import { esc, plata, cuantos } from '../../cobranzas/textos.js';
import { esLogo, iniciales } from '../perfil.js?v=20261206a';

const DIA = 864e5, HORA = 36e5;
const GMT_AR = -3 * HORA; // Argentina no tiene horario de verano: la hora local es siempre UTC-3
const DIAS_QUIETA = 15, HORAS_ESPERA = 24, MIN_SIN_PEDIDOS = 20;
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const INICIO_DIA = 8, LARGO_BLOQUE = 2, BLOQUES = 7; // de 8 a 22 h, de a dos horas

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const t = (s) => { const n = new Date(s).getTime(); return Number.isFinite(n) ? n : null; };

/** Fecha y hora local de Argentina como números (día de la semana 0 = lunes, hora). */
export function localAr(ms) {
  const d = new Date(ms + GMT_AR);
  return { dia: (d.getUTCDay() + 6) % 7, hora: d.getUTCHours() };
}

/** Reparte `items` (con `ms`) en `n` tramos iguales entre `desde` y `hasta` y suma `valor(item)` en cada uno. */
function serie(items, desde, hasta, n, valor) {
  const paso = (hasta - desde) / n, out = Array(n).fill(0);
  for (const x of items) {
    if (x.ms < desde || x.ms > hasta) continue;
    out[Math.min(n - 1, Math.floor((x.ms - desde) / paso))] += valor(x);
  }
  return out;
}

/**
 * Todas las cuentas del resumen.
 *  - `datos`: { cotizaciones: [{momento, agencia_id}], solicitudes: [{momento, agencia_id, estado, monto}] } de los últimos 2 períodos.
 *  - `agencias`: [{id, nombre, activa}] (las ventas de la propia Mutual no son una agencia y quedan afuera).
 *  - `dias`: 30, 90 o null (desde siempre, sin comparación con el período anterior).
 */
export function calcularTablero(datos, agencias, dias, ahora = Date.now()) {
  const ids = new Set(agencias.map((a) => a.id));
  const cot = (datos.cotizaciones || []).map((x) => ({ ...x, ms: t(x.momento) })).filter((x) => x.ms != null && ids.has(x.agencia_id));
  const sol = (datos.solicitudes || []).map((x) => ({ ...x, ms: t(x.momento) })).filter((x) => x.ms != null && x.estado !== 'cargando' && ids.has(x.agencia_id));
  const primero = Math.min(ahora, ...cot.map((x) => x.ms), ...sol.map((x) => x.ms));
  const desde = dias ? ahora - dias * DIA : Math.min(primero, ahora - DIA) - 1, antes = dias ? desde - dias * DIA : null;
  const en = (x, a, b) => x.ms > a && x.ms <= b;
  const ahoraC = cot.filter((x) => en(x, desde, ahora)), ahoraS = sol.filter((x) => en(x, desde, ahora));
  const antesC = antes == null ? [] : cot.filter((x) => en(x, antes, desde)), antesS = antes == null ? [] : sol.filter((x) => en(x, antes, desde));
  const aprobada = (x) => x.estado === 'aprobada';
  const monto = (lista) => lista.filter(aprobada).reduce((a, x) => a + num(x.monto), 0);
  const activasCon = (lista) => new Set(lista.map((x) => x.agencia_id));
  const habilitadas = agencias.filter((a) => a.activa);
  const conActividad = habilitadas.filter((a) => activasCon(ahoraC).has(a.id));
  const tramos = dias === 30 ? 10 : 12;

  const kpis = {
    monto: { valor: monto(ahoraS), antes: antes == null ? null : monto(antesS), serie: serie(ahoraS.filter(aprobada), desde, ahora, tramos, (x) => num(x.monto)) },
    solicitudes: { valor: ahoraS.length, antes: antes == null ? null : antesS.length, serie: serie(ahoraS, desde, ahora, tramos, () => 1) },
    cotizaciones: { valor: ahoraC.length, antes: antes == null ? null : antesC.length, serie: serie(ahoraC, desde, ahora, tramos, () => 1) },
    activas: { valor: conActividad.length, de: habilitadas.length, quietas: habilitadas.length - conActividad.length },
  };

  // Una fila por agencia: lo que pasó en el período.
  const filas = agencias.map((a) => {
    const c = ahoraC.filter((x) => x.agencia_id === a.id), s = ahoraS.filter((x) => x.agencia_id === a.id);
    return { id: a.id, nombre: a.nombre, activa: a.activa, cotizaciones: c.length, solicitudes: s.length, aprobadas: s.filter(aprobada).length, monto: monto(s) };
  });

  // Qué hacer hoy (de más a menos urgente).
  const tareas = [];
  const esperando = sol.filter((x) => x.estado === 'pendiente' && ahora - x.ms > HORAS_ESPERA * HORA);
  if (esperando.length) {
    const nombres = [...new Set(esperando.map((x) => agencias.find((a) => a.id === x.agencia_id)?.nombre).filter(Boolean))];
    tareas.push({ tipo: 'espera', texto: `${cuantos(esperando.length, 'solicitud espera', 'solicitudes esperan')} hace más de 24 h`, detalle: nombres.join(' · '), tab: 'solicitudes', boton: 'Ver' });
  }
  for (const f of [...filas].sort((a, b) => b.cotizaciones - a.cotizaciones)) {
    if (!f.activa || f.cotizaciones < MIN_SIN_PEDIDOS || f.solicitudes > 0) continue;
    tareas.push({ tipo: 'sin_pedidos', texto: `${f.nombre} cotizó ${f.cotizaciones} veces y no pidió ninguna`, detalle: 'Conviene llamarlos', chat: f.id, boton: 'Chat' });
    if (tareas.length >= 4) break;
  }
  const ultima = new Map();
  for (const x of cot) ultima.set(x.agencia_id, Math.max(ultima.get(x.agencia_id) || 0, x.ms));
  const quietas = habilitadas.filter((a) => !(ultima.get(a.id) > ahora - DIAS_QUIETA * DIA));
  if (quietas.length) tareas.push({ tipo: 'quietas', texto: `${cuantos(quietas.length, 'agencia sin actividad', 'agencias sin actividad')} hace ${DIAS_QUIETA} días o más`, detalle: quietas.slice(0, 4).map((a) => a.nombre).join(' · ') + (quietas.length > 4 ? ` y ${quietas.length - 4} más` : ''), tab: 'agencias', boton: 'Ver' });

  // Mapa de calor: día de la semana × bloque de dos horas, con las cotizaciones del período.
  const calor = Array.from({ length: 7 }, () => Array(BLOQUES).fill(0));
  let fuera = 0;
  for (const x of ahoraC) {
    const { dia, hora } = localAr(x.ms), b = Math.floor((hora - INICIO_DIA) / LARGO_BLOQUE);
    if (b < 0 || b >= BLOQUES) fuera += 1; else calor[dia][b] += 1;
  }
  let pico = null;
  calor.forEach((fila, d) => fila.forEach((n, b) => { if (n > 0 && (!pico || n > pico.n)) pico = { dia: d, bloque: b, n }; }));

  return {
    dias, hay: ahoraC.length + ahoraS.length > 0, kpis, filas, tareas,
    embudo: filas.filter((f) => f.cotizaciones > 0).sort((a, b) => b.aprobadas - a.aprobadas || b.solicitudes - a.solicitudes || b.cotizaciones - a.cotizaciones),
    ranking: filas.filter((f) => f.monto > 0).sort((a, b) => b.monto - a.monto),
    calor, pico, fuera,
  };
}

// ───────────────────────── Dibujo ─────────────────────────

const MAX_COMPLETO = 5;
const fmtM = (v) => (v >= 1e6 ? `$ ${(Math.round(v / 1e5) / 10).toLocaleString('es-AR')} M` : plata(v));
const entero = (v) => Math.round(v).toLocaleString('es-AR');

/** Cuánto subió o bajó contra el período anterior, en texto y con su flecha. */
export function variacion(valor, antes) {
  if (antes == null) return { texto: 'Desde siempre', clase: 'neutro' };
  if (!antes) return valor ? { texto: 'Sin datos del período anterior', clase: 'neutro' } : { texto: 'Sin movimiento', clase: 'neutro' };
  const p = Math.round(((valor - antes) / antes) * 100);
  if (p === 0) return { texto: '= igual que el período anterior', clase: 'neutro' };
  return { texto: `${p > 0 ? '▲' : '▼'} ${Math.abs(p)} % ${p > 0 ? 'más' : 'menos'} que antes`, clase: p > 0 ? 'sube' : 'baja' };
}

function linea(serieValores) {
  const max = Math.max(...serieValores, 1), n = serieValores.length;
  const pts = serieValores.map((v, i) => `${Math.round((i / (n - 1)) * 100)},${Math.round(20 - (v / max) * 18)}`).join(' ');
  return `<svg class="td-spark" viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="#d4af37" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function tarjeta(titulo, k, formato) {
  const v = variacion(k.valor, k.antes);
  return `<div class="td-kpi"><span class="td-m">${titulo}</span><b class="td-n">${formato(k.valor)}</b><span class="td-v td-${v.clase}">${v.texto}</span>${linea(k.serie)}</div>`;
}

function htmlKpis(T) {
  const a = T.kpis.activas;
  return `<div class="td-grid2">${tarjeta('Monto aprobado', T.kpis.monto, fmtM)}${tarjeta('Solicitudes', T.kpis.solicitudes, entero)}${tarjeta('Cotizaciones', T.kpis.cotizaciones, entero)}
    <div class="td-kpi"><span class="td-m">Agencias activas</span><b class="td-n">${a.valor} de ${a.de}</b><span class="td-v td-neutro">${a.quietas ? `${cuantos(a.quietas, 'sin cotizar', 'sin cotizar')} en el período` : 'Todas cotizaron'}</span></div></div>`;
}

// Íconos de trazo simple (24 × 24), dibujados acá: la app no carga ninguna fuente de íconos.
const TRAZOS = {
  espera: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sin_pedidos: '<path d="M3 7l6 6 4-4 8 8"/><path d="M21 12v5h-5"/>',
  quietas: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  bien: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
};
const ICONOS = { espera: 'amarillo', sin_pedidos: 'rojo', quietas: 'gris', bien: 'verde' };
const icono = (tipo) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAZOS[tipo]}</svg>`;

function htmlTareas(T) {
  const filas = T.tareas.length ? T.tareas : [{ tipo: 'bien', texto: 'Todo al día', detalle: 'No hay solicitudes esperando ni agencias para llamar' }];
  const fila = (x) => {
        const boton = x.chat ? `<button type="button" class="td-ver" data-a="ag-chat-agencia" data-id="${esc(x.chat)}">${x.boton}</button>`
      : x.tab ? `<button type="button" class="td-ver" data-a="ag-tab" data-tab="${x.tab}">${x.boton}</button>` : '';
    return `<li><span class="td-ic td-${ICONOS[x.tipo]}">${icono(x.tipo)}</span><span class="td-cuerpo">${esc(x.texto)}${x.detalle ? `<small>${esc(x.detalle)}</small>` : ''}</span>${boton}</li>`;
  };
  return `<ul class="td-tareas">${filas.map(fila).join('')}</ul>`;
}

function htmlEmbudo(T) {
  const lista = T.embudo.slice(0, MAX_COMPLETO);
  if (!lista.length) return '<p class="td-vacio">Todavía no hay cotizaciones en este período.</p>';
  const max = Math.max(...lista.map((f) => f.cotizaciones), 1);
  const barra = (v, color) => `<rect x="0" y="0" width="${Math.max(v ? 1.5 : 0, Math.round((v / max) * 1000) / 10)}" height="10" rx="2" fill="${color}"/>`;
  const una = (f) => `<div class="td-emb"><div class="td-emb-cab"><span>${esc(f.nombre)}</span><small>${Math.round((f.aprobadas / f.cotizaciones) * 100)} % termina en crédito</small></div>
    ${[[f.cotizaciones, '#5a5a5a'], [f.solicitudes, '#a98a2c'], [f.aprobadas, '#e0b93f']].map(([v, c]) => `<svg viewBox="0 0 100 10" preserveAspectRatio="none" class="td-barra" aria-hidden="true"><rect x="0" y="0" width="100" height="10" rx="2" fill="#262626"/>${barra(v, c)}</svg>`).join('')}
    <small class="td-m">${f.cotizaciones} cotizaron · ${f.solicitudes} pidieron · ${f.aprobadas} aprobadas</small></div>`;
  return `${lista.map(una).join('')}<div class="td-leyenda"><span><i class="td-cuad td-g1"></i>Cotizaron</span><span><i class="td-cuad td-g2"></i>Pidieron</span><span><i class="td-cuad td-g3"></i>Aprobadas</span></div>`;
}

function anillo(pc) {
  const largo = 2 * Math.PI * 15;
  return `<svg class="td-anillo" viewBox="0 0 38 38" role="img" aria-label="${pc} % de las solicitudes aprobadas"><circle cx="19" cy="19" r="15" fill="none" stroke="#2a2a2a" stroke-width="4"/><circle cx="19" cy="19" r="15" fill="none" stroke="#d4af37" stroke-width="4" stroke-dasharray="${Math.round((pc / 100) * largo * 10) / 10} ${Math.round(largo * 10) / 10}" transform="rotate(-90 19 19)"/><text x="19" y="22.5" text-anchor="middle" class="td-pc">${pc}%</text></svg>`;
}

function htmlRanking(T, logos) {
  const lista = T.ranking.slice(0, 3);
  if (!lista.length) return '<p class="td-vacio">Todavía no hay créditos aprobados en este período.</p>';
  const fila = (f, i) => {
    const logo = logos?.[f.id], pc = f.solicitudes ? Math.round((f.aprobadas / f.solicitudes) * 100) : 0;
    return `<li><b class="td-puesto">${i + 1}</b><span class="td-logo">${esLogo(logo) ? `<img src="${logo}" alt="" width="36" height="36">` : esc(iniciales(f.nombre))}</span>
      <span class="td-cuerpo">${esc(f.nombre)}<small>${fmtM(f.monto)} · ${cuantos(f.aprobadas, 'aprobado', 'aprobados')}</small></span>${anillo(pc)}</li>`;
  };
  return `<ol class="td-podio">${lista.map(fila).join('')}</ol><p class="td-nota">El anillo muestra cuántas de cada 100 solicitudes se aprobaron.</p>`;
}

/** De amarillo a naranja y a rojo, según qué tan cerca del máximo está la cifra (0 a 1). */
export function colorCalor(k) {
  const paradas = [[0, [250, 226, 112]], [0.5, [240, 138, 43]], [1, [214, 40, 32]]];
  const x = Math.max(0, Math.min(1, k));
  const [a, b] = x <= 0.5 ? [paradas[0], paradas[1]] : [paradas[1], paradas[2]];
  const f = (x - a[0]) / (b[0] - a[0]);
  return `#${a[1].map((v, i) => Math.round(v + (b[1][i] - v) * f).toString(16).padStart(2, '0')).join('')}`;
}

function htmlCalor(T) {
  const max = Math.max(1, ...T.calor.flat());
  if (!T.calor.flat().some(Boolean)) return '<p class="td-vacio">Todavía no hay cotizaciones para dibujar el mapa.</p>';
  const ancho = 340, izq = 32, alto = 20, sep = 3, topeY = 16;
  const col = (ancho - izq) / BLOQUES;
  const rotulos = Array.from({ length: BLOQUES }, (_, b) => `<text x="${izq + b * col + (col - sep) / 2}" y="10" text-anchor="middle" class="td-eje">${INICIO_DIA + b * LARGO_BLOQUE}-${INICIO_DIA + (b + 1) * LARGO_BLOQUE}</text>`).join('');
  const celdas = T.calor.map((fila, d) => `<text x="0" y="${topeY + d * (alto + sep) + 14}" class="td-eje">${DIAS_SEMANA[d].slice(0, 2)}</text>${fila.map((n, b) => {
    const x = izq + b * col, y = topeY + d * (alto + sep), fondo = n ? colorCalor(n / max) : '#262626';
    return `<g><title>${DIAS_SEMANA[d]} de ${INICIO_DIA + b * LARGO_BLOQUE} a ${INICIO_DIA + (b + 1) * LARGO_BLOQUE} h: ${cuantos(n, 'cotización', 'cotizaciones')}</title><rect x="${x}" y="${y}" width="${col - sep}" height="${alto}" rx="3" fill="${fondo}"/>${n ? `<text x="${x + (col - sep) / 2}" y="${y + 14}" text-anchor="middle" class="td-celda" fill="${n / max > 0.55 ? '#fff' : '#1a1a1a'}">${n}</text>` : ''}</g>`;
  }).join('')}`).join('');
  const alturaTotal = topeY + 7 * (alto + sep);
  const escala = [0, 0.25, 0.5, 0.75, 1].map((k, i) => `<rect x="${i * 14}" y="0" width="14" height="8" fill="${colorCalor(k)}"/>`).join('');
  const pico = T.pico ? `<p class="td-pico"><b>Hora pico:</b> ${DIAS_SEMANA[T.pico.dia].toLowerCase()} de ${INICIO_DIA + T.pico.bloque * LARGO_BLOQUE} a ${INICIO_DIA + (T.pico.bloque + 1) * LARGO_BLOQUE} h (${cuantos(T.pico.n, 'cotización', 'cotizaciones')})</p>` : '';
  return `<svg class="td-calor" viewBox="0 0 ${ancho} ${alturaTotal}" role="img" aria-label="Mapa de calor de las cotizaciones por día y horario">${rotulos}${celdas}</svg>
    <div class="td-escala"><span>Pocas</span><svg viewBox="0 0 70 8" width="70" height="8" aria-hidden="true">${escala}</svg><span>Muchas</span></div>${pico}${T.fuera ? `<p class="td-nota">${cuantos(T.fuera, 'cotización', 'cotizaciones')} fuera de las 8 a 22 h no se dibuja${T.fuera === 1 ? '' : 'n'}.</p>` : ''}`;
}

/** El resumen entero. `T` sale de `calcularTablero`; `logos` es {id de agencia: imagen}. */
export function htmlTablero(T, logos) {
  if (!T) return '<p class="hint m0">Calculando…</p>';
  if (!T.hay) return '<p class="hint m0">Todavía no hay movimiento en este período. Cuando las agencias coticen, acá aparece el resumen.</p>';
  const sec = (titulo, cuerpo) => `<section class="td-sec"><h4>${titulo}</h4>${cuerpo}</section>`;
  return `<div class="td">${sec('Cifras del período', htmlKpis(T))}${sec('Qué hacer hoy', htmlTareas(T))}${sec('Embudo por agencia', htmlEmbudo(T))}${sec('Ranking', htmlRanking(T, logos))}${sec('Cuándo cotizan', htmlCalor(T))}</div>`;
}
