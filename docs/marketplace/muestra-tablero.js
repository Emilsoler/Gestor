// Muestra «tablero»: 16 casillas alrededor de un tablero de 5 × 5, sobre una mesa de madera.
import { LUGARES, RUBROS, S, esc, chica, abrirPostal, abrirPaseo, prepararHojas, caminar, alCambiarPaseo } from './muestra-juego.js';

// Casillas en el sentido del recorrido: empieza abajo a la derecha y va hacia la izquierda.
const CELDAS = [];
for (let c = 5; c >= 1; c--) CELDAS.push([5, c]);
for (let r = 4; r >= 1; r--) CELDAS.push([r, 1]);
for (let c = 2; c <= 5; c++) CELDAS.push([1, c]);
for (let r = 2; r <= 4; r++) CELDAS.push([r, 5]);

const tablero = document.getElementById('tablero');
tablero.insertAdjacentHTML('afterbegin', LUGARES.map((l, i) => {
  const [r, c] = CELDAS[i];
  const esquina = (r === 1 || r === 5) && (c === 1 || c === 5);
  return `<button type="button" class="casilla${esquina ? ' esquina' : ''}" data-i="${i}" data-tipo="${l.tipo}" data-r="${r}" data-c="${c}">
    <img src="${chica(l.foto, 300)}" alt="" loading="lazy">
    <span class="rotulo"><small>${RUBROS[l.tipo]}</small>${esc(l.corto)}</span>
    <span class="marca-paseo" aria-hidden="true"></span>
  </button>`;
}).join(''));
// La grilla se ubica por código: la política de seguridad no deja estilos escritos en el HTML.
tablero.querySelectorAll('.casilla').forEach((b) => { b.style.gridRow = b.dataset.r; b.style.gridColumn = b.dataset.c; });

const ficha = document.getElementById('ficha');
let aca = 0;
function ponerFicha(i) {
  const b = tablero.querySelector(`.casilla[data-i="${i}"]`);
  ficha.style.left = (b.offsetLeft + b.offsetWidth / 2) + 'px';
  ficha.style.top = (b.offsetTop + b.offsetHeight / 2) + 'px';
  tablero.querySelectorAll('.casilla').forEach((x) => x.classList.toggle('aqui', x === b));
}
let andando = false;
tablero.addEventListener('click', async (e) => {
  const b = e.target.closest('.casilla');
  if (!b || andando) return;
  const i = Number(b.dataset.i);
  andando = true;
  await caminar(aca, i, LUGARES.length, ponerFicha);
  aca = i; andando = false;
  abrirPostal(LUGARES[i]);
});

function pintarPaseo() {
  tablero.querySelectorAll('.casilla').forEach((b) => {
    const l = LUGARES[b.dataset.i];
    const n = S.paseo.indexOf(l.id);
    b.classList.toggle('en-paseo', n >= 0);
    b.querySelector('.marca-paseo').textContent = n >= 0 ? n + 1 : '';
  });
  const btn = document.getElementById('btnPaseo');
  btn.textContent = S.paseo.length ? `Mi paseo · ${S.paseo.length} ${S.paseo.length === 1 ? 'lugar' : 'lugares'}` : 'Mi paseo';
}
document.getElementById('btnPaseo').onclick = abrirPaseo;
alCambiarPaseo(pintarPaseo);
prepararHojas();
pintarPaseo();
ponerFicha(0);
window.addEventListener('resize', () => ponerFicha(aca));
