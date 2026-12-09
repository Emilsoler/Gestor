-- Firmas de las hojas que acompañan al contrato de prenda (pedido de la persona del 09/12/2026): «Hoja a continuación contrato
-- de prenda con registro» y «Anexo de prenda con registro para salvar correcciones». Llevan impresos el nombre, el cargo y el DNI
-- de quien firma por la Mutual y de las dos personas que certifican las firmas. Son datos personales (con DNI): no van en el
-- repositorio, que es público. Viven acá, los leen y cambian solo los miembros y las cuentas máster (la política de la tabla es
-- `es_panel()`), se cargan en el panel máster → Parámetros y no llegan nunca a una agencia.
-- Forma: {"presidente": {"nombre", "cargo", "dni"}, "certifican": [{"nombre", "dni"}, {"nombre", "dni"}]}.
alter table public.ajustes_agencias add column firmantes jsonb not null default '{}'::jsonb
  constraint ajustes_agencias_firmantes_forma check (jsonb_typeof(firmantes) = 'object' and length(firmantes::text) <= 2000);
comment on column public.ajustes_agencias.firmantes is
  'Quien firma por la Mutual y quienes certifican, para las hojas del contrato de prenda. Solo panel: agencia_sesion no lo pasa.';

-- Igual que la versión vigente (0064), pero los ajustes que recibe la función `agencias` en cada pedido de una agencia van sin
-- los firmantes: la función no los usa y así no pasan nunca por un pedido de una agencia.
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
      'ajustes', (select to_jsonb(j) - 'rev' - 'actualizado' - 'actualizado_por' - 'firmantes' from public.ajustes_agencias j where j.id = 1),
      'hoy', (select count(*) from public.cotizaciones_agencia c where c.agencia_id = a.id and c.momento >= (gestor.hoy()::timestamp at time zone 'America/Argentina/Cordoba')))
    when m.email is not null then jsonb_build_object(
      'agencia', jsonb_build_object('id', null, 'nombre', 'Vista previa de la Mutual', 'email', m.email, 'clave_temporal', false, 'miembro', true,
                                    'simulacion_rapida', false, 'simulacion_completa', false, 'solo_cotiza', false, 'todos_los_anios', false, 'ver_precios', true),
      'ajustes', (select to_jsonb(j) - 'rev' - 'actualizado' - 'actualizado_por' - 'firmantes' from public.ajustes_agencias j where j.id = 1),
      'hoy', 0)
  end
  from (select 1) x
  left join public.agencia_vendedores v on v.user_id = p_user and v.activo
  left join public.agencias a on a.id = v.agencia_id and a.activa
  left join lateral gestor.persona_panel(p_user) m on true;
$$;

select gestor.sin_estadisticas();
