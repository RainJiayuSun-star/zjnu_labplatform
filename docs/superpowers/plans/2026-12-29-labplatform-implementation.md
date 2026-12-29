# ZJNU Lab Platform (`labplatform`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the v1 ZJNU Neuroscience Laboratory for Teacher Education weekly progress, project tracking, and oversight web platform—complete with FastAPI + PostgreSQL backend, React 19 (JavaScript) Student & Admin Views, fixed-format deterministic summaries, audit logs, automated tests, and Docker/Caddy deployment scripts.

**Architecture:** Single monorepo (`frontend/`, `backend/`, `scripts/`, Docker Compose) where React 19 + Vite + Tailwind CSS v4 talks to a Python 3.12 FastAPI REST API (`/api/v1/*`) backed by PostgreSQL 16 via async SQLAlchemy 2 + Alembic. In local development, Vite (`:5173`) proxies `/api/*` to host Uvicorn (`:8000`) connected to Docker Postgres (`127.0.0.1:5432`); in Stage 1 staging (`docker-compose.yml`) FastAPI serves both API and compiled SPA on `:8000`; in Stage 2 VPS production (`docker-compose.prod.yml`) a bundled Caddy container terminates auto-HTTPS (`80`/`443`) and proxies to `app:8000` over an internal Docker subnet (`172.28.0.0/24`) with zero host `:8000` exposure.

**Tech Stack:** React 19 (JavaScript `.jsx`/`.js`, NOT TypeScript), Vite 6, Tailwind CSS v4, React Router v7, `@fontsource/inter`, `@fontsource-variable/source-serif-4`, Vitest + React Testing Library; Python 3.12 (`uv`), FastAPI, Uvicorn, SQLAlchemy 2 (async + `asyncpg`), Alembic, Pydantic v2, `argon2-cffi`, Pillow, `pytest` + `pytest-asyncio` + `httpx`; PostgreSQL 16 (`postgres:16-alpine`), Caddy 2 (`caddy:2-alpine`), Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-29-labplatform-design.md` (Visual references: `prototype/student-view.html`, `prototype/admin-view.html`)

## Global Constraints

- **Frontend language:** Plain JavaScript (`.jsx`/`.js`) only — no TypeScript files or `tsconfig.json`.
- **Zero runtime CDN dependencies:** Bundle `Inter` and `Source Serif 4` locally via `@fontsource/inter` and `@fontsource-variable/source-serif-4` with Chinese system fallbacks (`PingFang SC`, `Microsoft YaHei`, `Songti SC`); zero `fonts.googleapis.com` or external script URLs in `frontend/dist/`.
- **Visual tokens (aligned with `labwebsite-revision/design.md`):** `Source Serif 4` exclusively for the top-left header `ZJNU Neuroscience Laboratory for Teacher Education`; `Inter` sans-serif for all inner page titles (`text-2xl font-semibold tracking-tight text-[#194d79]`) and card headings (`text-[15px] font-semibold text-[#1c2430] tracking-tight`); `#194d79` Academic Blue, `#376593` Slate Blue, `#f9f9fd` canvas, `#ffffff` cards with `#e2e6ee` borders; thin-stroke SVG chevrons (`stroke-width="1.75"`).
- **Anti-slop UI:** Never render `%` numbers on project cards, purple AI gradients, sparkle icons, `border-l-4` accent stripes, vanity bar charts, or hardcoded PI names (`"Dr. Sun"`) in UI prompts.
- **No v1 LLM calls:** All summaries use the deterministic fixed-format engine in `backend/app/services/summary.py` (Phase 2 LLM plug-in seam only).
- **Institutional memory (never delete):** No `DELETE` endpoint for `users`; projects with ≥1 `project_updates` cannot be hard-deleted (`409`); `demote` and `promote` use lifecycle `status` enums (`ACTIVE|COMPLETED|DEMOTED|ARCHIVED`, `OPEN|PROMOTED|ARCHIVED`); `project_updates.stage_id` uses `ON DELETE SET NULL`.
- **Canonical time (`Asia/Shanghai`, `UTC+8`):** All week keys (`YYYY-Www`), ISO Thursday month buckets (`YYYY-MM`), and Friday 18:00 soft due transitions are computed strictly in `Asia/Shanghai` via `backend/app/services/calendar.py`.
- **Auditability:** Every domain mutation writes an append-only row to `audit_logs` (`actor_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`) inside the same DB transaction.
- **Security:** `lab_session` cookie (`HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`; `Secure` controlled by `COOKIE_SECURE`), `Origin` CSRF validation on all non-`GET/HEAD/OPTIONS` API requests against `APP_ORIGIN`, lowercase/trimmed email normalization, `(client_ip, normalized_email)` login rate limiting.

## Review Focus

1. **Cross-year 53-week ISO boundary (`2026-12-28` → `2026-W53`, `Dec 28, 2026 – Jan 3, 2027`):** Computing `week_key` and `bucket_year_month` for `2026-12-28` through `2027-01-03` must assign the entire week to `2026-W53` and `2026-12` (ISO Thursday `2026-12-31`) without duplicating or dropping it across years. *(Pinned in Task 1)*
2. **Campus NAT shared IPv4 login rate limiting:** Ten failed login attempts for `studentA@zjnu.edu.cn` behind a shared university NAT IP (`X-Forwarded-For`) must rate-limit (`429`) `studentA@zjnu.edu.cn` without blocking `pi@zjnu.edu.cn` from the exact same IP. *(Pinned in Task 2)*
3. **Mid-semester `participates_in_reports` toggles and Alumni transitions:** Turning tracking `Off → On → Inactive` via `reporting_periods` must neither erase already-submitted reports from earlier weeks nor retroactively count the member as `Missing` in weeks before they started reporting. *(Pinned in Task 3)*
4. **Teammate vs. non-member privacy boundary on `GET /api/v1/projects/{id}`:** When Student A saves W51 with `share_with_teammates=true`, `status=NEED_PI`, `blocker_text`, and Admin `PI Feedback`—and saves W50 with `share_with_teammates=false`—teammate Student B sees A's W51 `Overall Progress` only (never `blocker_text`, never `PI Feedback`, never W50 `Overall Progress`), while non-member Student C browsing `scope=all` sees neither W50 nor W51 `Overall Progress`. *(Pinned in Task 4)*
5. **Smart reset on post-review edits vs. `Seen`/`Resolve` independence:** Fixing a typo on a `Seen` `ON_TRACK` report preserves `seen_by_admin=true` (setting `updated_at > seen_at`), whereas editing `blocker_text` on a previously `Resolved` `NEED_PI` report (or switching `ON_TRACK` → `NEED_PI`) reopens `request_resolved=false` and resets `seen_by_admin=false`. *(Pinned in Task 5)*

---

## File Map

- **Repo & Containers:** `.gitignore`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`, `docker-compose.prod.yml`, `Caddyfile`
- **Scripts:** `scripts/deploy.sh`, `scripts/rollback.sh`, `scripts/backup-db.sh`, `scripts/pull-backup.sh`
- **Backend (`backend/`):** `pyproject.toml`, `entrypoint.sh`, `alembic.ini`, `alembic/env.py`, `alembic/versions/0001_initial.py`, `app/main.py`, `app/config.py`, `app/database.py`, `app/models/{base,users,projects,reports,directions,audit}.py`, `app/schemas/{auth,users,projects,directions,reports,admin}.py`, `app/services/{calendar,auth,audit,avatars,users,projects,directions,reports,summary}.py`, `app/routers/{health,auth,admin_users,projects,directions,me,admin_reports}.py`, `app/cli.py`, `tests/{conftest,test_calendar_and_health,test_auth_and_account,test_admin_users,test_projects_and_directions,test_reports_summary_analytics}.py`
- **Frontend (`frontend/`):** `package.json`, `vite.config.js`, `index.html`, `src/main.jsx`, `src/App.jsx`, `src/styles/index.css`, `src/api/{client,auth,me,projects,directions,admin}.js`, `src/context/AuthContext.jsx`, `src/components/{Header,AccountMenu,Timeline,StatusPill,ForcePasswordChangeModal,ProjectCard}.jsx`, `src/pages/shared/{SignInPage,AccountSettingsPage}.jsx`, `src/pages/student/{StudentLayout,WeekWorkspace,StudentMonthlySummary,ProjectBlueprint,NewProjectForm,OpenDirectionDetail,StudentRightRail}.jsx`, `src/pages/admin/{AdminLayout,ReportsOverview,ProjectsManager,AnalyticsPage,LabSettingsPage}.jsx`, `src/__tests__/{auth_and_account,student_view,admin_view}.test.jsx`

---

### Task 1: Repo Init, PostgreSQL Schema, Alembic Migrations & Calendar Engine

**Files:**
- Create: `.gitignore`, `.env.example`, `docker-compose.yml`, `docker-compose.dev.yml`
- Create: `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_initial.py`
- Create: `backend/app/__init__.py`, `backend/app/config.py`, `backend/app/database.py`, `backend/app/main.py`
- Create: `backend/app/models/__init__.py`, `backend/app/models/base.py`, `backend/app/models/users.py`, `backend/app/models/projects.py`, `backend/app/models/reports.py`, `backend/app/models/directions.py`, `backend/app/models/audit.py`
- Create: `backend/app/services/__init__.py`, `backend/app/services/calendar.py`, `backend/app/routers/__init__.py`, `backend/app/routers/health.py`
- Test: `backend/tests/conftest.py`, `backend/tests/test_calendar_and_health.py`

**Interfaces:**
- Consumes: none (foundation task)
- Produces:
  - `Settings` (`app.config.get_settings()`) with `database_url`, `test_database_url`, `app_origin`, `cookie_secure`, `forwarded_allow_ips`, `avatar_dir`
  - `get_db() -> AsyncGenerator[AsyncSession, None]` (`app.database`)
  - SQLAlchemy models (`app.models`): `User`, `ReportingPeriod`, `Session`, `Project`, `ProjectMember`, `ProjectStage`, `ProjectReference`, `ResearchDirection`, `DirectionInterest`, `WeeklyReport`, `ProjectUpdate`, `ReportFeedback`, `ReportReminder`, `AuditLog` plus enums `UserRole`, `ProjectStatus`, `MemberRole`, `StageStatus`, `DirectionVisibility`, `DirectionStatus`, `ReportStatus`
  - Calendar utilities (`app.services.calendar`): `TZ_SHANGHAI`, `now_shanghai() -> datetime`, `week_info_for_date(d: date) -> WeekInfo`, `week_info_from_key(week_key: str) -> WeekInfo`, `weeks_for_year(year: int) -> list[WeekInfo]`, `due_tag_for_week(week_key: str, now: datetime | None = None) -> str`, `is_within_student_window(week_key: str, now: datetime | None = None) -> bool`
  - `app` (`app.main:app`) exposing `GET /api/v1/health`
  - Pytest fixtures (`backend/tests/conftest.py`): `db_session`, `client` (`httpx.AsyncClient` against isolated test PostgreSQL schema truncated per test)

- [ ] **Step 1: Initialize git repo, `.gitignore`, `.env.example`, and local Postgres Compose files**

Initialize `git init` in `/Users/rains/rainworkspace/1-ZJNU/labplatform`. Create `.gitignore` ignoring `.env`, `.env.deploy`, `data/`, `backups/`, `backend/.venv/`, `frontend/node_modules/`, `frontend/dist/`, `__pycache__/`, `.pytest_cache/`. Create `.env.example` with `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `TEST_DATABASE_URL`, `APP_ORIGIN=http://localhost:5173`, `COOKIE_SECURE=false`, `FORWARDED_ALLOW_IPS=172.28.0.0/24`, `AVATAR_DIR=./data/avatars`, `DOMAIN=localhost`. Create `docker-compose.yml` (`postgres:16-alpine` on internal network `labplatform_internal` subnet `172.28.0.0/24` with `pg_isready` healthcheck, plus `app` service bound `${APP_BIND_ADDR:-0.0.0.0}:8000:8000` depending on `postgres: service_healthy`) and `docker-compose.dev.yml` (publishing `127.0.0.1:5432:5432` and creating both `labplatform` and `labplatform_test` databases).

- [ ] **Step 2: Create `backend/pyproject.toml` and install Python 3.12 virtualenv via `uv`**

Pin `requires-python = ">=3.12,<3.13"` and dependencies: `fastapi`, `uvicorn[standard]`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `pydantic-settings`, `argon2-cffi`, `pillow`, `python-multipart`; dev dependencies: `pytest`, `pytest-asyncio`, `httpx`.
Run: `cd backend && uv sync --python 3.12`
Expected: `.venv` created cleanly with Python 3.12.

- [ ] **Step 3: Write the failing calendar & health tests (`backend/tests/conftest.py`, `backend/tests/test_calendar_and_health.py`)**

```python
from datetime import date, datetime
from zoneinfo import ZoneInfo
import pytest
from app.services.calendar import (
    week_info_for_date,
    week_info_from_key,
    due_tag_for_week,
    is_within_student_window,
)

CST = ZoneInfo("Asia/Shanghai")

def test_53_week_cross_year_boundary_2026_w53():
    # Review Focus #1: Dec 28, 2026 – Jan 3, 2027 belongs to 2026-W53 and 2026-12 (ISO Thursday Dec 31)
    for d in [date(2026, 12, 28), date(2026, 12, 31), date(2027, 1, 1), date(2027, 1, 3)]:
        info = week_info_for_date(d)
        assert info.week_key == "2026-W53"
        assert info.week_start == date(2026, 12, 28)
        assert info.week_end == date(2027, 1, 3)
        assert info.bucket_year_month == "2026-12"
        assert info.bucket_year == 2026

def test_due_tag_transitions_in_shanghai_tz():
    # 2026-W52 is Dec 21–27; Friday is Dec 25
    assert due_tag_for_week("2026-W52", datetime(2026, 12, 25, 17, 59, tzinfo=CST)) == "Due Fri"
    assert due_tag_for_week("2026-W52", datetime(2026, 12, 25, 18, 0, tzinfo=CST)) == "Overdue"
    assert due_tag_for_week("2026-W51", datetime(2026, 12, 25, 12, 0, tzinfo=CST)) == "Missing"
    assert due_tag_for_week("2026-W53", datetime(2026, 12, 25, 12, 0, tzinfo=CST)) == "Draft"

def test_student_window_allows_past_and_one_week_ahead_only():
    now = datetime(2026, 12, 25, 12, 0, tzinfo=CST)  # 2026-W52
    assert is_within_student_window("2025-W40", now) is True
    assert is_within_student_window("2026-W52", now) is True
    assert is_within_student_window("2026-W53", now) is True
    assert is_within_student_window("2027-W01", now) is False

@pytest.mark.asyncio
async def test_health_endpoint_pings_postgres(client):
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.json()["db"] == "ok"
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_calendar_and_health.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app'`

- [ ] **Step 5: Implement config, database, all SQLAlchemy models, Alembic `0001_initial`, `calendar.py`, and `health.py`**

Implement every table and constraint from Spec §6:
- `users` (unique normalized email, `must_change_password`, `password_updated_at`, `role`, `is_active`, `participates_in_reports`, nullable academic fields, `joined_at`, `deactivated_at`)
- `reporting_periods` (`user_id`, `started_week_key`, `ended_week_key`)
- `sessions` (`user_id`, `token_hash` unique, `expires_at`)
- `projects` (`status` enum `ACTIVE|COMPLETED|DEMOTED|ARCHIVED`, `progress_value` 0–100 default 15, `origin_direction_id`, `created_by`), `project_members` composite PK, `project_stages`, `project_references`
- `research_directions` (`visibility` `PRIVATE|ADMINS|LAB`, `status` `OPEN|PROMOTED|ARCHIVED`, `source_project_id`, `promoted_project_id`), `direction_interests` composite PK
- `weekly_reports` (unique `(user_id, week_key)`, `bucket_year_month`, `share_with_teammates`, `seen_by_id`, `resolved_by_id`), `project_updates` (unique `(report_id, project_id)`, `stage_id` `ON DELETE SET NULL`, `stage_label`), `report_feedback`, `report_reminders` (unique `(user_id, week_key)`)
- `audit_logs` (`actor_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `created_at`)
- Implement `calendar.py` using `date.fromisocalendar(year, week, 1)` and Thursday `week_start + timedelta(days=3)` for `bucket_year_month`.
- Implement `GET /api/v1/health` running `SELECT 1` and SPA/API JSON `404` handler for `/api/*` in `app/main.py`.
- Start local Postgres (`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres`), create `labplatform_test`, and run `alembic upgrade head` against both DBs.

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd backend && uv run pytest tests/test_calendar_and_health.py -v`
Expected: PASS (all 4 tests green).

- [ ] **Step 7: Commit**

```bash
git add .gitignore .env.example docker-compose.yml docker-compose.dev.yml backend/ docs/ prototype/ README.md
git commit -m "feat: initialize repo, postgres schema, alembic migration, and ISO calendar engine"
```

---

### Task 2: Auth, Sessions, CSRF, Rate Limiting, Account Settings & Avatars

**Files:**
- Create: `backend/app/services/auth.py`, `backend/app/services/audit.py`, `backend/app/services/avatars.py`
- Create: `backend/app/schemas/__init__.py`, `backend/app/schemas/auth.py`
- Create: `backend/app/routers/auth.py`
- Modify: `backend/app/main.py` (register CSRF middleware + auth router)
- Test: `backend/tests/test_auth_and_account.py`

**Interfaces:**
- Consumes: `get_db`, `get_settings`, `User`, `Session`, `AuditLog` (Task 1)
- Produces:
  - `hash_password(raw: str) -> str`, `verify_password(raw: str, hashed: str) -> bool`, `normalize_email(email: str) -> str` (`app.services.auth`)
  - `create_session(db: AsyncSession, user: User) -> str` (returns raw 256-bit token; stores SHA-256 hash + 30-day expiry)
  - `revoke_user_sessions(db: AsyncSession, user_id: UUID, except_token_hash: str | None = None) -> None`
  - FastAPI dependencies (`app.services.auth`): `get_current_user` (any authenticated user incl. Alumni), `require_active_user` (rejects Alumni with `403`), `require_active_admin` (rejects Students & Alumni with `403`), `allow_password_change_only_if_forced` (rejects normal API calls with `403 {"detail": "must_change_password"}` when `user.must_change_password == True`, except `/auth/me`, `/auth/logout`, `/account/password`)
  - `record_audit(db: AsyncSession, *, actor_id: UUID | None, action: str, entity_type: str, entity_id: UUID, before: dict | None, after: dict | None) -> AuditLog` (`app.services.audit`)
  - Endpoints: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `PATCH /api/v1/account/profile`, `POST /api/v1/account/avatar`, `POST /api/v1/account/password`, `GET /api/v1/avatars/{filename}`, `GET /api/v1/users`

- [ ] **Step 1: Write failing tests for auth, CSRF, NAT-safe rate limiting, password rotation, and avatar hardening (`backend/tests/test_auth_and_account.py`)**

Include tests for:
1. `test_login_email_normalization_and_session_cookie_flags` (`  Lin.Wei@ZJNU.EDU.CN ` logs in; sets `lab_session` with `HttpOnly`, `SameSite=lax`, `Path=/`, `Max-Age=2592000`; `GET /api/v1/auth/me` returns profile).
2. `test_csrf_rejects_mismatched_origin_on_mutations` (`POST /api/v1/account/password` with `Origin: https://evil.example` returns `403`; matching `APP_ORIGIN` succeeds).
3. `test_rate_limit_isolates_by_ip_and_email_for_campus_nat` (**Review Focus #2**: 10 failed logins for `studentA@zjnu.edu.cn` from `X-Forwarded-For: 202.120.1.1` → 11th returns `429`, while `pi@zjnu.edu.cn` from the exact same `X-Forwarded-For` IP succeeds with `200`).
4. `test_must_change_password_blocks_api_until_rotated_and_revokes_other_sessions` (user with `must_change_password=True` gets `403` on `GET /api/v1/users`, succeeds on `POST /api/v1/account/password`, clears flag, updates `password_updated_at`, revokes a second session cookie, writes `audit_logs`).
5. `test_avatar_upload_reencodes_webp_rejects_svg_and_serves_with_csp` (valid PNG uploads → stored as `<uuid>.webp` `256×256` with EXIF stripped, served at `/api/v1/avatars/<uuid>.webp` with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`; `.svg` payload returns `400`; >2 MB returns `413`; unauthenticated fetch returns `401`).
6. `test_alumni_can_login_and_read_me_but_blocked_from_profile_writes_and_directory` (`is_active=False` logs in, `GET /api/v1/auth/me` returns `is_active: false`, `PATCH /api/v1/account/profile` and `GET /api/v1/users` return `403`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_auth_and_account.py -v`
Expected: FAIL with 404 / import errors.

- [ ] **Step 3: Implement `audit.py`, `auth.py`, `avatars.py`, `schemas/auth.py`, `routers/auth.py`, and wire CSRF middleware in `main.py`**

Key spec values: `argon2.PasswordHasher()`, 256-bit `secrets.token_urlsafe(32)` stored as `hashlib.sha256`, 30-day session TTL (`2592000s`), in-memory sliding-window rate limiter keyed by `(client_ip, normalized_email)` (10 attempts / 15 min, resettable in tests), Pillow `Image.open` + `ImageOps.fit(..., (256, 256))` saved as `WEBP` (never trusting extensions/SVG), deleting prior avatar on replace. On `PATCH /api/v1/account/profile`, allow updating academic fields (`enrolled_year`, `cohort_year`, `degree_track`) whenever `role == STUDENT or participates_in_reports`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest tests/test_auth_and_account.py -v`
Expected: PASS (all 6 tests green).

- [ ] **Step 5: Commit**

```bash
git add backend/app/ backend/tests/test_auth_and_account.py
git commit -m "feat: add session auth, CSRF protection, NAT-safe rate limiting, audit logs, and WebP avatars"
```

---

### Task 3: Admin Lab Settings & `reporting_periods` Denominator Engine

**Files:**
- Create: `backend/app/schemas/users.py`, `backend/app/services/users.py`, `backend/app/routers/admin_users.py`
- Modify: `backend/app/main.py` (register `admin_users` router)
- Test: `backend/tests/test_admin_users.py`

**Interfaces:**
- Consumes: `require_active_admin`, `hash_password`, `normalize_email`, `revoke_user_sessions` (Task 2), `record_audit` (Task 2), `week_info_for_date`, `now_shanghai` (Task 1)
- Produces:
  - `expected_reporter_ids_for_week(db: AsyncSession, week_key: str) -> set[UUID]` (`app.services.users` — queries `reporting_periods` where `started_week_key <= week_key` and `(ended_week_key is None or ended_week_key >= week_key)`)
  - Endpoints: `GET /api/v1/admin/users?year=&degree=`, `POST /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}`, `POST /api/v1/admin/users/{id}/reset-password`

- [ ] **Step 1: Write failing tests for Lab Settings, last-admin guard, password reset, and `reporting_periods` (`backend/tests/test_admin_users.py`)**

Include tests for:
1. `test_admin_creates_member_with_temp_password_and_reporting_period` (creates `STUDENT` with `enrolled_year`, `cohort_year`, `degree_track` → returns `temp_password` once, sets `must_change_password=True`, opens `reporting_periods` row starting current week, records `audit_logs`; creating `ADMIN` defaults `participates_in_reports=False` with no open period).
2. `test_filter_users_by_year_and_degree` (`GET /api/v1/admin/users?year=2025&degree=PhD` filters accurately).
3. `test_last_admin_and_self_lockout_blocked` (sole active `ADMIN` trying `PATCH` self to `is_active=False` or `role=STUDENT` returns `400`; with 2 admins, self-deactivation still rejected `400`, while deactivating the other admin succeeds and revokes their sessions).
4. `test_reset_password_issues_temp_password_and_revokes_sessions` (`POST /api/v1/admin/users/{id}/reset-password` returns fresh `temp_password`, sets `must_change_password=True`, invalidates old cookie immediately, writes `audit_logs`).
5. `test_reporting_periods_preserve_history_across_toggles_and_alumni` (**Review Focus #3**: member starts in `2026-W48`, toggles `participates_in_reports=False` in `2026-W50`, toggles `True` in `2026-W52`, becomes Alumni `is_active=False` in `2026-W53` → `expected_reporter_ids_for_week` includes them in `W48`, `W49`, `W52` and excludes them in `W47`, `W50`, `W51`, `W53`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_admin_users.py -v`
Expected: FAIL with 404 / import errors.

- [ ] **Step 3: Implement `schemas/users.py`, `services/users.py`, `routers/admin_users.py` and mount in `main.py`**

Key spec values: `sync_reporting_period(db, user, current_week_key)` opens a period when effective `(user.is_active and user.participates_in_reports)` transitions `False -> True` and closes any open period at `previous_week_key` when `True -> False`. Deactivation sets `deactivated_at = now_shanghai()` and calls `revoke_user_sessions`. No `DELETE` route exists.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest tests/test_admin_users.py -v`
Expected: PASS (all 5 tests green).

- [ ] **Step 5: Commit**

```bash
git add backend/app/ backend/tests/test_admin_users.py
git commit -m "feat: add admin lab settings, password reset, and reporting_periods denominator engine"
```

---

### Task 4: Projects, Blueprints, Stages, Literature, Members & Open Directions API

**Files:**
- Create: `backend/app/schemas/projects.py`, `backend/app/schemas/directions.py`
- Create: `backend/app/services/projects.py`, `backend/app/services/directions.py`
- Create: `backend/app/routers/projects.py`, `backend/app/routers/directions.py`
- Modify: `backend/app/main.py` (register `projects` and `directions` routers)
- Test: `backend/tests/test_projects_and_directions.py`

**Interfaces:**
- Consumes: `get_current_user`, `require_active_user`, `require_active_admin`, `record_audit` (Task 2), `Project`, `ProjectMember`, `ProjectStage`, `ProjectReference`, `ResearchDirection`, `DirectionInterest`, `WeeklyReport`, `ProjectUpdate` (Task 1)
- Produces:
  - `build_project_recent_summary(db: AsyncSession, project_id: UUID) -> dict` (`app.services.projects` — fixed factual rollup: direct update count in last 4 weeks, active stage label, latest contributor & week)
  - Project endpoints: `GET /api/v1/projects?scope=mine|all&status=active|completed`, `POST /api/v1/projects`, `GET /api/v1/projects/{id}`, `PATCH /api/v1/projects/{id}`, `DELETE /api/v1/admin/projects/{id}`, `PUT /api/v1/projects/{id}/stages`, `POST /api/v1/projects/{id}/references`, `DELETE /api/v1/projects/{id}/references/{ref_id}`, `POST /api/v1/projects/{id}/members`, `DELETE /api/v1/projects/{id}/members/{user_id}`, `POST /api/v1/admin/projects/{id}/demote`
  - Direction endpoints: `GET /api/v1/directions`, `POST /api/v1/admin/directions`, `PATCH /api/v1/admin/directions/{id}`, `POST /api/v1/directions/{id}/interest`, `DELETE /api/v1/directions/{id}/interest`, `POST /api/v1/admin/directions/{id}/promote`

- [ ] **Step 1: Write failing tests covering project privacy boundaries, Admin-only lifecycle, non-destructive demote/promote, and direction visibility (`backend/tests/test_projects_and_directions.py`)**

Include tests for:
1. `test_project_detail_privacy_matrix_admin_vs_teammate_vs_browser_vs_alumni` (**Review Focus #4**: Student A logs W51 `share_with_teammates=True` + `NEED_PI` `blocker_text` + PI Feedback + explicit `project_update`, and W50 `share_with_teammates=False` → Admin sees both W50 & W51 `Overall Progress` + `project_updates` + `recent_summary`; teammate Student B sees explicit `project_updates` + W51 `Overall Progress` ONLY, zero `blocker_text`/`PI Feedback`/W50 `Overall Progress`; non-member active Student C browsing `scope=all` sees metadata/stages/refs/roster ONLY with `can_edit=False` and empty team notes; Alumni sees `scope=mine` read-only and gets `403` on `scope=all`).
2. `test_student_can_edit_blueprint_and_invite_but_only_admin_completes_removes_or_deletes` (member updates thesis, manual `progress_value`, stages, `https://` reference, and invites teammate → `200`; `javascript:alert(1)` reference URL → `422`; member trying `status=COMPLETED` or `DELETE /members/{id}` → `403`; Admin marking `COMPLETED` snaps `progress_value=100`; Admin deleting project with 0 updates → `204`, with ≥1 `project_update` → `409`; Admin cannot remove last member → `400`).
3. `test_stage_removal_preserves_historical_project_update_snapshot` (`PUT /stages` removes a stage referenced by `project_updates.stage_id` → `stage_id` becomes `NULL` while `stage_label` stays intact).
4. `test_non_destructive_demote_and_promote_roundtrip` (`POST /admin/projects/{id}/demote` sets project `status=DEMOTED` keeping `project_updates` queryable, creates linked `ADMINS` direction; `POST /admin/directions/{id}/promote` creates `ACTIVE` project seeding interested students as `project_members` and sets direction `status=PROMOTED` with `promoted_project_id`).
5. `test_direction_visibility_and_private_isolation` (Admin A creates `PRIVATE`, `ADMINS`, `LAB` directions → Admin B cannot read/patch/promote Admin A's `PRIVATE` direction (`403`/`404`); active Student sees only `LAB` & `OPEN`, can express/update/withdraw interest, gets `403`/`404` targeting `ADMINS`/`PRIVATE`/`ARCHIVED` UUIDs; Alumni gets `403` on `/api/v1/directions`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_projects_and_directions.py -v`
Expected: FAIL with 404 / import errors.

- [ ] **Step 3: Implement `schemas/{projects,directions}.py`, `services/{projects,directions}.py`, `routers/{projects,directions}.py` and mount in `main.py`**

Key spec values: `PUT /stages` accepts optional `id` per stage to update existing rows in place, inserts new rows, and deletes omitted rows cleanly (`ON DELETE SET NULL`). Reference URLs validate `parsed.scheme in ("http", "https")`. Multiple `LEAD` members render comma-separated in summary fields (fallback to first Admin/creator if 0 leads). Every mutation calls `record_audit`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest tests/test_projects_and_directions.py -v`
Expected: PASS (all 5 tests green).

- [ ] **Step 5: Commit**

```bash
git add backend/app/ backend/tests/test_projects_and_directions.py
git commit -m "feat: add projects, blueprints, stages, literature, and open directions API"
```

---

### Task 5: Weekly Reports, Fixed Summary Engine, Admin Review, Analytics, Export & CLI

**Files:**
- Create: `backend/app/schemas/reports.py`, `backend/app/schemas/admin.py`
- Create: `backend/app/services/reports.py`, `backend/app/services/summary.py`
- Create: `backend/app/routers/me.py`, `backend/app/routers/admin_reports.py`
- Create: `backend/app/cli.py`
- Modify: `backend/app/main.py` (register `me` and `admin_reports` routers)
- Test: `backend/tests/test_reports_summary_analytics.py`

**Interfaces:**
- Consumes: `calendar` (Task 1), `auth`/`audit` (Task 2), `expected_reporter_ids_for_week` (Task 3), `projects` models (Task 4)
- Produces:
  - Fixed summary functions (`app.services.summary`): `build_lab_week_summary(...) -> dict`, `build_student_4w_strip(...) -> dict`, `build_lab_month_summary(...) -> dict`, `build_student_month_summary(...) -> dict`
  - Student endpoints (`app.routers.me`): `GET /api/v1/me/timeline?year=`, `GET /api/v1/me/reports/{week_key}`, `PUT /api/v1/me/reports/{week_key}`, `GET /api/v1/me/months/{year_month}`, `GET /api/v1/me/export?format=md|json`
  - Admin endpoints (`app.routers.admin_reports`): `GET /api/v1/admin/timeline?year=`, `GET /api/v1/admin/weeks/{week_key}`, `GET /api/v1/admin/months/{year_month}`, `PATCH /api/v1/admin/reports/{report_id}/seen`, `PATCH /api/v1/admin/reports/{report_id}/resolve`, `POST /api/v1/admin/reports/{report_id}/feedback`, `POST /api/v1/admin/weeks/{week_key}/remind`, `GET /api/v1/admin/analytics?weeks=8`
  - CLI (`python -m app.cli`): `create-admin`, `seed-demo`, `audit`

- [ ] **Step 1: Write failing tests for reports, smart reset, `Seen`≠`Resolve`, fixed summaries, reminders, analytics, export, and CLI (`backend/tests/test_reports_summary_analytics.py`)**

Include tests for:
1. `test_report_validation_membership_and_blocker_clearing` (blank `overall_text` → `422`; `NEED_PI` with empty `blocker_text` → `422`; `project_updates` targeting non-member project → `403`; switching `NEED_PI` → `ON_TRACK` clears `blocker_text=None` and `request_resolved=False`; future week > `current+1` → `400`).
2. `test_seen_resolve_independence_and_smart_reset_on_edit` (**Review Focus #5**: Admin marks `NEED_PI` report `Seen` → stays in `needs_your_input` with `seen_by_id` set; Admin clicks `Resolve` → records `resolved_by_id` without altering `seen_by_admin`; Student fixes typo on `Seen` `ON_TRACK` report → `seen_by_admin` stays `True` and `edited_after_seen=True`; Student edits `blocker_text` on `Resolved` `NEED_PI` report → reopens `request_resolved=False` and sets `seen_by_admin=False`; `audit_logs` stores `before_json` and `after_json`).
3. `test_feedback_thread_and_reply_and_resolve` (two replies append chronologically instead of overwriting; `also_resolve=True` marks both `seen_by_admin=True` and `request_resolved=True`).
4. `test_reminder_flow_and_fixed_lab_summary_and_4w_dots` (`POST /admin/weeks/{w}/remind` appears on student timeline and clears automatically when student saves; `GET /admin/weeks/{w}` returns fixed `lab_summary` with `counts`, `attention_items` linked by `user_id`, `project_activity`, plus each submitted member's 4-week status dots + factual count, and `UNION`s past submitters who later became Alumni).
5. `test_monthly_summaries_analytics_and_alumni_export` (`GET /me/months/{ym}` & `/admin/months/{ym}` return deterministic rollups; `GET /admin/analytics?weeks=4` and `weeks=8` return matrix scoped to `reporting_periods`; Alumni calls `GET /me/export?format=md` and `format=json` successfully while `PUT /me/reports/{w}` returns `403`).
6. `test_cli_seed_demo_and_audit_inspection` (calling `seed_demo` populates prototype-like lab members, projects, directions, and reports idempotently without duplicate errors).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_reports_summary_analytics.py -v`
Expected: FAIL with 404 / import errors.

- [ ] **Step 3: Implement `schemas/{reports,admin}.py`, `services/{reports,summary}.py`, `routers/{me,admin_reports}.py`, `cli.py`, and mount in `main.py`**

Key spec values: `Member Updates` urgency sort order is `(open NEED_PI → SLOW → resolved NEED_PI → ON_TRACK)` followed by missing tracked members at bottom. `GET /me/timeline` derives Year dropdown range from `[min(user.joined_at.year, earliest_report_year) .. current_year]`. `python -m app.cli` exposes `create-admin --email --name --password`, `seed-demo`, and `audit --limit 20`.

- [ ] **Step 4: Run full backend test suite**

Run: `cd backend && uv run pytest -v`
Expected: PASS (all backend test files green).

- [ ] **Step 5: Commit**

```bash
git add backend/app/ backend/tests/test_reports_summary_analytics.py
git commit -m "feat: add weekly reports, fixed summary engine, admin review, analytics, export, and CLI"
```

---

### Task 6: Frontend Foundation — Vite + React 19 (JS) + Tailwind v4 + Self-Hosted Fonts + Auth & Account UI

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.js`, `frontend/index.html`, `frontend/src/main.jsx`, `frontend/src/styles/index.css`
- Create: `frontend/src/api/client.js`, `frontend/src/api/auth.js`, `frontend/src/api/me.js`, `frontend/src/api/projects.js`, `frontend/src/api/directions.js`, `frontend/src/api/admin.js`
- Create: `frontend/src/context/AuthContext.jsx`, `frontend/src/App.jsx`
- Create: `frontend/src/components/Header.jsx`, `frontend/src/components/AccountMenu.jsx`, `frontend/src/components/Timeline.jsx`, `frontend/src/components/StatusPill.jsx`, `frontend/src/components/ProjectCard.jsx`, `frontend/src/components/ForcePasswordChangeModal.jsx`
- Create: `frontend/src/pages/shared/SignInPage.jsx`, `frontend/src/pages/shared/AccountSettingsPage.jsx`
- Test: `frontend/src/__tests__/setup.js`, `frontend/src/__tests__/auth_and_account.test.jsx`

**Interfaces:**
- Consumes: Task 2–5 `/api/v1/*` endpoints
- Produces:
  - `apiRequest(path, options)` (`src/api/client.js` — `credentials: 'include'`, JSON error parsing) and typed domain API wrappers (`authApi`, `meApi`, `projectsApi`, `directionsApi`, `adminApi`)
  - `useAuth()` (`src/context/AuthContext.jsx` — `{ user, loading, isAdmin, isAlumni, login, logout, refreshMe }`)
  - Reusable layout/UI primitives matching `prototype/*.html`: `<Header />`, `<Timeline />`, `<StatusPill />`, `<ProjectCard />`, `<ForcePasswordChangeModal />`
  - Routes in `src/App.jsx`: `/login`, `/student/weeks/:weekKey?`, `/student/months/:yearMonth`, `/student/projects/:id`, `/student/projects/new`, `/student/directions/:id`, `/admin/reports/:weekKey?`, `/admin/months/:yearMonth`, `/admin/projects/:id?`, `/admin/analytics`, `/admin/settings`, `/account`

- [ ] **Step 1: Scaffold `frontend/package.json`, `vite.config.js`, `index.html`, and self-hosted `@fontsource` CSS**

Install React 19, `react-router-dom`, Vite 6, `@vitejs/plugin-react`, `tailwindcss` v4, `@tailwindcss/vite`, `@fontsource/inter`, `@fontsource-variable/source-serif-4`, plus Vitest + `@testing-library/react` + `@testing-library/jest-dom` + `@testing-library/user-event` + `jsdom`. Configure `vite.config.js` to proxy `/api` → `http://127.0.0.1:8000` and configure Vitest with `environment: 'jsdom'`. Import `@fontsource/inter/{400,500,600,700}.css` and `@fontsource-variable/source-serif-4` inside `src/main.jsx` (zero `fonts.googleapis.com` links).
Run: `cd frontend && npm install`
Expected: `node_modules` installed cleanly.

- [ ] **Step 2: Write failing frontend tests for Sign-in, Forced Password Rotation, Account Settings, and Alumni Read-Only Banner (`frontend/src/__tests__/auth_and_account.test.jsx`)**

Verify:
1. Unauthenticated visit renders `SignInPage` with School Email + Password + Phase 2 WeChat placeholder.
2. User with `must_change_password: true` sees `ForcePasswordChangeModal` blocking main routes until updated.
3. Dual-role `ADMIN` with `participates_in_reports: true` sees academic fields (`Enrollment Year`, `Class / Graduation Year`, `Program / Track`) and `Administrator View` / `Student View` switch in `AccountMenu`, while `STUDENT` sees only `Account Settings` + `Sign out`.
4. Alumni (`is_active: false`) sees the `Alumni · Read-Only` banner and `Download my history` export action, with Save/Edit controls disabled.

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd frontend && npm test -- --run src/__tests__/auth_and_account.test.jsx`
Expected: FAIL with missing module errors.

- [ ] **Step 4: Implement API wrappers, `AuthContext`, shared components, `SignInPage`, `AccountSettingsPage`, and `App.jsx` router**

Match typography, palette (`#194d79`, `#376593`, `#f9f9fd`, `#e2e6ee`), and clean header/dropdown geometry from `prototype/student-view.html` and `prototype/admin-view.html`.

- [ ] **Step 5: Run tests and production build check**

Run: `cd frontend && npm test -- --run src/__tests__/auth_and_account.test.jsx && npm run build`
Expected: Tests PASS, `dist/` builds cleanly, and `grep -r "fonts.googleapis.com" dist/` returns no matches.

- [ ] **Step 6: Commit**

```bash
git add frontend/
git commit -m "feat: scaffold React 19 JS frontend with self-hosted fonts, auth, and account UI"
```

---

### Task 7: Frontend Student View — Week Workspace, Monthly Summary, Project Blueprint & Open Directions

**Files:**
- Create: `frontend/src/pages/student/StudentLayout.jsx`, `frontend/src/pages/student/WeekWorkspace.jsx`, `frontend/src/pages/student/StudentMonthlySummary.jsx`, `frontend/src/pages/student/ProjectBlueprint.jsx`, `frontend/src/pages/student/NewProjectForm.jsx`, `frontend/src/pages/student/OpenDirectionDetail.jsx`, `frontend/src/pages/student/StudentRightRail.jsx`
- Modify: `frontend/src/App.jsx` (wire real Student pages into routes)
- Test: `frontend/src/__tests__/student_view.test.jsx`

**Interfaces:**
- Consumes: `meApi`, `projectsApi`, `directionsApi`, `useAuth`, `<Header />`, `<Timeline />`, `<StatusPill />`, `<ProjectCard />` (Task 6)
- Produces: Complete interactive Student View matching `prototype/student-view.html` plus all ratified spec rules (per-report `share_with_teammates` toggle, `Other Lab Projects` read-only browser, manual progress bar slider without `%`, reminder banner, Alumni read-only mode, Day-1 empty states)

- [ ] **Step 1: Write failing Student View UI tests (`frontend/src/__tests__/student_view.test.jsx`)**

Verify:
1. Selecting `Need PI` reveals the blocker input with role-generic copy (`"from the PI / lab admins"`, never hardcoded `"Dr. Sun"`), and toggling `Share with project teammates` sends `share_with_teammates: true` on `Save`.
2. Clicking `+ Log in W52` on a project card in `StudentRightRail` mounts an adaptive project update card with stage dropdown; saving submits `project_updates[]`.
3. Reminded unsubmitted week shows the quiet amber `Reminder` badge in `Timeline` and notice banner in `WeekWorkspace`.
4. Clicking an `Other Lab Projects` card renders `ProjectBlueprint` read-only (no edit controls, no progress slider, no invite button); clicking own project renders manual progress slider (with zero `%` text anywhere in the card/blueprint).
5. Alumni user (`is_active: false`) sees `WeekWorkspace` read-only (no `Save` button) and neither `Other Lab Projects` nor `Open Directions` in `StudentRightRail`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npm test -- --run src/__tests__/student_view.test.jsx`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement Student View pages and connect routes in `App.jsx`**

Match the calm 3-column layout (`Timeline` · `Clean Canvas` · `Right Rail`) and visual polish of `prototype/student-view.html`. Ensure `Overall Progress` + optional `Next Week's Goal` match visually, append-only `PI Feedback` renders below when present, `StudentMonthlySummary` renders fixed submission count + clickable week jumps + project milestones + PI feedback, and `OpenDirectionDetail` supports express/update/withdraw interest.

- [ ] **Step 4: Run tests and build**

Run: `cd frontend && npm test -- --run src/__tests__/student_view.test.jsx && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/
git commit -m "feat: implement Student View workspace, project blueprints, lab browsing, and open directions"
```

---

### Task 8: Frontend Admin View — Reports Overview, Projects & Open Directions, Analytics & Lab Settings

**Files:**
- Create: `frontend/src/pages/admin/AdminLayout.jsx`, `frontend/src/pages/admin/ReportsOverview.jsx`, `frontend/src/pages/admin/ProjectsManager.jsx`, `frontend/src/pages/admin/AnalyticsPage.jsx`, `frontend/src/pages/admin/LabSettingsPage.jsx`
- Modify: `frontend/src/App.jsx` (wire real Admin pages into routes)
- Test: `frontend/src/__tests__/admin_view.test.jsx`

**Interfaces:**
- Consumes: `adminApi`, `projectsApi`, `directionsApi`, `useAuth`, `<Header />`, `<Timeline />`, `<StatusPill />`, `<ProjectCard />` (Task 6)
- Produces: Complete interactive Administrator View matching `prototype/admin-view.html` plus all ratified spec rules (fixed-format `Lab Summary`, independent `Seen`/`Resolve` with attribution, `Edited` tag, clickable 4-week status dots, append-only reply thread + `Reply & Resolve`, `Literature Reviewed` parity, Admin-only Complete/Demote/Archive/Delete, `Lab Settings` Year/Degree filters & `Reset Password`)

- [ ] **Step 1: Write failing Admin View UI tests (`frontend/src/__tests__/admin_view.test.jsx`)**

Verify:
1. `ReportsOverview` renders fixed-format `Lab Summary` (status breakdown, attention items, project activity); clicking an attention item scrolls/expands that student's row.
2. Clicking `Seen` on a `Need PI` row updates `✓ Seen` **without** removing the item from `Needs Your Input`; clicking `Resolve` calls `/resolve` independently and shows `Resolved by ...` + `Undo`.
3. Expanded student row renders clickable 4-week status dots (`W49 ● ...`) + factual count, append-only `report_feedback` items, and both `Send Reply` (`also_resolve: false`) and `Reply & Resolve` (`also_resolve: true`) buttons when an open request exists.
4. `ProjectsManager` renders `Active`/`Open`/`Done` tabs, `Recent Summary`, `Literature Reviewed`, `Team & Recent Notes` with `+ Invite Collaborator`, Admin-only `Complete`/`Demote`/`Archive`, and Open Direction visibility pills (`Only me`/`Admins only`/`Everyone in lab`) + `Start Active Project`.
5. `LabSettingsPage` displays the one-time temporary password modal after `Add Lab Member` and `Reset Password`, and filters by Year & Degree.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npm test -- --run src/__tests__/admin_view.test.jsx`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement Admin View pages and connect routes in `App.jsx`**

Match the calm 2-column `Reports` layout, 3-way `Projects` manager, clickable `Weekly Status Matrix` (`Last 8 Weeks` / `Last 4 Weeks` jumping to `/admin/reports/:weekKey?expand=:userId`), and `Lab Settings` roster from `prototype/admin-view.html`.

- [ ] **Step 4: Run full frontend test suite and production build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: PASS (all frontend test files green; `dist/` builds cleanly).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/
git commit -m "feat: implement Admin View reports overview, projects manager, analytics, and lab settings"
```

---

### Task 9: Containerization, Self-Contained Caddy, Deploy/Rollback/Backup Scripts & E2E Smoke Check

**Files:**
- Create: `Dockerfile`, `backend/entrypoint.sh`, `docker-compose.prod.yml`, `Caddyfile`
- Create: `scripts/deploy.sh`, `scripts/rollback.sh`, `scripts/backup-db.sh`, `scripts/pull-backup.sh`
- Modify: `backend/app/main.py` (mount compiled `frontend/dist` static assets + SPA fallback cleanly when present)
- Modify: `docker-compose.yml` (configure json-file log rotation, `./data/avatars` volume, `APP_IMAGE_TAG:-latest`, `FORWARDED_ALLOW_IPS`)

**Interfaces:**
- Consumes: Task 1–8 `backend/` and `frontend/`
- Produces:
  - Production multi-stage `Dockerfile` (Node 20 builds `frontend/dist` → `python:3.12-slim` runs `entrypoint.sh`: `alembic upgrade head` then `exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-172.28.0.0/24}"`)
  - `docker-compose.prod.yml` (`caddy:2-alpine` + `app` + `postgres:16-alpine` on fixed `labplatform_internal` `172.28.0.0/24` subnet, zero host `:8000` bind, `pg_isready` healthcheck, log rotation)
  - Executable scripts (`chmod +x`): `./scripts/deploy.sh` (`--bootstrap-base` for `postgres:16-alpine` + `caddy:2-alpine`, timestamp tag `YYYYMMDD-HHMM`, keeps last 3 tags, pre-deploy `pg_dump`, post-deploy `GET /api/v1/health` verification), `./scripts/rollback.sh <tag> [--restore-db]`, `./scripts/backup-db.sh` (`pg_dump` + `./data/avatars` with 30 daily / 12 monthly retention), `./scripts/pull-backup.sh`

- [ ] **Step 1: Write `backend/entrypoint.sh`, multi-stage `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`, and update `app/main.py` static SPA mount**

Ensure `app/main.py` serves `frontend/dist` when present, returns JSON `404` for unknown `/api/*` paths, and serves `index.html` for client routes (`/student/...`, `/admin/...`, `/login`, `/account`).

- [ ] **Step 2: Write `scripts/deploy.sh`, `scripts/rollback.sh`, `scripts/backup-db.sh`, and `scripts/pull-backup.sh` (`set -euo pipefail`, `chmod +x`)**

Verify shell syntax on all 4 scripts.
Run: `bash -n scripts/deploy.sh scripts/rollback.sh scripts/backup-db.sh scripts/pull-backup.sh`
Expected: exit code `0` with zero syntax errors.

- [ ] **Step 3: Build the production Docker image locally and verify zero external CDN references**

Run: `docker build -t labplatform:smoke . && docker run --rm labplatform:smoke sh -c '! grep -rn "fonts.googleapis.com" /app/static'`
Expected: Image builds cleanly and grep finds zero Google Fonts references.

- [ ] **Step 4: Run full automated verification suite + live seeded container smoke check**

1. Run backend suite: `cd backend && uv run pytest -v` (Expected: all PASS)
2. Run frontend suite: `cd frontend && npm test -- --run` (Expected: all PASS)
3. Boot Stage 1 stack (`docker compose up -d`), run `docker compose exec -T app python -m app.cli seed-demo`, verify `curl -sf http://127.0.0.1:8000/api/v1/health` returns `{"status":"ok","db":"ok"}`, and run a live browser walkthrough (Student login → save W52 with `Need PI` → Admin login → verify fixed `Lab Summary`, `Needs Your Input`, `Seen`, `Resolve`, `Reply` → verify Student sees PI feedback → test Alumni read-only & export).

- [ ] **Step 5: Commit**

```bash
git add Dockerfile backend/entrypoint.sh backend/app/main.py docker-compose.yml docker-compose.prod.yml Caddyfile scripts/
git commit -m "feat: add multi-stage Docker build, bundled Caddy prod compose, and deploy/rollback/backup scripts"
```
