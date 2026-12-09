// Muestra «camino»: las paradas bajan en zigzag unidas por una ruta, como un juego de la oca.
import { LUGARES, RUBROS, S, esc, chica, abrirPostal, abrirPaseo, prepararHojas, caminar, alCambiarPaseo } from './muestra-juego.js';

// Carteles del camino: antes de la parada con ese id.
const CARTELES = { sur: 'Barrio de las agencias', mutual: 'Plaza del crédito', gestoria: 'Calle de los servicios', ruta: 'Camino al campo' };
const X = [50, 78, 50, 22]; // en % del ancho: centro, derecha, centro, izquierda…
const ALTO = 150;

const camino = document.getElementById('camino');
const paradas = LUGARES.map((l, i) => ({ l, i, x: X[i % 4], y: 90 + i * ALTO }));
camino.innerHTML = `<svg class="ruta" aria-hidden="true" preserveAspectRatio="none"><path class="asfalto"/><path class="linea"/></svg>`
  + paradas.map(({ l, i }) => `${CARTELES[l.id] ? `<span class="cartel" data-i="${i}">${esc(CARTELES[l.id])}</span>` : ''}
    <button type="button" class="parada" data-i="${i}" data-tipo="${l.tipo}">
      <span class="foto"><img src="${chica(l.foto, 260)}" alt="" loading="lazy"><span class="num">${i === 0 ? '★' : i}</span><span class="marca-paseo" aria-hidden="true"></span></span>
      <span class="rotulo"><small>${RUBROS[l.tipo]}</small>${esc(l.corto)}</span>
    </button>`).join('')
  + '<span class="ficha" id="ficha" aria-hidden="true"></span>';

const alto = 90 + (LUGARES.length - 1) * ALTO + 110;
function dibujar() {
  const ancho = camino.clientWidth;
  camino.style.height = alto + 'px';
  const pts = paradas.map((p) => [p.x / 100 * ancho, p.y]);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1]; const [x1, y1] = pts[k];
    d += ` C ${x0} ${y0 + ALTO * 0.55}, ${x1} ${y1 - ALTO * 0.55}, ${x1} ${y1}`;
  }
  const svg = camino.querySelector('.ruta');
  svg.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
  svg.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
  camino.querySelectorAll('.parada').forEach((b) => {
    const p = paradas[b.dataset.i];
    b.style.left = p.x + '%'; b.style.top = p.y + 'px';
  });
  camino.querySelectorAll('.cartel').forEach((c) => {
    const p = paradas[c.dataset.i];
    // El cartel va a la altura de su parada, del lado libre de la ruta.
    c.style.top = p.y + "px";
    c.classList.toggle('der', p.x <= 50);
  });
  ponerFicha(aca);
}

const ficha = document.getElementById('ficha');
let aca = 0;
function ponerFicha(i) {
  const p = paradas[i];
  ficha.style.left = p.x + '%'; ficha.style.top = (p.y - 52) + 'px';
  camino.querySelectorAll('.parada').forEach((b) => b.classList.toggle('aqui', Number(b.dataset.i) === i));
}
let andando = false;
camino.addEventListener('click', async (e) => {
  const b = e.target.closest('.parada');
  if (!b || andando) return;
  const i = Number(b.dataset.i);
  andando = true;
  await caminar(aca, i, LUGARES.length, ponerFicha, false);
  aca = i; andando = false;
  abrirPostal(LUGARES[i]);
});

function pintarPaseo() {
  camino.querySelectorAll('.parada').forEach((b) => {
    const n = S.paseo.indexOf(LUGARES[b.dataset.i].id);
    b.classList.toggle('en-paseo', n >= 0);
    b.querySelector('.marca-paseo').textContent = n >= 0 ? n + 1 : '';
  });
  document.getElementById('btnPaseo').textContent = S.paseo.length ? `Mi paseo · ${S.paseo.length} ${S.paseo.length === 1 ? 'lugar' : 'lugares'}` : 'Mi paseo';
}
document.getElementById('btnPaseo').onclick = abrirPaseo;
alCambiarPaseo(pintarPaseo);
prepararHojas();
pintarPaseo();
dibujar();
window.addEventListener('resize', dibujar);
