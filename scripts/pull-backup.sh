#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
DEPLOY_ENV_FILE="${DEPLOY_ENV_FILE:-${REPO_ROOT}/.env.deploy}"
LOCAL_BACKUP_DIR="${LOCAL_BACKUP_DIR:-${REPO_ROOT}/backups/remote}"

if [[ -f "${DEPLOY_ENV_FILE}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${DEPLOY_ENV_FILE}"
    set +a
elif [[ -z "${DEPLOY_HOST:-}" || -z "${DEPLOY_DIR:-}" ]]; then
    echo "Error: ${DEPLOY_ENV_FILE} not found. Create it with DEPLOY_HOST and DEPLOY_DIR." >&2
    exit 1
fi

DEPLOY_HOST="${DEPLOY_HOST:-}"
DEPLOY_DIR="${DEPLOY_DIR:-}"

if [[ -z "${DEPLOY_HOST}" || -z "${DEPLOY_DIR}" ]]; then
    echo "Error: DEPLOY_HOST and DEPLOY_DIR must be set." >&2
    exit 1
fi

mkdir -p "${LOCAL_BACKUP_DIR}"
REMOTE_BACKUP_PATH="${DEPLOY_DIR%/}/backups/"

echo "==> Pulling backups from ${DEPLOY_HOST}:${REMOTE_BACKUP_PATH} to ${LOCAL_BACKUP_DIR}"
if command -v rsync >/dev/null 2>&1; then
    rsync -az --partial "${DEPLOY_HOST}:${REMOTE_BACKUP_PATH}" "${LOCAL_BACKUP_DIR}/"
else
    scp -r "${DEPLOY_HOST}:${REMOTE_BACKUP_PATH}." "${LOCAL_BACKUP_DIR}/"
fi

echo "==> Remote backup sync complete: ${LOCAL_BACKUP_DIR}"
