#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
export PICO_COMMIT="${PICO_COMMIT:-$(git rev-parse HEAD 2>/dev/null || true)}"
if [ ! -e .env ]; then
  secret=$(openssl rand -hex 32)
  admin=$(openssl rand -hex 20)
  printf 'SECRET=%s\nADMIN_CODE=%s\n' "$secret" "$admin" > .env
fi
if [ -n "${DOMAIN:-}" ]; then
  docker compose -f compose.yaml -f compose.https.yaml up -d --build --wait --wait-timeout 150
  echo "PicoChat → https://$DOMAIN"
else
  docker compose up -d --build --wait --wait-timeout 150
  echo "PicoChat → http://localhost:${PORT:-8787}"
fi
echo "管理员注册码保存在 .env 的 ADMIN_CODE"
