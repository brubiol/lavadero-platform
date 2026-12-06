#!/usr/bin/env bash
# reset-demo.sh: rebuild the PUBLIC DEMO instance from scratch. Runs nightly from cron on the VM.
#
#   0. stop demo-web so the site is offline (Caddy answers 502) until the scrub is done
#   1. drop and recreate the demo database
#   2. restart demo-api (Flyway migrates, bootstrap creates demo-dueno)
#   3. scrub.sql: empty everything but non-personal reference data, verify nothing real remains
#   4. seed-demo.py: fictional history through the API
#   5. backdate.sql: move created/audit timestamps back to the day each record belongs to,
#      and fill the daily history the dashboards and AI read
#   6. seed-demo.py in "ai" mode: AI alerts and the 7-day forecast,
#      then start demo-web again. Today's tickets come from tick-demo.sh during the day.
#
# The instance name is hardcoded on purpose. This script must never be able to
# touch a real business's database.

set -euo pipefail

INSTANCE="demo"
DIR="/opt/lavadero/instances/$INSTANCE"
ENV_FILE="$DIR/.env"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '[reset-demo] %s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

env_value() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-; }

[[ -f "$ENV_FILE" ]] || die "$ENV_FILE not found"
[[ "$(env_value LAVADERO_INSTANCE)" == "$INSTANCE" ]] || die "LAVADERO_INSTANCE is not '$INSTANCE'"
[[ "$(env_value LAVADERO_DEMO_MODE)" == "true" ]] || die "LAVADERO_DEMO_MODE is not true"

DB="$(env_value POSTGRES_DB)"; DB="${DB:-lavadero}"
PGUSER="$(env_value POSTGRES_USER)"; PGUSER="${PGUSER:-lavadero}"
DEMO_PASSWORD="$(env_value LAVADERO_DEMO_PASSWORD)"
[[ -n "$DEMO_PASSWORD" ]] || die "LAVADERO_DEMO_PASSWORD is empty"

COMPOSE=(docker compose --env-file "$ENV_FILE" -f "$DIR/docker-compose.prod.yml")
PG="$INSTANCE-postgres"
API="$INSTANCE-api"

# Flyway re-inserts the real business's seed data (and seeded logins) before the
# scrub runs. The API has no published port, so with web stopped nobody can reach it.
log "stopping $INSTANCE-web and $API"
"${COMPOSE[@]}" stop web api

log "recreating database $DB"
docker exec "$PG" psql -U "$PGUSER" -d postgres -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)" \
  -c "CREATE DATABASE \"$DB\" OWNER \"$PGUSER\""

log "starting $API (runs migrations)"
"${COMPOSE[@]}" up -d api
for i in $(seq 1 60); do
  status="$(docker inspect --format '{{.State.Health.Status}}' "$API" 2>/dev/null || echo missing)"
  [[ "$status" == "healthy" ]] && break
  [[ $i -eq 60 ]] && { docker logs --tail 50 "$API" >&2; die "$API not healthy (status=$status)"; }
  sleep 5
done
log "$API healthy"

log "scrubbing real data"
docker exec -i "$PG" psql -U "$PGUSER" -d "$DB" -q < "$HERE/scrub.sql"

log "seeding fictional data"
docker run --rm --network "${INSTANCE}_default" \
  -v "$HERE:/demo:ro" \
  -e API_URL="http://api:8080" \
  -e DEMO_PASSWORD="$DEMO_PASSWORD" \
  python:3.12-alpine python /demo/seed-demo.py

log "backdating timestamps"
docker exec -i "$PG" psql -U "$PGUSER" -d "$DB" -q < "$HERE/backdate.sql"

log "running AI alerts and forecast"
docker run --rm --network "${INSTANCE}_default" \
  -v "$HERE:/demo:ro" \
  -e API_URL="http://api:8080" \
  -e DEMO_PASSWORD="$DEMO_PASSWORD" \
  -e SEED_MODE=ai \
  python:3.12-alpine python /demo/seed-demo.py

log "starting $INSTANCE-web"
"${COMPOSE[@]}" up -d web

log "done"
