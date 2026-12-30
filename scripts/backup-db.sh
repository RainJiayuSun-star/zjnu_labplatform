#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
BACKUP_DIR="${BACKUP_DIR:-${REPO_ROOT}/backups}"
AVATAR_DIR="${AVATAR_DIR:-${REPO_ROOT}/data/avatars}"
DAILY_KEEP=30
MONTHLY_KEEP=12

DATE_STAMP="$(date -u +%Y%m%d)"
MONTH_STAMP="$(date -u +%Y%m)"

cd "${REPO_ROOT}"

if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "Error: Compose file ${COMPOSE_FILE} not found in ${REPO_ROOT}" >&2
    exit 1
fi

mkdir -p "${BACKUP_DIR}/daily" "${BACKUP_DIR}/monthly" "${AVATAR_DIR}"

DAILY_DB="${BACKUP_DIR}/daily/db-${DATE_STAMP}.sql.gz"
DAILY_AVATARS="${BACKUP_DIR}/daily/avatars-${DATE_STAMP}.tar.gz"
MONTHLY_DB="${BACKUP_DIR}/monthly/db-${MONTH_STAMP}.sql.gz"
MONTHLY_AVATARS="${BACKUP_DIR}/monthly/avatars-${MONTH_STAMP}.tar.gz"

TMP_DB="${DAILY_DB}.tmp"
TMP_AVATARS="${DAILY_AVATARS}.tmp"
cleanup() {
    rm -f "${TMP_DB}" "${TMP_AVATARS}"
}
trap cleanup EXIT

umask 077
echo "==> Dumping PostgreSQL database to ${DAILY_DB}"
docker compose -f "${COMPOSE_FILE}" exec -T postgres sh -c 'pg_dump -U "${POSTGRES_USER:-labplatform}" -d "${POSTGRES_DB:-labplatform}"' | gzip > "${TMP_DB}"
gzip -t "${TMP_DB}"
mv "${TMP_DB}" "${DAILY_DB}"

echo "==> Archiving avatars from ${AVATAR_DIR} to ${DAILY_AVATARS}"
tar -czf "${TMP_AVATARS}" -C "$(dirname "${AVATAR_DIR}")" "$(basename "${AVATAR_DIR}")"
tar -tzf "${TMP_AVATARS}" >/dev/null
mv "${TMP_AVATARS}" "${DAILY_AVATARS}"

trap - EXIT

if [[ ! -f "${MONTHLY_DB}" ]]; then
    echo "==> Saving monthly DB snapshot: ${MONTHLY_DB}"
    cp "${DAILY_DB}" "${MONTHLY_DB}"
fi

if [[ ! -f "${MONTHLY_AVATARS}" ]]; then
    echo "==> Saving monthly avatars snapshot: ${MONTHLY_AVATARS}"
    cp "${DAILY_AVATARS}" "${MONTHLY_AVATARS}"
fi

prune_keep() {
    local dir="$1"
    local pattern="$2"
    local keep="$3"
    local start_line=$((keep + 1))

    { find "${dir}" -maxdepth 1 -type f -name "${pattern}" 2>/dev/null || true; } \
        | sort -r \
        | tail -n "+${start_line}" \
        | while IFS= read -r old_file; do
            if [[ -n "${old_file}" ]]; then
                rm -f "${old_file}"
            fi
        done
}

echo "==> Applying retention rotation (${DAILY_KEEP} daily / ${MONTHLY_KEEP} monthly)"
prune_keep "${BACKUP_DIR}/daily" "db-*.sql.gz" "${DAILY_KEEP}"
prune_keep "${BACKUP_DIR}/daily" "avatars-*.tar.gz" "${DAILY_KEEP}"
prune_keep "${BACKUP_DIR}/monthly" "db-*.sql.gz" "${MONTHLY_KEEP}"
prune_keep "${BACKUP_DIR}/monthly" "avatars-*.tar.gz" "${MONTHLY_KEEP}"

echo "==> Backup complete: ${DAILY_DB}, ${DAILY_AVATARS}"
