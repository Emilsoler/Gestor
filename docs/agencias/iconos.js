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

/** El logo de WhatsApp para los botones que mandan por ahí. Trazo copiado de Simple Icons (CC0); toma el color del botón. */
export const iconoWa = '<svg class="ico-wa" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
