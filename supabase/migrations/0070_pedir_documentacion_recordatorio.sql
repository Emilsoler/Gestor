-- «Pedir documentación» y recordatorio diario de solicitudes (pedido de la persona del 22/12/2026).
--
--   * solicitudes_credito.pedido_docs: lo último que la Mutual le pidió a la agencia, {texto, momento} y, después, `avisado`
--     (salió el aviso al celular) y `respondido` (llegó algún archivo: lo pone gestor.tg_solicitud_novedad).
--   * Recordatorio: pg_cron llama todos los días a las 8:30 a gestor.recordatorio_disparar, que si hay solicitudes abiertas le
--     pega a la función `recordatorio` (es la que sabe mandar avisos al celular). La función es pública y se identifica con
--     una clave al azar que nace acá y no sale de la base: gestor.recordatorio. Un aviso por día como máximo.

alter table public.solicitudes_credito add column pedido_docs jsonb;
comment on column public.solicitudes_credito.pedido_docs is
  'Documentación que la Mutual le pidió a la agencia: {texto, momento, avisado?, respondido?}. Se escribe con panel_pedir_documentos.';

create or replace function gestor.tg_solicitud_novedad() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.agencia_id = '00000000-0000-0000-0000-000000000000' then return new; end if; -- venta en la Mutual
  if (old.estado = 'cargando' and new.estado = 'pendiente')
     or (new.estado <> 'cargando' and jsonb_array_length(new.archivos) > jsonb_array_length(old.archivos)) then
    new.novedad := now();
    if new.pedido_docs is not null and not new.pedido_docs ? 'respondido' then
      new.pedido_docs := new.pedido_docs || jsonb_build_object('respondido', now());
    end if;
  end if;
  return new;
end $$;

-- Pide (o cambia el pedido) o, con el texto vacío, lo quita. Solo la Mutual, en una solicitud de agencia que admite documentos.
create function public.panel_pedir_documentos(p_id uuid, p_texto text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_texto text := btrim(coalesce(p_texto, ''));
begin
  if not public.es_panel() then raise insufficient_privilege using message = 'gestor: cuenta no autorizada'; end if;
  if length(v_texto) > 500 then raise exception 'El pedido puede tener hasta 500 caracteres.' using errcode = '22023'; end if;
  update public.solicitudes_credito
     set pedido_docs = case when v_texto = '' then null else jsonb_build_object('texto', v_texto, 'momento', now()) end
   where id = p_id and estado in ('pendiente', 'en_analisis', 'aprobada') and agencia_id <> '00000000-0000-0000-0000-000000000000';
  if not found then raise exception 'Esa solicitud ya no admite documentos.' using errcode = '22023'; end if;
end $$;
revoke all on function public.panel_pedir_documentos(uuid, text) from public, anon;
grant execute on function public.panel_pedir_documentos(uuid, text) to authenticated, service_role;

-- Lo que va en el aviso a la agencia; una sola vez por pedido (null si ya se avisó o no hay nada pendiente).
create function public.agencia_pedido_avisar(p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare s public.solicitudes_credito;
begin
  select * into s from public.solicitudes_credito where id = p_id for update;
  if not found or s.pedido_docs is null or s.pedido_docs ? 'avisado' or s.pedido_docs ? 'respondido' or s.vendedor_id is null then return null; end if;
  update public.solicitudes_credito set pedido_docs = pedido_docs || jsonb_build_object('avisado', now()) where id = p_id;
  return jsonb_build_object('vendedor_id', s.vendedor_id, 'denominacion', s.denominacion, 'vehiculo', s.vehiculo, 'anio', s.anio);
end $$;
revoke all on function public.agencia_pedido_avisar(uuid) from public, anon, authenticated;
grant execute on function public.agencia_pedido_avisar(uuid) to service_role;

-- Lo que ve la agencia: el pedido, mientras no mandó nada y la solicitud admite documentos.
create function gestor.pedido_vigente(s public.solicitudes_credito) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when s.pedido_docs is not null and not s.pedido_docs ? 'respondido' and s.estado in ('pendiente', 'en_analisis', 'aprobada')
              then jsonb_build_object('texto', s.pedido_docs->>'texto', 'momento', s.pedido_docs->>'momento') end;
$$;
revoke all on function gestor.pedido_vigente(public.solicitudes_credito) from public;

create or replace function public.agencia_solicitudes(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.momento desc), '[]'::jsonb) from (
    select s.id, coalesce(s.enviada, s.momento) as momento, s.cuit, s.denominacion, s.semaforo, s.vehiculo, s.anio, s.monto, s.cuotas, s.cuota,
           s.estado, s.nota, s.resuelto, gestor.pedido_vigente(s) as pedido
      from public.solicitudes_credito s
     where s.vendedor_id = public.vendedor_de(p_user) and s.estado <> 'cargando' order by s.momento desc limit 50) x;
$$;

-- Igual que en 0069, con el pedido.
create or replace function public.agencia_solicitud(p_user uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(x) from (
    select s.id, coalesce(s.enviada, s.momento) as momento, s.cuit, s.denominacion, s.semaforo, s.vehiculo, s.anio,
           s.monto, s.cuotas, s.cuota, s.total, s.tasa, s.cft, s.ingreso, s.relacion, s.categoria,
           s.estado, s.nota, s.resuelto, gestor.pedido_vigente(s) as pedido,
           coalesce(s.datos, '{}'::jsonb) - 'pct_valor' as datos,
           coalesce((select jsonb_agg(jsonb_build_object('nombre', a->>'nombre', 'tipo', a->>'tipo', 'tamano', a->'tamano')
                              || case when (a->>'subido')::timestamptz > s.enviada then jsonb_build_object('agregado', a->>'subido') else '{}'::jsonb end)
                       from jsonb_array_elements(case when jsonb_typeof(s.archivos) = 'array' then s.archivos else '[]'::jsonb end) a),
                    '[]'::jsonb) as archivos
      from public.solicitudes_credito s
     where s.id = p_id and s.vendedor_id = public.vendedor_de(p_user) and s.estado <> 'cargando') x;
$$;

-- ───────────────────────── Recordatorio diario ─────────────────────────
create table gestor.recordatorio (
  id     int primary key default 1 check (id = 1),
  clave  text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  ultimo date
);
comment on table gestor.recordatorio is
  'Recordatorio diario de solicitudes: la clave con la que pg_cron se identifica ante la función `recordatorio` y el último día que se mandó.';
alter table gestor.recordatorio enable row level security;
revoke all on gestor.recordatorio from public, anon, authenticated, service_role;
insert into gestor.recordatorio default values;

-- {responder, documentos, dias}, o null si no corresponde (clave equivocada, ya salió hoy o no hay abiertas). `responder`: esperan
-- una respuesta de la Mutual; `documentos`: esperan lo que se le pidió a la agencia; `dias`: hace cuánto espera la más vieja.
create function public.recordatorio_tomar(p_clave text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare r gestor.recordatorio; v_hoy date := (now() at time zone 'America/Argentina/Cordoba')::date; j jsonb;
begin
  select * into r from gestor.recordatorio where id = 1 for update;
  if not found or p_clave is null or p_clave <> r.clave or r.ultimo = v_hoy then return null; end if;
  select jsonb_build_object('responder', count(*) filter (where gestor.pedido_vigente(s) is null),
                            'documentos', count(*) filter (where gestor.pedido_vigente(s) is not null),
                            'dias', coalesce(max(v_hoy - (coalesce(s.enviada, s.momento) at time zone 'America/Argentina/Cordoba')::date), 0)) into j
    from public.solicitudes_credito s
   where s.estado in ('pendiente', 'en_analisis') and s.agencia_id <> '00000000-0000-0000-0000-000000000000';
  if (j->>'responder')::int + (j->>'documentos')::int = 0 then return null; end if;
  update gestor.recordatorio set ultimo = v_hoy where id = 1;
  return j;
end $$;
revoke all on function public.recordatorio_tomar(text) from public, anon, authenticated;
grant execute on function public.recordatorio_tomar(text) to service_role;

create function gestor.recordatorio_disparar() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.solicitudes_credito
                  where estado in ('pendiente', 'en_analisis') and agencia_id <> '00000000-0000-0000-0000-000000000000') then return; end if;
  perform net.http_post(
    url := 'https://udfmoxnehgoihzsyrpvy.supabase.co/functions/v1/recordatorio',
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-recordatorio', (select clave from gestor.recordatorio where id = 1)),
    timeout_milliseconds := 20000);
end $$;
revoke all on function gestor.recordatorio_disparar() from public;

-- La base de pruebas local no tiene estas extensiones: ahí se prueba la función llamándola a mano.
do $$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) = 2 then
    execute 'create extension if not exists pg_cron';
    execute 'create extension if not exists pg_net';
    perform cron.schedule('recordatorio-solicitudes', '30 11 * * *', 'select gestor.recordatorio_disparar()'); -- 8:30 de Argentina
  end if;
end $$;

-- La puerta: igual que en 0069, con el pedido de documentación para las cuentas «solo panel».
create or replace function public.gestor_puerta() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if (select auth.role()) = 'authenticated' then
    if not public.es_miembro() then
      if not (public.es_master() and (coalesce(current_setting('request.method', true), '') || ' ' || coalesce(current_setting('request.path', true), '')) = any (array[
        'POST /rpc/panel_acceso', 'POST /rpc/clave_definida', 'POST /rpc/alta_agencia', 'POST /rpc/mostrador_aprobar',
        'POST /rpc/agencias_conectadas', 'POST /rpc/estadisticas_agencias',
        'POST /rpc/panel_bandeja', 'POST /rpc/panel_solicitud_leida', 'POST /rpc/panel_pedir_documentos',
        'GET /ajustes_agencias', 'PATCH /ajustes_agencias',
        'GET /agencias', 'PATCH /agencias',
        'GET /agencia_vendedores', 'PATCH /agencia_vendedores',
        'GET /cotizaciones_agencia', 'HEAD /cotizaciones_agencia', 'DELETE /cotizaciones_agencia',
        'GET /solicitudes_credito', 'HEAD /solicitudes_credito', 'PATCH /solicitudes_credito',
        'GET /consultas_bcra', 'POST /consultas_bcra'
      ])) then
        raise insufficient_privilege using message = 'gestor: cuenta no autorizada';
      end if;
    end if;
  end if;
end $$;

select gestor.sin_estadisticas();
