# shellcheck shell=bash

throwaway_neon_start() {
  local root="$1" work="$2" port="$3"
  throwaway_pg_start "$work" "$port" cloud_admin
  THROWAWAY_NEON_ADMIN_URL="$THROWAWAY_PG_URL"
  cp "$root"/tests/parity/pg_session_jwt/pg_session_jwt* "$work/pg/package/native/share/postgresql/extension/"
  psql -X -q -v ON_ERROR_STOP=1 "$THROWAWAY_NEON_ADMIN_URL" > /dev/null <<'SQL'
CREATE ROLE neondb_owner LOGIN CREATEDB CREATEROLE REPLICATION BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT;
CREATE ROLE anonymous NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
GRANT authenticated TO authenticator;
SQL
}

throwaway_neon_url() {
  node -e 'const u = new URL(process.argv[1]); u.pathname = "/" + process.argv[2]; if (process.argv[3]) u.username = process.argv[3]; console.log(u.toString())' \
    "$THROWAWAY_NEON_ADMIN_URL" "$@"
}

throwaway_neon_install() {
  local root="$1" name="$2" log="$3" owner_url file
  owner_url="$(throwaway_neon_url "$name" neondb_owner)"
  psql -X -q -v ON_ERROR_STOP=1 "$THROWAWAY_NEON_ADMIN_URL" -c "CREATE DATABASE $name OWNER neondb_owner" > /dev/null
  PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 "$(throwaway_neon_url "$name")" \
    -c 'CREATE SCHEMA auth' -c 'CREATE EXTENSION pg_session_jwt' -c 'GRANT USAGE ON SCHEMA auth TO neondb_owner' > /dev/null
  PGOPTIONS="-c client_min_messages=warning" "$root/infra/neon-app/install.sh" "$owner_url" > "$log" 2>&1 || { tail -20 "$log" >&2; return 1; }
  for file in "$root"/infra/neon-app/00[1234]_*.sql; do
    PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 "$owner_url" < "$file" > /dev/null
  done
}
