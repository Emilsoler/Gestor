// La cotización de «Vehículos» como imagen para mandar por WhatsApp (pedido de la persona, 30/11/2026). Sale de la app,
// así que no lleva el precio de InfoAuto ni el porcentaje: el monto va redondeado hacia abajo y las cuotas son las de ese monto.
import { plata } from '../../cobranzas/textos.js';

const escudo = typeof Image === 'function' ? Object.assign(new Image(), { src: new URL('../logo.svg', import.meta.url).href }) : null;

/** El monto que se puede mostrar afuera: con el tope y el redondeo hacia abajo de Parámetros (como `montoMaximo`). */
export function montoParaCompartir(capital, a) {
  const paso = Math.max(1, Number(a?.redondeo) || 1), tope = Number(a?.monto_maximo) || 0;
  const m = Math.floor((tope > 0 ? Math.min(capital, tope) : capital) / paso) * paso;
  return m > 0 && m >= (Number(a?.monto_minimo) || 0) ? m : 0;
}

function dibujar({ marcaModelo, version, anio, monto, cuotas, foto }) {
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 });
  const x = c.getContext('2d');
  const texto = (t, px, y, tam, color = '#fff', peso = 500, ancho = 980) => {
    const fuente = () => { x.font = `${peso} ${tam}px Barlow, Arial, sans-serif`; };
    for (fuente(); tam > 20 && x.measureText(t).width > ancho; fuente()) tam--;
    x.fillStyle = color; x.textAlign = 'center'; x.fillText(t, px, y);
  };
  x.fillStyle = '#000'; x.fillRect(0, 0, 1080, 1080);
  // El escudo es un círculo negro: el aro blanco lo separa del fondo.
  // Con foto del vehículo (pedido de la persona, 30/11/2026) el escudo se corre y la foto va al lado, sobre blanco.
  const hayFoto = !!(foto?.complete && foto.naturalWidth);
  const cx = hayFoto ? 285 : 540;
  if (escudo?.complete && escudo.naturalWidth) x.drawImage(escudo, cx - 95, 40, 190, 190);
  x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.arc(cx, 135, 95, 0, 2 * Math.PI); x.stroke();
  if (hayFoto) {
    const caja = { x: 470, y: 30, w: 460, h: 210 };
    x.fillStyle = '#fff'; x.fillRect(caja.x, caja.y, caja.w, caja.h);
    const k = Math.min((caja.w - 12) / foto.naturalWidth, (caja.h - 12) / foto.naturalHeight);
    const w = foto.naturalWidth * k, h = foto.naturalHeight * k;
    x.drawImage(foto, caja.x + (caja.w - w) / 2, caja.y + (caja.h - h) / 2, w, h);
  }
  texto('MUTUAL BELL', 540, 300, 60, '#fff', 700);
  x.fillStyle = '#fff';
  for (let i = 25; i < 1080; i += 100) x.fillRect(i, 330, 50, 18);
  texto(marcaModelo, 540, 430, 38, '#d9d9d9');
  texto(version, 540, 495, 50, '#fff', 700);
  texto(anio, 540, 555, 40);
  texto('Monto del crédito', 540, 650, 40);
  texto(plata(monto), 540, 735, 78, '#ffc61a', 700);
  x.fillStyle = '#ffc61a'; x.fillRect(60, 785, 960, 5);
  cuotas.forEach((q, i) => {
    const px = 1080 * (2 * i + 1) / (2 * cuotas.length);
    texto(`${q.n} cuotas de`, px, 865, 38, '#fff', 500, 480);
    texto(plata(q.cuota), px, 938, 60, '#ffc61a', 700, 480);
  });
  texto('Con gastos incluidos', 540, 1025, 32, '#d9d9d9');
  return c;
}

/** Sin esperas a propósito: el iPhone solo deja abrir «compartir» pegado al toque del botón. */
export function imagenCotizacion(datos) {
  const [, base64] = dibujar(datos).toDataURL('image/png').split(',');
  return new Blob([Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))], { type: 'image/png' });
}
