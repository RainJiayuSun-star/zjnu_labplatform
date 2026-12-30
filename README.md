# ZJNU Neuroscience Laboratory for Teacher Education — Lab Platform

## Motivation and Description
While building the lab website, an operational gap stood out: tracking individual student progress and active research projects on a weekly basis. Based on experience across multiple labs—both with and without a lab coordinator—weekly updates are often scattered across group chats, meeting slides, and verbal check-ins. Even when a lab coordinator is present, a dedicated platform helps centralize information, organize summaries, and clarify next steps. This platform serves as a companion to the public lab website and is intended to integrate with the main site (`labwebsite-revision`) in the future.

In many labs, members meet weekly to share updates or message the Lab Coordinator or Principal Investigator (PI) directly. When a PI is traveling for conferences or occupied with administrative responsibilities, a centralized platform provides a fast, accurate picture of the lab's current status.

The platform tracks each student's weekly progress, the status of active projects, and planned future directions through two primary views:
- **Student View**: Focused on fast weekly check-ins, personal progress history, and project collaboration.
- **Administrator View**: Focused on lab-wide oversight, project status, analytics, and AI summaries/alerts.
- **View Switching**: Administrators who also participate as active lab members (e.g., faculty, co-PIs, or coordinators) can seamlessly switch into the Student View.

## Target Audience
Mid-to-large academic research labs (8–10+ members) led by a busy Principal Investigator (PI) with limited advising bandwidth—especially labs without a dedicated lab coordinator.

Existing tools fall short for this specific workflow:
- **Generic workspaces (Notion, Feishu, DingTalk, Airtable)** require ongoing schema tuning and maintenance, or bury research updates inside noisy corporate suites.
- **Scientific ELNs (Labguru, Benchling)** are built for wet-lab inventory and protocols, making them too heavy for concise weekly advising updates.
- **Overseas academic SaaS tools** introduce subscription costs, local access friction, generic unrefined interfaces, and no integration with our lab's own website.

This platform stays concise and purpose-built: easy for students to update and informative enough for PIs to monitor progress and act quickly.

## Goal
- Build a focused platform that organizes lab progress, supports a high-performing research team, and informs ongoing investigations.
- Deliver a calm, refined user interface where students can submit a weekly update in **under 2 minutes** (1–2 crisp sentences on what they worked on, any blockers, and next steps).
- Keep AI practical and unobtrusive—working behind the scenes to summarize updates and flag real risks rather than cluttering the interface.

## Features
- **In general**
    - Secure account login (school email + password; WeChat OAuth is deferred to Phase 2 docs with no disabled controls in the live UI) and persistent PostgreSQL storage.
    - Role-based access control with `Administrator` ↔ `Student` view switching for dual-role members (plus a persistent `Back to Admin View` link), and an `Account Settings` page for academic profile details (enrollment year, graduation cohort, program track), password updates, and personal history export.
- **For administrators**
    - **Weekly Overview (`Reports`):** A 2-column landing page (Year/Month/Week timeline + unified weekly workspace) featuring a deterministic fixed-format `Lab Summary` (status breakdown, non-duplicate slow-progress attention items, and per-project activity with clickable links to supporting student rows — AI-ready for Phase 2), a `Needs Your Input` request queue scoped to the selected week with **`Resolve`** kept strictly separate from **`Seen`** plus a quiet 1-line link when earlier weeks still have unresolved `Need PI` requests, and an expandable `Member Updates` table preserving students' original wording alongside **in-app-only** missing-report reminders (no email or WeChat message is sent in v1) and `Monthly Summary` rollups containing chronological `Overall Progress` recaps.
    - **Projects & Directions (`Projects`):** Track `Active`, `Directions`, and `Done` items—with **stage-led progress** computed automatically from `project_stages`, a read-first stage view with an explicit `Edit stages` mode, collaborator invites, and PI-proposed **Open Research Directions** (`?tab=directions&direction=<id>`) with granular visibility (`Only me` / `Admins only` / `Everyone in lab`), student interest tracking, promotion to active projects, and archiving. Project `Recent Summary` and activity counts reflect **explicit project updates** logged directly on that project; `Team & Recent Notes` lists explicit updates first and separates non-duplicate collaborator `Overall Progress` notes into a secondary context section (Admins see all collaborator `Overall Progress`; active teammates see only weeks marked `Share with project teammates`).
    - **Analytics (`Analytics`):** Clickable `Weekly Status Matrix` (Student × Week across active tracked members, distinguishing `— Not expected` from `Missing` with non-color cues) and a fixed 4-week `Active Projects` overview table.
    - **Lab Settings:** Roster-first management with collapsible `+ Add Member`, inline member metadata/role editing, one-time temporary password handoff independent of roster refreshes, per-member weekly report tracking (`Weekly reports: On / Off`), and confirmed `Deactivate` / `Reset Password` actions that preserve historical data for `Inactive / Alumni` members without ever hard-deleting records.
- **For students**
    - **Fast Weekly Check-in & Multi-Year Timeline:** Balanced 3-column sticky desktop workspace (plus a compact mobile week selector) with account-scoped `sessionStorage` draft protection, an in-form `+ Add project update` picker, truthful `In draft` vs. `✓ Saved` states, 1–2 sentence `Overall Progress` (with explicit audience switch: `Admins only` vs. `Share with project teammates`; saving **publishes immediately** to admins), optional `Next Week's Goal`, status pills (`On Track` / `Slow` / `Need PI` with `Need PI` prioritized over `Seen` in the timeline), period-aware expectations matching `reporting_periods` (Alumni land on their latest submitted report with no post-departure `Due`/`Missing` tags), and personal `Monthly Summary` recaps showing chronological `Overall Progress` entries alongside logged project updates and aggregated PI feedback.
    - **Projects & Open Directions:** Track active and completed projects across custom multi-stage procedures (stage-led progress, thesis, proposal notes, literature reviewed, collaborator invites, and separated explicit-vs-general team activity), browse other lab projects read-only, create new projects, and browse/express interest in lab-visible `Open Directions`.

## Technical Stack
- **Frontend:** React 19 (JavaScript) + Vite + Tailwind CSS v4 *(aligned visually and structurally with `labwebsite-revision`, self-hosted fonts, zero runtime CDN calls)*
- **Backend:** Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic *(deterministic fixed-format summary engine in v1, with a clean Phase 2 plug-in for domestic LLMs such as DeepSeek, Qwen/DashScope, or local Ollama)*
- **Database:** PostgreSQL 16
- **Deployment:** Docker Compose (`app` + `postgres` for local Ubuntu staging; `caddy` + `app` + `postgres` for self-contained Linux VPS production with automatic HTTPS, prebuilt image deploys over SSH or Aliyun ACR Hangzhou, and portable to a Synology NAS later)

## Quickstart

### 1. Local Development
Copy `.env.example` to `.env`, start PostgreSQL on `127.0.0.1:5432`, apply migrations, and run the backend and frontend dev servers:

```bash
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

# Terminal 1 — Backend API (:8000)
cd backend
uv run alembic upgrade head
uv run python -m app.cli seed-demo
uv run uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend SPA (:5173, proxies /api/* to :8000)
cd frontend
npm ci
npm run dev
```

For production bootstrap instead of demo data, create an initial administrator with:

```bash
cd backend
uv run python -m app.cli create-admin --email admin@zjnu.edu.cn --name "PI Name" --password "<min-8-chars>"
```

Recent domain mutations can be inspected via `uv run python -m app.cli audit --limit 20`.

### 2. Demo Accounts (`seed-demo`)
All seeded accounts share the password **`LabDemo2026!`** (defined in [backend/app/cli.py](backend/app/cli.py)):

| Role | Email | Notes |
| --- | --- | --- |
| Administrator | `sun@zjnu.edu.cn` | Dr. Sun (`participates_in_reports = false`; can switch to Student View) |
| Active Students | `lin.wei@zjnu.edu.cn`, `zhao.lei@zjnu.edu.cn`, `xu.ran@zjnu.edu.cn`, `wang.qian@zjnu.edu.cn`, `chen.yu@zjnu.edu.cn`, `zhou.min@zjnu.edu.cn`, `he.yang@zjnu.edu.cn`, `gao.han@zjnu.edu.cn`, `li.tao@zjnu.edu.cn`, `sun.mei@zjnu.edu.cn` | Active reporting cohort across 4 projects |
| Alumni (Read-Only) | `wu.jing@zjnu.edu.cn`, `zhang.hao@zjnu.edu.cn` | Inactive history-only access (`wu.jing` includes completed project + past report) |

### 3. Testing & Checks
Backend tests truncate the configured `TEST_DATABASE_URL`, so point them at an isolated test database (never the live demo database):

```bash
# Backend (pytest against isolated test Postgres)
cd backend
TEST_DATABASE_URL="postgresql+asyncpg://labplatform:labplatform_dev_password@127.0.0.1:5432/labplatform_test" uv run pytest -v

# Frontend (Vitest + production build; verify zero external CDN URLs in dist/)
cd frontend
npm test -- --run && npm run build

# Shell syntax check
bash -n backend/entrypoint.sh scripts/*.sh
```

### 4. Deployment & Image Refresh
- **Local Docker image build (offline-safe):** `docker build --pull=false -t labplatform:latest .` (runs as non-root `UID 1000` serving compiled SPA from `/app/static`).
- **Stage 1 LAN staging:** `docker compose up -d` (`app` + `postgres` on port `8000`; `COOKIE_SECURE=false`).
- **Stage 2 VPS production:** `docker compose -f docker-compose.prod.yml up -d` (`caddy` + `app` + `postgres` on `172.28.0.0/24`; only ports `80`/`443` exposed).
- **Operations scripts:** `scripts/deploy.sh` (`--bootstrap-base` for offline base images, pre-deploy `pg_dump`, SSH image stream, `GET /api/v1/health` check), `scripts/rollback.sh <tag> [--restore-db]`, `scripts/backup-db.sh` (30 daily / 12 monthly retention), and `scripts/pull-backup.sh`.

## Documentation & Prototypes
- **Architecture Overview:** [docs/architecture.md](docs/architecture.md)
- **Design Specification (v1.1):** [docs/superpowers/specs/2026-12-29-labplatform-design.md](docs/superpowers/specs/2026-12-29-labplatform-design.md)
- **v1.1 UX & Reliability Refinement Plan:** [docs/superpowers/plans/2026-12-30-ux-reliability-refinements.md](docs/superpowers/plans/2026-12-30-ux-reliability-refinements.md)
- **Student & Admin UX Review (2026-12-30):** [docs/reviews/2026-12-30-student-admin-ux-review.md](docs/reviews/2026-12-30-student-admin-ux-review.md)
- **Historical v1 Implementation Plan:** [docs/superpowers/plans/2026-12-29-labplatform-implementation.md](docs/superpowers/plans/2026-12-29-labplatform-implementation.md) *(kept untouched as historical record)*
- **Interactive Prototypes:**
    - Student View: [prototype/student-view.html](prototype/student-view.html)
    - Administrator View: [prototype/admin-view.html](prototype/admin-view.html)
