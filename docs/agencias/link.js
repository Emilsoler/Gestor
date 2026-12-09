// La «Opción 3 · Enviale este link» del recuadro Documentación del cliente (migración 0062). Solo aparece en la cuenta que
// tiene la función habilitada: la función `docs-cliente` es la que decide.
import { PEDIBLES } from './pedido.js?v=20261209a';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nuevo = (consulta) => ({ consulta, listo: false, habilitado: false, pedido: null, url: '', agencia: '', eligiendo: false, items: null, ocupado: false, error: '' });
let L = nuevo('');
let ctx = null; // { fn, redibujar, consulta(), sugeridos(), pedibles() }

export function iniciarLink(c) { ctx = c; }

async function pedir(cuerpo) {
  const actual = L;
  actual.ocupado = true; actual.error = ''; ctx.redibujar();
  try {
    const r = await ctx.fn({ ...cuerpo, consulta: actual.consulta });
    actual.habilitado = !!r.habilitado; actual.pedido = r.pedido || null;
    if (r.t) { actual.url = `${new URL('cliente/', location.href.split('#')[0].split('?')[0]).href}#t=${r.t}`; actual.agencia = r.agencia; actual.eligiendo = false; }
    if (actual.pedido?.estado !== 'abierto') actual.url = '';
  } catch (e) { actual.error = e.message; }
  actual.ocupado = false; actual.listo = true;
  if (actual === L) ctx.redibujar();
}

export function htmlLink() {
  const consulta = ctx?.consulta();
  if (!consulta) return '';
  if (L.consulta !== consulta) { L = nuevo(consulta); queueMicrotask(() => pedir({ accion: 'estado' })); }
  if (!L.habilitado) return '';
  const p = L.pedido, off = L.ocupado ? 'disabled' : '';
  let cuerpo = '';
  if (p) {
    const dice = { abierto: 'Link activo, esperando al cliente.', enviado: '✅ El cliente envió su documentación.', vencido: 'El link venció.', anulado: 'Link anulado.', trabado: 'El link se trabó por intentos fallidos.' }[p.estado] || '';
    cuerpo += `<p class="m0"><b>${dice}</b></p><ul class="link-lista">${[...new Set([...p.items, ...p.archivos.map((x) => x.item)])].map((k) => { const n = p.archivos.filter((x) => x.item === k).length; return `<li>${n ? '✅' : '⏳'} ${esc(PEDIBLES[k] || k)}${n ? ` (${n})` : ''}</li>`; }).join('')}</ul>
      ${p.archivos.length ? '<p class="hint m0">Lo que mandó el cliente se suma solo a la solicitud cuando la enviás.</p>' : ''}`;
  }
  if (L.url) cuerpo += `<div class="acciones"><button class="btn primario" type="button" data-link="wa">Mandar por WhatsApp</button><button class="btn" type="button" data-link="copiar">Copiar link</button></div><p class="hint m0 link-url">${esc(L.url)}</p>`;
  if (L.eligiendo) {
    cuerpo += `<p class="m0"><b>¿Qué tiene que subir el cliente?</b></p>${ctx.pedibles().map((k) => `<label class="check"><input type="checkbox" data-linkitem="${k}" ${L.items.has(k) ? 'checked' : ''}> ${esc(PEDIBLES[k])}</label>`).join('')}
      <div class="acciones"><button class="btn primario" type="button" data-link="generar" ${off}>Generar link</button></div>`;
  } else {
    cuerpo += `<div class="acciones"><button class="btn ${p ? '' : 'primario'}" type="button" data-link="elegir" ${off}>${p ? 'Generar un link nuevo' : 'Armar el link'}</button>
      ${p ? `<button class="btn" type="button" data-link="ver" ${off}>Actualizar</button>` : ''}${p?.estado === 'abierto' ? `<button class="btn" type="button" data-link="anular" ${off}>Anular link</button>` : ''}</div>`;
  }
  return `<div class="link-cliente"><p class="opcion-t m0">Opción 3 · Enviale este link</p>
    <p class="hint m0">El cliente adjunta él mismo la documentación desde su celular. El link sirve para este cliente y vence en 48 horas. Para entrar le pide los últimos 3 números de su ${ctx.juridica() ? 'CUIT' : 'DNI'}.</p>
    ${cuerpo}${L.error ? `<p class="aviso m0" role="alert">${esc(L.error)}</p>` : ''}</div>`;
}

/** Atiende los botones del recuadro; true si el toque era suyo. */
export function clicLink(t) {
  const a = t.dataset.link;
  if (!a) return false;
  if (a === 'elegir') { L.eligiendo = true; L.url = ''; L.items = new Set(L.pedido?.items || ctx.sugeridos()); ctx.redibujar(); }
  else if (a === 'generar') pedir({ accion: 'generar', items: [...L.items] });
  else if (a === 'ver') pedir({ accion: 'estado' });
  else if (a === 'anular') pedir({ accion: 'anular' });
  else if (a === 'wa') window.open(`https://wa.me/?text=${encodeURIComponent(`Hola. ${L.agencia} te pide la documentación para tu crédito. Subila desde este link (vence en 48 horas): ${L.url}`)}`, '_blank', 'noopener');
  else if (a === 'copiar') navigator.clipboard?.writeText(L.url).then(() => { t.textContent = 'Link copiado'; }, () => { L.error = 'No se pudo copiar: mantené apretado el link para copiarlo.'; ctx.redibujar(); });
  return true;
}
export function cambioLink(t) {
  if (!t.dataset.linkitem) return false;
  if (t.checked) L.items.add(t.dataset.linkitem); else L.items.delete(t.dataset.linkitem);
  return true;
}
/** Al enviar la solicitud: suma lo que haya subido el cliente. Se pregunta siempre (puede haber subido recién). */
export async function adjuntarDelCliente(solicitud) {
  if (!L.habilitado) return;
  await ctx.fn({ accion: 'adjuntar', solicitud });
  L = nuevo('');
}
