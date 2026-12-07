-- «Solo cotiza» (pedido de la persona del 07/12/2026): la agencia consulta al BCRA, elige el vehículo y ve capital y cuotas,
-- pero no sigue con la solicitud (ingresos, documentos, datos ni envío). La función rechaza solicitar, archivo y enviar.
alter table public.agencias add column solo_cotiza boolean not null default false;
comment on column public.agencias.solo_cotiza is
  'true: en el cotizador solo Cliente (BCRA) y Crédito; no envía solicitudes a la Mutual.';

-- Igual que la versión vigente, con la marca nueva.
create or replace function public.agencia_sesion(p_user uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when a.id is not null then jsonb_build_object(
      'agencia', jsonb_build_object('id', a.id, 'nombre', a.nombre, 'email', v.email, 'clave_temporal', v.clave_temporal, 'miembro', false,
                                    'simulacion_rapida', a.simulacion_rapida, 'simulacion_completa', a.simulacion_completa,
                                    'solo_cotiza', a.solo_cotiza,
                                    'todos_los_anios', a.todos_los_anios, 'ver_precios', a.ver_precios,
                                    'vendedor_id', v.id, 'vendedor', v.nombre, 'titular', v.titular),
      'ajustes', (select to_jsonb(j) - 'rev' - 'actualizado' - 'actualizado_por' from public.ajustes_agencias j where j.id = 1),
      'hoy', (select count(*) from public.cotizaciones_agencia c where c.agencia_id = a.id and c.momento >= (gestor.hoy()::timestamp at time zone 'America/Argentina/Cordoba')))
    when m.email is not null then jsonb_build_object(
      'agencia', jsonb_build_object('id', null, 'nombre', 'Vista previa de la Mutual', 'email', m.email, 'clave_temporal', false, 'miembro', true,
                                    'simulacion_rapida', false, 'simulacion_completa', false, 'solo_cotiza', false, 'todos_los_anios', false, 'ver_precios', true),
      'ajustes', (select to_jsonb(j) - 'rev' - 'actualizado' - 'actualizado_por' from public.ajustes_agencias j where j.id = 1),
      'hoy', 0)
  end
  from (select 1) x
  left join public.agencia_vendedores v on v.user_id = p_user and v.activo
  left join public.agencias a on a.id = v.agencia_id and a.activa
  left join lateral gestor.persona_panel(p_user) m on true;
$$;

select set_config('gestor.autor', 'Claude', true);
update public.agencias set solo_cotiza = true where nombre in ('NANCY ULLA', 'TOMAS MALBRAN', 'DARIO SOSA');

select gestor.sin_estadisticas();
