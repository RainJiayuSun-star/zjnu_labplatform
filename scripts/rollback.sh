#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

usage() {
    cat <<'EOF'
Usage:
  ./scripts/rollback.sh <tag> [--restore-db]

Environment:
  COMPOSE_FILE  Compose file name (default: docker-compose.yml)
EOF
}

TAG=""
RESTORE_DB=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --restore-db)
            RESTORE_DB=1
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        -*)
            echo "Error: Unknown option: $1" >&2
            usage >&2
            exit 1
            ;;
        *)
            if [[ -n "${TAG}" ]]; then
                echo "Error: Unexpected extra argument: $1" >&2
                usage >&2
                exit 1
            fi
            TAG="$1"
            shift
            ;;
    esac
done

if [[ -z "${TAG}" ]]; then
    echo "Error: Missing image tag." >&2
    usage >&2
    exit 1
fi

if [[ ! "${TAG}" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "Error: Invalid image tag: ${TAG}" >&2
    exit 1
fi

cd "${REPO_ROOT}"

if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "Error: Compose file ${COMPOSE_FILE} not found in ${REPO_ROOT}" >&2
    exit 1
fi

if ! docker image inspect "labplatform:${TAG}" >/dev/null 2>&1; then
    echo "Error: Image labplatform:${TAG} is not loaded on this host." >&2
    exit 1
fi

if [[ "${RESTORE_DB}" -eq 1 ]]; then
    BACKUP_FILE="${REPO_ROOT}/backups/pre-deploy-${TAG}.sql.gz"
    if [[ ! -f "${BACKUP_FILE}" ]]; then
        echo "Error: Pre-deploy backup not found: ${BACKUP_FILE}" >&2
        exit 1
    fi
    gzip -t "${BACKUP_FILE}"

    echo "==> Stopping app before database restore"
    docker compose -f "${COMPOSE_FILE}" stop app

    echo "==> Restoring database from ${BACKUP_FILE}"
    docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
    gunzip -c "${BACKUP_FILE}" | docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"'
fi

echo "==> Switching app to labplatform:${TAG}"
APP_IMAGE_TAG="${TAG}" docker compose -f "${COMPOSE_FILE}" up -d app

echo "==> Verifying GET /api/v1/health inside app container"
HEALTHY=0
for attempt in $(seq 1 30); do
    if docker compose -f "${COMPOSE_FILE}" exec -T app python -c "import sys, urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3); sys.exit(0 if r.status == 200 else 1)" >/dev/null 2>&1; then
        HEALTHY=1
        break
    fi
    sleep 1
done

if [[ "${HEALTHY}" -ne 1 ]]; then
    echo "Error: Rolled-back app failed health check." >&2
    docker compose -f "${COMPOSE_FILE}" logs --tail=50 app >&2 || true
    exit 1
fi

echo "==> Rollback succeeded: labplatform:${TAG}"
