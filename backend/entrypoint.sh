#!/usr/bin/env bash
set -euo pipefail

alembic upgrade head
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --workers 1 \
    --proxy-headers \
    --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-172.28.0.0/24}"
