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
    - Secure account login (school email + password, with a Phase 2 hook for WeChat sign-in) and persistent PostgreSQL storage.
    - Role-based access control with `Administrator` ↔ `Student` view switching for dual-role members, plus an `Account Settings` page for academic profile details (enrollment year, graduation cohort, program track) and security.
- **For administrators**
    - **Weekly Overview (`Reports`):** A 2-column landing page (Year/Month/Week timeline + unified weekly workspace) featuring a deterministic fixed-format `Lab Summary` (status breakdown, attention items, and per-project activity with clickable links to supporting student rows — AI-ready for Phase 2), a `Needs Your Input` request queue with **`Resolve`** kept strictly separate from **`Seen`**, and an expandable `Member Updates` table preserving students' original wording alongside missing-report reminders and `Monthly Summary` rollups.
    - **Projects & Open Directions (`Projects`):** Track `Active`, `Open`, and `Done` projects—including fixed-format project activity summaries across both explicit logs and collaborator overall updates, collaborator invites, and PI-proposed **Open Research Directions** with granular visibility (`Only me` / `Admins only` / `Everyone in lab`), student interest tracking, promotion to active projects, and archiving.
    - **Analytics (`Analytics`):** Clickable `Weekly Status Matrix` (Student × Week across active tracked members) and `Active Projects` overview table.
    - **Lab Settings:** Add lab members, reset passwords, toggle per-member weekly report tracking (`Weekly reports: On / Off`), and mark graduated members `Inactive / Alumni` (read-only access to own history) without ever deleting historical data.
- **For students**
    - **Fast Weekly Check-in & Multi-Year Timeline:** Year / Month / Week navigation with 1–2 sentence `Overall Progress` (with per-report privacy toggle: `Admins only` vs. `Share with project teammates`), optional `Next Week's Goal`, status pills (`On Track` / `Slow` / `Need PI`), optional project-specific update blocks, and personal `Monthly Summary` recaps with aggregated PI feedback.
    - **Projects & Open Directions:** Track active and completed projects across custom multi-stage procedures (thesis, proposal notes, literature reviewed, collaborator invites, and team activity), browse other lab projects read-only, create new projects, and browse/express interest in lab-visible `Open Directions`.

## Technical Stack
- **Frontend:** React 19 (JavaScript) + Vite + Tailwind CSS v4 *(aligned visually and structurally with `labwebsite-revision`, self-hosted fonts, zero runtime CDN calls)*
- **Backend:** Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic *(deterministic fixed-format summary engine in v1, with a clean Phase 2 plug-in for domestic LLMs such as DeepSeek, Qwen/DashScope, or local Ollama)*
- **Database:** PostgreSQL 16
- **Deployment:** Docker Compose (`app` + `postgres` for local Ubuntu staging; `caddy` + `app` + `postgres` for self-contained Linux VPS production with automatic HTTPS, prebuilt image deploys over SSH or Aliyun ACR Hangzhou, and portable to a Synology NAS later)

## Documentation & Prototypes
- **Architecture Overview:** [docs/architecture.md](docs/architecture.md)
- **Design Specification:** [docs/superpowers/specs/2026-12-29-labplatform-design.md](docs/superpowers/specs/2026-12-29-labplatform-design.md)
- **Implementation Plan:** [docs/superpowers/plans/2026-12-29-labplatform-implementation.md](docs/superpowers/plans/2026-12-29-labplatform-implementation.md)
- **Interactive Prototypes:**
    - Student View: [prototype/student-view.html](prototype/student-view.html)
    - Administrator View: [prototype/admin-view.html](prototype/admin-view.html)
