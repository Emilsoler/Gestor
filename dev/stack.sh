#!/usr/bin/env bash
# Entorno local de pruebas: Postgres + GoTrue (login) + PostgREST (API), los mismos
# servicios que corre Supabase, detrás de una puerta de entrada en 127.0.0.1:54321.
#
#   dev/stack.sh up      crea (si hace falta) y levanta todo, aplica las migraciones
#   dev/stack.sh down    detiene todo
#   dev/stack.sh reset   borra la base local y la vuelve a crear desde cero
#   dev/stack.sh psql    abre psql como el rol `postgres` (el mismo que usa el conector)
#
# Requiere los binarios en $STACK/bin (ver dev/README.md).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(dirname "$HERE")"
STACK="${STACK:-/home/claude/.stack}"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGDATA="${PGDATA:-/var/lib/postgresql/gestor-test}"
PGPORT=54322
DENO="${DENO:-$STACK/deno/node_modules/.bin/deno}"
JWT_SECRET="super-secret-jwt-token-with-at-least-32-characters-long"
LOGS="$STACK/logs"
mkdir -p "$LOGS"

as_pg() { runuser -u postgres -- "$@"; }
sql_admin() { psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PGPORT -U supabase_admin -d postgres "$@"; }
sql_pg() { PGPASSWORD=postgres psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PGPORT -U postgres -d postgres "$@"; }

jwt() { # jwt <role>
  node -e '
    const c=require("crypto"),b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
    const d=b({alg:"HS256",typ:"JWT"})+"."+b({role:process.argv[1],iss:"supabase",iat:1700000000,exp:4102444800});
    console.log(d+"."+c.createHmac("sha256",process.argv[2]).update(d).digest("base64url"))' "$1" "$JWT_SECRET"
}

stop_one() { # detiene el servicio y espera a que libere su puerto
  local pid; pid="$(cat "$STACK/$1.pid" 2>/dev/null || true)"
  if [ -n "$pid" ] && kill "$pid" 2>/dev/null; then
    for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$STACK/$1.pid"
}

down() {
  stop_one gateway; stop_one postgrest; stop_one gotrue; stop_one chat; stop_one claude-falso; stop_one bcra; stop_one bcra-falso; stop_one ubicar; stop_one traccar-falso; stop_one agencias; stop_one infoauto-falso; stop_one storage-falso; stop_one mostrador; stop_one infoauto; stop_one docs-cliente; stop_one recordatorio
  if [ -d "$PGDATA" ]; then as_pg "$PGBIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true; fi
}

up() {
  local fresh=0
  if [ ! -d "$PGDATA" ]; then
    fresh=1
    install -d -o postgres -g postgres "$PGDATA"
    as_pg "$PGBIN/initdb" -D "$PGDATA" -U supabase_admin --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
  fi
  if ! as_pg "$PGBIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
    as_pg "$PGBIN/pg_ctl" -D "$PGDATA" -o "-p $PGPORT -c listen_addresses=127.0.0.1 -c timezone=UTC" -l /tmp/gestor-pg.log -w start >/dev/null
  fi
  [ $fresh = 1 ] && sql_admin -f "$HERE/bootstrap.sql"

  ANON_KEY="$(jwt anon)"; SERVICE_KEY="$(jwt service_role)"
  cat > "$STACK/keys.env" <<EOF
SUPABASE_URL=http://127.0.0.1:54321
ANON_KEY=$ANON_KEY
SERVICE_KEY=$SERVICE_KEY
JWT_SECRET=$JWT_SECRET
EOF

  # GoTrue
  stop_one gotrue
  (
    cd "$STACK/auth"
    export GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=9999 API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1
    export GOTRUE_DB_DRIVER=postgres DB_NAMESPACE=auth
    export DATABASE_URL="postgres://supabase_auth_admin:postgres@127.0.0.1:$PGPORT/postgres"
    export GOTRUE_DB_DATABASE_URL="$DATABASE_URL"
    export GOTRUE_SITE_URL=http://127.0.0.1:8080 GOTRUE_JWT_SECRET="$JWT_SECRET" GOTRUE_JWT_EXP=3600
    export GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role
    export GOTRUE_DISABLE_SIGNUP=false GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=false
    export GOTRUE_RATE_LIMIT_TOKEN_REFRESH=10000 GOTRUE_RATE_LIMIT_VERIFY=10000
    ./auth migrate > "$LOGS/gotrue-migrate.log" 2>&1
    nohup setsid ./auth serve > "$LOGS/gotrue.log" 2>&1 &
    echo $! > "$STACK/gotrue.pid"
  )

  # Migraciones de la app, como el rol postgres (igual que el conector de Supabase).
  for f in "$REPO"/supabase/migrations/*.sql; do
    [ -e "$f" ] || continue
    local name; name="$(basename "$f")"
    if ! sql_admin -Atc "select 1 from pg_tables where schemaname='public' and tablename='_migraciones_locales'" | grep -q 1; then
      sql_admin -c "create table public._migraciones_locales(nombre text primary key); revoke all on public._migraciones_locales from anon, authenticated;"
    fi
    if ! sql_admin -Atc "select 1 from public._migraciones_locales where nombre='$name'" | grep -q 1; then
      echo "aplicando $name"; sql_pg -1 -f "$f"; sql_admin -c "insert into public._migraciones_locales values ('$name')"   # -1: todo o nada, como apply_migration
    fi
  done

  # Solo local: cada cambio avisa por NOTIFY al doble de Realtime de la puerta de entrada.
  sql_admin <<'SQL'
create or replace function public._rt_local() returns trigger language plpgsql as $$
begin perform pg_notify('gestor_rt', tg_table_name); return null; end $$;
do $$ declare t text; begin
  foreach t in array array['causas','acuerdos','plantillas','agenda','deudores','modelos_mensaje','ajustes_cobranzas','consultas_bcra','consultas_cheques','vehiculos','ubicaciones','ajustes_prenda'] loop
    if to_regclass('public.' || t) is not null and not exists
       (select 1 from pg_trigger where tgname = '_rt_local' and tgrelid = to_regclass('public.' || t)) then
      execute format('create trigger _rt_local after insert or update or delete on public.%I for each statement execute function public._rt_local()', t);
    end if;
  end loop;
end $$;
SQL

  # PostgREST
  stop_one postgrest
  PGRST_DB_URI="postgres://authenticator:postgres@127.0.0.1:$PGPORT/postgres" \
  PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$JWT_SECRET" \
  PGRST_DB_EXTRA_SEARCH_PATH="public,extensions" PGRST_DB_MAX_ROWS=1000 \
  PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3000 \
    nohup setsid "$STACK/bin/postgrest" > "$LOGS/postgrest.log" 2>&1 &
  echo $! > "$STACK/postgrest.pid"

  # La función `chat` (supabase/functions/chat) con Deno, hablando con un doble de la API de
  # Claude (claude-falso.mjs) en vez de la real. Sin Deno, se saltea: el resto anda igual.
  stop_one claude-falso; stop_one chat
  CLAUDE_FALSO_PORT=54340 nohup setsid node "$HERE/claude-falso.mjs" > "$LOGS/claude-falso.log" 2>&1 &
  echo $! > "$STACK/claude-falso.pid"
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" ANTHROPIC_API_KEY=clave-de-prueba \
    ANTHROPIC_URL=http://127.0.0.1:54340 DENO_SERVE_ADDRESS=tcp:127.0.0.1:54330 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/chat/index.ts" > "$LOGS/chat.log" 2>&1 &
    echo $! > "$STACK/chat.pid"
  else
    echo "sin Deno en $DENO: la función chat no se levanta (ver dev/README.md)" >&2
  fi

  # La función `bcra` (supabase/functions/bcra), hablando con un doble del BCRA (bcra-falso.mjs).
  stop_one bcra-falso; stop_one bcra
  BCRA_FALSO_PORT=54341 nohup setsid node "$HERE/bcra-falso.mjs" > "$LOGS/bcra-falso.log" 2>&1 &
  echo $! > "$STACK/bcra-falso.pid"
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" BCRA_URL=http://127.0.0.1:54341 \
    DENO_SERVE_ADDRESS=tcp:127.0.0.1:54332 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/bcra/index.ts" > "$LOGS/bcra.log" 2>&1 &
    echo $! > "$STACK/bcra.pid"
  fi

  # La función `ubicar` (supabase/functions/ubicar), con un doble de Traccar (traccar-falso.mjs). Con
  # TRACCAR_TOKEN puesto, los vehículos con traccar_id usan el doble y los que no tienen, se simulan.
  stop_one traccar-falso; stop_one ubicar
  TRACCAR_FALSO_PORT=54342 nohup setsid node "$HERE/traccar-falso.mjs" > "$LOGS/traccar-falso.log" 2>&1 &
  echo $! > "$STACK/traccar-falso.pid"
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" \
    TRACCAR_URL=http://127.0.0.1:54342 TRACCAR_TOKEN=prueba DENO_SERVE_ADDRESS=tcp:127.0.0.1:54333 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/ubicar/index.ts" > "$LOGS/ubicar.log" 2>&1 &
    echo $! > "$STACK/ubicar.pid"
  fi

  # La función `agencias` (supabase/functions/agencias), con un doble de InfoAuto (infoauto-falso.mjs).
  stop_one infoauto-falso; stop_one agencias; stop_one storage-falso
  # Los documentos de las solicitudes van a un doble del almacenamiento (storage-falso.mjs).
  SERVICE_KEY="$SERVICE_KEY" STORAGE_FALSO_PORT=54344 nohup setsid node "$HERE/storage-falso.mjs" > "$LOGS/storage-falso.log" 2>&1 &
  echo $! > "$STACK/storage-falso.pid"
  INFOAUTO_FALSO_PORT=54343 nohup setsid node "$HERE/infoauto-falso.mjs" > "$LOGS/infoauto-falso.log" 2>&1 &
  echo $! > "$STACK/infoauto-falso.pid"
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_KEY" \
    INFOAUTO_API=http://127.0.0.1:54343 INFOAUTO_USER=agencia-prueba INFOAUTO_PASS=clave-prueba BCRA_URL=http://127.0.0.1:54341 \
    ANTHROPIC_API_KEY=clave-de-prueba ANTHROPIC_URL=http://127.0.0.1:54340 PUSH_PERMITIR_LOCAL=1 \
    RESEND_API_KEY=clave-resend AVISO_EMAIL=emi@mutual.test RESEND_URL=http://127.0.0.1:54345/emails \
    DENO_SERVE_ADDRESS=tcp:127.0.0.1:54334 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/agencias/index.ts" > "$LOGS/agencias.log" 2>&1 &
    echo $! > "$STACK/agencias.pid"
  fi

  # La función `infoauto` (precios: Créditos y Cobros → Vehículo y la solapa «Vehículos» del panel), con el mismo doble.
  stop_one infoauto
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_KEY" \
    INFOAUTO_API=http://127.0.0.1:54343 INFOAUTO_USER=agencia-prueba INFOAUTO_PASS=clave-prueba \
    DENO_SERVE_ADDRESS=tcp:127.0.0.1:54337 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/infoauto/index.ts" > "$LOGS/infoauto.log" 2>&1 &
    echo $! > "$STACK/infoauto.pid"
  fi

  # La función `recordatorio` (en Supabase la llama pg_cron; acá, las pruebas).
  stop_one recordatorio
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY="$SERVICE_KEY" DENO_SERVE_ADDRESS=tcp:127.0.0.1:54349 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/recordatorio/index.ts" > "$LOGS/recordatorio.log" 2>&1 &
    echo $! > "$STACK/recordatorio.pid"
  fi

  # La función `docs-cliente` («Link para el cliente»).
  stop_one docs-cliente
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_KEY" \
    DENO_SERVE_ADDRESS=tcp:127.0.0.1:54338 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/docs-cliente/index.ts" > "$LOGS/docs-cliente.log" 2>&1 &
    echo $! > "$STACK/docs-cliente.pid"
  fi

  # La función `mostrador` (documentos de la venta de mostrador del panel máster).
  stop_one mostrador
  if [ -x "$DENO" ]; then
    SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_KEY" \
    DENO_SERVE_ADDRESS=tcp:127.0.0.1:54335 \
      nohup setsid "$DENO" run --allow-net --allow-env "$REPO/supabase/functions/mostrador/index.ts" > "$LOGS/mostrador.log" 2>&1 &
    echo $! > "$STACK/mostrador.pid"
  fi

  # Puerta de entrada
  stop_one gateway
  API_KEYS="$ANON_KEY,$SERVICE_KEY" nohup setsid node "$HERE/gateway.mjs" > "$LOGS/gateway.log" 2>&1 &
  echo $! > "$STACK/gateway.pid"

  for i in $(seq 1 40); do
    if curl -s -o /dev/null -m 2 -H "apikey: $ANON_KEY" http://127.0.0.1:54321/auth/v1/health \
       && curl -s -o /dev/null -m 2 -H "apikey: $ANON_KEY" http://127.0.0.1:54321/rest/v1/; then
      echo "stack arriba: http://127.0.0.1:54321"; return 0
    fi
    sleep 0.5
  done
  echo "el stack no respondió; ver $LOGS" >&2; return 1
}

case "${1:-up}" in
  up) up ;;
  down) down ;;
  reset) down; rm -rf "$PGDATA"; up ;;
  psql) shift; sql_pg "$@" ;;
  admin) shift; sql_admin "$@" ;;
  *) echo "uso: $0 up|down|reset|psql|admin" >&2; exit 2 ;;
esac
