// Lo que comparten las dos muestras de «juego de mesa» (tablero y camino):
// los lugares de ejemplo, la postal de cada casilla y «Mi paseo».
// No usa la base ni el azar: se avanza tocando la casilla a la que se quiere ir.
export const U = (id, w = 900) => `https://images.unsplash.com/${id}?ixlib=rb-4.1.0&q=80&fm=jpg&crop=entropy&cs=tinysrgb&fit=crop&w=${w}`;
export const pesos = (n) => '$ ' + n.toLocaleString('es-AR');
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const chica = (url, w) => url.replace(/w=\d+$/, 'w=' + w);

export const RUBROS = {
  salida: 'Salida', agencia: 'Agencia', auto: 'En vidriera', taller: 'Taller', gomeria: 'Gomería',
  gestoria: 'Gestoría', mutual: 'Financiación', lavadero: 'Lavadero', auxilio: 'Auxilio',
};

export const AUTO = {
  corolla: { nombre: 'Corolla 1.8 XEI', anio: 2020, km: 58000, precio: 25500000, foto: U('photo-1623869675781-80aa31012a5a') },
  pickup: { nombre: 'Pick-up doble cabina', anio: 2019, km: 112000, precio: 32000000, foto: U('photo-1610647929723-a8922852cd44') },
  sedan: { nombre: 'Sedán blanco 1.6', anio: 2021, km: 41000, precio: 21800000, foto: U('photo-1776043669128-b6b1f73bd8dd') },
  moto: { nombre: 'Cruiser 250', anio: 2022, km: 9000, precio: 6800000, foto: U('photo-1792271031903-cbf76565581d') },
  tractor: { nombre: 'Tractor 120 HP', anio: 2016, horas: 4200, precio: 48000000, foto: U('photo-1594771804886-a933bb2d609b') },
};

// El recorrido, en orden: es el mismo en el tablero y en el camino.
export const LUGARES = [
  { id: 'salida', tipo: 'salida', nombre: 'Salida', corto: 'Salida', foto: U('photo-1669369456446-c3f040a4a326'), dir: 'Bell Ville y zona', horario: 'Tocá cualquier casilla y la ficha va hasta ahí' },
  { id: 'sur', tipo: 'agencia', nombre: 'Automotores del Sur', corto: 'Autom. del Sur', foto: U('photo-1777175013302-eaf4b3ef785a'), dir: 'Av. de ejemplo 900', horario: 'Lun a vie 9–13 y 16–20 · Sáb 9–13', autos: ['corolla', 'pickup'] },
  { id: 'corolla', tipo: 'auto', nombre: AUTO.corolla.nombre, corto: 'Corolla 2020', foto: AUTO.corolla.foto, agencia: 'sur', auto: 'corolla' },
  { id: 'pickup', tipo: 'auto', nombre: AUTO.pickup.nombre, corto: 'Pick-up 2019', foto: AUTO.pickup.foto, agencia: 'sur', auto: 'pickup' },
  { id: 'taller', tipo: 'taller', nombre: 'Taller Mecánico El Puente', corto: 'Taller El Puente', foto: U('photo-1796314068694-e8e0ce52b9e3', 700), dir: 'Calle de ejemplo 1200', horario: 'Lun a vie 8–12 y 14–18' },
  { id: 'mutual', tipo: 'mutual', nombre: 'Financiación para tu vehículo', corto: 'Financiación', foto: U('photo-1794208709613-1750c1a0483e', 700), dir: 'Consultá en cualquier agencia', horario: 'Créditos prendarios hasta 24 cuotas' },
  { id: 'centro', tipo: 'agencia', nombre: 'Rodados Centro', corto: 'Rodados Centro', foto: U('photo-1643142314913-0cf633d9bbb5'), dir: 'Calle de ejemplo 250', horario: 'Lun a sáb 9–13 y 16–20', autos: ['sedan', 'moto'] },
  { id: 'sedan', tipo: 'auto', nombre: AUTO.sedan.nombre, corto: 'Sedán 2021', foto: AUTO.sedan.foto, agencia: 'centro', auto: 'sedan' },
  { id: 'moto', tipo: 'auto', nombre: AUTO.moto.nombre, corto: 'Moto 2022', foto: AUTO.moto.foto, agencia: 'centro', auto: 'moto' },
  { id: 'gestoria', tipo: 'gestoria', nombre: 'Gestoría del Automotor', corto: 'Gestoría', foto: U('photo-1794208710077-37b96fc9a6f6', 700), dir: 'Calle de ejemplo 135', horario: 'Lun a vie 8–14' },
  { id: 'lavadero', tipo: 'lavadero', nombre: 'Lavadero Brillo', corto: 'Lavadero', foto: U('photo-1762933868999-a7adb3f60287', 700), dir: 'Calle de ejemplo 44', horario: 'Lun a sáb 8–19' },
  { id: 'gomeria', tipo: 'gomeria', nombre: 'Gomería La Rotonda', corto: 'Gomería', foto: U('photo-1578844251758-2f71da64c96f', 700), dir: 'Rotonda de ejemplo', horario: 'Todos los días · 24 h' },
  { id: 'service', tipo: 'taller', nombre: 'Service Rápido', corto: 'Service Rápido', foto: U('photo-1702146713858-8e7d1cc29fe8', 700), dir: 'Calle de ejemplo 80', horario: 'Lun a sáb 8–13' },
  { id: 'ruta', tipo: 'agencia', nombre: 'Agro Ruta 9', corto: 'Agro Ruta 9', foto: U('photo-1783740486439-b4487fad649f'), dir: 'Colectora de ejemplo km 500', horario: 'Lun a vie 8–18', autos: ['tractor'] },
  { id: 'tractor', tipo: 'auto', nombre: AUTO.tractor.nombre, corto: 'Tractor 2016', foto: AUTO.tractor.foto, agencia: 'ruta', auto: 'tractor' },
  { id: 'auxilio', tipo: 'auxilio', nombre: 'Auxilio Mecánico 24 h', corto: 'Auxilio 24 h', foto: U('photo-1730514784243-f0e7f09c9f50', 700), dir: 'Te busca donde estés', horario: 'Todos los días · 24 h' },
];
export const lugar = (id) => LUGARES.find((l) => l.id === id);

// ── Mi paseo (se guarda solo en el dispositivo) ──
export const S = { paseo: [] };
try { S.paseo = JSON.parse(localStorage.getItem('muestra.juego') || '[]'); } catch { S.paseo = []; }
const guardar = () => { try { localStorage.setItem('muestra.juego', JSON.stringify(S.paseo)); } catch { /* sin almacenamiento */ } };

let alCambiar = () => {};
export function alCambiarPaseo(fn) { alCambiar = fn; }

function tarjetaAuto(a) {
  return `<article class="auto"><img src="${chica(a.foto, 600)}" alt="${esc(a.nombre)}">
    <div class="auto-txt"><b>${esc(a.nombre)}</b><span>${a.anio} · ${a.km != null ? a.km.toLocaleString('es-AR') + ' km' : a.horas.toLocaleString('es-AR') + ' h de uso'}</span>
    <strong>${pesos(a.precio)}</strong></div></article>`;
}

export function abrirPostal(l) {
  cerrar('hoja-paseo');
  const cuerpo = document.getElementById('postalCuerpo');
  if (l.tipo === 'salida') {
    cuerpo.innerHTML = `<div class="postal-foto"><img src="${l.foto}" alt=""><span class="sello" data-tipo="salida">Salida</span></div>
      <div class="postal-txt"><h2>Bienvenido a Unimotor</h2>
      <p>Esto es un paseo por las agencias y los comercios del auto de la zona. No hay dados: tocás la casilla que querés visitar y la ficha va hasta ahí.</p>
      <p class="dato">Lo que te guste lo sumás a «Mi paseo» y después lo recorrés de verdad.</p></div>`;
  } else {
    const a = l.auto ? AUTO[l.auto] : null;
    const ag = l.agencia ? lugar(l.agencia) : null;
    const autos = (l.autos || []).map((k) => AUTO[k]);
    const visita = l.auto ? ag : l;
    const en = S.paseo.includes(visita.id);
    cuerpo.innerHTML = `
      <div class="postal-foto"><img src="${l.foto}" alt="${esc(l.nombre)}"><span class="sello" data-tipo="${l.tipo}">${RUBROS[l.tipo]}</span></div>
      <div class="postal-txt">
        <h2>${esc(l.nombre)}</h2>
        ${a ? `<p class="precio">${pesos(a.precio)}</p><p class="dato">${a.anio} · ${a.km != null ? a.km.toLocaleString('es-AR') + ' km' : a.horas.toLocaleString('es-AR') + ' h de uso'}</p>
          <p class="dato">Está en <b>${esc(ag.nombre)}</b> · ${esc(ag.dir)}</p>`
        : `<p class="dato">${esc(l.dir)}</p><p class="dato">${esc(l.horario)}</p>`}
        ${autos.length ? `<h3>En su vidriera</h3><div class="fila-autos">${autos.map(tarjetaAuto).join('')}</div>` : ''}
        <div class="acciones">
          <button type="button" class="btn ${en ? 'quitar' : 'sumar'}" id="btnSumar">${en ? 'Quitar de mi paseo' : (a ? '+ Sumar la agencia a mi paseo' : '+ Agregar a mi paseo')}</button>
        </div>
      </div>`;
    document.getElementById('btnSumar').onclick = () => {
      S.paseo = en ? S.paseo.filter((x) => x !== visita.id) : [...S.paseo, visita.id];
      guardar(); alCambiar(); abrirPostal(l);
    };
  }
  abrir('postal');
}

export function abrirPaseo() {
  cerrar('postal');
  const lista = S.paseo.map(lugar).filter(Boolean);
  document.getElementById('paseoCuerpo').innerHTML = `<h2>Mi paseo</h2>
    <p class="nota">${lista.length ? 'Los lugares que guardaste, en el orden en que los fuiste sumando.' : 'Todavía no guardaste ningún lugar. Tocá una casilla y sumala.'}</p>
    <ol class="paradas">${lista.map((l) => `<li><img src="${chica(l.foto, 160)}" alt=""><div><b>${esc(l.nombre)}</b><span>${RUBROS[l.tipo]} · ${esc(l.horario)}</span></div></li>`).join('')}</ol>
    ${lista.length ? '<p class="nota">En la app real, desde acá se pide el recorrido para ir en auto o caminando.</p>' : ''}`;
  abrir('hoja-paseo');
}

function abrir(id) { const p = document.getElementById(id); p.hidden = false; requestAnimationFrame(() => p.classList.add('abierta')); }
export function cerrar(id) { const p = document.getElementById(id); if (!p) return; p.classList.remove('abierta'); setTimeout(() => { if (!p.classList.contains('abierta')) p.hidden = true; }, 250); }

export function prepararHojas() {
  document.getElementById('cerrarPostal').onclick = () => cerrar('postal');
  document.getElementById('cerrarPaseo').onclick = () => cerrar('hoja-paseo');
}

// La ficha avanza de casilla en casilla hasta la elegida: siempre hacia adelante, nunca al azar.
// En el tablero (circular) da la vuelta; en el camino va para adelante o para atrás.
export function caminar(desde, hasta, total, paso, circular = true) {
  return new Promise((listo) => {
    let i = desde;
    if (i === hasta) { listo(); return; }
    const t = setInterval(() => {
      i = circular ? (i + 1) % total : i + Math.sign(hasta - i);
      paso(i);
      if (i === hasta) { clearInterval(t); setTimeout(listo, 220); }
    }, 170);
  });
}
