// Sellos preimpresos (pedido de la persona del 21/12/2026): en la PRENDA (Formulario 03), los CONTRATOS (frente y dorso, original
// y copia) y el asentimiento conyugal salen impresos, en los lugares donde antes se ponían a mano con sello de goma, los de quienes
// firman y certifican por la Mutual. Solo el texto del sello: la firma la pone la persona.
//
// Los nombres y DNI NO están en el código (el repositorio es público): salen de ajustes_agencias.firmantes (panel máster →
// Parámetros → «Firmas de las hojas del contrato»): `certifican[0]` es quien certifica a la izquierda (Malbrán), `certifican[1]` la
// segunda persona (Variegati) y `presidente`, quien firma por la Mutual. Lo que falte queda en puntos, para completar a mano.
//
// Las posiciones (milímetros desde el borde de arriba a la izquierda de cada hoja oficial, al CENTRO de cada sello) están
// tomadas de las fotos de los formularios sellados, sin escaneo en blanco: son aproximadas hasta probarlas en una impresión.
import { firmantesDe } from './anexos.js?v=20261218a';

let lib = null;
const cargarLib = async () => (lib ||= await import('../../vendor/pdf-lib.js'));
const MM = 72 / 25.4, PUNTOS = '..............................';

/** Dónde va cada sello: [cuál, giro en grados (90 = se lee de abajo hacia arriba, en el margen izquierdo), x, y en mm, letra (opcional)]. */
export const SELLOS = {
  f03: [['constanza', 90, 19.3, 82.5], ['certifica', 90, 21.3, 144.7], ['malbran', 90, 21.3, 194.8], ['mutual', 0, 77.0, 206.6, 6]], // medido el 24/12/2026 sobre el papel oficial: los del margen, 1 cm más adentro que en la primera impresión; el de la Mutual, dentro del recuadro «F»
  contrato: [['constanza', 90, 14, 46], ['certifica', 90, 15, 98], ['malbran', 90, 15, 148]],
  dorso: [['mutual', 0, 57, 159], ['malbran', 0, 31, 309], ['certifica', 0, 85, 309], ['constanza', 0, 177, 309]],
  asentimiento: [['malbran', 0, 59, 0], ['constanza', 0, 151, 0]], // la altura la da la raya de firma (ver armarAsentimiento)
};

const unSello = (clave, F) => {
  const [m, c] = F.certifican, pr = F.presidente;
  const persona = (x) => [x.nombre || PUNTOS, `DNI ${x.dni || PUNTOS}`];
  if (clave === 'malbran') return { lineas: persona(m), tam: 8.5 };
  if (clave === 'constanza') return { lineas: persona(c), tam: 8.5 };
  if (clave === 'mutual') return { lineas: ['Asociación Mutual Bell', 'CUIT 30-62154758-1', 'Bv. Colón 135 - BELL VILLE', pr.nombre || PUNTOS, pr.cargo || 'Presidente', `DNI ${pr.dni || PUNTOS}`], tam: 9, negrita: [0] };
  return { // certifica
    texto: `Certificamos que las firmas correspondientes a Acreedor Asociación Mutual Bell, ${pr.nombre || PUNTOS} DNI ${pr.dni || PUNTOS} y Deudor ${PUNTOS} DNI ${PUNTOS} son auténticas.`,
    tam: 8, caja: true,
  };
};

/**
 * Dibuja los sellos de `lugar` en la página `pg` (clave de SELLOS). `y0`: altura (mm) para los sellos con altura 0. `dx` y `dy`:
 * el corrimiento de la impresora, en mm, como en el resto del PDF.
 */
export async function sellar(doc, pg, lugar, firmantes, { dx = 0, dy = 0, y0 = 0, tinta } = {}) {
  const { StandardFonts, rgb, degrees } = await cargarLib();
  const f = (doc.__sellos ||= { fn: await doc.embedFont(StandardFonts.Helvetica), fb: await doc.embedFont(StandardFonts.HelveticaBold) });
  const color = tinta || rgb(0, 0, 0), F = firmantesDe(firmantes), H = pg.getSize().height;
  const seguro = (t) => [...String(t)].map((c) => { try { f.fn.encodeText(c); return c; } catch { return '?'; } }).join('');
  for (const [clave, giro, cx, cy0, letra] of SELLOS[lugar] || []) {
    const s = unSello(clave, F), tam = letra || s.tam, lead = tam * 1.25, cy = cy0 || y0;
    let lineas = s.lineas;
    if (!lineas) { // texto corrido: se parte en renglones que entren en el ancho del sello (más largo si va de costado)
      const max = (giro ? 52 : 46) * MM, palabras = seguro(s.texto).split(' '); lineas = [''];
      for (const w of palabras) { const t = lineas.at(-1) ? `${lineas.at(-1)} ${w}` : w; if (f.fn.widthOfTextAtSize(t, tam) > max && lineas.at(-1)) lineas.push(w); else lineas[lineas.length - 1] = t; }
    }
    lineas = lineas.map(seguro);
    const largo = Math.max(...lineas.map((l, i) => (s.negrita?.includes(i) ? f.fb : f.fn).widthOfTextAtSize(l, tam))), alto = lineas.length * lead;
    const pad = s.caja ? 3 : 0, X = (cx + dx) * MM, Y = H - (cy + dy) * MM; // centro del sello, en puntos
    lineas.forEach((l, i) => {
      const fuente = s.negrita?.includes(i) ? f.fb : f.fn, w = fuente.widthOfTextAtSize(l, tam);
      const v = i * lead + tam * 0.8 - alto / 2; // de arriba (−alto/2) hacia abajo, en el sentido en que se lee
      if (giro) pg.drawText(l, { x: X + v, y: Y - w / 2, size: tam, font: fuente, color, rotate: degrees(giro) }); // el renglón 1 queda a la izquierda
      else pg.drawText(l, { x: X - w / 2, y: Y - v, size: tam, font: fuente, color });
    });
    if (s.caja) {
      const a = largo + 2 * pad, b = alto + 2 * pad;
      pg.drawRectangle({ x: X - (giro ? b : a) / 2, y: Y - (giro ? a : b) / 2, width: giro ? b : a, height: giro ? a : b, borderColor: color, borderWidth: 0.7 });
    }
  }
}
