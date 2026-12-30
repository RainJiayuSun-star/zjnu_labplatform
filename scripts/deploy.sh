#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
DEPLOY_ENV_FILE="${DEPLOY_ENV_FILE:-${REPO_ROOT}/.env.deploy}"

usage() {
    cat <<'EOF'
Usage:
  ./scripts/deploy.sh                   Build, stream, back up DB, restart app, and verify health
  ./scripts/deploy.sh --bootstrap-base  Stream postgres:16-alpine and caddy:2-alpine once over SSH

Configuration (.env.deploy or environment):
  DEPLOY_HOST      SSH target (e.g. root@203.0.113.10)
  DEPLOY_DIR       Remote deployment directory (e.g. /opt/labplatform)
  DEPLOY_PLATFORM  Docker target platform (default: linux/amd64)
  COMPOSE_FILE     Compose file name (default: docker-compose.yml)
EOF
}

BOOTSTRAP_BASE=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --bootstrap-base)
            BOOTSTRAP_BASE=1
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "Error: Unknown argument: $1" >&2
            usage >&2
            exit 1
            ;;
    esac
done

if [[ -f "${DEPLOY_ENV_FILE}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${DEPLOY_ENV_FILE}"
    set +a
elif [[ -z "${DEPLOY_HOST:-}" || -z "${DEPLOY_DIR:-}" ]]; then
    echo "Error: ${DEPLOY_ENV_FILE} not found. Create it with DEPLOY_HOST, DEPLOY_DIR, DEPLOY_PLATFORM, and COMPOSE_FILE." >&2
    exit 1
fi

DEPLOY_HOST="${DEPLOY_HOST:-}"
DEPLOY_DIR="${DEPLOY_DIR:-}"
DEPLOY_PLATFORM="${DEPLOY_PLATFORM:-linux/amd64}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
APP_UID="${APP_UID:-1000}"
APP_GID="${APP_GID:-1000}"

if [[ -z "${DEPLOY_HOST}" || -z "${DEPLOY_DIR}" ]]; then
    echo "Error: DEPLOY_HOST and DEPLOY_DIR must be set." >&2
    exit 1
fi

if [[ ! "${COMPOSE_FILE}" =~ ^[A-Za-z0-9._/-]+$ ]]; then
    echo "Error: COMPOSE_FILE contains invalid characters: ${COMPOSE_FILE}" >&2
    exit 1
fi

if [[ ! "${APP_UID}" =~ ^[0-9]+$ || ! "${APP_GID}" =~ ^[0-9]+$ ]]; then
    echo "Error: APP_UID and APP_GID must be numeric." >&2
    exit 1
fi

if [[ "${BOOTSTRAP_BASE}" -eq 1 ]]; then
    BASE_IMAGES=("postgres:16-alpine" "caddy:2-alpine")
    echo "==> Pulling base images for ${DEPLOY_PLATFORM}: ${BASE_IMAGES[*]}"
    for img in "${BASE_IMAGES[@]}"; do
        docker pull --platform "${DEPLOY_PLATFORM}" "${img}"
    done

    echo "==> Streaming base images to ${DEPLOY_HOST}"
    docker save "${BASE_IMAGES[@]}" | gzip | ssh "${DEPLOY_HOST}" "gunzip | docker load"
    echo "==> Base image bootstrap complete."
    exit 0
fi

TAG="$(date -u +%Y%m%d-%H%M)"
IMAGE_TAG="labplatform:${TAG}"

echo "==> Building ${IMAGE_TAG} for ${DEPLOY_PLATFORM}"
docker build --platform "${DEPLOY_PLATFORM}" \
    --build-arg "APP_UID=${APP_UID}" \
    --build-arg "APP_GID=${APP_GID}" \
    -t "${IMAGE_TAG}" -t "labplatform:latest" "${REPO_ROOT}"

echo "==> Streaming ${IMAGE_TAG} and labplatform:latest to ${DEPLOY_HOST}"
docker save "${IMAGE_TAG}" "labplatform:latest" | gzip | ssh "${DEPLOY_HOST}" "gunzip | docker load"

echo "==> Syncing compose config, Caddyfile, and scripts to ${DEPLOY_HOST}:${DEPLOY_DIR}"
REMOTE_DIR_Q="$(printf '%q' "${DEPLOY_DIR}")"
COMPOSE_FILE_Q="$(printf '%q' "${COMPOSE_FILE}")"
TAG_Q="$(printf '%q' "${TAG}")"
APP_UID_Q="$(printf '%q' "${APP_UID}")"
APP_GID_Q="$(printf '%q' "${APP_GID}")"
ssh "${DEPLOY_HOST}" "mkdir -p ${REMOTE_DIR_Q}/scripts ${REMOTE_DIR_Q}/backups ${REMOTE_DIR_Q}/data/avatars"
scp "${REPO_ROOT}/docker-compose.yml" "${REPO_ROOT}/docker-compose.prod.yml" "${REPO_ROOT}/Caddyfile" "${DEPLOY_HOST}:${DEPLOY_DIR}/"
scp "${REPO_ROOT}/scripts/deploy.sh" "${REPO_ROOT}/scripts/rollback.sh" "${REPO_ROOT}/scripts/backup-db.sh" "${REPO_ROOT}/scripts/pull-backup.sh" "${DEPLOY_HOST}:${DEPLOY_DIR}/scripts/"

echo "==> Running pre-deploy backup, app restart, health check, and tag pruning on ${DEPLOY_HOST}"
ssh "${DEPLOY_HOST}" "bash -s -- ${REMOTE_DIR_Q} ${COMPOSE_FILE_Q} ${TAG_Q} ${APP_UID_Q} ${APP_GID_Q}" <<'REMOTE_SCRIPT'
set -euo pipefail

DEPLOY_DIR="$1"
COMPOSE_FILE="$2"
TAG="$3"
APP_UID="$4"
APP_GID="$5"

cd "${DEPLOY_DIR}"
chmod +x scripts/deploy.sh scripts/rollback.sh scripts/backup-db.sh scripts/pull-backup.sh

if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "Error: Compose file ${COMPOSE_FILE} not found in ${DEPLOY_DIR}" >&2
    exit 1
fi

mkdir -p backups data/avatars
if [[ "$(id -u)" -eq 0 ]]; then
    chown "${APP_UID}:${APP_GID}" data/avatars
fi

if docker compose -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | grep -qx "postgres"; then
    BACKUP_NAME="pre-deploy-${TAG}.sql.gz"
    BACKUP_FILE="backups/${BACKUP_NAME}"
    TMP_BACKUP="${BACKUP_FILE}.tmp"
    rm -f "${TMP_BACKUP}"
    cleanup_tmp() { rm -f "${TMP_BACKUP}"; }
    trap cleanup_tmp EXIT

    umask 077
    echo "==> Creating pre-deploy database snapshot: ${BACKUP_FILE}"
    docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'pg_dump -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"' | gzip > "${TMP_BACKUP}"
    gzip -t "${TMP_BACKUP}"
    mv "${TMP_BACKUP}" "${BACKUP_FILE}"
    ln -sfn "${BACKUP_NAME}" backups/latest-pre-deploy.sql.gz
    echo "==> Updated backups/latest-pre-deploy.sql.gz -> ${BACKUP_NAME}"
    trap - EXIT
else
    echo "==> Postgres is not running yet; skipping pre-deploy pg_dump."
fi

echo "==> Restarting app with APP_IMAGE_TAG=${TAG}"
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
    echo "Error: app failed health check after restart." >&2
    docker compose -f "${COMPOSE_FILE}" logs --tail=50 app >&2 || true
    exit 1
fi

echo "==> Health check passed for labplatform:${TAG}"

echo "==> Pruning old labplatform timestamped tags (keeping last 3)"
{ docker images labplatform --format '{{.Tag}}' | grep -E '^[0-9]{8}-[0-9]{4}$' || true; } \
    | sort -r \
    | tail -n +4 \
    | while IFS= read -r old_tag; do
        if [[ -n "${old_tag}" && "${old_tag}" != "${TAG}" ]]; then
            docker rmi "labplatform:${old_tag}" || true
        fi
    done

if [[ "${COMPOSE_FILE}" == "docker-compose.prod.yml" ]] && ! docker compose -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | grep -qx "caddy"; then
    echo "Note: caddy is not running yet. Run 'docker compose -f ${COMPOSE_FILE} up -d' once .env and DNS are ready."
fi
REMOTE_SCRIPT

echo "==> Deploy succeeded: labplatform:${TAG}"
