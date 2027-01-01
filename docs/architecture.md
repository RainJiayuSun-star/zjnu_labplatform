# Architecture

Lab Platform is a self-hosted internal web application for the ZJNU Neuroscience Laboratory for Teacher Education. A single FastAPI container serves both the JSON API and the compiled React SPA against PostgreSQL, with Caddy terminating HTTPS in production.

## The parts

| part | what it does |
|---|---|
| [`backend/app`](../backend/app) | Python 3.12 FastAPI application: HTTP-only cookie sessions, CSRF & campus-NAT rate limiting (`services/auth.py`), ISO `Asia/Shanghai` calendar math (`services/calendar.py`), deterministic fixed-format summaries (`services/summary.py`), Pillow WebP avatars (`services/avatars.py`), append-only audit logs (`services/audit.py`), and CLI tools (`cli.py`: `create-admin`, `seed-demo`, `audit`) |
| [`backend/alembic`](../backend/alembic) | PostgreSQL 16 schema migrations (21 tables: `users`, `reporting_periods`, `sessions`, `projects`, `project_members`, `project_stages`, `project_references`, `research_directions`, `direction_interests`, `weekly_reports`, `project_updates`, `report_feedback`, `report_reminders`, `waived_weeks`, `reflections`, `reflection_questions`, `reflection_recipients`, `reflection_responses`, `reflection_answers`, `reflection_feedback_notes`, `audit_logs`) and `backend/tests/` (`pytest` against a real test database) |
| [`frontend/src`](../frontend/src) | React 19 (plain JavaScript) + Vite + Tailwind CSS v4 SPA with self-hosted `@fontsource` fonts and `zh-CN` (default) / `EN` i18n (`src/i18n/`): shared chrome & reusable project sections (`components/`), domain API wrappers (`api/`), date/SSE helpers (`utils/`), and role-scoped views (`pages/student/`, `pages/admin/`, `pages/shared/`), verified with Vitest + React Testing Library (`src/__tests__/`) |
| [`Dockerfile`](../Dockerfile), [`docker-compose*.yml`](../docker-compose.yml), [`Caddyfile`](../Caddyfile) | Multi-stage build (Node 20 builds `frontend/dist` → non-root `python:3.12-slim` runtime on UID 1000 running `alembic upgrade head` via `backend/entrypoint.sh`) plus three compose profiles: local dev (`docker-compose.dev.yml`), Stage 1 LAN staging (`docker-compose.yml`), and Stage 2 VPS production (`docker-compose.prod.yml` with bundled Caddy) |
| [`scripts/`](../scripts) | China-friendly operations without GitHub/Docker Hub on the server: `deploy.sh` (local `buildx` → SSH image stream → pre-deploy `pg_dump` → health check, plus `--bootstrap-base`), `rollback.sh` (retags `latest`, optional atomic `--restore-db`), `backup-db.sh` (30 daily / 12 monthly DB + avatar retention), and `pull-backup.sh` (off-VPS sync) |
| [`docs/superpowers/`](superpowers/specs/2026-12-29-labplatform-design.md) & [`prototype/`](../prototype) | Full design specification, 9-task implementation plan, and the original standalone HTML visual prototypes (`student-view.html`, `admin-view.html`) |

## Runtime & deploy shape

```text
local dev:   browser :5173 ──▶ vite proxy ──▶ host uvicorn :8000 ──▶ docker postgres (127.0.0.1:5432)
staging:     browser :8000 ──▶ docker app (SPA + /api/v1/*) ──▶ docker postgres (internal)
production:  browser :443  ──▶ docker caddy ──▶ docker app:8000 ──▶ docker postgres:5432 (172.28.0.0/24)
deploy:      Mac docker buildx ──▶ gzip over SSH ──▶ pre-deploy pg_dump ──▶ alembic ──▶ app up ──▶ /api/v1/health
```

- **Local dev** runs `postgres` in Docker (`docker-compose.dev.yml` binds `127.0.0.1:5432`), FastAPI on `:8000`, and Vite on `:5173` proxying `/api/*` same-origin so session cookies work without CORS.
- **Production** runs three containers (`caddy`, `app`, `postgres`) on a fixed internal Docker subnet (`172.28.0.0/24`) with zero host `:8000` or `:5432` ports exposed. Caddy handles automatic TLS; Uvicorn trusts proxy headers from `FORWARDED_ALLOW_IPS=172.28.0.0/24`.
- **Startup** runs `alembic upgrade head` in `backend/entrypoint.sh` before `exec uvicorn --workers 1`, gated on PostgreSQL's `pg_isready` healthcheck.
- **Static SPA & API boundary:** FastAPI mounts `/app/static` with `Path.resolve()` traversal guards, serves `index.html` for client routes, and returns JSON `404` for every unknown `/api/*` path.
- **Real-time sync (SSE):** An in-memory `EventHub` (`backend/app/services/events.py`) and authenticated `GET /api/v1/events/stream` (`backend/app/routers/events.py`) push lightweight `{ type, id }` invalidation signals (`project.updated`, `report.updated`, `reflection.updated`, `user.updated`) after commits. The frontend opens one shared ref-counted `EventSource` per tab (`frontend/src/utils/useEventStream.js`) with no `30s` polling timers; `focus`/`visibilitychange` performs a single catch-up fetch after sleep/reconnect, Admin Reports keeps the manual-apply **`Updates available`** pill so unsaved replies are never overwritten, and `LabSettingsPage` live-updates when invited members activate their accounts.
- **Updates & rollback:** `scripts/deploy.sh` tags images by UTC timestamp (`YYYYMMDD-HHMM`), updates `backups/latest-pre-deploy.sql.gz`, keeps the last 3 tags on the host, and verifies `GET /api/v1/health`. `scripts/rollback.sh <tag> [--restore-db]` retags `latest` and can restore the pre-deploy dump inside a single `psql` transaction after taking a safety dump.

## Decisions

| | decision | why |
|---|---|---|
| Database | Plain PostgreSQL 16 (Docker) + SQLAlchemy 2 + Alembic | Lightweight (~100 MB RAM) and portable across Mac, Ubuntu, VPS, or Synology NAS—unlike 12-container self-hosted Supabase |
| Frontend | React 19 (plain JS) + Vite + Tailwind CSS v4 | Matches `labwebsite-revision`, stays easy for lab members to maintain without TypeScript overhead, and compiles into static assets served by FastAPI |
| Backend | Python 3.12 + FastAPI | Familiar to neuroscience/psychology lab maintainers, clean Pydantic contracts, and ready for Python LLM libraries in Phase 2 |
| Summaries | Deterministic fixed-format (`services/summary.py`) in v1 | Instant, zero API cost, zero hallucinations on Day 1, while keeping a clean service boundary to plug in DeepSeek/Qwen/Ollama in Phase 2 |
| Users & access | Unified `users` table (`role`, `is_active`, `activated_at`, `participates_in_reports`) + `reporting_periods` | Newly created users start as **Invited** until first sign-in/password setup sets `activated_at`; dual-role admins switch cleanly between Admin and Student views, and historical denominators never drift when members graduate or toggle reporting |
| Localization | Lightweight `I18nContext` + `en.js` / `zh-CN.js` dictionaries (`localStorage`) | Zero new dependencies, defaults to authentic Simplified Chinese (`zh-CN`), persists `EN` toggle inside `AccountMenu` / `SignInPage`, and keeps 100% key parity enforced by `i18n.test.jsx` |
| Hosting | Single Linux VPS with bundled Caddy (staged on a local Ubuntu laptop) | Zero extra apps for lab members (no client VPN/Tailscale), zero school IT dependencies, and one self-contained Compose stack |

## Constraints & invariants

- **Zero runtime CDN dependencies:** `Inter` and `Source Serif 4` are bundled locally via `@fontsource/*` with Chinese system fallbacks—never load `fonts.googleapis.com` or external scripts so mainland campus networks never stall.
- **Plain JavaScript frontend:** Keep `frontend/` in `.jsx`/`.js` only (no TypeScript).
- **Canonical Beijing time (`Asia/Shanghai`, `UTC+8`):** All ISO-8601 week keys (`YYYY-Www`, including 53-week years like `2026-W53`), ISO Thursday month buckets (`YYYY-MM`), Friday 18:00 soft due transitions, and the student write window (past + up to `current_week + 1`) are computed solely through `backend/app/services/calendar.py`.
- **`Seen` ≠ `Resolve` & smart reset:** Marking a report `Seen` never clears an open `Need PI` request from `Needs Your Input`. Minor post-review student edits keep `seen_by_admin = true` (flagging `edited_after_seen`), while switching to `Need PI` or editing `blocker_text` automatically reopens `request_resolved = false` and clears `seen_by_admin`.
- **Privacy boundaries:** Weekly reports and questionnaires (`任务`) support true **`Private` (`仅自己可见`)** visibility (excluded from all admin/teammate/peer queries and counted as unsubmitted; `Need PI` requires switching off `Private`). Weekly `Overall Progress` defaults to `Admins only` (`visibility = ADMINS`); even when shared with project teammates, `blocker_text` and `PI Feedback` stay strictly private to author + admins. Non-member active students may browse lab projects read-only (`scope=all`) without seeing team notes. `PRIVATE` open directions are isolated to `proposed_by`.
- **Week waivers & questionnaires:** Admins can waive any reporting week (`waived_weeks` with optional note, suppressing reminders and showing a student banner) and author custom open-text questionnaires (`任务`) with editable recipient lists (`PUT /api/v1/admin/reflections/{id}/recipients`) and optional `auto_include_new_members` enrollment.
- **Project collaboration:** Inviting a collaborator creates a `PENDING` membership (`project_members.invite_status`) that the student can preview read-only and accept/decline via top banners or the project page. Both active project members and admins can update member roles (`LEAD` / `COLLABORATOR`, plus `ADMIN` for admins) via `PATCH /api/v1/projects/{id}/members/{user_id}`.
- **Alumni read-only:** Inactive users (`is_active = false`) keep read-only access to their own past reports, projects, and `/api/v1/me/export`, and may only mutate `/api/v1/account/password` when completing an admin-initiated forced password reset (`must_change_password = true`).
- **Institutional memory & auditability:** Users are never hard-deleted (and the last active admin cannot deactivate/demote themselves). Projects with logged `project_updates` cannot be hard-deleted (`409`); `demote`/`promote` use status enums, `stage_id` uses `ON DELETE SET NULL`, and every domain write records `before_json`/`after_json` in `audit_logs`.
- **Security & secrets:** Put credentials and `APP_ORIGIN` in `.env` (never in code). All API mutations validate `Origin`/`Referer` against `APP_ORIGIN`; login rate-limiting keys on `(client_ip, normalized_email)` for campus NAT safety; avatar uploads are Pillow-verified and re-encoded to `256×256` WebP (SVG rejected); backups run under `umask 077`.
