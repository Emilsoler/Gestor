// Solapa «Estadísticas» del panel máster: tres pestañas («Resumen», «Por agencia» y «Ranking»), con columnas y torta con volumen
// dibujadas en SVG (sin librerías ni estilos en línea: la política de seguridad no los deja). Se tocan para ver el detalle.
import { esc, plata, cuantos } from '../../cobranzas/textos.js';
import { htmlTablero } from './tablero.js?v=20261206a';

const SERIES = [['cotizaciones', 'Cotizaciones', 'a'], ['solicitudes', 'Solicitudes', 'b'], ['aprobadas', 'Aprobadas', 'c']];
const PERIODOS = [[30, '30 días'], [90, '90 días'], [null, 'Siempre']];
const PORCIONES = 6; // la torta muestra hasta seis; de ahí en más, las menores van juntas en «Otras»

const parte = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
const fechaHora = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const recorte = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const p = (...puntos) => puntos.map((q) => q.map((v) => Math.round(v * 10) / 10).join(',')).join(' ');
const boton = (a, valor, texto, activo) => `<button type="button" class="es-seg${activo ? ' activo' : ''}" data-a="${a}" ${valor} data-k="${a}${esc(valor)}" aria-pressed="${activo}">${texto}</button>`;

/** El nombre en dos renglones cortos, para ponerlo debajo de las columnas. */
function renglones(nombre) {
  const palabras = String(nombre).split(/\s+/);
  let a = palabras.shift() || '';
  while (palabras.length && `${a} ${palabras[0]}`.length <= 14) a += ` ${palabras.shift()}`;
  return [recorte(a, 15), recorte(palabras.join(' '), 15)];
}

/** Brillos del «plástico» y sombras. Van como atributos del SVG: desde la hoja de estilos no se puede apuntar a ellos. */
const grad = (id, paradas, hacia = 'x2="1" y2="0"') => `<linearGradient id="${id}" ${hacia}>${paradas.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
const BRILLOS = `<defs>${grad('esFrente', [[0, '#000', 0.12], [0.18, '#fff', 0.55], [0.36, '#fff', 0.12], [0.7, '#fff', 0], [1, '#000', 0.2]])}
  ${grad('esAlto', [[0, '#fff', 0.28], [0.5, '#fff', 0], [1, '#000', 0.18]], 'x2="0" y2="1"')}
  ${grad('esReflejo', [[0, '#fff', 0.55], [0.45, '#fff', 0.08], [0.75, '#fff', 0], [1, '#fff', 0.22]], 'x2="0.7" y2="1"')}</defs>`;

/* El gráfico «Por agencia» copia la foto que eligió la persona: columnas de vidrio que suben hacia atrás y a la derecha,
   sobre una hoja de informe con barras impresas y tortas. Atrás, de colores, las cotizaciones; adelante, en dorado las
   solicitudes y en blanco las aprobadas. Los colores van como atributos del SVG (la política no deja estilos en línea). */
const VIDRIO = { rojo: '#c4393f', rosa: '#d4667f', lila: '#bd6ea6', violeta: '#8a67a8', azul: '#4a6cae', verde: '#45ad86', oro: '#e9a83a', blanco: '#e4e1dc' };
const DE_ATRAS = ['rojo', 'rosa', 'lila', 'violeta', 'azul', 'verde'];
const CARA = { izq: 29, der: 41, baja: 15, sube: 11 };
const PASO = 170, TOPE = 300, FONDO = 62;

const tono = (color, hacia, k) => `#${[1, 3, 5].map((i) => { const v = parseInt(color.slice(i, i + 2), 16); return Math.round(v + (hacia - v) * k).toString(16).padStart(2, '0'); }).join('')}`;
const poli = (puntos, relleno, extra = '') => `<polygon points="${p(...puntos)}" fill="${relleno}"${extra}/>`;

/** Una columna: `x` es la arista izquierda, `piso` la esquina de abajo que mira al frente. */
function columna(x, piso, alto, nombre, clase) {
  const base = VIDRIO[nombre], { izq, der, baja, sube } = CARA, y = piso - alto - baja;
  const A = [x, y], B = [x + izq, y + baja], C = [x + izq + der, y + baja - sube], D = [x + der, y - sube];
  const A2 = [x, piso - baja], B2 = [x + izq, piso], C2 = [x + izq + der, piso - sube];
  const cara = (q, color) => `${poli(q, color, ` stroke="${color}" stroke-width="5" stroke-linejoin="round"`)}${poli(q, 'url(#esAlto)')}${poli(q, 'url(#esFrente)')}`;
  const tapa = tono(base, 255, 0.35);
  return `<g class="es3d es-${clase}">${poli([A2, B2, C2, [C2[0] + 34, C2[1] - 4], [B2[0] + 30, B2[1] + 8]], '#000', ' fill-opacity=".14"')}
    ${cara([A, B, B2, A2], tono(base, 0, 0.04))}${cara([B, C, C2, B2], tono(base, 0, 0.14))}
    ${poli([[B[0] + 6, B[1] + alto * 0.45], [C[0], C[1] + alto * 0.15], [C[0], C[1] + alto * 0.4], [B[0] + 6, B[1] + alto * 0.75]], '#fff', ' fill-opacity=".14"')}
    ${poli([A, B, C, D], tapa, ` stroke="${tapa}" stroke-width="5" stroke-linejoin="round"`)}
    ${poli([[A[0] + 7, A[1]], [B[0] + 1, B[1] - 5], [C[0] - 8, C[1]], [D[0] - 1, D[1] + 5]], tono(base, 255, 0.12))}
    <polyline points="${p(A, B, C)}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.5" stroke-linejoin="round"/>
    <line x1="${B[0]}" y1="${B[1] + 3}" x2="${B2[0]}" y2="${Math.max(B[1] + 3, B2[1] - 5)}" stroke="#fff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/></g>`;
}

/** La hoja de informe: el papel inclinado, las barritas impresas y las tortas del costado. Es decorado, no son datos. */
function hoja(W, H, y0, pendiente) {
  const en = (x) => y0 - x * pendiente;
  const papel = poli([[8, en(0) - 150], [W, en(W) - 150], [W, Math.min(H, en(W) + 190)], [90, H]], '#eeedeb');
  const atras = [80, 105, 125, 95, 140, 115].map((h, i) => { const x = 40 + i * 34, y = en(x) - 90; return poli([[x, y], [x + 17, y - 4], [x + 17 + h * 0.28, y + h * 0.7], [x + h * 0.28, y + h * 0.7 + 4]], ['#e8762a', '#d9482b'][i % 2], ' fill-opacity=".8"'); }).join('');
  const impresas = Array.from({ length: Math.max(0, Math.floor((W - 150) / 30)) }, (_, i) => {
    const x = 70 + i * 30; let y = en(x) + 128;
    return [[18 + ((i * 17) % 21), '#f4cc16'], [10 + ((i * 11) % 15), '#ee9a18'], [i % 3 === 2 ? 8 + ((i * 7) % 20) : 0, '#d92d20']].filter(([h]) => h)
      .map(([h, c]) => { const r = poli([[x, y], [x + 21, y - 21 * pendiente], [x + 21 - h * 0.2, y - 21 * pendiente - h], [x - h * 0.2, y - h]], c); y -= h; return r; }).join('');
  }).join('');
  const torta = (cx, cy, rx, ry, partes, dy = 0, oscuro = 0) => partes.map(([de, a, c]) => poli([[cx, cy + dy], ...Array.from({ length: 17 }, (_, k) => { const g = ((de + ((a - de) * k) / 16) * Math.PI) / 180; return [cx + rx * Math.cos(g), cy + dy + ry * Math.sin(g)]; })], tono(c, 0, oscuro), ' stroke="#fff" stroke-width="1"')).join('');
  const verde = [[90, 180, '#e3d92c'], [180, 250, '#8cc63f'], [250, 340, '#e8a030'], [340, 450, '#c8483a']];
  const t = en(W) + 20;
  return `${papel}${atras}${impresas}${torta(W - 55, t - 25, 100, 50, [[180, 255, '#e8862a'], [255, 315, '#f0b62a'], [315, 390, '#d63a2c'], [30, 180, '#e9e22e']])}
    ${torta(W + 5, t + 65, 90, 54, verde, 28, 0.25)}${torta(W + 5, t + 65, 90, 54, verde)}`;
}

function graficoColumnas(filas, elegida) {
  const n = filas.length, sube = n > 1 ? Math.min(40, 130 / (n - 1)) : 40, escalon = Math.min(20, sube / 2);
  const util = n * PASO + 90, W = Math.max(620, util), margen = (W - util) / 2 + 24;
  const y0 = sube * (n - 1) + escalon + FONDO + TOPE + 70, H = y0 + 150, pendiente = sube / PASO;
  const max = Math.max(1, ...filas.flatMap((x) => SERIES.map(([k]) => Number(x[k]))));
  const alto = (v) => (v ? Math.max(18, (v / max) * TOPE) : 6);
  const marca = (x) => `data-a="ag-est-sel-a" data-id="${esc(x.id)}"`;
  const num = (v, x, piso) => `<text class="es-num" x="${x + 35}" y="${piso - alto(v) - CARA.baja - CARA.sube - 9}">${v}</text>`;
  const piezas = filas.map((x, i) => {
    const x0 = margen + i * PASO, piso = y0 - i * sube, esta = x.id === elegida.id, [l1, l2] = renglones(x.nombre);
    const [cot, sol, apr] = SERIES.map(([k]) => Number(x[k]));
    const pa = [x0 + 46, piso - FONDO], ps = [x0, piso], pr = [x0 + 78, piso - escalon];
    const atras = `<g class="es-atras" ${marca(x)}>${columna(pa[0], pa[1], alto(cot), DE_ATRAS[i % DE_ATRAS.length], 'a')}</g>`;
    const frente = `<g class="es-grupo${esta ? ' activo' : ''}" ${marca(x)} data-k="col-${esc(x.id)}" tabindex="0" role="button" aria-pressed="${esta}" aria-label="${esc(x.nombre)}: ${SERIES.map(([k, t]) => `${x[k]} ${t.toLowerCase()}`).join(', ')}">
      <title>${esc(x.nombre)}</title>${columna(ps[0], ps[1], alto(sol), 'oro', 'b')}${columna(pr[0], pr[1], alto(apr), 'blanco', 'c')}
      ${num(cot, ...pa)}${num(sol, ...ps)}${num(apr, ...pr)}
      <rect class="es-rotulo" x="${x0 + 8}" y="${piso + 16}" width="136" height="${l2 ? 46 : 28}" rx="9"/>
      <text class="es-eje" x="${x0 + 76}" y="${piso + 35}">${esc(l1)}</text><text class="es-eje" x="${x0 + 76}" y="${piso + 54}">${esc(l2)}</text></g>`;
    return { atras, frente };
  });
  const atras = piezas.map((q) => q.atras).reverse().join(''), frente = piezas.map((q) => q.frente).join('');
  const colores = DE_ATRAS.map((c, i) => `<rect x="${i * 5}" width="5" height="11" fill="${VIDRIO[c]}"/>`).join('');
  const leyenda = `<span><svg viewBox="0 0 30 11" width="30" height="11" aria-hidden="true">${colores}</svg>Cotizaciones (atrás)</span><span><i class="es-punto es-b"></i>Solicitudes</span><span><i class="es-punto es-c"></i>Aprobadas</span>`;
  return `<div class="es-leyenda">${leyenda}</div><div class="es-cols${n <= 3 ? ' es-pocas' : ''}"><svg viewBox="0 0 ${W} ${H}" width="${Math.round(W * 0.6)}" height="${Math.round(H * 0.6)}">${BRILLOS}<g class="es-papel">${hoja(W, H, y0, pendiente)}</g>${atras}${frente}</svg></div>`;
}

function detalle(filas, x) {
  const i = filas.indexOf(x);
  const flecha = (paso, signo, texto) => { const o = filas[(i + paso + filas.length) % filas.length]; return `<button type="button" class="es-flecha" data-a="ag-est-sel-a" data-id="${esc(o.id)}" data-k="flecha${paso}" aria-label="${texto}"${filas.length < 2 ? ' disabled' : ''}>${signo}</button>`; };
  const dato = (t, v, c) => `<div class="es-mini es-${c}"><b>${v}</b><span>${t}</span></div>`;
  return `<div class="es-detalle" aria-live="polite"><header>${flecha(-1, '‹', 'Agencia anterior')}<div><h4>${esc(x.nombre)}${x.activa ? '' : ' <span class="tag t-mal">Pausada</span>'}</h4>
      <span class="hint">${x.ultima_cotizacion ? `Última cotización: ${esc(fechaHora(x.ultima_cotizacion))}` : 'Nunca cotizó'}</span></div>${flecha(1, '›', 'Agencia siguiente')}</header>
    <div class="es-minis">${SERIES.map(([k, t, c]) => dato(t, Number(x[k]), c)).join('')}${dato('Rechazadas', x.rechazadas, 'n')}${dato('Abiertas', x.abiertas, 'n')}${dato('Avanzan', parte(x.solicitudes, x.cotizaciones), 'n')}</div>
    <p class="es-monto"><span>Monto aprobado</span><b>${plata(x.monto_aprobado)}</b></p></div>`;
}

/** La torta con volumen. `porciones`: [{id, nombre, valor}]; la elegida sale un poco hacia afuera. */
function torta(porciones, total, elegida) {
  const cx = 170, cy = 104, rx = 138, ry = 78, h = 40;
  let desde = -Math.PI / 2;
  const trozos = porciones.map((q, i) => {
    const a = desde, b = a + (q.valor / total) * Math.PI * 2; desde = b;
    return { ...q, i, a, b, m: (a + b) / 2, activa: q.id === elegida };
  });
  const dibujar = (t) => {
    const sale = t.activa && porciones.length > 1 ? 13 : 0, ox = cx + Math.cos(t.m) * sale, oy = cy + Math.sin(t.m) * sale * 0.7;
    const en = (ang, baja = 0) => [ox + Math.cos(ang) * rx, oy + Math.sin(ang) * ry + baja];
    const arco = (de, hasta, baja = 0) => Array.from({ length: 25 }, (_, k) => en(de + ((hasta - de) * k) / 24, baja));
    // Del canto solo se ve la mitad de adelante (ángulos entre 0 y π, y su vuelta siguiente).
    const cantos = [0, Math.PI * 2].map((v) => [Math.max(t.a, v), Math.min(t.b, v + Math.PI)]).filter(([de, hasta]) => hasta > de)
      .map(([de, hasta]) => { const q = p(...arco(de, hasta), ...arco(de, hasta, h).reverse()); return `<polygon class="canto" points="${q}"/><polygon points="${q}" fill="url(#esFrente)"/>`; }).join('');
    const cortes = porciones.length > 1 ? [t.a, t.b].map((ang) => `<polygon class="corte" points="${p([ox, oy], en(ang), en(ang, h), [ox, oy + h])}"/>`).join('') : '';
    const tapa = porciones.length > 1 ? `<polygon class="tapa" points="${p([ox, oy], ...arco(t.a, t.b))}"/>` : `<ellipse class="tapa" cx="${ox}" cy="${oy}" rx="${rx}" ry="${ry}"/>`;
    const brillo = porciones.length > 1 ? `<polygon points="${p([ox, oy], ...arco(t.a, t.b))}" fill="url(#esReflejo)"/>` : `<ellipse cx="${ox}" cy="${oy}" rx="${rx}" ry="${ry}" fill="url(#esReflejo)"/>`;
    const pc = t.valor / total, rotulo = pc >= 0.07 ? `<text class="es-pc" x="${ox + Math.cos(t.m) * rx * (porciones.length > 1 ? 0.62 : 0)}" y="${oy + Math.sin(t.m) * ry * (porciones.length > 1 ? 0.62 : 0) + 5}">${Math.round(pc * 100)} %</text>` : '';
    const abre = `<g class="es-porcion es-p${t.i}${t.activa ? ' activa' : ''}" data-a="ag-est-sel-r" data-id="${esc(t.id)}"><title>${esc(t.nombre)}: ${plata(t.valor)}</title>`;
    return { abajo: `${abre}${cortes}${cantos}</g>`, arriba: `${abre}${tapa}${brillo}${rotulo}</g>` };
  };
  const orden = [...trozos].sort((x, y) => Math.sin(x.m) - Math.sin(y.m));
  const quietos = orden.filter((t) => !t.activa).map(dibujar), activo = orden.filter((t) => t.activa).map(dibujar);
  const capa = (xs) => xs.map((x) => x.abajo).join('') + xs.map((x) => x.arriba).join('');
  const atras = trozos.some((t) => t.activa && Math.sin(t.m) < 0);
  const papel = (giro, x, y, w, alto) => `<g transform="rotate(${giro} ${x + w / 2} ${y + alto / 2})"><rect class="es-hoja" x="${x}" y="${y}" width="${w}" height="${alto}"/>${Array.from({ length: Math.floor((alto - 14) / 9) }, (_, i) => `<line class="es-renglon" x1="${x + 10}" y1="${y + 12 + i * 9}" x2="${x + w - 10 - ((i * 37) % 60)}" y2="${y + 12 + i * 9}"/>`).join('')}<rect class="es-impresa es-p1" x="${x + 10}" y="${y + alto - 22}" width="${w * 0.6}" height="4"/></g>`;
  return `<svg class="es-torta" viewBox="0 0 340 264" role="img" aria-label="Reparto del monto aprobado entre las agencias">${BRILLOS}<g class="es-papel">${papel(-9, 6, 108, 190, 130)}${papel(7, 140, 92, 188, 150)}</g><ellipse class="es-sombra" cx="${cx + 10}" cy="${cy + h + 10}" rx="${rx}" ry="${ry}"/>${atras ? capa(activo) + capa(quietos) : capa(quietos) + capa(activo)}</svg>`;
}

function vistaRanking(filas, E) {
  const con = filas.filter((x) => Number(x.monto_aprobado)).sort((a, b) => b.monto_aprobado - a.monto_aprobado);
  if (!con.length) return '<p class="hint m0">Todavía no hay montos aprobados en este período.</p>';
  const total = con.reduce((a, x) => a + Number(x.monto_aprobado), 0), creditos = con.reduce((a, x) => a + x.aprobadas, 0);
  const juntas = con.length > PORCIONES ? con.slice(PORCIONES - 1) : [];
  const porciones = (juntas.length ? con.slice(0, PORCIONES - 1) : con).map((x) => ({ id: x.id, nombre: x.nombre, valor: Number(x.monto_aprobado) }));
  if (juntas.length) porciones.push({ id: 'otras', nombre: 'Otras agencias', valor: juntas.reduce((a, x) => a + Number(x.monto_aprobado), 0) });
  const elegida = con.find((x) => x.id === E.selR) || (E.selR === 'otras' && juntas.length ? null : con[0]);
  const enTorta = !elegida || juntas.includes(elegida) ? 'otras' : elegida.id;
  const lectura = elegida
    ? `<span>${con.indexOf(elegida) + 1}.º · ${esc(elegida.nombre)}</span><b>${plata(elegida.monto_aprobado)}</b><small>${parte(Number(elegida.monto_aprobado), total)} del total · ${cuantos(elegida.aprobadas, 'crédito', 'créditos')}</small>`
    : `<span>Otras ${juntas.length} agencias</span><b>${plata(porciones.at(-1).valor)}</b><small>${parte(porciones.at(-1).valor, total)} del total</small>`;
  const lista = con.map((x, i) => {
    const esta = elegida === x;
    return `<li><button type="button" class="es-puesto${esta ? ' activo' : ''}" data-a="ag-est-sel-r" data-id="${esc(x.id)}" data-k="puesto-${esc(x.id)}" aria-pressed="${esta}">
      <i class="es-medalla es-m${Math.min(i, 3)}">${i + 1}</i><span><i class="es-punto es-p${Math.min(i, juntas.length ? PORCIONES - 1 : PORCIONES)}"></i>${esc(x.nombre)}</span><b>${plata(x.monto_aprobado)}</b></button></li>`;
  }).join('');
  return `<p class="es-total"><span>Total aprobado</span><b>${plata(total)}</b><small>en ${cuantos(creditos, 'crédito', 'créditos')}</small></p>
    <div class="es-dos"><div>${torta(porciones, total, enTorta)}<div class="es-lectura" aria-live="polite">${lectura}</div></div><ol class="es-ranking">${lista}</ol></div>`;
}

function vistaAgencias(filas, E) {
  const orden = [...filas].sort((a, b) => b.cotizaciones - a.cotizaciones || b.solicitudes - a.solicitudes || a.nombre.localeCompare(b.nombre));
  const mueve = (x) => SERIES.some(([k]) => Number(x[k]));
  const con = orden.filter(mueve).reverse(), sin = orden.filter((x) => !mueve(x)); // de menor a mayor: el gráfico sube hacia la derecha
  const elegida = con.find((x) => x.id === E.selA) || con.at(-1);
  const tabla = orden.map((x) => `<tr><td><b>${esc(x.nombre)}</b></td>${[x.cotizaciones, x.solicitudes, x.aprobadas, x.rechazadas, x.abiertas, parte(x.solicitudes, x.cotizaciones), plata(x.monto_aprobado)].map((v) => `<td class="num">${v}</td>`).join('')}</tr>`).join('');
  return `${con.length ? `${graficoColumnas(con, elegida)}<p class="hint m0 centro">Tocá una agencia para ver su detalle.</p>${detalle(con, elegida)}` : '<p class="hint m0">Ninguna agencia tuvo movimiento en este período.</p>'}
    ${sin.length ? `<p class="hint m0">Sin movimiento: ${sin.map((x) => esc(x.nombre)).join(', ')}.</p>` : ''}
    <details class="ag-est-det" data-est${E.abierto ? ' open' : ''}><summary>Ver la tabla completa</summary>
      <div class="ag-tabla"><table class="tabla"><thead><tr><th>Agencia</th>${['Cotizaciones', 'Solicitudes', 'Aprobadas', 'Rechazadas', 'Abiertas', 'Cotiz. → solicitud', 'Monto aprobado'].map((t) => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>${tabla}</tbody></table></div>
      <p class="hint m0">Las solicitudes se cuentan por la fecha en que la agencia las mandó.</p></details>`;
}

export function htmlEstadisticas(E = {}, ctx = {}) {
  const filas = E.filas || [], vista = ['agencia', 'ranking'].includes(E.vista) ? E.vista : 'resumen';
  const pestanas = [['resumen', 'Resumen'], ['agencia', 'Por agencia'], ['ranking', 'Ranking']].map(([v, t]) => boton('ag-est-vista', `data-vista="${v}"`, t, vista === v)).join('');
  const periodos = PERIODOS.map(([d, t]) => boton('ag-est-dias', `data-dias="${d ?? ''}"`, t, E.dias === d)).join('');
  const resumen = E.errorTablero ? `<p class="aviso-chico" role="alert">${esc(E.errorTablero)}</p>` : htmlTablero(E.tablero, ctx.logos);
  const cuerpo = vista === 'resumen' ? resumen : E.error ? `<p class="aviso-chico" role="alert">${esc(E.error)}</p>` : !E.filas ? '<p class="hint m0">Calculando…</p>'
    : !filas.length ? '<p class="hint m0">Todavía no hay agencias.</p>' : vista === 'ranking' ? vistaRanking(filas, E) : vistaAgencias(filas, E);
  return `<section class="card es"><div class="card-cab"><h3>Estadísticas</h3></div>
    <div class="es-barra-seg es-vistas">${pestanas}</div><div class="es-barra-seg es-periodos">${periodos}</div>${cuerpo}</section>`;
}
