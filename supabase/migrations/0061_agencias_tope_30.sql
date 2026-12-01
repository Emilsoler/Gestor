-- Cotizador para agencias: el tope de agencias activas pasa de 20 a 30 (pedido de la persona del 01/12/2026:
-- InfoAuto le confirmó que puede sumar 10 más). El resto de las reglas no cambia.
create or replace function gestor.tg_agencias_reglas() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if new.activa then
    if new.informada_infoauto > gestor.hoy() then
      raise exception 'La fecha en que se informó a InfoAuto no puede ser futura.' using errcode = '23514';
    end if;
    select count(*) into n from public.agencias a where a.activa and a.id <> new.id;
    if n >= 30 then
      raise exception 'Ya hay 30 agencias activas: es el tope de la licencia de InfoAuto. Pausá una o consultá con InfoAuto la ampliación.'
        using errcode = '23514';
    end if;
  end if;
  if new.user_id is not null and exists (select 1 from gestor.miembros m where m.user_id = new.user_id
                                         union all select 1 from gestor.masters x where x.user_id = new.user_id) then
    raise exception 'Esa cuenta es de un usuario del gestor: una agencia necesita una cuenta propia.' using errcode = '23514';
  end if;
  return new;
end $$;

comment on table public.agencias is
  'Agencias/concesionarias que usan el cotizador (docs/agencias). No son miembros del gestor: solo usan la función `agencias`. `informada_infoauto`: fecha en que se informó a InfoAuto por escrito (opcional). Tope: 30 activas.';
