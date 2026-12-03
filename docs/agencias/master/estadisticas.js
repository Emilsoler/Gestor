// Solapa «Estadísticas» del panel máster: dos pestañas («Por agencia» y «Ranking»), con columnas y torta con volumen
// dibujadas en SVG (sin librerías ni estilos en línea: la política de seguridad no los deja). Se tocan para ver el detalle.
import { esc, plata, cuantos } from '../../cobranzas/textos.js';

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

/** Una columna con volumen: sombra, frente, costado, tapa y brillos. */
function columna(x, base, ancho, alto, clase) {
  const d = 11, y = base - alto;
  const frente = `x="${x}" y="${y}" width="${ancho}" height="${alto}"`;
  const lado = p([x + ancho, y], [x + ancho + d, y - d], [x + ancho + d, base - d], [x + ancho, base]);
  const tapa = p([x, y], [x + d, y - d], [x + ancho + d, y - d], [x + ancho, y]);
  return `<g class="es3d es-${clase}"><polygon class="es-sombra" points="${p([x, base], [x + ancho, base], [x + ancho + 24, base - 10], [x + 18, base - 10])}"/>
    <rect class="cara" ${frente}/><rect ${frente} fill="url(#esFrente)"/><rect ${frente} fill="url(#esAlto)"/>
    <polygon class="lado" points="${lado}"/><polygon points="${lado}" fill="url(#esAlto)"/>
    <polygon class="tapa" points="${tapa}"/><polygon class="filo" points="${tapa}"/></g>`;
}

/** El «piso» de las columnas: una hoja de informe vista en perspectiva, con renglones y barritas impresas. */
function hoja(W, base) {
  const arriba = base - 20, abajo = base + 16;
  const lineas = [-12, -4, 4, 11].map((d) => `<line class="es-renglon" x1="0" y1="${base + d}" x2="${W}" y2="${base + d - 3}"/>`).join('');
  const barritas = Array.from({ length: Math.floor(W / 13) }, (_, i) => { const h = 3 + ((i * 7) % 11); return `<rect class="es-impresa es-p${[2, 1, 4][i % 3]}" x="${6 + i * 13}" y="${abajo - 1 - h}" width="6" height="${h}"/>`; }).join('');
  return `<polygon class="es-hoja" points="${p([8, arriba], [W, arriba], [W - 8, abajo], [0, abajo])}"/>${lineas}${barritas}`;
}

function graficoColumnas(filas, elegida) {
  const grupo = Math.max(116, Math.floor(320 / filas.length)), W = grupo * filas.length, base = 222, tope = 180, H = 276;
  const max = Math.max(1, ...filas.flatMap((x) => SERIES.map(([k]) => Number(x[k]))));
  const grupos = filas.map((x, i) => {
    const x0 = i * grupo, ini = x0 + (grupo - 89) / 2, esta = x.id === elegida.id, [l1, l2] = renglones(x.nombre);
    const columnas = SERIES.map(([k, , c], j) => {
      const v = Number(x[k]), alto = v ? Math.max(4, (v / max) * tope) : 1, cx = ini + j * 27;
      return `${columna(cx, base, 24, alto, c)}<text class="es-num" x="${cx + 17}" y="${base - alto - 16}">${v}</text>`;
    }).join('');
    return `<g class="es-grupo${esta ? ' activo' : ''}" data-a="ag-est-sel-a" data-id="${esc(x.id)}" data-k="col-${esc(x.id)}" tabindex="0" role="button" aria-pressed="${esta}" aria-label="${esc(x.nombre)}: ${SERIES.map(([k, t]) => `${x[k]} ${t.toLowerCase()}`).join(', ')}">
      <title>${esc(x.nombre)}</title><rect class="es-fondo" x="${x0 + 3}" y="2" width="${grupo - 6}" height="${H - 4}" rx="12"/>${columnas}
      <text class="es-eje" x="${x0 + grupo / 2}" y="${base + 32}">${esc(l1)}</text><text class="es-eje" x="${x0 + grupo / 2}" y="${base + 46}">${esc(l2)}</text></g>`;
  }).join('');
  const leyenda = SERIES.map(([, t, c]) => `<span><i class="es-punto es-${c}"></i>${t}</span>`).join('');
  return `<div class="es-leyenda">${leyenda}</div><div class="es-cols"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${BRILLOS}<g class="es-papel">${hoja(W, base)}</g>${grupos}</svg></div>`;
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
  const con = orden.filter(mueve), sin = orden.filter((x) => !mueve(x));
  const elegida = con.find((x) => x.id === E.selA) || con[0];
  const tabla = orden.map((x) => `<tr><td><b>${esc(x.nombre)}</b></td>${[x.cotizaciones, x.solicitudes, x.aprobadas, x.rechazadas, x.abiertas, parte(x.solicitudes, x.cotizaciones), plata(x.monto_aprobado)].map((v) => `<td class="num">${v}</td>`).join('')}</tr>`).join('');
  return `${con.length ? `${graficoColumnas(con, elegida)}<p class="hint m0 centro">Tocá una agencia para ver su detalle.</p>${detalle(con, elegida)}` : '<p class="hint m0">Ninguna agencia tuvo movimiento en este período.</p>'}
    ${sin.length ? `<p class="hint m0">Sin movimiento: ${sin.map((x) => esc(x.nombre)).join(', ')}.</p>` : ''}
    <details class="ag-est-det" data-est${E.abierto ? ' open' : ''}><summary>Ver la tabla completa</summary>
      <div class="ag-tabla"><table class="tabla"><thead><tr><th>Agencia</th>${['Cotizaciones', 'Solicitudes', 'Aprobadas', 'Rechazadas', 'Abiertas', 'Cotiz. → solicitud', 'Monto aprobado'].map((t) => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>${tabla}</tbody></table></div>
      <p class="hint m0">Las solicitudes se cuentan por la fecha en que la agencia las mandó.</p></details>`;
}

export function htmlEstadisticas(E = {}) {
  const filas = E.filas || [], vista = E.vista === 'ranking' ? 'ranking' : 'agencia';
  const pestanas = [['agencia', 'Por agencia'], ['ranking', 'Ranking']].map(([v, t]) => boton('ag-est-vista', `data-vista="${v}"`, t, vista === v)).join('');
  const periodos = PERIODOS.map(([d, t]) => boton('ag-est-dias', `data-dias="${d ?? ''}"`, t, E.dias === d)).join('');
  const cuerpo = E.error ? `<p class="aviso-chico" role="alert">${esc(E.error)}</p>` : !E.filas ? '<p class="hint m0">Calculando…</p>'
    : !filas.length ? '<p class="hint m0">Todavía no hay agencias.</p>' : vista === 'ranking' ? vistaRanking(filas, E) : vistaAgencias(filas, E);
  return `<section class="card es"><div class="card-cab"><h3>Estadísticas</h3></div>
    <div class="es-barra-seg es-vistas">${pestanas}</div><div class="es-barra-seg es-periodos">${periodos}</div>${cuerpo}</section>`;
}
