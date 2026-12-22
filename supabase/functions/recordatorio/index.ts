// Recordatorio diario de solicitudes (migración 0070, pedido de la persona del 22/12/2026): si quedó alguna sin resolver, le
// avisa a la Mutual al celular. La llama pg_cron (gestor.recordatorio_disparar) todas las mañanas.
//
// Se publica con verify_jwt: false porque la base no tiene una sesión: se identifica con la clave del encabezado
// `x-recordatorio`, que controla la base (recordatorio_tomar), con un aviso por día como máximo. No devuelve datos.
import { enviarPush } from '../agencias/push.js';

const URL_BASE = Deno.env.get('SUPABASE_URL') || '', CLAVE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const URL_SOLICITUDES = '/Gestor/cobranzas/#agencias'; // la misma de `agencias`: abre la bandeja del panel
const SUJETO_VAPID = 'https://emilsoler.github.io/Gestor/';
const servicio = { apikey: CLAVE, authorization: `Bearer ${CLAVE}`, 'content-type': 'application/json' };
async function base(metodo: string, ruta: string, cuerpo?: unknown): Promise<any> {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { method: metodo, headers: servicio, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`base ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

/** El aviso, sin nombres de clientes ni de agencias: se ve con el celular bloqueado. */
export function textoRecordatorio(j: { responder: number; documentos: number; dias: number }): { t: string; c: string } {
  const { responder: r, documentos: d, dias } = j;
  const docs = d === 1 ? '1 espera documentos de la agencia' : `${d} esperan documentos de la agencia`;
  const t = r ? `Tenés ${r === 1 ? '1 solicitud esperando' : `${r} solicitudes esperando`} respuesta` : `${d === 1 ? '1 solicitud espera' : `${d} solicitudes esperan`} documentos`;
  const partes = [r && d ? `Además, ${docs}.` : '', dias > 0 ? `La más vieja está abierta hace ${dias === 1 ? '1 día' : `${dias} días`}.` : 'Llegaron hoy.'];
  return { t, c: partes.filter(Boolean).join(' ') };
}

async function manejar(req: Request): Promise<Response> {
  const fin = (estado: number) => new Response(null, { status: estado });
  if (req.method !== 'POST') return fin(405);
  const clave = req.headers.get('x-recordatorio') || '';
  if (!/^[0-9a-f]{64}$/.test(clave)) return fin(401);
  try {
    const j = await base('POST', 'rpc/recordatorio_tomar', { p_clave: clave });
    if (!j) return fin(204);
    const [subs, claves] = await Promise.all([base('GET', 'avisos_push?select=id,endpoint,p256dh,auth'), base('GET', 'push_claves?id=eq.1&select=publica,privada')]);
    if (!subs?.length || !claves?.[0]) return fin(204);
    const { t, c } = textoRecordatorio(j);
    let enviados = 0;
    await Promise.all(subs.map(async (s: any) => {
      const r = await enviarPush(s, { t, c, u: URL_SOLICITUDES }, claves[0], { sujeto: SUJETO_VAPID });
      if (r.ok) enviados++;
      else if (r.vencida) await base('DELETE', `avisos_push?id=eq.${s.id}`).catch(() => {});
    }));
    console.log(JSON.stringify({ recordatorio: 'enviado', enviados, celulares: subs.length }));
    return fin(204);
  } catch (e) {
    console.error(JSON.stringify({ recordatorio: 'error', mensaje: String((e as Error)?.message || '').slice(0, 200) }));
    return fin(502);
  }
}
Deno.serve(manejar);
