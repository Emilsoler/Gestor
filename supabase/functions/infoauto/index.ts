// Cotización de vehículos: consultas a la API de InfoAuto (función `infoauto` de Supabase).
//
// La app manda:  { ruta: '/search/', params: { ... } }   (una consulta GET a InfoAuto)
// y la función devuelve lo que InfoAuto respondió. Ejemplos de rutas permitidas:
//   /datetime   /current_year   /brands/   /search/   /models/{codia}   /models/{codia}/prices/   /models/{codia}/list_price
//
// Usuario y contraseña NO están en el código: se cargan como secretos en Supabase
//   INFOAUTO_USER, INFOAUTO_PASS (y opcional INFOAUTO_API, por defecto el servicio real de producción).
// El token se guarda en public.infoauto_token y se reutiliza (dura 1 hora; se renueva con el refresh token
// de 24 horas). Pedir un token nuevo en cada consulta se considera mal uso de la API.
// No se permiten las rutas que bajan el catálogo completo (/batch/, /brands/download/).
// foto.js es copia exacta de supabase/functions/agencias/foto.js (lo comprueban las pruebas).
import { MAX_FOTO, base64, tipoImagen, urlDeFoto } from './foto.js';

const URL_BASE = Deno.env.get('SUPABASE_URL') || '';
const CLAVE_SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const API = (Deno.env.get('INFOAUTO_API') || 'https://api.infoauto.com.ar').replace(/\/+$/, '');
const ORIGENES = (Deno.env.get('GESTOR_ORIGENES') || 'https://emilsoler.github.io,http://127.0.0.1:8080').split(',').map((s) => s.trim());

function clavePublica() {
  try {
    const claves = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    if (claves.default) return String(claves.default);
  } catch { /* formato viejo: abajo */ }
  return Deno.env.get('SUPABASE_ANON_KEY') || '';
}

function cabeceras(req: Request) {
  const origen = req.headers.get('origin') || '';
  return {
    ...(ORIGENES.includes(origen) ? { 'access-control-allow-origin': origen, vary: 'origin' } : {}),
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    'access-control-max-age': '600',
  };
}

type Cors = Record<string, string>;
const responder = (cuerpo: unknown, status: number, cors: Cors) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } });

// Rutas permitidas (solo consultas puntuales, nunca el catálogo entero).
const PERMITIDAS = [
  /^\/datetime$/, /^\/current_year$/, /^\/brands\/$/, /^\/brands\/\d+\/(models|groups|prices)\/$/,
  /^\/brands\/\d+\/groups\/\d+\/(models|prices)\/$/, /^\/search\/$/, /^\/models\/\d{1,10}$/,
  /^\/models\/\d{1,10}\/(list_price|prices\/|as_codia|photos\/|features\/)$/, /^\/features\/$/, /^\/features\/\d+\/choices\/$/,
];

// Una cuenta «solo panel máster» (migración 0057) usa la solapa «Vehículos»: solo la búsqueda y los precios. El resto de
// lo permitido arriba (fichas, fotos…) queda para los miembros del gestor.
const SOLO_PRECIOS = [
  /^\/brands\/$/, /^\/brands\/\d+\/groups\/$/, /^\/brands\/\d+\/groups\/\d+\/models\/$/, /^\/search\/$/,
  /^\/models\/\d{1,10}\/(list_price|prices\/)$/,
];

// «/models/{codia}/foto» no es una ruta de InfoAuto: pide la foto ya convertida en imagen. La app no puede mostrar
// direcciones de otros sitios (CSP), y así tampoco recibe la dirección original.
const PEDIDO_FOTO = /^\/models\/(\d{1,10})\/foto$/;
// El mismo corte que las agencias: si InfoAuto pide no usar las fotos, AGENCIAS_FOTOS=no las apaga en los dos lados.
const FOTOS = (Deno.env.get('AGENCIAS_FOTOS') || 'si').toLowerCase() !== 'no';

/** La foto del modelo como data:image/…;base64, o null. Cualquier falla es «sin foto»: el precio no depende de esto. */
async function fotoDe(codia: string): Promise<string | null> {
  if (!FOTOS) return null;
  try {
    const { status, cuerpo } = await consulta(`/models/${codia}/photos/`, {});
    const url = status < 400 ? urlDeFoto(cuerpo, `${API}/`) : null;
    if (!url) return null;
    // Si la foto está en la misma API, va con el token; si es de otro servidor, sin nada.
    const mismaApi = new URL(url).host === new URL(API).host;
    const r = await fetch(url, mismaApi ? conCliente({ headers: { authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(15_000) }) : { signal: AbortSignal.timeout(15_000) });
    if (!r.ok || Number(r.headers.get('content-length') || 0) > MAX_FOTO) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    const tipo = bytes.length <= MAX_FOTO ? tipoImagen(bytes) : null;
    return tipo ? `data:${tipo};base64,${base64(bytes)}` : null;
  } catch (e) {
    console.error(JSON.stringify({ infoauto: 'foto', error: (e as Error)?.name }));
    return null;
  }
}

/** El pedido a la base con la sesión de la persona. `panel_acceso` autoriza a los miembros y a las cuentas máster;
 *  a cualquier otra cuenta (una agencia, por ejemplo) la puerta de la API la rechaza antes. */
async function miAcceso(jwt: string) {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/panel_acceso`, {
    method: 'POST',
    headers: { apikey: clavePublica(), authorization: `Bearer ${jwt}`, 'content-type': 'application/json', accept: 'application/json' },
    body: '{}',
  });
  if (r.status === 401) return { status: 401 };
  if (!r.ok) return { status: r.status };
  return { status: 200, acceso: await r.json() };
}

/** La fila del token, con la clave de servicio (nadie más puede leerla). */
async function tokenGuardado(): Promise<any> {
  const r = await fetch(`${URL_BASE}/rest/v1/infoauto_token?id=eq.1&select=*`, {
    headers: { apikey: CLAVE_SERVICIO, authorization: `Bearer ${CLAVE_SERVICIO}`, accept: 'application/json' },
  });
  if (!r.ok) return null;
  const [fila] = await r.json();
  return fila || null;
}

async function guardarToken(t: { access: string; refresh: string }) {
  const ahora = Date.now();
  await fetch(`${URL_BASE}/rest/v1/infoauto_token?on_conflict=id`, {
    method: 'POST',
    headers: {
      apikey: CLAVE_SERVICIO, authorization: `Bearer ${CLAVE_SERVICIO}`, 'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      id: 1, access_token: t.access, refresh_token: t.refresh,
      access_vence: new Date(ahora + 55 * 60_000).toISOString(),   // vale 1 hora: se renueva antes
      refresh_vence: new Date(ahora + 23 * 3_600_000).toISOString(), // vale 24 horas
      actualizado: new Date(ahora).toISOString(),
    }),
  });
}

class ErrorInfoAuto extends Error {
  constructor(mensaje: string, public status: number, public codigo: string) { super(mensaje); }
}

function leerTokens(d: any): { access: string; refresh: string } {
  const access = d?.access_token ?? d?.accessToken ?? d?.access ?? '';
  const refresh = d?.refresh_token ?? d?.refreshToken ?? d?.refresh ?? '';
  if (!access) throw new ErrorInfoAuto('InfoAuto respondió el login con un formato que no se esperaba.', 502, 'formato_login');
  return { access: String(access), refresh: String(refresh) };
}

// Certificado intermedio «WR3» de Google Trust Services (público; vence el 20/02/2029; SHA-256 2fe357db13751ff9160e8735
// 4975b3407498f41c9bd16a48657866e6e5a9b4c7, bajado de pki.goog y comparado con la cadena que InfoAuto mostró en SSL Labs el
// 03/12/2026). InfoAuto a veces manda su certificado sin este intermedio y Deno corta con «invalid peer certificate:
// UnknownIssuer». Agregarlo como confiable (además de las raíces de siempre) arma la cadena igual: la verificación sigue
// prendida. Si InfoAuto cambia de emisor, este cliente no estorba (se usan también las raíces normales).
const WR3_PEM = `-----BEGIN CERTIFICATE-----
MIIFCzCCAvOgAwIBAgIQf/AFqRVo1jq8IoYWhKpLWjANBgkqhkiG9w0BAQsFADBH
MQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExM
QzEUMBIGA1UEAxMLR1RTIFJvb3QgUjEwHhcNMjMxMjEzMDkwMDAwWhcNMjkwMjIw
MTQwMDAwWjA7MQswCQYDVQQGEwJVUzEeMBwGA1UEChMVR29vZ2xlIFRydXN0IFNl
cnZpY2VzMQwwCgYDVQQDEwNXUjMwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEK
AoIBAQCPNHWHr4RyFI0HEJFvA6zx1Ag1mhnymxiJNGyYj3rU3eoF6N4bfIxUErp5
ivsYDQ18nPO9OOSoXsYzy0aJb0ag6TdjjdzM1ZdOMq17HSMFufV7SUOY0LxXx1N4
GLHtp1SyfIa+8FRFvIe6mVkd9LjbAPuBT0YrYl6xOqUqFyOsor7FjuVe/XEefaS0
I30EUrI00t+ZrIfGTFlf+OZPjnWSwrIwRpLQtg3H5Iln/z9UlCdl4wHISiyEL2Vf
za1c/aatQVvcTD8XlpF9qdg8Uyoc0ObUd+ZDSsK3+Eiiza1jtSVrlnIdgUVvhmnE
5OZ4TDHmoX+nAXMKh++HiXLM08WNAgMBAAGjgf4wgfswDgYDVR0PAQH/BAQDAgGG
MB0GA1UdJQQWMBQGCCsGAQUFBwMBBggrBgEFBQcDAjASBgNVHRMBAf8ECDAGAQH/
AgEAMB0GA1UdDgQWBBTHgfX9jojZADxNY6JQMSSgziP+IzAfBgNVHSMEGDAWgBTk
rysmcRorSCeFL1JmLO/wiRNxPjA0BggrBgEFBQcBAQQoMCYwJAYIKwYBBQUHMAKG
GGh0dHA6Ly9pLnBraS5nb29nL3IxLmNydDArBgNVHR8EJDAiMCCgHqAchhpodHRw
Oi8vYy5wa2kuZ29vZy9yL3IxLmNybDATBgNVHSAEDDAKMAgGBmeBDAECATANBgkq
hkiG9w0BAQsFAAOCAgEAnI1DlJQzSKcWbyXXrJSsgKMo6KG74TMqhsuTg67a0FX0
2752+eiJb5YsOJc8DVOHalwpOvbuPdl5BuAEgIK4Va7l9j3J9M1/EjeWjGTM3Ros
zmBJGu82oz6EWi5q75xeF+onJmh2Hm98a/yJAI/mODXq5LofYcQ9AffKP9ZMZu+Y
wW+/qHqyX2JhaOntvl7i8S+l1Y8CcKEqM1NFK4s4EBYPRFjZDawOHX7fSchbSMVP
n5Nu04lrU6xufuZqRosEQw2o0UAyzDoyA52NXzJTWr1G2FVg/0A9hdrQ/6fe9G31
67zKxNqXErs6MpHttEouGbpm2ftzrmcvruYxTfxc4G2GwBi3LFLozNpy042gDfXB
zDyn1staWsy7+QnzMlR59Fz6jBOk5R4LT+ma0+KjnfRhMh5T2ucm69HkvNQtDZlV
a1tLUlzs0zLEdQSehTCjZ6SYsGt2bMVK6dvtxzcyCP0QDUFnNXCwgw12+mGSkAuj
4ORi8kMRpnL8UEjkNbdw9KL1eYbEC3D0GPue2Yk2AGhxkmcdm1BoOp05kYw/Nnqg
h7QV8DKyBTUHbjH0pXlLiOsSOY+CLh1eTM+Do6rSjqGnDQeUXylZmPCmuveaw38I
VnBaa6Eiz6pngZ1u6OeO/1UzfhmyTm0n0G+9JZ3KS2Mq08isNgXHLnhlHJaphpE=
-----END CERTIFICATE-----`;
const clienteInfoAuto: unknown = (() => {
  try {
    const crear = (Deno as any).createHttpClient;
    return typeof crear === 'function' ? crear({ caCerts: [WR3_PEM] }) : null;
  } catch { return null; }
})();
console.log(JSON.stringify({ infoauto: 'tls', intermedio: !!clienteInfoAuto }));
const conCliente = (init: RequestInit): RequestInit => (clienteInfoAuto ? ({ ...init, client: clienteInfoAuto } as RequestInit) : init);

/** Un pedido a InfoAuto con un reintento si la conexión se corta antes de que conteste (error de red, que Deno da como
 *  TypeError; no una respuesta con error, ni la demora de 20 s). Cada intento fallido queda en el registro con el detalle
 *  (pedido de la persona del 03/12/2026). Igual que en `agencias`. */
async function pedirInfoAuto(url: string | URL, init: RequestInit, paso: string): Promise<Response> {
  for (let intento = 1; ; intento++) {
    try {
      return await fetch(url, conCliente({ ...init, signal: AbortSignal.timeout(20_000) }));
    } catch (e) {
      const err = e as Error;
      console.error(JSON.stringify({ infoauto: 'red', paso, intento, error: err?.name, mensaje: String(err?.message || e).slice(0, 300) }));
      if (intento >= 2 || err?.name !== 'TypeError') throw new ErrorInfoAuto('No se pudo conectar con InfoAuto. Probá de nuevo en un momento.', 502, 'red');
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

/** Un access token vigente: el guardado, o uno renovado, o (solo si hace falta) uno nuevo con usuario y contraseña. */
async function accessToken(): Promise<string> {
  const fila = await tokenGuardado();
  const ahora = Date.now();
  if (fila?.access_token && fila.access_vence && Date.parse(fila.access_vence) > ahora + 30_000) return fila.access_token;

  if (fila?.refresh_token && fila.refresh_vence && Date.parse(fila.refresh_vence) > ahora + 30_000) {
    const r = await pedirInfoAuto(`${API}/cars/auth/refresh`, { method: 'POST', headers: { authorization: `Bearer ${fila.refresh_token}` } }, 'refresh');
    if (r.ok) {
      const t = leerTokens(await r.json());
      if (!t.refresh) t.refresh = fila.refresh_token;
      await guardarToken(t);
      return t.access;
    }
  }

  const usuario = Deno.env.get('INFOAUTO_USER') || '';
  const clave = Deno.env.get('INFOAUTO_PASS') || '';
  if (!usuario || !clave) throw new ErrorInfoAuto('Faltan cargar el usuario y la contraseña de InfoAuto en Supabase (secretos INFOAUTO_USER e INFOAUTO_PASS).', 503, 'sin_credenciales');
  const r = await pedirInfoAuto(`${API}/cars/auth/login`, {
    method: 'POST', headers: { authorization: `Basic ${btoa(`${usuario}:${clave}`)}` },
  }, 'login');
  if (r.status === 401 || r.status === 403) throw new ErrorInfoAuto('InfoAuto no aceptó el usuario o la contraseña cargados.', 502, 'login_rechazado');
  if (!r.ok) throw new ErrorInfoAuto(`InfoAuto respondió ${r.status} al iniciar sesión.`, 502, 'login');
  const t = leerTokens(await r.json());
  await guardarToken(t);
  return t.access;
}

async function consulta(ruta: string, params: Record<string, unknown>): Promise<{ status: number; cuerpo: unknown; paginacion: unknown }> {
  const url = new URL(`${API}/cars/pub${ruta}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    url.searchParams.set(String(k).slice(0, 40), String(v).slice(0, 200));
  }
  const pedir = async (token: string) => pedirInfoAuto(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } }, ruta);
  let r = await pedir(await accessToken());
  if (r.status === 401) { // el token pudo vencer antes de lo previsto: se descarta y se renueva una vez
    await fetch(`${URL_BASE}/rest/v1/infoauto_token?id=eq.1`, { method: 'PATCH', headers: { apikey: CLAVE_SERVICIO, authorization: `Bearer ${CLAVE_SERVICIO}`, 'content-type': 'application/json' }, body: JSON.stringify({ access_vence: new Date(0).toISOString() }) });
    r = await pedir(await accessToken());
  }
  const texto = await r.text();
  let cuerpo: unknown = texto;
  try { cuerpo = texto ? JSON.parse(texto) : null; } catch { /* queda el texto */ }
  // InfoAuto devuelve las listas por páginas y cuenta cuántas hay en la cabecera X-Pagination.
  let paginacion: unknown = null;
  const cab = r.headers.get('x-pagination');
  if (cab) { try { paginacion = JSON.parse(cab); } catch { paginacion = null; } }
  return { status: r.status, cuerpo, paginacion };
}

export async function manejar(req: Request): Promise<Response> {
  const cors = cabeceras(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return responder({ error: 'metodo', mensaje: 'Solo POST.' }, 405, cors);

  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return responder({ error: 'sin_sesion', mensaje: 'Falta iniciar sesión.' }, 401, cors);
  const a = await miAcceso(jwt);
  if (a.status === 401) return responder({ error: 'sin_sesion', mensaje: 'La sesión venció: volvé a ingresar.' }, 401, cors);
  if (a.status === 403) return responder({ error: 'sin_acceso', mensaje: 'Esta cuenta no está autorizada para usar la app.' }, 403, cors);
  if (a.status !== 200) return responder({ error: 'base', mensaje: 'No se pudo consultar la base de datos. Probá de nuevo en un momento.' }, 502, cors);
  if (!a.acceso?.autorizado) return responder({ error: 'sin_acceso', mensaje: 'Esta cuenta no está autorizada para usar la app.' }, 403, cors);
  if (a.acceso.clave_temporal) return responder({ error: 'clave_temporal', mensaje: 'Antes de consultar, elegí tu contraseña definitiva.' }, 403, cors);

  let pedido: any;
  try { pedido = await req.json(); } catch { return responder({ error: 'pedido', mensaje: 'El pedido no se pudo leer.' }, 400, cors); }
  const ruta = String(pedido?.ruta ?? '');
  const permitidas = a.acceso.miembro === true ? PERMITIDAS : SOLO_PRECIOS;
  const foto = ruta.match(PEDIDO_FOTO);
  if (foto) return responder({ ruta, resultado: { foto: await fotoDe(foto[1]) } }, 200, cors);
  if (!permitidas.some((re) => re.test(ruta))) return responder({ error: 'ruta', mensaje: 'Esa consulta no está permitida.' }, 400, cors);

  try {
    const r = await consulta(ruta, pedido?.params || {});
    if (r.status >= 400) {
      console.error(JSON.stringify({ infoauto: 'error', ruta, status: r.status }));
      return responder({ error: 'infoauto', status: r.status, mensaje: `InfoAuto respondió ${r.status}.`, detalle: r.cuerpo }, r.status === 429 ? 429 : 502, cors);
    }
    return responder({ ruta, resultado: r.cuerpo, paginacion: r.paginacion }, 200, cors);
  } catch (e) {
    if (e instanceof ErrorInfoAuto) {
      console.error(JSON.stringify({ infoauto: 'error', codigo: e.codigo }));
      return responder({ error: e.codigo, mensaje: e.message }, e.status, cors);
    }
    console.error(JSON.stringify({ infoauto: 'inesperado', error: (e as Error)?.name, mensaje: String((e as Error)?.message || e).slice(0, 300) }));
    return responder({ error: 'red', mensaje: 'No se pudo conectar con InfoAuto. Probá de nuevo en un momento.' }, 502, cors);
  }
}

Deno.serve(manejar);
