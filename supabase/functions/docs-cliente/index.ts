// «Link para el cliente» del cotizador (migración 0062). Va aparte de `agencias` porque atiende a alguien sin cuenta: se
// publica con verify_jwt: false y controla acá cada pedido.
//   * Agencia (con sesión y `agencias.link_cliente`): estado {consulta}, generar {consulta, items}, anular {consulta},
//     adjuntar {solicitud}. Nunca recibe enlaces a los archivos del cliente.
//   * Cliente (código del enlace + 3 últimos números del documento): abrir {t, d}, subir (multipart: t, d, item,
//     consentimiento, archivo), terminar {t, d}. No ve importes, ni nombres, ni puede volver a abrir lo que subió.
import { PEDIBLES } from '../../../docs/agencias/pedido.js';
import { MAX_BYTES, tipoArchivo } from '../agencias/solicitud.js';

const URL_BASE = Deno.env.get('SUPABASE_URL') || '';
const CLAVE_SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const ORIGENES = (Deno.env.get('GESTOR_ORIGENES') || 'https://emilsoler.github.io,http://127.0.0.1:8080').split(',').map((s) => s.trim());
const CARPETA = 'solicitudes';
const conClave = { apikey: CLAVE_SERVICIO, authorization: `Bearer ${CLAVE_SERVICIO}` };
const servicio = { ...conClave, 'content-type': 'application/json', accept: 'application/json' };

class Falla extends Error {
  constructor(mensaje: string, public status: number, public codigo: string) { super(mensaje); }
}
const ERRORES: Record<string, [string, number]> = {
  enlace: ['Este enlace ya no está disponible. Pedile uno nuevo a la agencia.', 410],
  enviado: ['Tu documentación ya fue enviada. ¡Gracias!', 410],
  trabado: ['Se superaron los intentos. Pedile un enlace nuevo a la agencia.', 429],
  clave: ['Esos números no coinciden con tu documento.', 403],
};

async function base(ruta: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { ...init, headers: { ...servicio, ...(init.headers || {}) } });
  if (!r.ok) throw new Falla('No se pudo consultar la base de datos. Probá de nuevo en un momento.', 502, 'base');
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const rpc = (n: string, args: unknown) => base(`rpc/${n}`, { method: 'POST', body: JSON.stringify(args) });
const esUuid = (x: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(x ?? ''));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const resumen = (p: any) => (p ? {
  estado: p.estado === 'abierto' && Date.parse(p.vence) < Date.now() ? 'vencido' : p.intentos >= 5 && p.estado === 'abierto' ? 'trabado' : p.estado,
  vence: p.vence, items: p.items,
  archivos: (p.archivos || []).map((x: any) => ({ item: x.item, nombre: x.nombre })),
} : null);

async function borrarArchivos(paths: string[]) {
  if (!paths.length) return;
  try {
    await fetch(`${URL_BASE}/storage/v1/object/${CARPETA}`, { method: 'DELETE', headers: { ...conClave, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
  } catch { /* quedan huérfanos: no traban nada */ }
}

/** Lo que quedó sin usar una semana después de vencido se borra, con sus archivos. */
async function limpiar() {
  const limite = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const xs = await base(`pedidos_documentos?estado=neq.usado&vence=lt.${limite}`, { method: 'DELETE', headers: { prefer: 'return=representation' } });
  await borrarArchivos((xs || []).flatMap((p: any) => (p.archivos || []).map((a: any) => String(a.path))));
}

async function deCliente(accion: string, pedido: any, form: FormData | null) {
  const t = String(pedido.t || ''), d = String(pedido.d || '');
  if (!/^[0-9a-f]{64}$/.test(t) || !/^\d{3}$/.test(d)) throw new Falla(...falla('enlace'));
  const p = await rpc('pedido_abrir', { p_hash: await sha(t), p_clave: d });
  if (p?.error) throw new Falla(...falla(p.error));
  const vista = () => ({ agencia: p.agencia, items: p.items, vence: p.vence, archivos: (p.archivos || []).map((x: any) => ({ item: x.item })) });
  if (accion === 'abrir') return vista();
  if (accion === 'terminar') {
    if (!p.archivos?.length) throw new Falla('Adjuntá al menos un archivo antes de enviar.', 400, 'vacio');
    await base(`pedidos_documentos?id=eq.${p.id}&estado=eq.abierto`, { method: 'PATCH', body: JSON.stringify({ estado: 'enviado' }) });
    // Si la agencia ya mandó la solicitud sin esperar, lo del cliente se le suma ahora.
    const [fila] = await base(`pedidos_documentos?id=eq.${p.id}&select=vendedor_id,cuit,creado`);
    const [sol] = await base(`solicitudes_credito?vendedor_id=eq.${fila.vendedor_id}&cuit=eq.${fila.cuit}&estado=in.(pendiente,en_analisis)&momento=gte.${encodeURIComponent(fila.creado)}&select=id&order=momento.desc&limit=1`);
    if (sol) await rpc('pedido_adjuntar', { p_vendedor: fila.vendedor_id, p_solicitud: sol.id }).catch(() => {});
    return { ok: true };
  }
  const item = String(form?.get('item') || ''), f = form?.get('archivo');
  if (form?.get('consentimiento') !== 'si') throw new Falla('Para adjuntar tenés que marcar la autorización.', 400, 'consentimiento');
  if (!p.items.includes(item) || !(f instanceof File) || !f.size) throw new Falla('Falta el archivo.', 400, 'pedido');
  if (f.size > MAX_BYTES) throw new Falla('El archivo pesa más de 10 MB.', 413, 'tamano');
  if ((p.archivos || []).length >= 20) throw new Falla('Llegaste al máximo de archivos.', 400, 'cantidad');
  const bytes = new Uint8Array(await f.arrayBuffer()), tipo = tipoArchivo(bytes);
  if (!tipo) throw new Falla('Solo se pueden adjuntar PDF o fotos JPG.', 415, 'tipo');
  const path = `cliente/${p.id}/${item}-${crypto.randomUUID()}.${tipo.ext}`;
  const r = await fetch(`${URL_BASE}/storage/v1/object/${CARPETA}/${path}`, { method: 'POST', headers: { ...conClave, 'content-type': tipo.tipo, 'x-upsert': 'false' }, body: bytes });
  if (!r.ok) throw new Falla('No se pudo guardar el archivo. Probá de nuevo.', 502, 'almacen');
  const n = (p.archivos || []).filter((x: any) => x.item === item).length + 1;
  // El nombre lo pone el sistema: así la Mutual distingue lo que mandó el cliente y no viaja el nombre original.
  const nombre = `Cliente - ${(PEDIBLES as Record<string, string>)[item]}${n > 1 ? ` ${n}` : ''}.${tipo.ext}`;
  let guardado = false;
  try {
    guardado = await rpc('pedido_archivo', { p_id: p.id, p_archivo: { slot: 'documentacion', item, nombre, path, tipo: tipo.tipo, tamano: bytes.length, sha256: hex(await crypto.subtle.digest('SHA-256', bytes)) } });
  } finally { if (!guardado) await borrarArchivos([path]); }
  if (!guardado) throw new Falla(...falla('enlace'));
  return { ok: true };
}

function falla(c: string): [string, number, string] {
  const [m, s] = ERRORES[c] || ERRORES.enlace;
  return [m, s, c];
}

async function deAgencia(accion: string, pedido: any, jwt: string) {
  if (!jwt) throw new Falla('Falta iniciar sesión.', 401, 'sin_sesion');
  const anon = (() => { try { return String(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default || ''); } catch { return ''; } })() || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const u = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: anon, authorization: `Bearer ${jwt}` } });
  if (!u.ok) throw new Falla('La sesión venció: volvé a ingresar.', 401, 'sin_sesion');
  const uid = (await u.json())?.id;
  const ag = (await rpc('agencia_sesion', { p_user: uid }))?.agencia;
  if (!ag || ag.miembro || ag.clave_temporal) throw new Falla('Esta cuenta no puede usar esta función.', 403, 'sin_acceso');
  const [fila] = await base(`agencias?id=eq.${ag.id}&select=link_cliente`);
  if (!fila?.link_cliente) {
    if (accion === 'estado') return { habilitado: false };
    throw new Falla('Pedido desconocido.', 400, 'accion');
  }
  if (accion === 'adjuntar') {
    if (!esUuid(pedido.solicitud)) throw new Falla('Falta la solicitud.', 400, 'pedido');
    const g = await rpc('pedido_adjuntar', { p_vendedor: ag.vendedor_id, p_solicitud: pedido.solicitud });
    if (g?.error) throw new Falla('No se pudieron sumar los documentos del cliente.', 400, g.error);
    return g;
  }
  // El CUIT sale de una consulta al BCRA de esta agencia, no de lo que mande el navegador.
  if (!esUuid(pedido.consulta)) throw new Falla('Primero consultá el CUIT del cliente.', 400, 'consulta');
  const [c] = await base(`consultas_bcra?id=eq.${pedido.consulta}&select=cuit,consultado_por,momento`);
  if (!c || c.consultado_por !== `Agencia · ${ag.nombre}` || Date.parse(c.momento) < Date.now() - 3 * 86_400_000) {
    throw new Falla('La consulta de este cliente venció: consultá el CUIT de nuevo.', 400, 'consulta');
  }
  const filtro = `pedidos_documentos?vendedor_id=eq.${ag.vendedor_id}&cuit=eq.${c.cuit}&estado=neq.usado`;
  if (accion === 'estado') return { habilitado: true, pedido: resumen((await base(`${filtro}&select=*`))[0]) };
  if (accion === 'anular') {
    const [p] = await base(filtro, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ estado: 'anulado' }) });
    return { habilitado: true, pedido: resumen(p) };
  }
  if (accion === 'generar') {
    const items = [...new Set(Array.isArray(pedido.items) ? pedido.items.map(String) : [])].filter((k) => Object.hasOwn(PEDIBLES, k as string));
    if (!items.length) throw new Falla('Elegí qué documentos tiene que mandar el cliente.', 400, 'items');
    await limpiar().catch(() => {});
    const t = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    const p = await rpc('pedido_generar', { p_agencia: ag.id, p_vendedor: ag.vendedor_id, p_cuit: c.cuit, p_items: items, p_hash: await sha(t) });
    if (p?.error) throw new Falla('Se generaron demasiados enlaces hoy. Probá mañana.', 429, 'tope');
    return { habilitado: true, t, agencia: ag.nombre, pedido: resumen(p) };
  }
  throw new Falla('Pedido desconocido.', 400, 'accion');
}

export async function manejar(req: Request): Promise<Response> {
  const origen = req.headers.get('origin') || '';
  const cors: Record<string, string> = {
    ...(ORIGENES.includes(origen) ? { 'access-control-allow-origin': origen, vary: 'origin' } : {}),
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    'access-control-max-age': '600',
  };
  const responder = (cuerpo: unknown, status: number) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return responder({ error: 'metodo', mensaje: 'Solo POST.' }, 405);
  try {
    let pedido: any, form: FormData | null = null;
    if (Number(req.headers.get('content-length') || 0) > MAX_BYTES + 100_000) throw new Falla('El archivo pesa más de 10 MB.', 413, 'tamano');
    try {
      if (/multipart\/form-data/i.test(req.headers.get('content-type') || '')) {
        form = await req.formData();
        pedido = { accion: 'subir', t: form.get('t'), d: form.get('d') };
      } else pedido = await req.json();
    } catch { throw new Falla('El pedido no se pudo leer.', 400, 'pedido'); }
    const accion = String(pedido?.accion || '');
    if (['abrir', 'terminar'].includes(accion) || (accion === 'subir' && form)) return responder(await deCliente(accion, pedido, form), 200);
    return responder(await deAgencia(accion, pedido, (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')), 200);
  } catch (e) {
    if (e instanceof Falla) return responder({ error: e.codigo, mensaje: e.message }, e.status);
    console.error('docs-cliente:', (e as Error)?.name);
    return responder({ error: 'red', mensaje: 'No se pudo completar. Probá de nuevo en un momento.' }, 502);
  }
}

Deno.serve(manejar);
