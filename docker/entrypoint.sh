#!/bin/sh
set -e

echo "[entrypoint] Running database migrations..."
node ./scripts/migrate.mjs

echo "[entrypoint] Starting Klui Todo on ${HOST:-0.0.0.0}:${PORT:-3003}..."
exec "$@"
