// Lo que sale en papel: solo la simulación hecha, con una introducción y un cierre breves (pedido de la persona, 19/11/2026).
// En pantalla no se ve; styles.css lo muestra al imprimir y esconde el resto del resultado. La usan el cotizador
// («Nuevo crédito» y la simulación rápida) y el panel máster («Cotización rápida» y «Vehículos»).
import { esc, plata } from '../cobranzas/textos.js';

/**
 * Diseño (pedido de la persona, 19/11/2026): el escudo arriba, con la foto del vehículo al lado si la hay, letras con estilo
 * (Cinzel y EB Garamond, que ya trae la app) y el nombre de la Mutual en cursiva al pie. Sin franjas ni imagen de fondo.
 * `planes`: [{ cuotas, cuota }]; con más de uno, salen uno debajo del otro como alternativas.
 */
export function htmlHoja({ monto, planes, vehiculo = '', foto = '', idFoto = '' }) {
  const figura = vehiculo ? `<figure class="hoja-foto"${idFoto ? ` id="${idFoto}"` : ''}>${foto ? `<img src="${esc(foto)}" alt="">` : ''}</figure>` : '';
  return `<div class="hoja-imprimir">
    <div class="hoja-cuerpo">
      <div class="hoja-cabeza"><img class="hoja-escudo" src="${new URL('logo.svg', import.meta.url).pathname}" alt="" width="84" height="84">${figura}</div>
      <p class="hoja-titulo">Simulación de crédito prendario</p>
      <div class="hoja-adorno" aria-hidden="true"><i></i><b></b><i></i></div>
      ${vehiculo ? `<p class="hoja-vehiculo">${esc(vehiculo)}</p>` : ''}
      <div class="hoja-monto">
        <span class="hoja-rotulo">Crédito de</span>
        <span class="hoja-cifra">${plata(monto)}</span>
        ${planes.map((p, i) => `<span class="hoja-plan">${i ? 'o ' : ''}en <b>${p.cuotas} ${p.cuotas === 1 ? 'cuota' : 'cuotas'}</b> de <b>${plata(p.cuota)}</b></span>`).join('')}
      </div>
      <div class="hoja-adorno" aria-hidden="true"><i></i><b></b><i></i></div>
      <p class="hoja-gracias">Gracias por pensar en nosotros para la compra de tu próximo auto.<br>Quedamos a tu disposición para más consultas.</p>
    </div>
    <p class="hoja-firma">Asociación Mutual Bell</p>
  </div>`;
}

// La hoja está oculta en pantalla, así que el navegador no bajó sus tipografías: se piden antes de imprimir
// (si no llegan a tiempo, se imprime igual con las de reemplazo).
export async function imprimir() {
  try {
    await Promise.race([
      Promise.all(['400 20px "Cinzel"', 'italic 400 20px "EB Garamond"', '400 20px "EB Garamond"', '700 20px "EB Garamond"'].map((f) => document.fonts.load(f))),
      new Promise((ok) => setTimeout(ok, 2500)),
    ]);
  } catch { /* se imprime con lo que haya */ }
  window.print();
}
