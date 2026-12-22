-- Bandeja de entrada de solicitudes y documentos que la agencia agrega después de enviar (pedido de la persona del 22/12/2026).
--
--   * solicitudes_credito.novedad: lo último que hizo la agencia (la mandó o le sumó archivos). Ordena la bandeja: una
--     solicitud a la que le agregan documentos vuelve arriba. Null: nada para leer (las ya resueltas antes de esto y las
--     ventas de la Mutual).
--   * solicitudes_leidas: hasta qué novedad leyó cada persona de la Mutual (como un mail: que la abra una no se la marca
--     leída a la otra). Sin permisos para la API: se usa con panel_bandeja y panel_solicitud_leida.
--   * agencia_agregar: suma un archivo a una solicitud ya enviada (recibida, en análisis o aprobada; rechazada, no). Solo
--     agrega: la agencia no puede borrar ni reemplazar lo que ya mandó.
--   * «Agregado» no se guarda aparte: es todo archivo subido después de `enviada`.

alter table public.solicitudes_credito
  add column novedad timestamptz,
  add column agregados_avisados int not null default 0;
comment on column public.solicitudes_credito.novedad is
  'Lo último que hizo la agencia: la mandó o le sumó archivos. Null: nada para leer. La pone la base (gestor.tg_solicitud_novedad).';
comment on column public.solicitudes_credito.agregados_avisados is
  'Cuántos de los archivos agregados después de enviar ya se avisaron al celular de la Mutual (para no repetir el aviso).';

-- Las que hoy esperan respuesta aparecen sin leer; las resueltas, leídas.
select set_config('gestor.autor', 'Claude', true);
update public.solicitudes_credito set novedad = coalesce(enviada, momento)
 where estado in ('pendiente', 'en_analisis') and agencia_id <> '00000000-0000-0000-0000-000000000000';

create function gestor.tg_solicitud_novedad() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.agencia_id = '00000000-0000-0000-0000-000000000000' then return new; end if; -- venta en la Mutual
  if (old.estado = 'cargando' and new.estado = 'pendiente')
     or (new.estado <> 'cargando' and jsonb_array_length(new.archivos) > jsonb_array_length(old.archivos)) then
    new.novedad := now();
  end if;
  return new;
end $$;
revoke all on function gestor.tg_solicitud_novedad() from public;
create trigger novedad before update on public.solicitudes_credito for each row execute function gestor.tg_solicitud_novedad();

-- ───────────────────────── La agencia agrega documentos ─────────────────────────
create function public.agencia_agregar(p_user uuid, p_id uuid, p_archivo jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.agencias; v_vend uuid; s public.solicitudes_credito;
begin
  select * into a from public.agencia_de(p_user);
  if not found then raise exception 'sin acceso' using errcode = '42501'; end if;
  v_vend := public.vendedor_de(p_user);
  select * into s from public.solicitudes_credito where id = p_id and agencia_id = a.id and vendedor_id = v_vend for update;
  if not found or s.estado = 'cargando' then return jsonb_build_object('error', 'solicitud'); end if;
  if s.estado not in ('pendiente', 'en_analisis', 'aprobada') then return jsonb_build_object('error', 'cerrada'); end if;
  if left(coalesce(p_archivo->>'path', ''), 37) <> p_id::text || '/' then return jsonb_build_object('error', 'path'); end if;
  if jsonb_array_length(s.archivos) >= 40 then return jsonb_build_object('error', 'cantidad'); end if;
  perform set_config('gestor.autor', 'Agencia · ' || a.nombre, true);
  update public.solicitudes_credito
     set archivos = archivos || jsonb_build_array(jsonb_build_object(
           'slot', 'documentacion', 'nombre', left(coalesce(p_archivo->>'nombre', ''), 120), 'path', p_archivo->>'path',
           'tipo', p_archivo->>'tipo', 'tamano', (p_archivo->>'tamano')::bigint, 'sha256', p_archivo->>'sha256', 'subido', now()))
   where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Cuántos agregados faltan avisar; al pedirlo quedan como avisados. {n, vehiculo, anio, monto, cuotas}.
create function public.agencia_agregados_avisar(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.agencias; s public.solicitudes_credito; v_total int;
begin
  select * into a from public.agencia_de(p_user);
  if not found then raise exception 'sin acceso' using errcode = '42501'; end if;
  select * into s from public.solicitudes_credito
   where id = p_id and agencia_id = a.id and vendedor_id = public.vendedor_de(p_user) and estado <> 'cargando' for update;
  if not found then return jsonb_build_object('n', 0); end if;
  select count(*) into v_total from jsonb_array_elements(s.archivos) e where (e->>'subido')::timestamptz > s.enviada;
  if v_total <= s.agregados_avisados then return jsonb_build_object('n', 0); end if;
  perform set_config('gestor.autor', 'Agencia · ' || a.nombre, true);
  update public.solicitudes_credito set agregados_avisados = v_total where id = p_id;
  return jsonb_build_object('n', v_total - s.agregados_avisados, 'vehiculo', s.vehiculo, 'anio', s.anio, 'monto', s.monto, 'cuotas', s.cuotas);
end $$;
revoke all on function public.agencia_agregar(uuid, uuid, jsonb), public.agencia_agregados_avisar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.agencia_agregar(uuid, uuid, jsonb), public.agencia_agregados_avisar(uuid, uuid) to service_role;

-- Igual que en 0049, con `agregado` (cuándo se sumó) en los archivos que llegaron después de enviarla.
create or replace function public.agencia_solicitud(p_user uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(x) from (
    select s.id, coalesce(s.enviada, s.momento) as momento, s.cuit, s.denominacion, s.semaforo, s.vehiculo, s.anio,
           s.monto, s.cuotas, s.cuota, s.total, s.tasa, s.cft, s.ingreso, s.relacion, s.categoria,
           s.estado, s.nota, s.resuelto,
           coalesce(s.datos, '{}'::jsonb) - 'pct_valor' as datos,
           coalesce((select jsonb_agg(jsonb_build_object('nombre', a->>'nombre', 'tipo', a->>'tipo', 'tamano', a->'tamano')
                              || case when (a->>'subido')::timestamptz > s.enviada then jsonb_build_object('agregado', a->>'subido') else '{}'::jsonb end)
                       from jsonb_array_elements(case when jsonb_typeof(s.archivos) = 'array' then s.archivos else '[]'::jsonb end) a),
                    '[]'::jsonb) as archivos
      from public.solicitudes_credito s
     where s.id = p_id and s.vendedor_id = public.vendedor_de(p_user) and s.estado <> 'cargando') x;
$$;

-- ───────────────────────── Leído, por persona ─────────────────────────
create table public.solicitudes_leidas (
  user_id      uuid not null references auth.users (id) on delete cascade,
  solicitud_id uuid not null references public.solicitudes_credito (id) on delete cascade,
  visto        timestamptz,                -- hasta qué novedad leyó; null: la marcó como no leída
  primary key (user_id, solicitud_id)
);
create index solicitudes_leidas_solicitud_idx on public.solicitudes_leidas (solicitud_id);
comment on table public.solicitudes_leidas is
  'Bandeja de solicitudes: hasta dónde leyó cada persona de la Mutual. Sin permisos para la API: panel_bandeja y panel_solicitud_leida.';
alter table public.solicitudes_leidas enable row level security;
revoke all on public.solicitudes_leidas from public, anon, authenticated;
grant all on public.solicitudes_leidas to service_role;

-- {sin_leer: [ids], entrada: n, ultima}. Entrada: las recibidas y todas las que tengan algo sin leer, en cualquier estado.
create function public.panel_bandeja() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.es_panel() then raise insufficient_privilege using message = 'gestor: cuenta no autorizada'; end if;
  return (select jsonb_build_object(
      'sin_leer', coalesce(jsonb_agg(t.id) filter (where t.nueva), '[]'::jsonb),
      'entrada', count(*) filter (where t.nueva or t.estado = 'pendiente'),
      'ultima', max(t.novedad))
    from (select s.id, s.estado, s.novedad,
                 case when l.solicitud_id is null then s.novedad is not null
                      else l.visto is null or coalesce(s.novedad > l.visto, false) end as nueva
            from public.solicitudes_credito s
            left join public.solicitudes_leidas l on l.solicitud_id = s.id and l.user_id = (select auth.uid())
           where s.estado <> 'cargando') t);
end $$;

-- Leída hasta la novedad que se vio en pantalla (si mientras tanto llegó otra, sigue sin leer) o, con p_leida false, no leída.
create function public.panel_solicitud_leida(p_id uuid, p_leida boolean, p_hasta timestamptz default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.es_panel() then raise insufficient_privilege using message = 'gestor: cuenta no autorizada'; end if;
  insert into public.solicitudes_leidas (user_id, solicitud_id, visto)
  select (select auth.uid()), s.id, case when p_leida then least(coalesce(p_hasta, now()), now()) end
    from public.solicitudes_credito s where s.id = p_id and s.estado <> 'cargando'
  on conflict (user_id, solicitud_id) do update set visto = excluded.visto;
end $$;
revoke all on function public.panel_bandeja(), public.panel_solicitud_leida(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.panel_bandeja(), public.panel_solicitud_leida(uuid, boolean, timestamptz) to authenticated, service_role;

-- La puerta: igual que en 0057, con los dos pedidos de la bandeja para las cuentas «solo panel».
create or replace function public.gestor_puerta() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if (select auth.role()) = 'authenticated' then
    if not public.es_miembro() then
      if not (public.es_master() and (coalesce(current_setting('request.method', true), '') || ' ' || coalesce(current_setting('request.path', true), '')) = any (array[
        'POST /rpc/panel_acceso', 'POST /rpc/clave_definida', 'POST /rpc/alta_agencia', 'POST /rpc/mostrador_aprobar',
        'POST /rpc/agencias_conectadas', 'POST /rpc/estadisticas_agencias',
        'POST /rpc/panel_bandeja', 'POST /rpc/panel_solicitud_leida',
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
