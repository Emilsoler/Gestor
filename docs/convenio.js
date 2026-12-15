// El convenio de reconocimiento de deuda y pago de una ejecución prendaria: de la causa y las cuotas
// del acuerdo salen los datos del Word (modelos/convenio-prendario.docx, el modelo del estudio).
// Sin DOM ni base: se prueba con node.
import { datosDeCausa, partirVehiculo, dniOficio, enLetras, cifra, ordinal } from './oficio.js';

export const MODELO_CONVENIO = 'modelos/convenio-prendario.docx';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
export const fechaLarga = (s) => { const m = ISO.exec(s || ''); return m ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ''; };
const deDMA = (s) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const deLarga = (s) => {
  const m = /(\d{1,2})\s+de\s+([a-z]+)\s+de(?:l)?\s+(\d{4})/i.exec(s || ''), i = m ? MESES.indexOf(m[2].toLowerCase()) : -1;
  return i < 0 ? '' : `${m[3]}-${String(i + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
};
/** Un importe escrito a la argentina ("1.622.110" o "691.940,50") como número; 0 si no lo es. */
const numero = (s) => Number(String(s ?? '').replace(/[$\s.]/g, '').replace(',', '.')) || 0;
const letras = (n) => enLetras(n).toUpperCase();
const pesosLetras = (n) => (n > 0 ? `PESOS ${letras(n)}` : '');
const plata = (n) => (n > 0 ? '$' + cifra(n) : '');

/** El convenio es de prenda: se ofrece en las causas prendarias o con un título de prenda. */
export const esPrendaria = (c) => !!c && (/prend/i.test(c.tipo || '') || (c.titulos || []).some((t) => t.tipo === 'prenda'));

/**
 * Lo que se puede sacar de la causa para los campos del convenio. Son textos editables: lo que la causa no
 * tenga queda vacío y en el Word sale entre corchetes. Las fechas van como "aaaa-mm-dd".
 */
export function datosDeLaCausa(c, hoy) {
  const prendas = (c.titulos || []).filter((t) => t.tipo === 'prenda'), t = prendas[0] || {};
  const d = String(t.descripcion || ''), v = partirVehiculo(t.vehiculo || '');
  const contrato = /contrato de prenda[^.]*?\sdel?\s+(\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\s+de\s+[a-z]+\s+del?\s+\d{4})/i.exec(d)?.[1] || '';
  const cuotas = /(\d+)\s+cuotas\s+de\s+\$\s*([\d.]+(?:,\d+)?)/i.exec(d);
  const mora = +(/mora desde la cuota\s+(\d+)/i.exec(d)?.[1] || 0);
  const interes = ((c.liquidacion || {}).rubros || []).filter((r) => /inter[eé]s/i.test(r.rubro || '') && !/capital/i.test(r.rubro))
    .reduce((a, r) => a + (+r.monto || 0), 0);
  return {
    firma: hoy,
    capital: prendas.length ? cifra(prendas.reduce((a, x) => a + (+x.monto || 0), 0)) : '',
    prestamo: deDMA(contrato) || deLarga(contrato),
    registro: (/\(RPA\s+([^)]+)\)/i.exec(d)?.[1] || '').trim(),
    inscripcion: deDMA(/inscript[oa]\s+el\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(d)?.[1]),
    cuotas_orig: cuotas ? cuotas[1] : '',
    cuota_orig: cuotas ? cuotas[2] : '',
    mora_cuota: mora ? String(mora) : '',
    mora_fecha: t.vence || '',
    cuota1: mora ? mesesAntes(t.vence, mora - 1) : '',
    marca: [v.marca, v.modelo].filter(Boolean).join(' '),
    dominio: v.dominio, motor: v.motor, chasis: v.chasis,
    interes: interes > 0 ? cifra(interes) : '',
    restituye: c.cautelar === 'Vehículo secuestrado' ? 'si' : 'no',
  };
}
function mesesAntes(iso, n) {
  const m = ISO.exec(iso || ''); if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1 - n, 1), tope = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(Math.min(+m[3], tope)).padStart(2, '0')}`;
}

/** "con vencimiento la primera el día …": cómo se paga un rubro, según sus cuotas. */
export function planTexto(cuotas) {
  const xs = [...cuotas].sort((a, b) => String(a.vence).localeCompare(String(b.vence)));
  const n = xs.length, monto = +xs[0]?.monto || 0;
  const fecha = (q) => { const m = ISO.exec(q.vence || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '[vencimiento]'; };
  if (n === 1) return `mediante un único pago de PESOS ${letras(monto)} (${plata(monto)}), con vencimiento el día ${fecha(xs[0])}`;
  const cant = `${letras(n)} (${n}) cuotas`;
  const dias = [];
  for (let i = 1; i < n; i++) dias.push((Date.parse(xs[i].vence) - Date.parse(xs[i - 1].vence)) / 864e5);
  const cada = dias.every((d) => d >= 27 && d <= 32) ? '30' : dias.every((d) => d === 15) ? '15' : dias.every((d) => d === 7) ? '7' : '';
  if (cada && xs.every((q) => +q.monto === monto)) {
    const nombre = cada === '30' ? 'mensuales' : cada === '15' ? 'quincenales' : 'semanales';
    return `mediante el pago de ${cant} ${nombre}, iguales y consecutivas de PESOS ${letras(monto)} (${plata(monto)}), con vencimiento la primera el día ${fecha(xs[0])} y las restantes cada ${cada} días`;
  }
  return `mediante el pago de ${cant} con los siguientes vencimientos: ${xs.map((q) => `${fecha(q)}: ${plata(+q.monto)}`).join('; ')}`;
}

/**
 * Cuánto se paga de capital: siempre lo que suman las cuotas, para que no diga un importe y el plan otro.
 * Se desglosa en capital e interés solo si las dos cifras dan ese mismo total.
 */
function fraseCapital(capital, interes, total) {
  const monto = (n) => `PESOS ${letras(n)} (${plata(n)})`;
  return interes > 0 && Math.abs(capital + interes - total) <= 1
    ? `la suma de ${monto(capital)} con más la suma de ${monto(interes)}, correspondiente al capital e interés reclamado`
    : `la suma total de ${monto(total)}, correspondiente al capital reclamado y sus intereses`;
}

/** Las garantías (fiadores) de un convenio: `gs` (hasta 4); los guardados antes de 14/12/2026 traen una sola, en `g`. */
export const MAX_GARANTES = 4;
export const garantesDe = (conv) => (Array.isArray(conv?.gs) ? conv.gs : conv?.g ? [conv.g] : []).filter(Boolean);

/** DNI de una persona o CUIT de una empresa, como se escribe en el convenio. */
const documento = (s) => (!String(s || '').trim() ? 'DNI N° [DNI]' : /cuit/i.test(s) ? `CUIT N° ${String(s).replace(/cuit\s*(n[°º]\s*)?/i, '').trim()}` : `DNI N° ${dniOficio(s)}`);
const conProvincia = (s) => { const t = String(s || '').trim().replace(/\.+$/, ''); return !t ? '[domicilio]' : /c[oó]rdoba\s*$/i.test(t) && /provincia|,[^,]*,/i.test(t) ? t : `${t}, Provincia de Córdoba`; };

/**
 * Todo lo que lleva el Word. `conv` = { d: campos editados, gs: [{nombre, apellido, dni, domicilio}] } (o `g`, de uno solo).
 * Devuelve { valores, si, repetir } para armarAcuerdo, o { error }.
 */
export function valoresConvenio(c, cuotas, conv, hoy) {
  const d = { ...datosDeLaCausa(c, hoy), ...(conv?.d || {}) };
  const causa = datosDeCausa(c);
  const de = (r) => cuotas.filter((q) => (q.rubro || 'capital') === r);
  const cap = de('capital'), abo = de('abogado'), mar = de('martillero');
  if (!cap.length) return { error: 'El convenio necesita las cuotas de capital' };
  const suma = (xs) => xs.reduce((a, q) => a + (+q.monto || 0), 0);
  const firma = ISO.test(d.firma || '') ? d.firma : hoy;
  const [fa, fm, fd] = firma.split('-').map(Number);

  const dems = (c.demandados || []).filter((x) => String(x.nombre || '').trim());
  if (!dems.length) dems.push({ nombre: c.demandado || '[nombre del deudor]' });
  if (dems.length > 4) return { error: 'El convenio admite hasta 4 demandados: este caso armalo a mano' };
  const nombre = (x) => String(x.nombre || '').trim().toUpperCase();
  const intro = (x) => `${nombre(x)}, ${documento(x.dni)}, con domicilio real en ${conProvincia(x.domicilio)}`;

  const gs = garantesDe(conv);
  if (gs.length > MAX_GARANTES) return { error: `El convenio admite hasta ${MAX_GARANTES} garantes: este caso armalo a mano` };
  const plural = gs.length > 1;
  const gNombre = (x) => `${x.apellido || ''} ${x.nombre || ''}`.trim().toUpperCase();

  const capital = numero(d.capital), interes = numero(d.interes), cuotaOrig = numero(d.cuota_orig), nOrig = parseInt(d.cuotas_orig, 10) || 0;
  const total = Math.round(nOrig * cuotaOrig * 100) / 100;
  const contado = (xs) => xs.length === 1 && (xs[0].estado === 'pagada' || String(xs[0].vence) <= firma);
  const abogado = suma(abo), martillero = suma(mar), hayHon = abogado > 0 || martillero > 0;
  const restituye = d.restituye === 'si';
  let nro = 7;
  const ordG = gs.length ? ordinalClausula(nro++) : '', ordV = restituye ? ordinalClausula(nro++) : '', ordD = ordinalClausula(nro);
  const vehiculo = [d.marca && `marca y modelo ${d.marca}`, d.dominio && `dominio ${d.dominio}`, d.motor && `motor ${d.motor}`, d.chasis && `chasis ${d.chasis}`].filter(Boolean).join(', ');

  const valores = {
    expediente: String(c.expte || '').startsWith('PEND') ? '' : c.expte,
    deudores_intro: dems.map(intro).join('; y '),
    capital_letras: pesosLetras(capital).replace(/^PESOS /, ''), capital: plata(capital),
    prestamo_fecha: fechaLarga(d.prestamo),
    importe_contrato: total > 0 && capital > 0 && Math.abs(total - capital) > 1 ? `el importe de PESOS ${letras(total)} (${plata(total)})` : 'el importe mencionado',
    bien: vehiculo ? `automotor ${vehiculo}.` : '',
    vehiculo_corto: vehiculo,
    cuotas_orig: nOrig ? String(nOrig) : '',
    cuota_orig_letras: cuotaOrig ? letras(cuotaOrig) : '', cuota_orig: plata(cuotaOrig),
    cuota1_fecha: fechaLarga(d.cuota1), mora_cuota: d.mora_cuota, mora_fecha: fechaLarga(d.mora_fecha),
    caratula: `${causa.autos} – ${causa.tipo_oficio}`,
    juzgado: juzgado(c, causa),
    interes_letras: pesosLetras(interes), interes: plata(interes),
    abo_letras: pesosLetras(abogado), abo: plata(abogado),
    mar_letras: pesosLetras(martillero), mar: plata(martillero),
    abo_plan: abo.length ? planTexto(abo) : '', mar_plan: mar.length ? planTexto(mar) : '',
    letra_capital: hayHon ? 'b' : 'a',
    capital_frase: fraseCapital(capital, interes, suma(cap)),
    capital_plan: planTexto(cap),
    ord_garantia: ordG, ord_vehiculo: ordV, ord_domicilios: ordD,
    // La cláusula de fianza: una por garante (cada uno es fiador solidario) y el resto en singular o plural.
    g_art: plural ? 'uno de los' : 'el', g_term: plural ? 'GARANTES' : 'GARANTE', g_el: plural ? 'Los GARANTES' : 'El GARANTE',
    g_renuncia: plural ? 'renuncian' : 'renuncia', g_presta: plural ? 'prestan' : 'presta', g_le: plural ? 'les' : 'le',
    g_dom_term: plural ? 'GARANTES' : 'GARANTE',
    g_dom_texto: gs.map((x) => `${plural ? gNombre(x) + ': ' : ''}${conProvincia(x.domicilio)}.`).join(' '),
    dom_deudor: dems.map((x) => `${dems.length > 1 ? nombre(x) + ': ' : ''}${conProvincia(x.domicilio)}.`).join(' '),
    ejemplares: `${enLetras(dems.length + 1 + gs.length).toLowerCase()} (${dems.length + 1 + gs.length})`, // uno por firmante, el apoderado incluido
    ciudad_firma: causa.ciudad,
    fecha_frase: `${fd === 1 ? 'al primer día' : `a los ${fd} días`} del mes de ${MESES[fm - 1]} de ${enLetras(fa).toLowerCase()}`,
    firma_nombre: nombre(dems[0]), firma_doc: documento(dems[0].dni),
  };
  dems.slice(1).forEach((x, i) => { valores[`firma${i + 2}_nombre`] = nombre(x); valores[`firma${i + 2}_doc`] = documento(x.dni); });
  gs.forEach((x, i) => {
    valores[`g${i + 1}_nombre`] = gNombre(x); valores[`g${i + 1}_doc`] = documento(x.dni); valores[`g${i + 1}_domicilio`] = conProvincia(x.domicilio);
  });

  const si = {
    interes: interes > 0,
    ambos: abogado > 0 && martillero > 0, solo_abo: abogado > 0 && !martillero, solo_mar: martillero > 0 && !abogado,
    abo_contado: abogado > 0 && contado(abo), abo_cuotas: abogado > 0 && !contado(abo),
    mar_contado: martillero > 0 && abogado > 0 && contado(mar), mar_contado_sola: martillero > 0 && !abogado && contado(mar),
    mar_cuotas: martillero > 0 && abogado > 0 && !contado(mar), mar_cuotas_sola: martillero > 0 && !abogado && !contado(mar),
    garantia: gs.length > 0, gar1: gs.length > 0, gar2: gs.length > 1, gar3: gs.length > 2, gar4: gs.length > 3, vehiculo: restituye,
    dem2: dems.length > 1, dem3: dems.length > 2, dem4: dems.length > 3,
  };
  return { valores, si };
}

const ordinalClausula = (n) => ({ 7: 'SÉPTIMA', 8: 'OCTAVA', 9: 'NOVENA' })[n] || ordinal(String(n)).toUpperCase();
function juzgado(c, causa) {
  const nom = String(c.nom || '').replace(/\D/g, '');
  const oep = /^OEP/i.test(c.oficina || '') ? ', Oficina de Ejecuciones Particulares' : '';
  return `Juzgado de 1ª Instancia ${nom ? nom + '°' : '[N°]'} Nominación${oep} de la ciudad de ${causa.ciudad}`;
}

/** Cómo se le dice a la persona cada dato que falta (y cómo queda entre corchetes en el Word). */
export const CAMPOS_CONVENIO = {
  expediente: 'N° de expediente', capital_letras: 'capital en letras', capital: 'capital reclamado', prestamo_fecha: 'fecha del préstamo',
  bien: 'datos del vehículo', vehiculo_corto: 'datos del vehículo',
  cuotas_orig: 'cantidad de cuotas originales', cuota_orig_letras: 'cuota original en letras', cuota_orig: 'cuota original',
  cuota1_fecha: 'vencimiento de la cuota 1', mora_cuota: 'cuota en mora', mora_fecha: 'fecha de la mora',
  g1_nombre: 'nombre de la garantía', g1_doc: 'DNI de la garantía', g1_domicilio: 'domicilio de la garantía',
  g2_nombre: 'nombre de la 2.ª garantía', g3_nombre: 'nombre de la 3.ª garantía', g4_nombre: 'nombre de la 4.ª garantía',
};
