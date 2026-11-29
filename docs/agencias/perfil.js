// El logo de cada agencia (pedido de la persona del 29/11/2026): encabezado estilo perfil, con las franjas de la Mutual
// como portada y «Mutual Bell» arriba a la derecha. Lo usan el cotizador y la solapa Agencias del panel.

/** Solo una imagen metida en el texto: nunca una dirección de internet ni otra cosa que venga en ese campo. */
export const esLogo = (v) => typeof v === 'string' && v.length <= 280000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);

/** Para la agencia sin logo: las iniciales de las dos primeras palabras. */
export const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).slice(0, 2).map((p) => [...p][0] || '').join('').toUpperCase();
