// Prepara el logo en el dispositivo antes de guardarlo: lo vuelve a dibujar en un cuadrado de 400 px sobre fondo blanco.
// Al redibujarlo no queda nada del archivo original (ni datos ocultos como lugar o fecha) y pesa poco.
const LADO = 400;
const MAX_BYTES = 200000;

export async function abrirImagen(archivo) {
  if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) throw new Error('El logo tiene que ser una imagen PNG o JPG.');
  if (archivo.size > 10 * 1024 * 1024) throw new Error('La imagen pesa más de 10 MB.');
  try { return await createImageBitmap(archivo); } catch { throw new Error('No se pudo abrir esa imagen. Probá con otra.'); }
}

/** Con qué conviene arrancar: una imagen casi cuadrada llena el círculo; una apaisada o alta va entera. */
export const modoSugerido = (img) => (Math.abs(img.width / img.height - 1) < 0.08 ? 'llenar' : 'entero');

/** `llenar`: cubre el círculo (recorta los bordes). `entero`: se ve completa, con margen blanco. */
export function armarLogo(img, modo) {
  const c = document.createElement('canvas');
  c.width = c.height = LADO;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, LADO, LADO);
  x.imageSmoothingQuality = 'high';
  const k = modo === 'llenar' ? LADO / Math.min(img.width, img.height) : (LADO * 0.94) / Math.hypot(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  x.drawImage(img, (LADO - w) / 2, (LADO - h) / 2, w, h);
  for (const [tipo, calidad] of [['image/png'], ['image/jpeg', 0.9], ['image/jpeg', 0.7]]) {
    const url = c.toDataURL(tipo, calidad);
    if ((url.length - url.indexOf(',') - 1) * 0.75 <= MAX_BYTES) return url;
  }
  throw new Error('No se pudo achicar la imagen. Probá con otra más simple.');
}
