// Jueces de Paz: el listado del Poder Judicial de Córdoba. Los datos no están en el repositorio (es público y el
// listado trae celulares y correos, algunos personales): viven en `public.listado_jueces` y se cargan desde la app.
// Acá, lo que no toca la red: controlar el archivo, buscar y dibujar.

const FORMATO = 'jueces-paz-1';

/** Devuelve {fuente, entradas} si el texto es un listado bien formado; si no, lanza un Error que se puede mostrar. */
export function leerArchivo(texto) {
  let x;
  try { x = JSON.parse(texto); } catch { throw new Error('Ese archivo no es el listado de jueces de paz'); }
  const bien = (e) => e && typeof e.n === 'string' && e.n && typeof e.d === 'string' && typeof e.t === 'string';
  if (x?.formato !== FORMATO || typeof x.fuente !== 'string' || !Array.isArray(x.entradas) || !x.entradas.length || !x.entradas.every(bien)) {
    throw new Error('Ese archivo no es el listado de jueces de paz');
  }
  return { fuente: x.fuente, entradas: x.entradas.map((e) => ({ n: e.n, d: e.d, t: e.t, r: !!e.r })) };
}

const llano = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Todas las palabras, en cualquier orden y sin tildes. Primero lo que coincide en el nombre de la localidad. */
export function buscar(entradas, q) {
  const ps = llano(q).split(/\s+/).filter(Boolean);
  if (!ps.length) return entradas;
  const con = (s) => ps.every((p) => s.includes(p));
  const enNombre = [], enResto = [];
  for (const e of entradas) {
    const nombre = llano(e.n);
    if (con(nombre)) enNombre.push(e);
    else if (con(`${nombre} ${llano(e.d)} ${llano(e.t)}`)) enResto.push(e);
  }
  return [...enNombre, ...enResto];
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Correos, o números con guiones de 8 cifras o más (sin espacios, para no pegar dos teléfonos en uno).
const CONTACTO = /([A-Za-z0-9._-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})|((?<![\w.-])\d[\d-]{6,}\d(?![\w-]))/g;

/** El texto tal como está en el listado, con los correos y teléfonos para tocar. */
export function conEnlaces(texto) {
  let r = '', i = 0;
  for (const m of String(texto).matchAll(CONTACTO)) {
    const [todo, mail] = m, cifras = todo.replace(/\D/g, '');
    r += esc(texto.slice(i, m.index));
    if (mail) r += `<a href="mailto:${esc(todo)}">${esc(todo)}</a>`;
    else r += cifras.length >= 8 ? `<a href="tel:${cifras}">${esc(todo)}</a>` : esc(todo);
    i = m.index + todo.length;
  }
  return r + esc(String(texto).slice(i));
}

export function htmlResultados(entradas, abiertas = false) {
  if (!entradas.length) return '<div class="empty"><b>Ninguna localidad coincide con la búsqueda</b>Probá con otra palabra.</div>';
  return '<div class="jueces">' + entradas.map((e) => e.r
    ? `<div class="juez juez-ref">${esc(e.n)}</div>`
    : `<details class="juez"${abiertas ? ' open' : ''}><summary><b>${esc(e.n)}</b>${e.d ? `<span>Dpto. ${esc(e.d)}</span>` : ''}</summary><div class="juez-txt">${conEnlaces(e.t)}</div></details>`).join('') + '</div>';
}
