// La página que abre el cliente desde el enlace de la agencia. No hay cuenta ni se guarda nada en el teléfono.
import { PEDIBLES } from '../pedido.js';
import { MAX_BYTES, tipoArchivo } from '../solicitud.js';

const cfg = window.GESTOR_CONFIG;
const URL_FN = `${cfg.url}/functions/v1/docs-cliente`;
const main = document.getElementById('main');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const S = { t: new URLSearchParams(location.hash.slice(1)).get('t') || '', d: '', datos: null, acepta: false, ocupado: '', error: '', fin: '' };

async function llamar(cuerpo) {
  const esForm = cuerpo instanceof FormData;
  let r;
  try {
    r = await fetch(URL_FN, { method: 'POST', headers: { apikey: cfg.key, ...(esForm ? {} : { 'content-type': 'application/json' }) }, body: esForm ? cuerpo : JSON.stringify(cuerpo) });
  } catch { throw new Error('No hay conexión. Probá de nuevo.'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.mensaje || 'No se pudo completar. Probá de nuevo.'), { codigo: j?.error });
  return j;
}

/** Un PDF va como está; una foto se achica y se pasa a JPG. */
async function preparar(f) {
  const tipo = tipoArchivo(new Uint8Array(await f.slice(0, 8).arrayBuffer()));
  if (tipo?.ext === 'pdf') { if (f.size > MAX_BYTES) throw new Error('El PDF pesa más de 10 MB.'); return f; }
  let bmp;
  try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw new Error('Ese archivo no es un PDF ni una foto que se pueda leer.'); }
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob || blob.size > MAX_BYTES) throw new Error('No se pudo preparar la foto.');
  return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
}

function pintar() {
  const err = S.error ? `<p class="aviso" role="alert">${esc(S.error)}</p>` : '';
  if (S.fin) { main.innerHTML = `<p><b>${esc(S.fin)}</b></p><p class="nota">Ya podés cerrar esta página.</p>`; return; }
  if (!S.datos) {
    main.innerHTML = `<form id="f"><label><b>Para entrar, escribí los últimos 3 números de tu DNI</b><input type="text" id="d" inputmode="numeric" maxlength="3" autocomplete="off" value="${esc(S.d)}"></label><p class="nota">Si es una empresa, los últimos 3 del CUIT.</p></form>${err}<button class="btn grande" type="button" id="entrar" ${S.ocupado ? 'disabled' : ''}>Entrar</button>`;
    return;
  }
  const xs = S.datos.archivos;
  main.innerHTML = `<p><b>${esc(S.datos.agencia)}</b> te pide estos documentos para tu solicitud de crédito.</p>
    <label class="check"><input type="checkbox" id="acepta" ${S.acepta ? 'checked' : ''}><span>Autorizo a la Asociación Mutual Bell (Bv. Colón 135, Bell Ville) a recibir y usar estos datos y documentos para analizar mi solicitud de crédito, pedida a través de la agencia. Puedo pedir acceder a ellos, corregirlos o borrarlos (Ley 25.326).</span></label>
    ${S.datos.items.map((k) => { const n = xs.filter((x) => x.item === k).length; return `<div class="doc ${n ? 'listo' : ''}"><span><b>${esc(PEDIBLES[k] || k)}</b><small>${S.ocupado === k ? 'Subiendo…' : n ? `✓ ${n} ${n === 1 ? 'archivo enviado' : 'archivos enviados'}` : 'Foto o PDF'}</small></span><label class="btn ${S.acepta && !S.ocupado ? '' : 'apagado'}">${n ? 'Agregar' : 'Adjuntar'}<input type="file" accept="application/pdf,image/*" multiple data-item="${esc(k)}" ${S.acepta && !S.ocupado ? '' : 'disabled'}></label></div>`; }).join('')}
    ${S.acepta ? '' : '<p class="nota">Marcá la autorización para poder adjuntar.</p>'}${err}
    <button class="btn grande" type="button" id="terminar" ${xs.length && !S.ocupado ? '' : 'disabled'}>Enviar documentación</button>`;
}

function mostrarError(e) {
  if (['enlace', 'enviado', 'trabado'].includes(e.codigo)) S.fin = e.message; else S.error = e.message;
}

async function entrar() {
  if (!/^\d{3}$/.test(S.d)) { S.error = 'Escribí los 3 números.'; pintar(); return; }
  S.ocupado = 'entrar'; S.error = ''; pintar();
  try { S.datos = await llamar({ accion: 'abrir', t: S.t, d: S.d }); } catch (e) { mostrarError(e); }
  S.ocupado = ''; pintar();
}

async function subir(item, files) {
  S.error = '';
  for (const f of files) {
    S.ocupado = item; pintar();
    try {
      const listo = await preparar(f), fd = new FormData();
      fd.append('t', S.t); fd.append('d', S.d); fd.append('item', item); fd.append('consentimiento', S.acepta ? 'si' : ''); fd.append('archivo', listo, listo.name);
      await llamar(fd);
      S.datos.archivos.push({ item });
    } catch (e) { mostrarError(e); break; }
  }
  S.ocupado = ''; pintar();
}

main.addEventListener('submit', (e) => { e.preventDefault(); entrar(); });
main.addEventListener('input', (e) => { if (e.target.id === 'd') S.d = e.target.value.replace(/\D/g, ''); });
main.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'acepta') { S.acepta = t.checked; pintar(); }
  else if (t.dataset.item && t.files?.length) subir(t.dataset.item, [...t.files]);
});
main.addEventListener('click', async (e) => {
  const id = e.target.closest('button')?.id;
  if (id === 'entrar') entrar();
  if (id === 'terminar') {
    S.ocupado = 'terminar'; pintar();
    try { await llamar({ accion: 'terminar', t: S.t, d: S.d }); S.fin = 'Tu documentación se envió. ¡Gracias!'; } catch (x) { mostrarError(x); }
    S.ocupado = ''; pintar();
  }
});
addEventListener('hashchange', () => location.reload());

if (/^[0-9a-f]{64}$/.test(S.t)) pintar(); else { S.fin = 'Este enlace no es válido. Pedile uno nuevo a la agencia.'; pintar(); }
