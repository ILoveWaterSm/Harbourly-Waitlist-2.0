#!/usr/bin/env bash
# Local Postgres for development, tests and CI.   npm run db -- up | reset [name] | psql [name] | down
# Uses PGHOST/PGPORT if a server is given (CI); otherwise runs its own in .pg/ on port 54329.
set -euo pipefail
cd "$(dirname "$0")/.."
own=1; [ -n "${PGHOST:-}" ] && own=0
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-54329}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="-c client_min_messages=warning"
bin="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)"; [ -n "$bin" ] && PATH="$bin:$PATH"
data="${HARBOURLY_PG:-${TMPDIR:-/tmp}/harbourly-pg}"
as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- env PATH="$PATH" "$@"; else "$@"; fi; }

up() { start; psql -q -d postgres -f supabase/local/roles.sql; }
start() {
  [ $own = 1 ] || return 0
  pg_isready -q && return 0
  if [ ! -f "$data/PG_VERSION" ]; then
    mkdir -p "$data"; [ "$(id -u)" = 0 ] && chown postgres "$data"
    as_pg initdb -D "$data" -U postgres -A trust --locale=C.UTF-8 >/dev/null
  fi
  as_pg pg_ctl -D "$data" -w -l "$data/log" -o "-p $PGPORT -k '' -c listen_addresses=127.0.0.1 -c fsync=off" start >/dev/null
}
reset() {
  start; [ "$(psql -tAq -d postgres -c "select count(*) from pg_roles where rolname = 'service_role'")" = 1 ] || up
  local db="${1:-harbourly}"
  psql -q -d postgres -c "drop database if exists \"$db\" with (force)" -c "create database \"$db\""
  psql -q -v ON_ERROR_STOP=1 -d "$db" -1 -f supabase/local/shim.sql $(printf -- '-f %s ' supabase/migrations/*.sql) -f supabase/seed.sql >/dev/null
  echo "Database $db is ready"
}
case "${1:-up}" in
  up) up ;;
  reset) reset "${2:-harbourly}" ;;
  psql) up; psql -d "${2:-harbourly}" ;;
  down) [ $own = 0 ] || as_pg pg_ctl -D "$data" -m fast stop ;;
  *) echo "up | reset [name] | psql [name] | down"; exit 1 ;;
esac
