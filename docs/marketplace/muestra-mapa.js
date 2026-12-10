// Muestra «mapa»: ciudad estilizada (no es un mapa de verdad), que se arrastra con el dedo.
// Las tarjetas de abajo se deslizan: cada una lleva el auto hasta su lugar. Sin azar.
import { LUGARES, AUTO, RUBROS, S, esc, chica, pesos } from './muestra-juego.js';

const W = 1600, H = 1650;
// Dónde está cada lugar en la ciudad (mismo orden que LUGARES).
const POS = [[240, 980], [420, 760], [420, 760], [420, 760], [700, 900], [840, 600], [1020, 420], [1020, 420], [1020, 420], [760, 300], [560, 480], [330, 450], [1240, 760], [1380, 520], [1380, 520], [1180, 1020]];
POS[2] = [470, 810]; POS[3] = [370, 810]; POS[7] = [1070, 470]; POS[8] = [970, 470]; POS[14] = [1430, 560];

const mundo = document.getElementById('mundo');
const vista = document.getElementById('vista');

// ── La ciudad: manzanas, calles, parques y un río ──
const calles = [150, 400, 650, 900, 1150, 1400], aven = [160, 400, 640, 880, 1120, 1360, 1600];
let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><filter id="b"><feGaussianBlur stdDeviation="6"/></filter></defs><rect width="${W}" height="${H}" fill="#0f1826"/>`;
for (let i = 0; i < calles.length - 1; i++) for (let j = 0; j < aven.length - 1; j++) {
  const x = calles[i] + 22, y = aven[j] + 22, w = calles[i + 1] - calles[i] - 44, h = aven[j + 1] - aven[j] - 44;
  const parque = (i + j) % 7 === 3;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${parque ? '#12372b' : (i * 3 + j) % 2 ? '#1a2638' : '#17223a'}"/>`;
  if (!parque) for (let k = 0; k < 4; k++) svg += `<rect x="${x + 14 + (k % 2) * (w / 2 - 6)}" y="${y + 14 + Math.floor(k / 2) * (h / 2 - 6)}" width="${w / 2 - 24}" height="${h / 2 - 24}" rx="6" fill="#223048"/>`;
}
svg += `<path d="M -20 1080 C 300 1000 520 1160 820 1090 S 1300 1140 1640 1040" fill="none" stroke="#143a63" stroke-width="70" stroke-linecap="round"/>`;
calles.forEach((x) => { svg += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#2b3750" stroke-width="44"/><line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#c9a53a" stroke-width="2" stroke-dasharray="16 16" opacity=".6"/>`; });
aven.forEach((y) => { svg += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#2b3750" stroke-width="44"/><line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#c9a53a" stroke-width="2" stroke-dasharray="16 16" opacity=".6"/>`; });
svg += `<line x1="150" y1="400" x2="1400" y2="400" stroke="#FF3D81" stroke-width="6" opacity=".55" filter="url(#b)"/></svg>`;
mundo.innerHTML = svg;

LUGARES.forEach((l, i) => {
  const [x, y] = POS[i];
  mundo.insertAdjacentHTML('beforeend', `<button type="button" class="pin" data-i="${i}" data-tipo="${l.tipo}" aria-label="${esc(l.nombre)}"><span class="foto"><img src="${chica(l.foto, 140)}" alt="" loading="lazy"></span><span class="nombre">${esc(l.corto)}</span></button>`);
  const p = mundo.lastElementChild; p.style.left = x + 'px'; p.style.top = y + 'px';
});
mundo.insertAdjacentHTML('beforeend', '<span class="yo" id="yo"></span>');
const yo = document.getElementById('yo');

// ── Tarjetas que se deslizan ──
function cuerpo(l) {
  if (l.tipo === 'salida') return `<p class="dato">Bell Ville y zona</p><p class="dato">Deslizá las tarjetas o tocá un lugar del mapa: tu auto va hasta ahí. Arrastrá el mapa para mirar alrededor.</p>`;
  if (l.tipo === 'auto') { const a = AUTO[l.auto], ag = LUGARES.find((x) => x.id === l.agencia);
    return `<p class="precio">${pesos(a.precio)}</p><p class="dato">${a.anio} · ${a.km != null ? a.km.toLocaleString('es-AR') + ' km' : a.horas.toLocaleString('es-AR') + ' h de uso'} · en ${esc(ag.nombre)}</p>`; }
  const autos = (l.autos || []).map((k) => AUTO[k]);
  return `<p class="dato">${esc(l.dir)} · ${esc(l.horario)}</p>${autos.length ? `<div class="autos">${autos.map((a) => `<div class="mini"><img src="${chica(a.foto, 400)}" alt=""><b>${esc(a.nombre)}</b><span>${pesos(a.precio)}</span></div>`).join('')}</div>` : ''}`;
}
const tarjetas = document.getElementById('tarjetas');
const guardar = () => { try { localStorage.setItem('muestra.juego', JSON.stringify(S.paseo)); } catch { /* sin almacenamiento */ } };
function pintarTarjetas() {
  tarjetas.innerHTML = LUGARES.map((l, i) => {
    const visita = l.agencia || l.id, en = S.paseo.includes(visita);
    return `<article class="tarj" data-i="${i}" data-tipo="${l.tipo}"><div class="portada"><img src="${chica(l.foto, 800)}" alt=""><span class="sello">${RUBROS[l.tipo]}</span><h2>${esc(l.nombre)}</h2></div>
      <div class="cuerpo">${cuerpo(l)}${l.tipo === 'salida' ? '' : `<button type="button" class="sumar${en ? ' quitar' : ''}" data-v="${visita}">${en ? 'Quitar de mi paseo' : '+ Agregar a mi paseo'}</button>`}</div></article>`;
  }).join('');
  mundo.querySelectorAll('.pin').forEach((p) => { const l = LUGARES[p.dataset.i]; p.classList.toggle('en-paseo', S.paseo.includes(l.agencia || l.id)); });
  document.getElementById('btnPaseo').textContent = S.paseo.length ? `Mi paseo · ${S.paseo.length}` : 'Mi paseo';
}
tarjetas.addEventListener('click', (e) => {
  const b = e.target.closest('.sumar'); if (!b) return;
  const v = b.dataset.v;
  S.paseo = S.paseo.includes(v) ? S.paseo.filter((x) => x !== v) : [...S.paseo, v];
  guardar(); const izq = tarjetas.scrollLeft; pintarTarjetas(); tarjetas.scrollLeft = izq;
});

// ── Cámara y auto ──
let cam = { x: 0, y: 0 }, aca = -1, manejando = 0;
const centro = () => [vista.clientWidth / 2, vista.clientHeight * 0.38];
function limitar(x, y) { return [Math.min(0, Math.max(vista.clientWidth - W, x)), Math.min(0, Math.max(vista.clientHeight - H, y))]; }
function mirar(i, animar = true) {
  const [cx, cy] = centro(); const [x, y] = limitar(cx - POS[i][0], cy - POS[i][1]);
  cam = { x, y }; mundo.classList.toggle('sin-anim', !animar); mundo.style.transform = `translate(${x}px,${y}px)`;
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function manejar(i) {
  const id = ++manejando, [x, y] = POS[i];
  const tramo = async (nx, ny) => { const d = Math.hypot(nx - parseFloat(yo.style.left), ny - parseFloat(yo.style.top)); if (d < 2) return; const t = Math.min(1.4, d / 700);
    yo.style.setProperty('--t', t + 's'); yo.style.left = nx + 'px'; yo.style.top = ny + 'px'; await espera(t * 1000); };
  await tramo(x, parseFloat(yo.style.top)); if (id !== manejando) return; await tramo(x, y);
}
function elegir(i, deTarjeta) {
  if (i === aca) return; aca = i;
  mundo.querySelectorAll('.pin').forEach((p) => p.classList.toggle('elegido', Number(p.dataset.i) === i));
  mirar(i); manejar(i);
  document.getElementById('pista').classList.add('oculta');
  if (!deTarjeta) { const t = tarjetas.children[i]; tarjetas.scrollTo({ left: t.offsetLeft - (tarjetas.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' }); }
}
let tm; tarjetas.addEventListener('scroll', () => { clearTimeout(tm); tm = setTimeout(() => {
  const m = tarjetas.scrollLeft + tarjetas.clientWidth / 2; let mejor = 0, d = 1e9;
  [...tarjetas.children].forEach((t, i) => { const dd = Math.abs(t.offsetLeft + t.offsetWidth / 2 - m); if (dd < d) { d = dd; mejor = i; } });
  elegir(mejor, true); }, 110); });

// ── Arrastrar el mapa con el dedo ──
let drag = null;
vista.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, mov: false, pin: e.target.closest('.pin') }; });
vista.addEventListener('pointermove', (e) => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.mov && Math.hypot(dx, dy) > 6) { drag.mov = true; vista.setPointerCapture(e.pointerId); vista.classList.add('arrastra'); mundo.classList.add('sin-anim'); }
  if (drag.mov) { const [x, y] = limitar(drag.cx + dx, drag.cy + dy); cam = { x, y }; mundo.style.transform = `translate(${x}px,${y}px)`; }
});
const soltar = () => { if (!drag) return; const t = drag; drag = null; vista.classList.remove('arrastra');
  if (!t.mov && t.pin) elegir(Number(t.pin.dataset.i), false); };
vista.addEventListener('pointerup', soltar); vista.addEventListener('pointercancel', () => { drag = null; vista.classList.remove('arrastra'); });

// ── Mi paseo ──
document.getElementById('btnPaseo').onclick = () => {
  const lista = S.paseo.map((id) => LUGARES.find((l) => l.id === id)).filter(Boolean);
  document.getElementById('paseoCuerpo').innerHTML = `<h2>Mi paseo</h2>${lista.length ? '' : '<p class="dato">Todavía no guardaste lugares. Deslizá las tarjetas y sumá los que te gusten.</p>'}
    <ol>${lista.map((l) => `<li><img src="${chica(l.foto, 160)}" alt=""><div><b>${esc(l.nombre)}</b><small>${RUBROS[l.tipo]} · ${esc(l.horario)}</small></div></li>`).join('')}</ol>`;
  document.getElementById('hojaPaseo').hidden = false;
};
document.getElementById('cerrarPaseo').onclick = () => { document.getElementById('hojaPaseo').hidden = true; };

pintarTarjetas();
yo.style.left = POS[0][0] + 'px'; yo.style.top = POS[0][1] + 'px';
elegir(0, true); mirar(0, false);
window.addEventListener('resize', () => mirar(aca, false));
