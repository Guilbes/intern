#!/usr/bin/env bash
# Recreate the local Supabase stack from scratch and apply every migration.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose -f supabase/local/docker-compose.yml down -v >/dev/null 2>&1 || true
docker compose -f supabase/local/docker-compose.yml up -d >/dev/null
echo "waiting for auth and storage to finish their own migrations..."
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:54331/health >/dev/null 2>&1 && curl -fsS http://127.0.0.1:54333/status >/dev/null 2>&1; then break; fi
  sleep 2
done
DATABASE_URL="${DATABASE_URL:-postgres://postgres:postgres@127.0.0.1:54322/postgres}" node scripts/db-migrate.mjs
