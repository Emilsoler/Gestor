// La cuenta de la causa: capital, gastos y honorarios con sus intereses, las órdenes de pago,
// los embargos, los saldos y cuándo toca actualizar la planilla. Sale de la columna `liquidacion`
// (ver liquidacion.js). No toca la red. El CSP no admite estilos en línea: las barras son SVG.
import { liqNormal, liqCalc, importe, pesos, enCelda, r2 } from './liquidacion.js';

const GRUPOS = [['cap', 'CAPITAL', /capital/i], ['gas', 'GASTOS', /gasto/i], ['hon', 'HONORARIOS', /honorario/i]];
const grupoDe = (r) => (/honorario/i.test(r.rubro) ? 'hon' : /gasto/i.test(r.rubro) ? 'gas' : /capital/i.test(r.rubro) ? 'cap' : 'otro');
const esInteres = (r) => /^inter/i.test(r.rubro);
const dma = (iso) => (iso ? iso.split('-').reverse().join('/') : 'sin fecha');
const jusTxt = (n) => `${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} JUS`;
const suma = (xs, f) => r2(xs.reduce((a, x) => a + (+f(x) || 0), 0));

/** Seis meses después de una fecha; si el mes de llegada es más corto, su último día. */
export function seisMeses(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + 6, 0)).getUTCDate();
  return new Date(Date.UTC(a, m + 5, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

export function cuenta(liq, hoy) {
  const l = liqNormal(JSON.parse(JSON.stringify(liq)));
  const pagos = [...l.pagos].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const total = (p) => suma(Object.values(p.imp), (v) => v);
  const cobradas = pagos.filter((p) => !p.pendiente);
  const ultima = cobradas.filter((p) => p.fecha).at(-1) || null;
  const desde = ultima?.fecha || l.fecha || '';
  const vence = desde ? seisMeses(desde) : '';
  const dias = vence ? Math.round((Date.parse(vence) - Date.parse(hoy)) / 864e5) : null;

  // Cada embargo se va consumiendo en orden con lo retenido: lo cobrado más lo que está en la cuenta.
  const embargos = l.embargos?.length ? l.embargos : (+l.embargo ? [{ fecha: '', monto: +l.embargo }] : []);
  const retenido = r2(suma(cobradas, total) + (+l.enCuenta || 0));
  let resto = retenido;
  const tanques = embargos.map((e) => { const usado = r2(Math.min(resto, +e.monto || 0)); resto = r2(resto - usado); return { ...e, usado, libre: r2((+e.monto || 0) - usado) }; });
  const k = liqCalc(l), embargado = suma(embargos, (e) => e.monto);
  return { l, pagos, total, ultima, vence, dias, tanques, k, embargado, ampliar: r2(Math.max(0, k.tot - embargado)) };
}

function tarjeta(q, [clave, titulo]) {
  const rs = q.l.rubros.filter((r) => grupoDe(r) === clave && (+r.monto || +r.jus));
  if (!rs.length) return '';
  const de = (xs, f) => suma(xs, f);
  const cap = rs.filter((r) => !esInteres(r)), int = rs.filter(esInteres);
  const monto = de(rs, (r) => r.monto), pagado = de(rs, (r) => r.pagado);
  const sal = (xs) => de(xs, (r) => r.monto - r.pagado);
  const enJus = rs.some((r) => r.jus) && q.l.vj ? jusTxt(sal(rs) / q.l.vj) : '';
  const pct = monto ? Math.min(100, Math.round((pagado / monto) * 100)) : 0;
  return `<section class="ct-rub ct-${clave}"><h3>${titulo}</h3>
   <p class="ct-linea"><span>Planilla</span><b>${pesos(monto)}</b></p>
   <p class="ct-linea ct-det"><span>${titulo.toLowerCase()} + intereses</span><span>${pesos(de(cap, (r) => r.monto))} + ${pesos(de(int, (r) => r.monto))}</span></p>
   <p class="ct-linea"><span>Imputado por OP</span><b>${pesos(pagado)}</b></p>
   <svg class="ct-barra" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${pct}% imputado"><rect class="ct-fondo" width="100" height="6"/><rect class="ct-lleno" width="${pct}" height="6"/></svg>
   <div class="ct-dos"><div><span>${titulo.toLowerCase()}</span><b>${pesos(sal(cap))}</b></div><div><span>Intereses</span><b>${pesos(sal(int))}</b></div></div>
   <div class="ct-saldo"><span>Saldo</span><strong>${pesos(sal(rs))}</strong>${enJus ? `<small>${enJus}</small>` : ''}</div></section>`;
}

function recibos(q, esc) {
  const acum = {};
  return q.pagos.map((p) => {
    const partes = q.l.rubros.filter((r) => +p.imp[r.id]);
    partes.forEach((r) => { acum[r.id] = r2((acum[r.id] || 0) + +p.imp[r.id]); });
    const quedan = GRUPOS.filter(([g]) => partes.some((r) => grupoDe(r) === g))
      .map(([g, t]) => `${pesos(suma(q.l.rubros.filter((r) => grupoDe(r) === g), (r) => r.monto - (acum[r.id] || 0)))} de ${t.toLowerCase()}`).join(' · ');
    return `<article class="ct-op${p.pendiente ? ' ct-pend' : ''}"><div class="ct-fecha"><b>${dma(p.fecha)}</b><span>${p.op ? 'OP ' + esc(p.op) : 'sin número'}</span></div>
     <div class="ct-cuerpo"><strong>${pesos(q.total(p))}</strong><p>${partes.map((r) => `${esc(r.rubro)} ${pesos(p.imp[r.id])}`).join(' · ')}</p><p class="ct-quedan">Quedan ${quedan}</p></div>
     <div class="ct-sello">${p.pendiente ? 'PENDIENTE' : 'COBRADA'}</div></article>`;
  }).join('') || '<p class="ct-vacio">Todavía no hay órdenes de pago.</p>';
}

/** Los períodos con distinto capital: desde la planilla, cada orden de pago abre uno nuevo. */
function tramos(q) {
  if (!q.l.fecha) return '';
  const bases = GRUPOS.map(([g]) => q.l.rubros.filter((r) => grupoDe(r) === g && !esInteres(r)));
  const saldoA = (rs, hasta) => suma(rs, (r) => r.monto - suma(q.pagos.slice(0, hasta), (p) => p.imp[r.id]));
  let i = q.pagos.filter((p) => p.fecha && p.fecha <= q.l.fecha).length, ini = q.l.fecha;
  const filas = [];
  for (; i <= q.pagos.length; i++) {
    const p = q.pagos[i];
    const fin = p ? (p.pendiente ? 'cobro de la OP pendiente' : dma(p.fecha)) : 'actualización';
    filas.push(`<tr><th scope="row">${ini.includes('-') ? dma(ini) : ini} → ${fin}</th>${bases.map((rs) => `<td>${pesos(saldoA(rs, i))}</td>`).join('')}</tr>`);
    if (p) ini = p.pendiente ? 'cobro pendiente' : p.fecha;
  }
  return `<h2 class="ct-titulo">INTERESES QUE CORREN</h2><div class="ct-tabla"><table><tr><th>Período</th><th>Sobre capital</th><th>Sobre gastos</th><th>Sobre honorarios</th></tr>${filas.join('')}</table></div>`;
}

function datos(q, esc, abierto) {
  const l = q.l, hon = l.rubros.filter((r) => grupoDe(r) === 'hon');
  const campo = (id, etiqueta, valor, extra = 'inputmode="decimal"') => `<label class="f">${etiqueta}<input id="${id}" value="${esc(valor)}" ${extra}></label>`;
  const embargos = [...(l.embargos?.length ? l.embargos : (+l.embargo ? [{ fecha: '', monto: l.embargo }] : [])), { fecha: '', monto: 0 }];
  return `<details class="ct-datos"${abierto ? ' open' : ''}><summary>Cargar embargos, saldo de la cuenta y JUS</summary>
   <div class="grid2">${embargos.map((e, i) => campo('ct_ef' + i, `Embargo ${i + 1}: fecha`, e.fecha, 'type="date"') + campo('ct_em' + i, `Embargo ${i + 1}: monto`, enCelda(e.monto))).join('')}
   ${campo('ct_cuenta', 'Saldo en la cuenta judicial ($)', enCelda(l.enCuenta))}${campo('ct_vj', 'Valor del JUS hoy ($)', enCelda(l.vj))}
   ${hon.map((r, i) => campo('ct_j' + i, `${esc(r.rubro)}: cantidad de JUS`, r.jus ? String(r.jus).replace('.', ',') : '')).join('')}
   ${q.pagos.map((p, i) => `${campo('ct_pv' + i, `OP ${esc(p.op || i + 1)}: JUS de ese día ($)`, enCelda(p.vj))}<label class="ct-marca"><input type="checkbox" id="ct_pp${i}"${p.pendiente ? ' checked' : ''}> OP ${esc(p.op || i + 1)} pendiente de cobro</label>`).join('')}</div>
   <div class="actions"><button class="btn small" data-act="ctaplicar">Aplicar</button><button class="btn small primary" data-act="plsave">Guardar</button></div></details>`;
}

/** Pasa lo cargado en «datos» a la liquidación. */
export function leerCuenta(l, doc = document) {
  const el = (id) => doc.getElementById(id);
  if (!el('ct_cuenta')) return;
  const embargos = [];
  for (let i = 0; el('ct_em' + i); i++) { const monto = importe(el('ct_em' + i).value); if (monto > 0) embargos.push({ fecha: el('ct_ef' + i).value, monto }); }
  l.embargos = embargos; l.embargo = suma(embargos, (e) => e.monto);
  l.enCuenta = importe(el('ct_cuenta').value); l.vj = importe(el('ct_vj').value);
  l.rubros.filter((r) => grupoDe(r) === 'hon').forEach((r, i) => {
    const n = Number(el('ct_j' + i).value.trim().replace(',', '.'));
    if (n > 0) r.jus = n; else delete r.jus;
  });
  [...l.pagos].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).forEach((p, i) => {
    const v = importe(el('ct_pv' + i).value); if (v > 0) p.vj = v; else delete p.vj;
    if (el('ct_pp' + i).checked) p.pendiente = true; else delete p.pendiente;
  });
  liqNormal(l);
}

export function cuentaHtml(liq, hoy, esc, abierto) {
  const q = cuenta(liq, hoy);
  const reloj = q.vence ? `<div class="ct-reloj${q.dias <= 15 ? ' ct-urge' : ''}">${q.dias < 0 ? 'Actualización vencida hace' : 'Actualizar planilla en'}<b>${Math.abs(q.dias)} días</b>${dma(q.vence)} · ${q.ultima ? 'última OP ' + dma(q.ultima.fecha) : 'desde la planilla'}</div>` : '';
  const emb = q.tanques.map((e, i) => {
    const pct = e.monto ? Math.round((e.usado / e.monto) * 100) : 0;
    return `<div class="ct-emb"><svg class="ct-tanque" viewBox="0 0 40 100" preserveAspectRatio="none" role="img" aria-label="${pct}% retenido"><rect class="ct-fondo" width="40" height="100"/><rect class="ct-oro" y="${100 - pct}" width="40" height="${pct}"/></svg>
     <div><h3>Embargo ${i + 1}${e.fecha ? ' · ' + dma(e.fecha) : ''}</h3><p class="ct-grande">${pesos(e.monto)}</p><p>Retenido: ${pesos(e.usado)}</p><p><b>Disponible: ${pesos(e.libre)}</b></p></div></div>`;
  }).join('') || '<p class="ct-vacio">Sin embargos cargados.</p>';
  return `<div class="ct">${reloj}<div class="ct-grilla">${GRUPOS.map((g) => tarjeta(q, g)).join('')}</div>
   <h2 class="ct-titulo">ÓRDENES DE PAGO</h2>${recibos(q, esc)}
   <h2 class="ct-titulo">EMBARGOS</h2><div class="ct-grilla">${emb}</div>
   <h2 class="ct-titulo">SALDOS</h2><div class="ct-final">
    <p class="ct-linea"><span>Total de la planilla</span><b>${pesos(q.k.tot)}</b></p><p class="ct-linea"><span>Imputado por OP</span><b>${pesos(q.k.pag)}</b></p>
    <p class="ct-linea"><span><b>Saldo que se debe</b></span><b>${pesos(q.k.saldo)}</b></p><p class="ct-linea"><span>Total embargado</span><b>${pesos(q.embargado)}</b></p>
    ${q.ampliar ? `<div class="ct-alerta">AMPLIAR EMBARGO EN<b>${pesos(q.ampliar)}</b></div>` : '<p class="ct-quedan">El embargo cubre la planilla.</p>'}</div>
   ${tramos(q)}${datos(q, esc, abierto)}</div>`;
}
