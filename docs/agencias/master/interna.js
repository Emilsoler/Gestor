// Hoja interna de la Mutual (pedido de la persona, 09/12/2026): el papel que se usa adentro de la Mutual para cada crédito.
// Va al final del PDF «Solicitud y recibo» (acompanan.js; hasta el 23/12/2026, en el de los CONTRATOS), en A4 y en papel común, copia del modelo (Excel, hoja carta), cada cosa en su lugar.
// Arriba, el crédito y sus gastos de prenda; abajo, la ficha del asociado, el sobre y la caja, el sello y la cuenta para depositar.
// «Sobre» = sellado + arancel + gestoría (redondeado para arriba al peso, como el modelo); «Caja Coty» = el resto de los gastos.
// Los gastos son los del crédito aprobado: guardados con el crédito (ventas de la Mutual, desde el 09/12/2026) o recalculados
// con los parámetros; si así no dan la cuota aprobada, la pantalla de revisión lo avisa. El N° de socio queda siempre en blanco.
import { simularCredito } from '../../cobranzas/vehiculos.js';
import { gastosDe as gastosMutual } from './mostrador.js?v=20261218a';

let lib = null;
const cargarLib = async () => (lib ||= await import('../../vendor/pdf-lib.js'));

const A4 = [595.28, 841.89];
const MUTUAL_ID = '00000000-0000-0000-0000-000000000000'; // las ventas de la propia Mutual (mostrador y prenda directa)
export const RENGLONES = [['sellado', 'Sellado'], ['arancel', 'Arancel'], ['contratos', 'Contrato / F03'], ['tfb', 'TFB / Cancelacion'], ['envio', 'Envío'], ['gestoria', 'Gestoría'], ['redondeo', 'Redondeo']];

const limpio = (v) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t === '-' ? '' : t; };
// «57076», «57.076», «57.075,84» o 57075.84: los importes escritos a la argentina también se leen bien.
const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let t = String(v ?? '').trim().replace(/[$\s]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t); return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round(num(n) * 100) / 100;
const pesos = (n, dec = 2) => num(n).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fecha = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : ''; };
const conPuntos = (v) => { const d = limpio(v).replace(/\D/g, ''); return d ? Number(d).toLocaleString('es-AR') : ''; };
const cuitLindo = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : limpio(v); };
const ESTADOS = { soltero: 'Soltero/a', casado: 'Casado/a', viudo: 'Viudo/a', divorciado: 'Divorciado/a' };

/** Lo que se guarda con un crédito de la Mutual (datos.gastos): los gastos de prenda tal como los calculó la simulación. */
export function desgloseGastos(sim) {
  if (!sim) return null;
  return { sellado: r2(sim.sellado), arancel: r2(sim.arancel), contratos: r2(sim.contratos), envio: r2(sim.envio), gestoria: r2(sim.gestoria), redondeo: r2(sim.redondeo) };
}

/**
 * Los gastos de prenda de una solicitud (`x`: la fila de solicitudes_credito), con `ajustes` (ajustes_agencias). Si el crédito los
 * trae guardados, esos; si no, se recalculan como los calculó quien lo armó (una agencia: sin gestoría; la Mutual: contratos,
 * envío y gestoría de arranque) y `coincide` dice si así da la cuota aprobada.
 */
export function liquidacionDe(x, ajustes) {
  const pct = { pctSellado: num(ajustes?.gastos?.sellado), pctArancel: num(ajustes?.gastos?.arancel) };
  const g = x?.datos?.gastos;
  if (g && typeof g === 'object' && ['sellado', 'arancel'].every((k) => Number.isFinite(Number(g[k])))) {
    return { ...Object.fromEntries(RENGLONES.map(([k]) => [k, r2(g[k])])), ...pct, coincide: true, guardada: true };
  }
  const mutual = x?.agencia_id === MUTUAL_ID || /^Mutual Bell/.test(String(x?.agencia || ''));
  const base = mutual ? gastosMutual(ajustes) : { ...(ajustes?.gastos || {}), gestoria: 0 };
  const sim = simularCredito({ capital: num(x?.monto), cuotas: num(x?.cuotas), g: base, tasa: num(x?.tasa) });
  const d = desgloseGastos(sim) || {};
  return { ...Object.fromEntries(RENGLONES.map(([k]) => [k, r2(d[k])])), ...pct, coincide: !!sim && Math.abs(sim.cuota - num(x?.cuota)) < 1, guardada: false };
}

/** Total de gastos, sobre y caja, a partir de los renglones (lo escrito a mano manda). */
export function cuentasInternas(l = {}) {
  const v = (k) => r2(l[k]), total = r2(RENGLONES.reduce((a, [k]) => a + v(k), 0));
  const sobre = Math.ceil(v('sellado') + v('arancel') + v('gestoria') - 1e-9);
  return { total, sobre, caja: r2(total - sobre) };
}

/** Lo que va en la hoja, como texto. `p`: los datos de la pantalla de revisión (ver nuevosDatos en prendaforms.js). */
export function datosHojaInterna(p) {
  const d = p.deudor || {}, c = p.conyuge || {}, m = p.asentimiento || {}, dep = p.deposito || {}, l = p.liquidacion || {};
  const cuotas = Math.round(num(p.cuotas)), cuota = num(p.cuota), total = Math.round(cuotas * cuota * 100) / 100;
  const calle = [limpio(d.calle), limpio(d.numero)].filter(Boolean).join(' ');
  const resto = [limpio(d.piso) && `piso ${limpio(d.piso)}`, limpio(d.dep) && `dpto. ${limpio(d.dep)}`].filter(Boolean).join(' ');
  const casado = d.estadoCivil === 'casado', ct = cuentasInternas(l), capital = num(p.monto);
  const tasa = String(p.tasaMensual ?? '').trim() === '' ? '' : `${num(p.tasaMensual).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
  const pct = (n) => (num(n) > 0 ? `${num(n).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%` : '');
  return {
    nombre: limpio(d.nombre), concesionario: limpio(p.concesionario), fecha: fecha(p.fecha), tasa,
    capital: capital ? pesos(capital, 0) : '', cuotas: cuotas ? String(cuotas) : '', cuota: cuota ? pesos(cuota, 0) : '', total: total ? pesos(total, 0) : '',
    renglones: RENGLONES.map(([k, t]) => ({ t, v: r2(l[k]) })), pctSellado: pct(l.pctSellado), pctArancel: pct(l.pctArancel),
    gastos: pesos(ct.total), conCapital: pesos(capital + ct.total), sobre: pesos(ct.sobre), caja: pesos(ct.caja),
    // En la casilla no entran los dos: va el CUIT o CUIL (que ya lleva el DNI adentro) y, si no hay, el DNI.
    dniCuit: cuitLindo(p.cuit) || conPuntos(d.dni), nacimiento: fecha(d.nacimiento), nacionalidad: limpio(d.nacionalidad),
    estadoCivil: ESTADOS[d.estadoCivil] || '', conyuge: casado ? limpio(c.nombre) : '', conyugeDni: casado ? conPuntos(c.dni) : '',
    matrimonioFecha: casado ? fecha(m.fecha) : '', matrimonioLugar: casado ? limpio(m.lugar) : '', actividad: limpio(d.profesion),
    domicilio: calle ? [calle, resto].filter(Boolean).join(', ') : limpio(d.domicilio), localidad: limpio(d.localidad), cp: limpio(d.cp), celular: limpio(p.celular),
    depositar: capital ? pesos(capital) : '', cta: limpio(dep.cta), cbu: limpio(dep.cbu), banco: limpio(dep.banco), alias: limpio(dep.alias),
  };
}

/** Agrega la hoja interna al final del PDF de los contratos (`bytes`) y devuelve el PDF nuevo. */
export async function agregarHojaInterna(bytes, p) {
  const { PDFDocument, StandardFonts, rgb } = await cargarLib();
  const doc = await PDFDocument.load(bytes);
  const [fn, fb, fi] = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique].map((f) => doc.embedFont(f)));
  const x = datosHojaInterna(p), [, H] = A4, negro = rgb(0, 0, 0), blanco = rgb(1, 1, 1);
  const pg = doc.addPage(A4);
  const seguro = (s) => [...String(s)].map((c) => { try { fn.encodeText(c); return c; } catch { return '?'; } }).join('');
  // Un dato largo achica la letra para no salirse de su casilla.
  const texto = (s, px, base, { f = fb, tam = 9.3, max = 500, color = negro } = {}) => {
    const v = seguro(s); if (!v) return;
    let n = tam; while (n > 5 && f.widthOfTextAtSize(v, n) > max) n -= 0.25;
    pg.drawText(v, { x: px, y: H - base, size: n, font: f, color });
  };
  const derecha = (s, borde, base, o = {}) => { const f = o.f || fb, v = seguro(s); texto(v, borde - f.widthOfTextAtSize(v, o.tam || 9.3), base, o); };
  const centrado = (s, medio, base, o = {}) => { const f = o.f || fb, v = seguro(s); texto(v, medio - f.widthOfTextAtSize(v, o.tam || 9.3) / 2, base, o); };
  const fondo = (x1, x2, y1, y2, color) => pg.drawRectangle({ x: x1, y: H - y2, width: x2 - x1, height: y2 - y1, color });
  const marco = (x1, x2, y1, y2, grosor = 0.8) => pg.drawRectangle({ x: x1, y: H - y2, width: x2 - x1, height: y2 - y1, borderColor: negro, borderWidth: grosor });
  const hlinea = (x1, x2, y, grosor = 0.8) => pg.drawLine({ start: { x: x1, y: H - y }, end: { x: x2, y: H - y }, thickness: grosor, color: negro });
  const vlinea = (px, y1, y2, grosor = 0.8) => pg.drawLine({ start: { x: px, y: H - y1 }, end: { x: px, y: H - y2 }, thickness: grosor, color: negro });
  // «$» al principio de la casilla y el importe contra el borde derecho, como en el Excel.
  const importe = (v, pesoX, borde, base, o = {}) => { texto('$', pesoX, base, o); derecha(v, borde, base, o); };
  const AZUL = rgb(0.741, 0.839, 0.933), VERDE = rgb(0.773, 0.878, 0.702), NARANJA = rgb(0.957, 0.69, 0.514), VERDE2 = rgb(0.659, 0.816, 0.553);

  // ── Arriba: el crédito y los gastos de prenda ──
  fondo(56.9, 534.4, 160.1, 210.6, AZUL); fondo(56.9, 534.4, 210.6, 235.8, VERDE); fondo(56.9, 243.4, 235.8, 248.4, NARANJA);
  marco(43, 548.5, 67, 270, 1.5);
  for (const [r, v, base] of [['Nro. Socio', '', 81.2], ['Nombre', x.nombre, 93.8], ['Concesionario', x.concesionario, 106.4]]) {
    texto(r, 58.8, base); texto(v, 162.5, base, { max: 190 });
  }
  hlinea(57, 359.5, 109);
  derecha('Fecha:', 441.7, 106.4); texto(x.fecha, 445.6, 106.4);
  derecha('Tasa:', 441.7, 119.0); texto(x.tasa, 445.6, 119.0);
  texto('Capital', 58.8, 119.0); importe(x.capital, 167, 237.9, 119.0);
  texto('Cantidad de Cuotas', 58.8, 131.6); derecha(x.cuotas, 241.2, 131.6);
  texto('Monto Cuota', 58.8, 144.2); importe(x.cuota, 167, 237.9, 144.2);
  texto('Total Credito', 58.8, 156.8); marco(160, 244, 146.5, 159); importe(x.total, 167, 237.9, 156.8);
  x.renglones.forEach(({ t, v }, i) => {
    const base = 169.4 + i * 12.6;
    texto(String(i + 1), 50.2, base - 0.2, { f: fi, tam: 6.8 });
    texto(t, 58.8, base);
    texto('$', 167, base); derecha(v ? pesos(v) : '-', 237.9, base);
    if (i === 0) texto(x.pctSellado, 245.2, base); if (i === 1) texto(x.pctArancel, 245.2, base);
  });
  fondo(56.9, 243.4, 253.8, 266.5, negro);
  texto('Total Gastos Prenda', 58.8, 263.1, { color: blanco }); importe(x.gastos, 167, 237.9, 263.1, { color: blanco });
  fondo(443.6, 534.4, 253.8, 266.5, VERDE2); importe(x.conCapital, 448.8, 528.9, 263.1);

  // ── Abajo: la ficha del asociado ──
  marco(43, 548.5, 297.5, 516, 1.5);
  texto('Nro. Socio', 58.8, 311.1); texto('Nombre', 58.8, 324.3); texto(x.nombre, 162.5, 324.3, { max: 190 });
  const FILAS = [340.5, 353.5, 366.5, 380, 393, 406.5, 419.5, 432.5, 446, 459, 472.5, 485.5, 498.5, 512];
  for (const y of FILAS) hlinea(y === 432.5 ? 160 : 56.5, 243, y);
  vlinea(56.5, 340.5, 512); vlinea(160, 340.5, 512); vlinea(243, 340.5, 512);
  const celdas = [['DNI / CUIT', x.dniCuit], ['FECHA NAC.', x.nacimiento], ['NACIONALIDAD', x.nacionalidad], ['ESTADO CIVIL', x.estadoCivil], ['CÓNYUGE', x.conyuge], ['DNI / CUIT', x.conyugeDni]];
  celdas.forEach(([r, v], i) => { const base = FILAS[i] + 10.2; texto(r, 58.8, base, { tam: 8.6, max: 99 }); texto(v, 162.5, base, { f: fn, tam: 8.3, max: 78 }); });
  texto('FECHA Y LUGAR DE', 58.8, 429.6, { tam: 8.6, max: 99 }); texto('MATRIMONIO', 58.8, 443.5, { tam: 8.6 });
  texto(x.matrimonioFecha, 162.5, 429.6, { f: fn, tam: 8.3, max: 78 }); texto(x.matrimonioLugar, 162.5, 442.7, { f: fn, tam: 8.3, max: 78 });
  [['ACTIVIDAD', x.actividad], ['DOMICILIO', x.domicilio], ['LOCALIDAD', x.localidad], ['CP', x.cp], ['CEL.', x.celular]]
    .forEach(([r, v], i) => { const base = FILAS[8 + i] + 10.2; texto(r, 58.8, base, { tam: 8.6, max: 99 }); texto(v, 162.5, base, { f: fn, tam: 8.3, max: 78 }); });
  // El crédito, a la derecha.
  const R = [300.5, 314, 327, 340.5, 353.7, 367.5];
  for (const y of R) hlinea(358.5, 534.5, y); vlinea(358.5, 300.5, 367.5); vlinea(443.5, 300.5, 367.5); vlinea(534.5, 300.5, 367.5);
  [['Capital', x.capital, true], ['Q de cuotas', x.cuotas, false], ['Monto cuota', x.cuota, true], ['Total Crédito', x.total, true], ['Gastos', x.gastos, true]]
    .forEach(([r, v, peso], i) => { const base = R[i] + 10.4; texto(r, 361.2, base, { tam: 8.9 }); if (peso) texto('$', 448.8, base, { f: fn, tam: 8.9 }); derecha(v, 529, base, { f: fn, tam: 8.9 }); });
  // Sobre (sellado, arancel y gestoría) y Caja Coty (el resto).
  marco(358.5, 534.5, 380.5, 407, 1.2); hlinea(358.5, 534.5, 394); vlinea(443.5, 380.5, 407);
  centrado('Sobre', 401, 390.3, { tam: 8.9 }); centrado('Caja Coty', 489, 390.3, { tam: 8.9 });
  importe(x.sobre, 365.6, 438.4, 403.5, { f: fn, tam: 8.9 }); importe(x.caja, 449.5, 529, 403.5, { f: fn, tam: 8.9 });
  marco(358.5, 534.5, 460, 513, 1.2); hlinea(358.5, 534.5, 473.5); centrado('Sello', 446.5, 468.7, { f: fn, tam: 8.9 });

  // ── La cuenta para depositar el capital ──
  hlinea(57, 534.5, 573.5, 1.5);
  texto('DEPOSITAR', 163.1, 595.2, { tam: 16 }); texto(x.depositar ? `$ ${x.depositar}` : '', 362, 595.2, { tam: 16, max: 170 });
  const T = [602.5, 630.5, 658, 687.5, 717];
  for (const y of T) hlinea(56.5, 534.5, y); vlinea(56.5, 602.5, 717); vlinea(160, 602.5, 717); vlinea(534.5, 602.5, 717);
  [['CTA', x.cta], ['CBU', x.cbu], ['BANCO', x.banco], ['ALIAS', x.alias]].forEach(([r, v], i) => {
    const base = T[i] + (T[i + 1] - T[i]) / 2 + 3.4;
    centrado(r, 108.3, base, { tam: 9.3 }); texto(v, 170, base, { f: fn, tam: 10, max: 356 });
  });
  return doc.save();
}
