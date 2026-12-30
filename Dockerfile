FROM node:20-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    STATIC_DIR=/app/static \
    AVATAR_DIR=/app/data/avatars

WORKDIR /app

COPY backend/pyproject.toml backend/uv.lock ./
RUN pip install --no-cache-dir uv \
    && uv export --frozen --no-dev --no-hashes -q -o /tmp/requirements.txt \
    && pip install --no-cache-dir -r /tmp/requirements.txt \
    && rm -f /tmp/requirements.txt \
    && pip uninstall -y uv

ARG APP_UID=1000
ARG APP_GID=1000

RUN groupadd --gid "${APP_GID}" appuser \
    && useradd --uid "${APP_UID}" --gid "${APP_GID}" --home-dir /app --shell /usr/sbin/nologin appuser

COPY --chown=${APP_UID}:${APP_GID} backend/alembic.ini ./
COPY --chown=${APP_UID}:${APP_GID} backend/alembic ./alembic
COPY --chown=${APP_UID}:${APP_GID} backend/app ./app
COPY --chown=${APP_UID}:${APP_GID} backend/entrypoint.sh ./entrypoint.sh
COPY --chown=${APP_UID}:${APP_GID} --from=frontend-builder /frontend/dist /app/static

RUN chmod +x /app/entrypoint.sh \
    && mkdir -p /app/data/avatars \
    && chown "${APP_UID}:${APP_GID}" /app \
    && chown -R "${APP_UID}:${APP_GID}" /app/data

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3); sys.exit(0 if r.status == 200 else 1)"]

ENTRYPOINT ["/app/entrypoint.sh"]
