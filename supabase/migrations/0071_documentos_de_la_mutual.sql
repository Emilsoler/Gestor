-- La Mutual carga el título y el DNI en la solicitud de una agencia (pedido de la persona del 23/12/2026), por si no los subió.
--
--   * mostrador_archivo (solo la función `mostrador`, clave de servicio) acepta ahora cualquier solicitud ya enviada, no solo las
--     ventas de la Mutual. En las de agencia, el archivo queda marcado `mutual: true`.
--   * Lo que carga la Mutual no es una novedad de la agencia: no la vuelve a la bandeja, no da por respondido un pedido de
--     documentación, no se cuenta en los avisos de agregados y la agencia no lo ve en «Ver mi solicitud».

create function gestor.archivos_ajenos(p jsonb) returns int
language sql immutable set search_path = ''
as $$
  select count(*)::int from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) a where not a ? 'mutual';
$$;
revoke all on function gestor.archivos_ajenos(jsonb) from public;

create or replace function public.mostrador_archivo(p_user uuid, p_id uuid, p_archivo jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v text; n int;
begin
  select p.nombre into v from gestor.persona_panel(p_user) p;
  if v is null then raise exception 'sin acceso' using errcode = '42501'; end if;
  perform set_config('gestor.autor', v, true);
  update public.solicitudes_credito s
     set archivos = s.archivos || jsonb_build_array((p_archivo - 'mutual') || jsonb_build_object('subido', now())
           || case when s.agencia_id = '00000000-0000-0000-0000-000000000000' then '{}'::jsonb else '{"mutual": true}'::jsonb end)
   where s.id = p_id and s.estado <> 'cargando' and jsonb_array_length(s.archivos) < 40;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n = 1);
end $$;

create or replace function gestor.tg_solicitud_novedad() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.agencia_id = '00000000-0000-0000-0000-000000000000' then return new; end if; -- venta en la Mutual
  if (old.estado = 'cargando' and new.estado = 'pendiente')
     or (new.estado <> 'cargando' and gestor.archivos_ajenos(new.archivos) > gestor.archivos_ajenos(old.archivos)) then
    new.novedad := now();
    if new.pedido_docs is not null and not new.pedido_docs ? 'respondido' then
      new.pedido_docs := new.pedido_docs || jsonb_build_object('respondido', now());
    end if;
  end if;
  return new;
end $$;

create or replace function public.agencia_agregados_avisar(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare a public.agencias; s public.solicitudes_credito; v_total int;
begin
  select * into a from public.agencia_de(p_user);
  if not found then raise exception 'sin acceso' using errcode = '42501'; end if;
  select * into s from public.solicitudes_credito
   where id = p_id and agencia_id = a.id and vendedor_id = public.vendedor_de(p_user) and estado <> 'cargando' for update;
  if not found then return jsonb_build_object('n', 0); end if;
  select count(*) into v_total from jsonb_array_elements(s.archivos) e where (e->>'subido')::timestamptz > s.enviada and not e ? 'mutual';
  if v_total <= s.agregados_avisados then return jsonb_build_object('n', 0); end if;
  perform set_config('gestor.autor', 'Agencia · ' || a.nombre, true);
  update public.solicitudes_credito set agregados_avisados = v_total where id = p_id;
  return jsonb_build_object('n', v_total - s.agregados_avisados, 'vehiculo', s.vehiculo, 'anio', s.anio, 'monto', s.monto, 'cuotas', s.cuotas);
end $$;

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
                       from jsonb_array_elements(case when jsonb_typeof(s.archivos) = 'array' then s.archivos else '[]'::jsonb end) a where not a ? 'mutual'),
                    '[]'::jsonb) as archivos
      from public.solicitudes_credito s
     where s.id = p_id and s.vendedor_id = public.vendedor_de(p_user) and s.estado <> 'cargando') x;
$$;

notify pgrst, 'reload schema';
