#!/usr/bin/env bash
# tick-demo.sh: add a few tickets to the PUBLIC DEMO for "right now", so today's
# dashboard fills up during the day instead of showing future-dated tickets.
# Cron, every 30 minutes from 8:00 to 19:30 Reynosa time (UTC-6):
#   */30 14-23,0-1 * * * bash /opt/lavadero/release/scripts/demo/tick-demo.sh >> /opt/lavadero/backups/demo-tick.log 2>&1
# seed-demo.py itself skips anything outside 8:00-20:00 local.

set -euo pipefail

INSTANCE="demo"
ENV_FILE="/opt/lavadero/instances/$INSTANCE/.env"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

env_value() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-; }

[[ -f "$ENV_FILE" ]] || { echo "$ENV_FILE not found" >&2; exit 1; }
[[ "$(env_value LAVADERO_DEMO_MODE)" == "true" ]] || { echo "LAVADERO_DEMO_MODE is not true" >&2; exit 1; }
# Skip quietly while the nightly reset has the site down.
[[ "$(docker inspect --format '{{.State.Running}}' "$INSTANCE-web" 2>/dev/null)" == "true" ]] || exit 0

docker run --rm --network "${INSTANCE}_default" \
  -v "$HERE:/demo:ro" \
  -e API_URL="http://api:8080" \
  -e DEMO_PASSWORD="$(env_value LAVADERO_DEMO_PASSWORD)" \
  -e SEED_MODE=tick \
  python:3.12-alpine python /demo/seed-demo.py
