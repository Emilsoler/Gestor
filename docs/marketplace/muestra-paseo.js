// Muestra del «paseo»: mapa real de Bell Ville con lugares de ejemplo.
// No usa la base ni guarda nada fuera del dispositivo.
const U = (id, w = 900) => `https://images.unsplash.com/${id}?ixlib=rb-4.1.0&q=80&fm=jpg&crop=entropy&cs=tinysrgb&fit=crop&w=${w}`;
const pesos = (n) => '$ ' + n.toLocaleString('es-AR');

const CAPAS = [
  ['agencia', 'Agencias', '#FF4F9A'],
  ['taller', 'Talleres', '#3FB6FF'],
  ['gomeria', 'Gomerías', '#FFB13F'],
  ['gestoria', 'Gestorías', '#9B7BFF'],
  ['mutual', 'Financiación', '#2BC47A'],
];

const AUTOS = {
  sur: [
    { nombre: 'Corolla 1.8 XEI', anio: 2020, km: 58000, precio: 25500000, foto: U('photo-1623869675781-80aa31012a5a') },
    { nombre: 'Pick-up doble cabina', anio: 2019, km: 112000, precio: 32000000, foto: U('photo-1610647929723-a8922852cd44') },
  ],
  centro: [
    { nombre: 'Sedán blanco 1.6', anio: 2021, km: 41000, precio: 21800000, foto: U('photo-1776043669128-b6b1f73bd8dd') },
    { nombre: 'Cruiser 250', anio: 2022, km: 9000, precio: 6800000, foto: U('photo-1792271031903-cbf76565581d') },
  ],
  ruta: [
    { nombre: 'Tractor 120 HP', anio: 2016, horas: 4200, precio: 48000000, foto: U('photo-1594771804886-a933bb2d609b') },
  ],
};

const LUGARES = [
  { id: 'sur', tipo: 'agencia', nombre: 'Automotores del Sur', pos: [-32.6302, -62.6851], foto: U('photo-1777175013302-eaf4b3ef785a'), dir: 'Av. de ejemplo 900', horario: 'Lun a vie 9–13 y 16–20 · Sáb 9–13', autos: 'sur' },
  { id: 'centro', tipo: 'agencia', nombre: 'Rodados Centro', pos: [-32.6249, -62.6921], foto: U('photo-1643142314913-0cf633d9bbb5'), dir: 'Calle de ejemplo 250', horario: 'Lun a sáb 9–13 y 16–20', autos: 'centro' },
  { id: 'ruta', tipo: 'agencia', nombre: 'Agro Ruta 9', pos: [-32.6195, -62.6752], foto: U('photo-1783740486439-b4487fad649f'), dir: 'Colectora de ejemplo km 500', horario: 'Lun a vie 8–18', autos: 'ruta' },
  { id: 'taller', tipo: 'taller', nombre: 'Taller Mecánico El Puente', pos: [-32.6331, -62.6950], foto: U('photo-1796314068694-e8e0ce52b9e3', 700), dir: 'Calle de ejemplo 1200', horario: 'Lun a vie 8–12 y 14–18' },
  { id: 'taller2', tipo: 'taller', nombre: 'Service Rápido', pos: [-32.6218, -62.6990], foto: U('photo-1702146713858-8e7d1cc29fe8', 700), dir: 'Calle de ejemplo 80', horario: 'Lun a sáb 8–13' },
  { id: 'gomeria', tipo: 'gomeria', nombre: 'Gomería La Rotonda', pos: [-32.6280, -62.6800], foto: U('photo-1792792963003-e45290c28443', 700), dir: 'Rotonda de ejemplo', horario: 'Todos los días · 24 h', h24: true },
  { id: 'gestoria', tipo: 'gestoria', nombre: 'Gestoría del Automotor', pos: [-32.6259, -62.6880], foto: U('photo-1794208710077-37b96fc9a6f6', 700), dir: 'Calle de ejemplo 135', horario: 'Lun a vie 8–14' },
  { id: 'mutual', tipo: 'mutual', nombre: 'Financiación para tu vehículo', pos: [-32.6268, -62.6900], foto: U('photo-1794208709613-1750c1a0483e', 700), dir: 'Consultá en cualquier agencia', horario: 'Créditos prendarios hasta 24 cuotas' },
];

const S = { capas: new Set(CAPAS.map((c) => c[0])), paseo: [] };
try { S.paseo = JSON.parse(localStorage.getItem('muestra.paseo') || '[]'); } catch { S.paseo = []; }
const guardar = () => { try { localStorage.setItem('muestra.paseo', JSON.stringify(S.paseo)); } catch { /* sin almacenamiento */ } };

const colorDe = (tipo) => CAPAS.find((c) => c[0] === tipo)[2];
const nombreCapa = (tipo) => ({ agencia: 'Agencia', taller: 'Taller', gomeria: 'Gomería', gestoria: 'Gestoría', mutual: 'Financiación' })[tipo];
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ── Mapa ──
const mapa = L.map('mapa', { zoomControl: false, attributionControl: true }).setView([-32.6262, -62.6886], 15);
L.control.zoom({ position: 'bottomright' }).addTo(mapa);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
  maxZoom: 19, subdomains: 'abcd',
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>',
}).addTo(mapa);

const marcas = {};
let linea = null;
LUGARES.forEach((l) => {
  const icono = L.divIcon({
    className: 'pin-caja',
    html: `<span class="pin" data-tipo="${l.tipo}"><img src="${l.foto.replace('w=900', 'w=120').replace('w=700', 'w=120')}" alt=""></span><span class="pin-nombre">${esc(l.nombre)}</span>`,
    iconSize: [56, 56], iconAnchor: [28, 56],
  });
  marcas[l.id] = L.marker(l.pos, { icono: true, icon: icono }).addTo(mapa).on('click', () => abrirPostal(l));
});

function pintarCapas() {
  document.getElementById('capas').innerHTML = CAPAS.map(([t, n, c]) =>
    `<button type="button" class="capa ${S.capas.has(t) ? 'on' : ''}" data-t="${t}"><i style-color="${c}"></i>${n}</button>`).join('');
  document.querySelectorAll('.capa i').forEach((i) => { i.style.background = i.getAttribute('style-color'); });
  document.querySelectorAll('.capa').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.t;
    S.capas.has(t) ? S.capas.delete(t) : S.capas.add(t);
    LUGARES.forEach((l) => { const m = marcas[l.id]; S.capas.has(l.tipo) ? m.addTo(mapa) : m.remove(); });
    pintarCapas();
  }));
}

// ── Postal ──
function abrirPostal(l) {
  cerrarPaseo();
  const autos = l.autos ? AUTOS[l.autos] : [];
  const enPaseo = S.paseo.includes(l.id);
  document.getElementById('postalCuerpo').innerHTML = `
    <div class="postal-foto"><img src="${l.foto}" alt="${esc(l.nombre)}"><span class="sello" data-tipo="${l.tipo}">${nombreCapa(l.tipo)}</span></div>
    <div class="postal-txt">
      <h2>${esc(l.nombre)}</h2>
      <p class="dato">📍 ${esc(l.dir)}</p>
      <p class="dato">🕘 ${esc(l.horario)}</p>
      ${autos.length ? `<h3>En su vidriera</h3><div class="fila-autos">${autos.map(tarjetaAuto).join('')}</div>` : ''}
      <div class="acciones">
        <button type="button" class="btn ${enPaseo ? 'quitar' : 'sumar'}" id="btnSumar">${enPaseo ? 'Quitar de mi paseo' : '+ Agregar a mi paseo'}</button>
        <a class="btn claro" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${l.pos.join(',')}">Cómo llegar</a>
      </div>
    </div>`;
  document.getElementById('btnSumar').onclick = () => {
    S.paseo = enPaseo ? S.paseo.filter((x) => x !== l.id) : [...S.paseo, l.id];
    guardar(); pintarPaseo(); abrirPostal(l);
  };
  const p = document.getElementById('postal'); p.hidden = false; requestAnimationFrame(() => p.classList.add('abierta'));
  mapa.panTo(l.pos);
}
function cerrarPostal() { const p = document.getElementById('postal'); p.classList.remove('abierta'); setTimeout(() => { p.hidden = true; }, 250); }
document.getElementById('cerrar').onclick = cerrarPostal;

function tarjetaAuto(a) {
  return `<article class="auto"><img src="${a.foto.replace('w=900', 'w=600')}" alt="${esc(a.nombre)}">
    <div class="auto-txt"><b>${esc(a.nombre)}</b><span>${a.anio} · ${a.km != null ? a.km.toLocaleString('es-AR') + ' km' : a.horas.toLocaleString('es-AR') + ' h de uso'}</span>
    <strong>${pesos(a.precio)}</strong></div></article>`;
}

// ── Mi paseo ──
function pintarPaseo() {
  const btn = document.getElementById('btnPaseo');
  const lugares = S.paseo.map((id) => LUGARES.find((l) => l.id === id)).filter(Boolean);
  btn.hidden = !lugares.length;
  btn.textContent = `Mi paseo · ${lugares.length} ${lugares.length === 1 ? 'lugar' : 'lugares'}`;
  if (linea) { linea.remove(); linea = null; }
  if (lugares.length > 1) linea = L.polyline(lugares.map((l) => l.pos), { color: '#FF4F9A', weight: 4, dashArray: '8 8', opacity: .9 }).addTo(mapa);
  document.querySelectorAll('.pin-caja').forEach((el) => el.classList.remove('en-paseo'));
  lugares.forEach((l, i) => { const el = marcas[l.id].getElement(); if (el) { el.classList.add('en-paseo'); el.dataset.n = i + 1; } });
}
function abrirPaseo() {
  cerrarPostal();
  const lugares = S.paseo.map((id) => LUGARES.find((l) => l.id === id)).filter(Boolean);
  const ruta = lugares.length
    ? `https://www.google.com/maps/dir/?api=1&destination=${lugares.at(-1).pos.join(',')}${lugares.length > 1 ? '&waypoints=' + lugares.slice(0, -1).map((l) => l.pos.join(',')).join('|') : ''}`
    : '#';
  document.getElementById('paseoCuerpo').innerHTML = `<h2>Mi paseo</h2><p class="nota">El recorrido sigue el orden en que fuiste guardando los lugares.</p>
    <ol class="paradas">${lugares.map((l) => `<li><img src="${l.foto.replace('w=900', 'w=160').replace('w=700', 'w=160')}" alt=""><div><b>${esc(l.nombre)}</b><span>${nombreCapa(l.tipo)} · ${esc(l.horario)}</span></div></li>`).join('')}</ol>
    <a class="btn sumar ancho" target="_blank" rel="noopener" href="${ruta}">Empezar el paseo en Google Maps</a>`;
  const p = document.getElementById('paseo'); p.hidden = false; requestAnimationFrame(() => p.classList.add('abierta'));
  if (lugares.length) mapa.fitBounds(L.latLngBounds(lugares.map((l) => l.pos)).pad(0.3));
}
function cerrarPaseo() { const p = document.getElementById('paseo'); p.classList.remove('abierta'); setTimeout(() => { p.hidden = true; }, 250); }
document.getElementById('btnPaseo').onclick = abrirPaseo;
document.getElementById('cerrarPaseo').onclick = cerrarPaseo;

// ── Vidriera en lista ──
document.getElementById('autos').innerHTML = Object.entries(AUTOS).flatMap(([ag, lista]) => lista.map((a) => {
  const l = LUGARES.find((x) => x.id === ag);
  return `<div class="auto-lista">${tarjetaAuto(a)}<button type="button" class="ver-mapa" data-id="${ag}">📍 ${esc(l.nombre)} · ver en el mapa</button></div>`;
})).join('');
document.querySelectorAll('.ver-mapa').forEach((b) => b.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  abrirPostal(LUGARES.find((l) => l.id === b.dataset.id));
}));

pintarCapas();
pintarPaseo();
