-- El convenio en Word de un acuerdo (docs/convenio.js): lo que no sale de la causa, es decir, la
-- garantía (fiador) y los datos que la persona corrigió. Forma: {g: {nombre, apellido, dni, domicilio} | null, d: {campo: texto}}.
alter table public.acuerdos add column if not exists convenio jsonb check (convenio is null or jsonb_typeof(convenio) = 'object');

-- Que deshacer un cambio o una baja también devuelva el convenio (se ajusta solo la parte de acuerdos).
do $$
declare f text := pg_get_functiondef('gestor.deshacer(bigint,boolean,text)'::regprocedure);
begin
  if position('r.convenio' in f) > 0 then return; end if;
  f := replace(f, 'insert into public.acuerdos (id, deudor, expte, notas, cuotas, creado)', 'insert into public.acuerdos (id, deudor, expte, notas, cuotas, creado, convenio)');
  f := replace(f, 'select r.id, r.deudor, r.expte, r.notas, r.cuotas, r.creado from jsonb_populate_record(null::public.acuerdos',
                  'select r.id, r.deudor, r.expte, r.notas, r.cuotas, r.creado, nullif(r.convenio, ''null''::jsonb) from jsonb_populate_record(null::public.acuerdos');
  f := replace(f, 'cuotas = excluded.cuotas, creado = excluded.creado;', 'cuotas = excluded.cuotas, creado = excluded.creado, convenio = excluded.convenio;');
  if position('r.convenio' in f) = 0 or position('convenio = excluded.convenio' in f) = 0 then
    raise exception 'No se pudo ajustar gestor.deshacer';
  end if;
  execute f;
end $$;

select gestor.sin_estadisticas();
notify pgrst, 'reload schema';
