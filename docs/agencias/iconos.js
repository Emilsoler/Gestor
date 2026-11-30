// Íconos del menú del cotizador y del panel máster. SVG sin estilos en línea (CSP): el color sale de diseno.css.
const TRAZOS = {
  nuevo: '<path d="M12 5v14M5 12h14"/>', rapida: '<path class="lleno" d="M13 3 5 14h6l-1 7 9-12h-6z"/>',
  vehiculos: '<path d="M4 17v-5l2-5h12l2 5v5H4zM4 12h16M7 17v2M17 17v2M7.500 14.500h1M15.500 14.500h1"/>',
  solicitudes: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>', chats: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  parametros: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  directo: '<path d="M5 3h9l4 4v14H5zM14 3v4h4"/><path class="lleno" d="M12.500 9 8.500 15h3l-.500 4 4.500-6h-3z"/>',
  agencias: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6"/>',
  cotizaciones: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', estadisticas: '<path d="M5 20v-7M12 20V4M19 20v-11"/>',
};
const IGUALES = { cotizar: 'nuevo', historial: 'cotizaciones' };
export const icono = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[IGUALES[k] || k] || ''}</svg>`;

/** El rótulo de una tecla del menú. La cantidad «(3)» va como globito; el texto del botón sigue siendo el mismo. */
export function rotuloMenu(texto) {
  const m = /^(.*?)( \((\d+(?:\/\d+)?)\))$/.exec(texto);
  return m ? `<span>${m[1]}<em> <i>(</i>${m[3]}<i>)</i></em></span>` : `<span>${texto}</span>`;
}
