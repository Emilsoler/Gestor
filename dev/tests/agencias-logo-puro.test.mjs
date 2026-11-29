// El logo de cada agencia (migración 0058), sin stack: qué se acepta como imagen y quién puede ver o cambiar los logos.
// La función `agencias` corre acá con la base y el login simulados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { logoValido, MAX_LOGO } from '../../supabase/functions/agencias/foto.js';
import { esLogo, iniciales } from '../../docs/agencias/perfil.js';

const url = (tipo, bytes) => `data:${tipo};base64,${Buffer.from(bytes).toString('base64')}`;
const PNG = url('image/png', [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const JPG = url('image/jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const UNA = '11111111-1111-4111-8111-111111111111', OTRA = '22222222-2222-4222-8222-222222222222';

test('solo un PNG o JPG chico metido en el texto', () => {
  assert.ok(logoValido(PNG) && logoValido(JPG) && esLogo(PNG) && esLogo(JPG));
  const grande = Buffer.alloc(MAX_LOGO + 1); grande.set([0xff, 0xd8, 0xff]);
  const malos = [null, 5, {}, '', 'https://ejemplo.com/logo.png', 'javascript:alert(1)',
    url('image/svg+xml', '<svg onload="alert(1)"/>'), url('text/html', '<script>1</script>'), url('image/png', '<script>1</script>'),
    url('image/png', [0xff, 0xd8, 0xff, 0xe0, 0]), url('image/jpeg', grande), `${PNG}" onerror="alert(1)`, `${PNG}\n`, 'data:image/png;base64,abcde'];
  for (const m of malos) assert.equal(logoValido(m), false, String(m).slice(0, 60));
  for (const m of [null, 'https://ejemplo.com/a.png', `${PNG}" onerror="x`, url('image/svg+xml', '<svg/>')]) assert.equal(esLogo(m), false);
  assert.equal(iniciales('  automotores   ejemplo sa '), 'AE');
  assert.equal(iniciales(''), '');
});

test('cada agencia recibe solo su logo y solo la Mutual los cambia', async () => {
  globalThis.Deno = { serve: () => {}, env: { get: (k) => ({ SUPABASE_URL: 'http://base', SUPABASE_SERVICE_ROLE_KEY: 'servicio' })[k] } };
  const pedidos = [];
  let miembro = false, logos = { [UNA]: PNG, [OTRA]: JPG };
  const real = globalThis.fetch;
  globalThis.fetch = async (dir, o = {}) => {
    const u = new URL(String(dir)), metodo = o.method || 'GET';
    const json = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (u.pathname === '/auth/v1/user') return json({ id: '33333333-3333-4333-8333-333333333333' });
    if (u.pathname === '/rest/v1/rpc/agencia_sesion') {
      return json({ agencia: { id: miembro ? null : UNA, nombre: 'Agencia', email: 'x@ejemplo.com', miembro }, ajustes: { habilitado: true } });
    }
    if (u.pathname === '/rest/v1/agencia_logos') {
      pedidos.push({ metodo, busca: u.search, cuerpo: o.body ? JSON.parse(o.body) : null });
      const id = u.searchParams.get('agencia_id')?.slice(3);
      if (metodo !== 'GET') return new Response(null, { status: 204 });
      return json(Object.entries(logos).filter(([k]) => !id || k === id).map(([agencia_id, logo]) => ({ agencia_id, logo })));
    }
    return json({}, 404);
  };
  try {
    const { manejar } = await import('../../supabase/functions/agencias/index.ts');
    const pedir = async (cuerpo) => {
      const r = await manejar(new Request('http://f/agencias', { method: 'POST', headers: { authorization: 'Bearer x', 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }));
      return { status: r.status, datos: await r.json() };
    };
    // La agencia: ve el suyo aunque pida otro, y no puede listar, guardar ni quitar.
    let r = await pedir({ accion: 'yo', agencia: OTRA });
    assert.equal(r.datos.logo, PNG);
    assert.deepEqual(pedidos.map((p) => p.busca), [`?agencia_id=eq.${UNA}&select=logo`]);
    pedidos.length = 0;
    for (const c of [{ accion: 'logos' }, { accion: 'logo_guardar', agencia: UNA, logo: PNG }, { accion: 'logo_guardar', agencia: OTRA, logo: PNG }, { accion: 'logo_quitar', agencia: UNA }]) {
      r = await pedir(c);
      assert.equal(r.status, 400, c.accion);
      assert.equal(r.datos.logos, undefined);
    }
    assert.equal(pedidos.length, 0, 'una agencia no llega a la tabla');
    // Si en la base hubiera algo raro, no sale.
    logos = { [UNA]: 'https://ejemplo.com/a.png' };
    assert.equal((await pedir({ accion: 'yo' })).datos.logo, undefined);
    // La Mutual.
    miembro = true; logos = { [UNA]: PNG }; pedidos.length = 0;
    assert.equal((await pedir({ accion: 'yo' })).datos.logo, undefined);
    assert.equal((await pedir({ accion: 'logos' })).datos.logos.length, 1);
    pedidos.length = 0;
    assert.equal((await pedir({ accion: 'logo_guardar', agencia: UNA, logo: url('image/svg+xml', '<svg/>') })).status, 400);
    assert.equal((await pedir({ accion: 'logo_guardar', agencia: 'x&select=*', logo: PNG })).status, 400);
    assert.equal((await pedir({ accion: 'logo_quitar' })).status, 400, 'sin agencia no borra nada');
    assert.equal(pedidos.length, 0);
    assert.equal((await pedir({ accion: 'logo_guardar', agencia: UNA, logo: PNG })).status, 200);
    assert.equal((await pedir({ accion: 'logo_quitar', agencia: OTRA })).status, 200);
    assert.deepEqual(pedidos.map((p) => [p.metodo, p.busca]), [['POST', '?on_conflict=agencia_id'], ['DELETE', `?agencia_id=eq.${OTRA}`]]);
    assert.equal(pedidos[0].cuerpo.actualizado_por, 'x@ejemplo.com');
  } finally { globalThis.fetch = real; delete globalThis.Deno; }
});
