#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

usage() {
    cat <<'EOF'
Usage:
  ./scripts/rollback.sh <tag> [--restore-db [--backup-file <path>]]

Options:
  --restore-db            Restore the pre-deploy snapshot taken right before the latest deploy
                          (defaults to ./backups/latest-pre-deploy.sql.gz)
  --backup-file <path>    Override the snapshot file to restore (requires --restore-db)

Environment:
  COMPOSE_FILE            Compose file name (default: docker-compose.yml)
EOF
}

TAG=""
RESTORE_DB=0
BACKUP_FILE_OVERRIDE=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --restore-db)
            RESTORE_DB=1
            shift
            ;;
        --backup-file)
            if [[ $# -lt 2 || -z "$2" ]]; then
                echo "Error: --backup-file requires a path argument." >&2
                usage >&2
                exit 1
            fi
            BACKUP_FILE_OVERRIDE="$2"
            shift 2
            ;;
        --backup-file=*)
            BACKUP_FILE_OVERRIDE="${1#--backup-file=}"
            if [[ -z "${BACKUP_FILE_OVERRIDE}" ]]; then
                echo "Error: --backup-file requires a non-empty path." >&2
                usage >&2
                exit 1
            fi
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

if [[ -n "${BACKUP_FILE_OVERRIDE}" && "${RESTORE_DB}" -ne 1 ]]; then
    echo "Error: --backup-file requires --restore-db." >&2
    usage >&2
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
    if [[ -n "${BACKUP_FILE_OVERRIDE}" ]]; then
        BACKUP_FILE="${BACKUP_FILE_OVERRIDE}"
    else
        BACKUP_FILE="${REPO_ROOT}/backups/latest-pre-deploy.sql.gz"
    fi

    if [[ ! -f "${BACKUP_FILE}" ]]; then
        echo "Error: Backup snapshot not found: ${BACKUP_FILE}" >&2
        exit 1
    fi

    if [[ -L "${BACKUP_FILE}" ]]; then
        RESOLVED_TARGET="$(readlink "${BACKUP_FILE}")"
        if [[ "${RESOLVED_TARGET}" = /* ]]; then
            RESOLVED_BACKUP="${RESOLVED_TARGET}"
        else
            RESOLVED_BACKUP="$(cd "$(dirname "${BACKUP_FILE}")" && pwd)/${RESOLVED_TARGET}"
        fi
    else
        RESOLVED_BACKUP="$(cd "$(dirname "${BACKUP_FILE}")" && pwd)/$(basename "${BACKUP_FILE}")"
    fi

    if [[ ! -f "${RESOLVED_BACKUP}" ]]; then
        echo "Error: Resolved backup snapshot not found: ${RESOLVED_BACKUP}" >&2
        exit 1
    fi

    BACKUP_MTIME="$(ls -ld "${RESOLVED_BACKUP}")"
    echo "==> Selected restore snapshot: ${RESOLVED_BACKUP}"
    echo "    Details: ${BACKUP_MTIME}"
    gzip -t "${RESOLVED_BACKUP}"

    echo "==> Checking postgres service is running and healthy"
    if ! docker compose -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | grep -qx "postgres"; then
        echo "Error: postgres service is not running." >&2
        exit 1
    fi
    if ! docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'pg_isready -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"' >/dev/null 2>&1; then
        echo "Error: postgres service is not ready (pg_isready failed)." >&2
        exit 1
    fi

    mkdir -p "${REPO_ROOT}/backups"
    SAFETY_DUMP="${REPO_ROOT}/backups/pre-rollback-$(date -u +%Y%m%d-%H%M%S).sql.gz"
    TMP_SAFETY="${SAFETY_DUMP}.tmp"
    rm -f "${TMP_SAFETY}"
    cleanup_safety() { rm -f "${TMP_SAFETY}"; }
    trap cleanup_safety EXIT

    umask 077
    echo "==> Saving pre-rollback safety dump: ${SAFETY_DUMP}"
    docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'pg_dump -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"' | gzip > "${TMP_SAFETY}"
    gzip -t "${TMP_SAFETY}"
    mv "${TMP_SAFETY}" "${SAFETY_DUMP}"
    trap - EXIT

    echo "==> Stopping app before database restore"
    docker compose -f "${COMPOSE_FILE}" stop app

    echo "==> Restoring database atomically from ${RESOLVED_BACKUP}"
    {
        printf 'DROP SCHEMA public CASCADE;\nCREATE SCHEMA public;\n'
        gunzip -c "${RESOLVED_BACKUP}"
    } | docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 --single-transaction -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"'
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

docker tag "labplatform:${TAG}" "labplatform:latest"
echo "==> Updated labplatform:latest -> labplatform:${TAG}"
echo "==> Rollback succeeded: labplatform:${TAG}"
