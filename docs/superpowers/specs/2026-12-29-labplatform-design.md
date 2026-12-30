# ZJNU Neuroscience Laboratory for Teacher Education — Lab Platform Design Specification

**Date:** 2026-12-29 *(updated 2026-12-30 for v1.1)*
**Status:** Implemented (v1.1 UX Refinement)
**Approved Prototypes:**
- Student View: `prototype/student-view.html`
- Administrator View: `prototype/admin-view.html`

---

## 1. Intent & The Why

Mid-to-large academic research labs (8–15+ members) with a busy Principal Investigator (PI) and no full-time lab coordinator routinely lose visibility into student progress. Weekly updates scatter across group chats, meeting slides, and verbal check-ins; when the PI travels for conferences or handles administrative duties, stalls and blockers go unnoticed for weeks.

`labplatform` is a dedicated, self-hosted internal companion to the public lab website (`labwebsite-revision`) for the **ZJNU Neuroscience Laboratory for Teacher Education**. It serves two connected needs:
1. **For Students:** A calm, under-2-minute weekly check-in paired with an optional multi-year research roadmap (projects, custom stages, thesis notes, literature, team collaboration, personal monthly recaps, and browsing PI-proposed open research directions) so the platform functions as a persistent research profile across a student's degree.
2. **For Administrators (PI / Lab Coordinators):** A structured weekly overview that rolls up updates across students and projects into a scannable fixed-format executive brief (with optional Phase 2 LLM narrative synthesis), tracks open PI requests separately from read receipts, surfaces missing check-ins, manages lab membership without deleting institutional history, curates open research directions with granular visibility, and provides honest project visibility even when students skip explicit project tagging.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Under-2-minute student check-in:** Write 1–2 sentences in *Overall Progress*, pick a status (`On Track`, `Slow`, `Need PI`), optionally note *Next Week's Goal*, and save.
- **Progressive disclosure:** Optional project blueprinting (custom multi-stage/looping procedures, thesis/research question, proposal notes, literature log, collaborator invites) for students who want structured planning, with zero penalty for students who only write weekly overall updates.
- **High-signal PI landing page:** A 2-column weekly overview (`Lab Summary` → `Needs Your Input` → `Member Updates`) allowing a PI to understand a 10+ person lab in ~60 seconds.
- **Deterministic fixed-format summaries in v1 (AI-ready for Phase 2):** Instant, zero-cost, 100% factual structured summaries for weekly lab overviews, monthly recaps, and project activity—linking every item directly to the supporting student row(s) or week, behind a clean `summary.py` service boundary so an optional domestic LLM adapter (DeepSeek / Qwen / Ollama) can plug in during Phase 2 without UI or schema rewrites.
- **Distinct `Seen` vs. `Resolve` semantics:** Acknowledging a student's report (`Seen`) never clears an unresolved PI request (`Need PI`) from `Needs Your Input`.
- **Institutional memory (never delete):** Graduated or departed members toggle to `Inactive / Alumni`, removing them from active weekly denominators while preserving every historical report and project contribution.
- **Self-hosted, China-friendly, zero member installs:** Zero overseas SaaS lock-in and zero school IT authorization required; runs cleanly on a single Linux VPS with automatic HTTPS (members just open a browser link with no VPN/Tailscale apps to install), tested first on a local Ubuntu Server laptop, with prebuilt-image deploys so the server never depends on GitHub or Docker Hub.

### Non-Goals (Out of Scope for v1)
- Live LLM / AI prose generation in v1 (v1 ships with a deterministic, fixed-format structured summary engine; optional DeepSeek / Qwen / Ollama narrative synthesis is deferred cleanly to Phase 2).
- Daily task/to-do manager or carry-forward weekly checklists (explicitly cut to preserve simplicity; deferred to a potential future split-view).
- Wet-lab ELN / inventory / equipment booking / grant accounting features.
- Live WeChat OAuth / QR login in v1 (WeChat is **removed from live Sign-in and Account Settings UI** in v1.1 so no disabled placeholder controls clutter ordinary tasks; WeChat remains documented solely as a Phase 2 roadmap item; v1 authenticates via school email + password).
- Automatic SSO / roster sync with `labwebsite-revision` in v1 (visual design is aligned now; shared integration is Phase 3).
- Automated outbound email/WeChat/Feishu reminder delivery (v1 records reminder state and surfaces an **in-app-only** indicator clearly labeled as sending no email or WeChat message; automated push delivery is Phase 2).
- Full bilingual Chinese UI in v1 (v1 UI is English, kept clean for future Chinese translation).

### Anti-Goals
- **"AI slop" UI:** No purple/indigo AI gradients, sparkle icons, thick colored left-stripe callout boxes (`border-l-4`), redundant summary pill salads, vanity bar charts (e.g., plotting `1-1-1-1` stage counts), or canned over-explaining microcopy.
- **Reporting bureaucracy:** Never force students to enter the same update in two places or require explicit project-stage logging on every weekly check-in.
- **Fake precision:** Never display arbitrary completion percentages (`65% Complete`) on research project cards; clean smooth progress bars derived deterministically from stage completion (`DONE`/`ACTIVE`/`PLANNED`) and honest stage names represent research accurately.

### Positive UX Principles (`D01`)
These principles complement the visual prohibitions above and stay decoupled from domain/privacy invariants so layout refinements never alter data policy:
- **One clear primary action per task:** Keep weekly check-in authoring (Save) and PI request triage (reply / resolve) anchored and unmistakable without competing controls.
- **Progressive disclosure for optional authoring:** Keep overall-only check-ins calm and fast; expose optional project update blocks, stage editing (`Edit stages`), and member-creation forms on demand.
- **Truthful state before celebration:** Never show green `Saved` or `Logged` states prior to server persistence; distinguish local browser drafts (`In draft` / `Unsaved changes`) from persisted reports (`✓ Saved`), and disclose immediate publication and in-app-only reminder reach.
- **Explicit audience and scope labels:** Explain who reads `Overall Progress`, project-specific notes, and private PI requests right at the point of writing; label metric units and time windows explicitly.
- **Distinct loading, empty, stale, and error states:** Never disguise failed requests as empty lists; surface local retry actions, preserve unsaved form input on errors or expired sessions, and keep consequential admin actions behind deliberate confirmations.
- **Responsive task hierarchy & accessibility:** Define intentional desktop, tablet, and phone layouts (balanced sticky 3-column desktop Student workspace with compact mobile week selector); provide keyboard-accessible dialogs, visible focus feedback, persistent labels, adequate hit targets, and non-color status cues.

---

## 3. Constraints

- **Data Residency & Network:** Must run 100% under lab/maintainer control without relying on overseas BaaS (no Supabase Cloud, Firebase, or overseas-only auth/AI endpoints), require **zero additional apps installed on student or PI devices**, have **zero runtime CDN dependencies** (bundle `Inter` and `Source Serif 4` locally via `@fontsource/*` with Chinese system fallbacks—never load `fonts.googleapis.com` at runtime so China campus networks never stall), and deploy cleanly without requiring GitHub/Docker Hub access from the server.
- **Frontend Language:** **JavaScript** (`.jsx`/`.js`, not TypeScript) with React 19 + Vite + Tailwind CSS v4, matching `labwebsite-revision`.
- **Backend Language:** **Python** (FastAPI) for clean AI orchestration and maintainability by neuroscience/psychology lab members.
- **Language Policy (v1):** UI in **English** (structured cleanly so Chinese translation can be layered on later). Reports and project notes accept English or Chinese seamlessly.
- **Deployment Target:** Portable **Docker Compose** stack—2 containers (`app` + `postgres`) for Stage 1 Ubuntu LAN staging and 3 self-contained containers (`caddy` + `app` + `postgres`) via `docker-compose.prod.yml` for Stage 2 Linux VPS production (portable to a Synology NAS later without app changes).
- **Visual Consistency:** Intentionally aligns with `labwebsite-revision/design.md`'s calmer Academic Blue editorial identity (distinct from the public site's brighter `#0474c4` link blue in `src/index.css`): `Source Serif 4` exclusively for the top-left lab title; `Inter` sans-serif for all inner page titles (`text-2xl font-semibold tracking-tight text-[#194d79]`) and card section headings (`text-[15px] font-semibold text-[#1c2430] tracking-tight`); `#194d79` Academic Blue, `#376593` Slate Blue, `#f9f9fd` off-white canvas, `#ffffff` clean cards with `#e2e6ee` hairline borders, thin-stroke SVG chevrons (`stroke-width: 1.75`).

---

## 4. Technical Approaches Considered

All options assumed React 19 (JavaScript) + Vite + Tailwind CSS v4 on the frontend and a domestic OpenAI-compatible LLM adapter:

| Approach | Summary | Trade-offs |
| :--- | :--- | :--- |
| **1. Node.js (Express) + PostgreSQL (Docker)** | Single-language JavaScript stack; ~150 MB Docker image. | Fast solo dev, but weaker Python AI ecosystem and less familiar to future neuroscience/psych lab maintainers. |
| **2. Supabase-like BaaS (MemFire / Self-Hosted Supabase / PocketBase)** | Prebuilt auth + table UI. | MemFire keeps data on a 3rd-party cloud; self-hosted Supabase requires 12+ Docker containers (~3–4 GB RAM on NAS); PocketBase uses SQLite and adds friction for Python AI pipelines. |
| **3. Java (Spring Boot 3) + PostgreSQL** | Matches `labwebsite-revision/design.md`. | Overkill boilerplate for a lean internal platform; slower iteration and maintenance. |
| **4. Python (FastAPI) + PostgreSQL (Docker) *(Selected)*** | React (JS) frontend served alongside a Python FastAPI REST API + PostgreSQL in 2 lightweight containers (~250–350 MB total RAM). | Two toolchains (`npm` build + Python runtime), offset by a first-class AI ecosystem (`openai` SDK for DeepSeek/Qwen/Ollama), clean Pydantic schemas, automatic `/docs`, and high readability for lab members. |

---

## 5. Product & UI Specification

`prototype/student-view.html` and `prototype/admin-view.html` are the approved visual and interaction references.

### 5.1 Shared Header & Account Flow
- **Top Header Bar (`h-16`, `#f9f9fd/95`, bottom border `#c2c7d0/40`):**
  - Left: `ZJNU Neuroscience Laboratory for Teacher Education` in bold `Source Serif 4` (`#194d79`).
  - Center-right *(Admin View only)*: Rounded-pill navigation (`Reports` · `Projects` · `Analytics`), active pill in `#eef4f9` / `#194d79`.
  - Right: Display name + circular avatar (`LW` / `DS`).
- **Role-Scoped Account Dropdown:**
  - `STUDENT`: `Account Settings` + red `Sign out`.
  - `ADMIN`: `Account Settings`, `Lab Settings`, `Student View →` / `Administrator View →` switch, and red `Sign out`.
- **Sign-in Screen & Forced Rotation:** School Email (normalized lowercase/trimmed) + Password only (no disabled WeChat / Phase 2 placeholder controls in the live UI). If `must_change_password = true` (new account or admin password reset), the user is prompted to set a new password immediately after signing in.
- **Account Settings (center canvas with `← Back`):** Avatar upload/change, Display Name, read-only Account Type badge, academic fields (`Enrollment Year`, `Class / Graduation Year`, `Program / Track` — shown whenever `role == STUDENT || participates_in_reports == true` so dual-role PhD coordinators can maintain their profile), School Email (`Primary`), inline Change Password form (displaying `password_updated_at`), personal history export (`Download my history`), and `Sign out`.
- **Alumni (`is_active = false`) Read-Only Policy:** Graduated/inactive members retain a strict **read-only** login to view **only their own** past weekly reports, personal monthly summaries, and projects they belonged to (with a quiet `Alumni · Read-Only` banner and personal history export). On `/student/weeks`, Alumni land on their latest submitted report (`default_week_key`), see zero post-departure `Due`/`Missing` obligations, and see tenure ending at departure (`{joinedYear} – {tenureEndYear}`). They have zero access to Open Research Directions, zero lab-wide project browsing, zero Admin access, and zero write/edit/invite permissions.
- **Client URL Routing & Day-1 Empty States:** Clean client routes (`/login`, `/student/weeks/:weekKey`, `/student/months/:yearMonth`, `/student/projects/:id`, `/admin/reports/:weekKey`, `/admin/projects/:id`, `/admin/analytics`, `/admin/settings`, `/account`) so browser Back/Forward, bookmarks, and Admin↔Student switching work predictably. FastAPI's SPA catch-all serves `index.html` for non-`/api/*` paths and JSON `404` for unknown `/api/*` paths. Year dropdown derives dynamically from `[min(joined_at.year, earliest_report_year) .. current_year]`, and all views handle Day-1 empty states (0 reports, 0 projects, 0 directions) calmly.

### 5.2 Student View (`prototype/student-view.html`)
3-column balanced sticky desktop layout (`Left: Timeline` · `Center: Clean Canvas` · `Right: Projects & Directions`, collapsing to a compact mobile week selector above the form on small screens):
- **Left Column — Multi-Year Timeline:**
  - `TIMELINE` + compact dynamic Year dropdown (`2026`, `2025`, ...; plain static text when only one year exists).
  - Collapsible Month accordions (`December 2026`, `November 2026`, ...) with thin SVG chevrons.
  - Inside each expanded month: `Monthly Summary` at top, followed by week buttons (`W52 Draft`, `W51 Due Fri`, `W51 Reminder`, `W51 Need PI`, `W50 ✓ Seen`) with date ranges (`Dec 22 – Dec 28`) and no `· Now` / `· Current` noise. **Period-aware expectations (`R03`):** `expected` derives from `reporting_periods` (matching Admin views), so weeks before tracking, during a pause, or after departure show no `Due Fri`/`Missing` tags. **Priority (`R07`):** unresolved `Need PI` always takes visual precedence over `Seen`. When an Admin sends an in-app reminder for an unsubmitted week, that week shows a quiet amber `Reminder` tag in the timeline and a subtle notice banner at the top of the Week Workspace until saved.
  - Footer: `Lab tenure` (ending at `tenure_end_year` for Alumni) and `Logged weeks`.
- **Center Column — Five Modes:**
  1. **Week Workspace (default):** Clean `Week 51` title + `Dec 22 – Dec 28, 2026` underneath + status pills (`● On Track`, `◐ Slow`, `▲ Need PI`).
     - **Overall Progress card (`15px` heading):** Required non-empty 1–2 sentence auto-growing textarea (trimmed 1–4000 chars; soft guidance, no short cutoff), plus an explicit audience switch (`Admins only` by default, or `Share with project teammates`) with persistent scope copy explaining that overall audience covers the summary, project notes are shared with that project's team, and PI blocker/feedback remains strictly private. When `▲ Need PI` is selected, reveals a persistently labeled blocker/question textarea (*"What decision or help do you need from the PI / lab admins?"* — role-generic, no hardcoded PI name; blocker notes and `PI Feedback` always remain strictly private between the student and Admins). Switching status away from `Need PI` clears `blocker_text` and resets `request_resolved = false`.
     - **Adaptive Project Update Blocks:** Appear when the student clicks `+ Add project update` inside the form or `+ Log in W51` on an active project card on the right. Each block includes a stage selector dropdown and 1–2 sentence textarea. Unsaved additions display as `In draft` (never green `✓ Logged`/`✓ Saved` until persisted on the server).
     - **Draft Protection & Anchored Save Bar:** Unsaved form edits persist per account and week in `sessionStorage` (`labplatform_draft:<userId>:<weekKey>`), warn on tab close (`beforeunload`), clear automatically on save and sign-out, and display explicit `Unsaved changes` / `Saved <time>` status in an anchored bar immediately below the form.
     - **Next Week's Goal card (`15px` heading, `Optional`):** Visually matched sibling card.
     - **PI Feedback:** Displays an append-only chronological list of Admin notes (`author.name`, timestamp, body) below when present, cleanly separate from the `✓ Seen` acknowledgment badge.
     - **Save button, Week Window, & Smart Reset:** Always available for active users (hidden for read-only Alumni). Students can draft up to **1 week ahead** (next week) and **backfill missed past weeks** (honest `submitted_at` timestamp shown for late entries). Saving **immediately publishes** the report to Admins (`Draft` denotes an empty/upcoming week; blank saves are rejected so empty drafts never count as submitted). **Smart reset after PI review:** minor/typo edits keep `seen_by_admin = true` (showing a quiet `Edited` timestamp when `updated_at > seen_at`), **unless** the student switches status to `Need PI` or edits `blocker_text`, which automatically reopens `request_resolved = false` and clears `seen_by_admin = false` so new PI requests are never missed.
  2. **Student Monthly Summary:** Deterministic fixed-format monthly recap computed directly from the month's saved entries: period-aware submission count (counting only `expected == true` elapsed weeks in `missing`) with clickable week jump links (`W51 W50 W49`), **chronological `Overall Progress` entries** (`overall_updates`, including status and resolved state so overall-only reporters receive a complete monthly history without extra tagging), honest `Project Updates` logged that month (ordinary logs, not labeled milestones), and aggregated `PI Feedback` with `W50 →` links (instant, zero latency).
  3. **Project Blueprint View (center-swap on card click):** Clean project title (no eyebrow, no `% Complete`), a read-only smooth **stage-led progress bar** computed deterministically server-side from `project_stages` (no manual slider; no `%` number displayed; snaps to full when `COMPLETED`), inline-editable `Current Thesis / Research Question` & `Proposal & Notes`, read-first `Procedures & Stages` behind an explicit `Edit stages` mode (custom multi-stage/looping roadmap with `Done` / `Active` / `Planned` statuses and `+ Add Stage / Loop`), `Literature Reviewed` (`+ Add Reference`, `http://`/`https://` URLs only), and dedicated `Collaboration & Team Activity` card (member roster, `+ Invite Collaborator`, and `Team & Recent Notes` separating explicit project updates — with year and source links — from non-duplicate collaborator `Overall Progress` context).
     - **Permissions & Privacy Boundaries:** All invited active project collaborators can edit blueprint details, stages, references, and invite teammates; **only Admins** can mark a project Completed, remove members, demote it, or delete/archive it. In `Collaboration & Team Activity`, project teammates see explicit `project_updates` plus non-duplicate teammates' `Overall Progress` *only* for weeks where `share_with_teammates = true` (never unshared `Overall Progress`, `blocker_text`, or `PI Feedback`). **Lab-wide read-only browsing:** active students (not Alumni) can also browse other lab projects read-only (title, thesis, stages, literature, member roster — no editing, no logging, and no teammates' `Overall Progress`).
  4. **New Project Form (`+ New`):** Title, Initial Stage, optional Research Question/Thesis, optional Proposal & Notes.
  5. **Open Research Direction Detail:** Clicking any lab-visible direction in the right rail shows `Research Direction` description, `Proposed by`, `Methods`, and an `Express Interest` form (with optional note and ability to update/withdraw interest). Hidden for read-only Alumni.
- **Right Column:**
  - `Active Projects` + `+ New` — clean white cards for the student's own active projects with unified smooth progress bar (no `%`), `Stage:` label, and `+ Log in W51` action, plus a quiet collapsible/tabbed `Other Lab Projects` browser (read-only; active students only).
  - Collapsible `Open Directions (N)` (showing only `OPEN` directions whose visibility is `Everyone in lab`; active students only).
  - Collapsible `Completed Projects (N)` archive.

### 5.3 Administrator / PI View (`prototype/admin-view.html`)
Single top bar (`Reports` · `Projects` · `Analytics` + Account menu).

#### Mode 1: `Reports` (Default Landing Page — 2-Column Layout)
- **Left Column:** Identical dynamic Year dropdown + collapsible Month accordions with `Monthly Summary` and week items showing submission ratios (`W51  8/10`, `W50  10/10`, `W52  Draft`), plus `Active members` count at bottom.
- **Main Column — Weekly Overview (Separated Calm White Cards, `15px` headings):**
  1. **`Lab Summary` (Fixed-Format Weekly Brief):** Instant, deterministic summary computed directly from the week's submitted reports (`Based on 8 of 10 submitted reports` — always up to date, zero LLM wait):
     - **Status breakdown line:** e.g., `5 On Track · 2 Slow · 1 Need PI · 2 Missing`.
     - **Attention items (non-duplicate slow-progress signals):** concise 1-line entries without repeated status prefixes, linking directly to each student's row below (open `Need PI` requests live cleanly in `Needs Your Input` rather than being triple-listed).
     - **Project activity this week:** grouped by active project that received direct `project_updates` (without repeating the project title inside `summary_text`), clicking jumps to that student row or project.
  2. **`Needs Your Input` (Independent Request Queue + Earlier-Week Link):** Scoped to the selected week, listing open `Need PI` requests (`status == 'NEED_PI'`) with `Open` and **`Resolve`** buttons. `Resolve` is strictly independent of `Seen`—marking a report `Seen` never clears an open request. Resolved items stay quietly visible with `Resolved by <Admin>` attribution and `Undo`. When earlier weeks still have unresolved `NEED_PI` requests, a quiet 1-line cross-week link appears (e.g., `1 unresolved request from earlier weeks: W51 →`) navigating directly to that week.
  3. **`Member Updates` (Supporting Record):** Lists `(expected tracked members for this week) UNION (anyone who submitted that week)` (urgency-sorted: open `Need PI` → `Slow` → `Resolved` → `On Track`, followed by missing members at bottom with **in-app-only** `Remind` disclosed as sending no email or WeChat message). Preserves each student's verbatim `Overall Progress` (clamped at 3 lines), `Project / next step` tag, quiet `Edited` timestamp if `updated_at > seen_at`, and single independent `Seen` / `✓ Seen` toggle (recording `seen_by_id`). Clicking any submitted row expands full details: academic metadata, **clickable 4-week status dots** (`W48 ● · W49 ● · W50 ● · W51 ▲`) with a factual 4-week count (`4 of 4 submitted · 3 On Track, 1 Need PI`), open/resolved PI request box, explicit project updates, full `Next Week's Goal`, and append-only inline PI reply thread (`Send Reply` + optional `Reply & Resolve` button when an open request exists, with local inline errors).
- **Monthly Summary View:** Fixed-format monthly rollup showing average submission rate across the month's weeks, status breakdown, chronological `Overall Progress` entries (`overall_updates`), and chronological explicit project updates logged across the lab.

#### Mode 2: `Projects` (`Active` · `Directions` · `Done`)
- **Left Column:** 3-way segmented toggle (`Active` / `Directions` / `Done`).
  - `Active` & `Done`: Clean project cards with unified smooth stage-led progress bar and `Stage:` label (`COMPLETED`/`ARCHIVED` projects default to read-only with `Reopen`).
  - `Directions`: PI-proposed **Open Research Directions** (`status == 'OPEN'`) encoded in URL (`?tab=directions&direction=<id>`) + `+ New Direction` button + collapsible `Archived (N)` section (`status == 'ARCHIVED'`).
- **Main Column:**
  - **Active / Completed Project:** Title, lead(s) (comma-separated if multiple `LEAD`s; fallback to first Admin/creator if 0), read-only **stage-led progress bar** derived server-side from `project_stages` (no manual slider; snaps to full when Completed), freshness badge (`Updated W51` or `No direct log (2w)`), **`Recent Summary`** (fixed factual rollup over **explicit `project_updates` only**: e.g., `3 direct updates in the last 4 weeks · Active stage: Stage 3–4 Experiments & Analysis · Latest by Lin Wei (W51)`), inline-editable `Research Question`, read-first `Stages` (`Edit stages` mode), `Literature Reviewed` (read/add parity with Student Blueprint), and `Team & Recent Notes` (with inline `+ Invite Collaborator` supporting both students and admins, member roster with Admin-only member removal, and bounded paginated notes). Deterministic rule for Admin `Team & Recent Notes`: separates **explicit `project_updates`** first (with year & source week links) from **non-duplicate collaborator `Overall Progress`** notes in a clearly labeled secondary context section, giving honest visibility without conflating general notes with project-specific logs. **Admin-only lifecycle actions:** Mark Completed / Reopen, `Move back to Directions` (soft-sets project status to `DEMOTED` so historical `project_updates` remain intact), and Delete/Archive (hard delete allowed *only* when a project has 0 logged `project_updates`; otherwise soft-archives as `ARCHIVED`).
  - **Open Research Direction:** Title, `Who can see this direction` radio-pill selector (`Only me` / `Admins only` / `Everyone in lab`), `Research Direction` description & methods, `Interested Students` list (showing student names and interest notes), **`Start Active Project`** promotion button (creates an `ACTIVE` project and sets direction `status = 'PROMOTED'` + `promoted_project_id`), and `Move to Archived` / `Restore Direction` actions.

#### Mode 3: `Analytics`
- Header + working `Last 8 Weeks` / `Last 4 Weeks` selector.
- **`Weekly Status Matrix`:** Dynamic `Avg X / N submitted` computed per week from `reporting_periods` (`—` when expected count is `0`); distinct non-color cues + legend including `— Not expected`; clicking any cell jumps straight to `Reports` for that week and expands that student's row.
- **`Active Projects` Overview Table:** Clickable rows (`Project`, `Lead`, `Current Stage`, `Activity · Last 4 weeks`, explicit units such as `2 updates · W51`) jumping directly to `Projects`.

#### Mode 4: `Lab Settings` (Admin Account Dropdown)
- **Roster-first `Lab Members` table** (filterable by dynamically derived Year & normalized Degree Track) with collapsible **`+ Add Member`** button: full name, school email (`@zjnu.edu.cn`), role (`Student` | `Administrator`), enrollment year, plus optional `degree_track` and `cohort_year`, with persistent labels. Since v1 runs without an outbound SMTP server, `POST /api/v1/admin/users` generates a one-time temporary password displayed immediately in `TempPasswordModal` independently of any follow-up roster refresh, setting `must_change_password = true`.
- **Per-member controls (Never Delete):**
  - Read-only `Active` / `Alumni` status badge separated from deliberate action buttons.
  - Inline **Edit** form for academic metadata (`degree_track`, `enrolled_year`, `cohort_year`) and role.
  - Per-member **`Weekly reports: On / Off`** toggle (`participates_in_reports` — defaults `true` for `Student`, `false` for `Administrator`). Recorded via `reporting_periods` so turning tracking on/off, taking a leave, or reactivating never distorts historical week denominators.
  - Confirmed **`Deactivate` / `Reactivate`** action (`ConfirmDialog` naming the person and stating session-revocation consequences) moving graduated/departed members to `Alumni / Inactive` (read-only access to own history only; immediately revokes existing sessions). Closes any open `reporting_periods` row without deleting historical data. Guardrail: cannot deactivate or demote the last active `ADMIN`, and rejects self-deactivation/self-demotion.
  - Confirmed **`Reset Password` action:** (`ConfirmDialog`) generates a fresh one-time temporary password displayed once to the Admin, sets `must_change_password = true`, and immediately revokes all existing sessions for that member.

---

## 6. Data Model (PostgreSQL 16 + SQLAlchemy 2 + Alembic)

### Why One Unified `users` Table Instead of Separate `admins` and `students` Tables
Every person in the lab—whether a student, PI, co-PI, or dual-role lab coordinator—lives in a **single `users` table**, differentiated by `role` (`STUDENT` | `ADMIN`) and `participates_in_reports`:
- **Supports dual-role switching natively:** An `ADMIN` who also works on projects or writes weekly updates doesn't need two accounts or duplicated foreign keys across `sessions`, `weekly_reports`, `project_members`, and `report_feedback`.
- **Clean role changes:** Promoting a senior PhD student to Lab Coordinator (`ADMIN`) is a single column update without migrating any past reports or project memberships.
- **Student-specific fields stay clean:** Academic fields (`enrolled_year`, `cohort_year`, `degree_track`) are simply nullable (`NULL` for faculty admins, populated for students).

| Column | Type | Applies To | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` (PK) | All | Stable unique user identifier |
| `email` | `TEXT` (unique) | All | School email login (`@zjnu.edu.cn`) |
| `password_hash` | `TEXT` | All | Hashed password (argon2/bcrypt) |
| `name` | `TEXT` | All | Display name (`Lin Wei`, `Dr. Sun`) |
| `avatar_url` | `TEXT` (nullable) | All | Uploaded profile picture path |
| `role` | `ENUM('STUDENT','ADMIN')` | All | Access control (`ADMIN` can access Admin View, Lab Settings, and Student View) |
| `is_active` | `BOOLEAN` | All | `false` = Alumni / Inactive (never deleted; preserves history) |
| `participates_in_reports` | `BOOLEAN` | All | `true` for Students, `false` for Admins by default (toggleable for dual-role coordinators) |
| `enrolled_year` | `INT` (nullable) | Students | Year joined program/lab (e.g., `2025`) |
| `cohort_year` | `INT` (nullable) | Students | Expected graduation year (`Class of 2029`) |
| `degree_track` | `TEXT` (nullable) | Students | `PhD Candidate`, `Master Student`, `Undergraduate Researcher`, `Visiting / Postdoc` |
| `must_change_password` / `password_updated_at` | `BOOLEAN` / `TIMESTAMPTZ` | All | Forces rotation on first temp-password login; shows last-updated date in Account Settings |
| `joined_at` / `deactivated_at` | `TIMESTAMPTZ` | All | Member tenure tracking (exact week denominators tracked in `reporting_periods`) |

```mermaid
erDiagram
    USERS {
        uuid id PK
        string email UK
        string name
        enum role "STUDENT | ADMIN"
        bool is_active
        bool participates_in_reports
        int enrolled_year "nullable (student)"
        int cohort_year "nullable (student)"
        string degree_track "nullable (student)"
    }
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ WEEKLY_REPORTS : writes
    USERS ||--o{ PROJECT_MEMBERS : belongs_to
    USERS ||--o{ DIRECTION_INTERESTS : submits
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ PROJECT_STAGES : defines
    PROJECTS ||--o{ PROJECT_REFERENCES : tracks
    WEEKLY_REPORTS ||--o{ PROJECT_UPDATES : contains
    PROJECTS ||--o{ PROJECT_UPDATES : tagged_in
    WEEKLY_REPORTS ||--o{ REPORT_FEEDBACK : receives
    USERS ||--o{ REPORT_FEEDBACK : authors
    RESEARCH_DIRECTIONS ||--o{ DIRECTION_INTERESTS : receives
```

### Canonical Calendar & Temporal Rules (`Asia/Shanghai`, `UTC+8`)
- Every `week_key` follows standard ISO-8601 `YYYY-Www` (`Monday 00:00` to `Sunday 23:59` CST, natively supporting 53-week ISO years such as `2026-W53`).
- **Month/Year Bucket Rule:** Every week is assigned to the calendar `YYYY-MM` of its **ISO Thursday (`week_start + 3 days`)** via one shared backend utility used by Timeline, Weekly Reports, and Monthly Summaries—guaranteeing `week_key[:4]` always matches the Year dropdown and cross-month/cross-year weeks never split ambiguously.
- **Due Status Transitions:** On the current week, unsubmitted reports display `Due Fri` before Friday 18:00 CST and `Overdue` from Friday 18:00 through Sunday 23:59 CST; unsubmitted past weeks display `Missing`; `current_week + 1` displays `Draft`.

### All Tables
- **`users`**: `id` (UUID PK), `email` (unique, normalized lowercase/trimmed), `password_hash`, `must_change_password` (bool, default `false`), `password_updated_at` (timestamptz, nullable), `name`, `avatar_url` (nullable), `role` (`STUDENT` | `ADMIN`), `is_active` (bool, default `true`), `participates_in_reports` (bool, default `true` for `STUDENT`, `false` for `ADMIN`), `enrolled_year` (int, nullable), `cohort_year` (int, nullable), `degree_track` (text, nullable), `joined_at` (timestamptz, default now), `deactivated_at` (timestamptz, nullable), `created_at`.
- **`reporting_periods`**: `id` (UUID PK), `user_id` (FK → `users`), `started_week_key` (text, e.g., `2026-W01`), `ended_week_key` (text, nullable). Whenever a member's effective tracked status (`is_active AND participates_in_reports`) flips `false → true`, insert an open row starting at the current week; when `true → false`, close it at the previous completed week. Expected denominator for week `W` = users covered by `reporting_periods`; displayed rows = `(expected for W) UNION (any user who submitted a weekly_report for W)`.
- **`sessions`**: `id` (UUID PK), `user_id` (FK → `users`), `token_hash` (SHA-256 of 256-bit opaque token), `expires_at` (30-day TTL), `created_at` (all user sessions revoked on password change, admin password reset, deactivation, or role downgrade).
- **`projects`**: `id` (UUID PK), `title`, `thesis` (text), `proposal_note` (text), `status` (`ACTIVE` | `COMPLETED` | `DEMOTED` | `ARCHIVED`, default `ACTIVE`), `completed_at` (date, nullable), `progress_value` (int 0–100, **stage-led and derived server-side** via `compute_stage_progress`: `100` if `COMPLETED`, `15` if 0 stages, else `clamp(12, 95, round(100 * (done + 0.4 * active) / total))`; rendered only as smooth bar width, never as a `%` label), `origin_direction_id` (UUID, nullable), `created_by` (FK → `users`), `created_at`, `updated_at`.
- **`project_members`**: `project_id` (FK), `user_id` (FK), `member_role` (`LEAD` | `COLLABORATOR` | `ADMIN`), `invited_by` (FK), `joined_at`. Composite PK `(project_id, user_id)`.
- **`project_stages`**: `id` (UUID PK), `project_id` (FK), `position` (int), `name` (text), `timeframe_label` (text), `status` (`DONE` | `ACTIVE` | `PLANNED`).
- **`project_references`**: `id` (UUID PK), `project_id` (FK), `citation_text` (text), `url` (text, nullable — validated `http://`/`https://` only), `added_by` (FK), `created_at`.
- **`research_directions`**: `id` (UUID PK), `title`, `methods` (text), `description` (text), `visibility` (`PRIVATE` | `ADMINS` | `LAB`), `status` (`OPEN` | `PROMOTED` | `ARCHIVED`, default `OPEN`), `source_project_id` (UUID FK → `projects`, nullable), `promoted_project_id` (UUID FK → `projects`, nullable), `proposed_by` (FK → `users`), `created_at`, `updated_at`.
- **`direction_interests`**: `direction_id` (FK → `research_directions`), `user_id` (FK → `users`), `note` (text, nullable), `created_at`. Composite PK `(direction_id, user_id)`.
- **`weekly_reports`**: `id` (UUID PK), `user_id` (FK), `week_key` (text, e.g., `2026-W52`), `week_start` (date), `week_end` (date), `bucket_year_month` (text `YYYY-MM` of ISO Thursday), `overall_text` (text, non-empty), `share_with_teammates` (bool, default `false`), `next_goal_text` (text, nullable), `status` (`ON_TRACK` | `SLOW` | `NEED_PI`), `blocker_text` (text, nullable — required when `NEED_PI`, cleared otherwise; always private to author + admins), `request_resolved` (bool, default `false`), `request_resolved_at` (timestamptz, nullable), `resolved_by_id` (FK → `users`, nullable), `seen_by_admin` (bool, default `false`), `seen_at` (timestamptz, nullable), `seen_by_id` (FK → `users`, nullable), `submitted_at` (timestamptz), `updated_at` (timestamptz). Unique `(user_id, week_key)`.
- **`project_updates`**: `id` (UUID PK), `report_id` (FK → `weekly_reports`), `project_id` (FK → `projects`), `stage_id` (FK → `project_stages`, nullable, `ON DELETE SET NULL`), `stage_label` (text snapshot), `body_text` (text), `created_at`, `updated_at`. Unique `(report_id, project_id)`.
- **`report_feedback`**: `id` (UUID PK), `report_id` (FK → `weekly_reports`), `author_id` (FK → `users`), `body_text` (text), `created_at`.
- **`report_reminders`**: `id` (UUID PK), `user_id` (FK), `week_key` (text), `reminded_by` (FK → `users`), `created_at` (persists admin `Remind` state and drives an in-app nudge for that student until they submit). Unique `(user_id, week_key)`.
- **`audit_logs`**: `id` (UUID PK), `actor_id` (FK → `users`, nullable for CLI/system), `action` (text, e.g., `report.save`, `report.seen`, `report.resolve`, `project.update`, `project.demote`, `project.delete`, `user.deactivate`, `user.reset_password`, `direction.promote`), `entity_type` (text), `entity_id` (UUID), `before_json` (JSONB, nullable), `after_json` (JSONB, nullable), `created_at` (timestamptz). Append-only; stored in PostgreSQL for v1 (no extra UI screen, inspectable and recoverable via `python -m app.cli audit` or SQL so overwritten report/blueprint text is never lost).
- *(Phase 2 — Optional LLM Cache):* `ai_summaries` table (`scope_type`, `scope_key`, `input_hash`, `content_json`, `report_count`, `model_name`, `generated_at`) will be added via Alembic migration if/when Phase 2 LLM narrative synthesis is enabled.

---

## 7. Backend API Surface & Authorization Matrix (FastAPI — `/api/v1/*`)

### Security & Authorization Invariants
- **Session & CSRF:** HTTP-only cookie `lab_session` (`HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`; `Secure` controlled by `COOKIE_SECURE`). All non-`GET/HEAD/OPTIONS` API requests validate the `Origin` header against configured `APP_ORIGIN` to block cross-site CSRF. Login rate-limiting keys on `(client_ip, normalized_email)` so shared campus NAT never locks out the lab.
- **Object-Level Authorization Matrix:**
  - **Alumni (`is_active = false`):** Read-only access to `/api/v1/auth/*`, `/api/v1/me/*` (GET only + `/api/v1/me/export`), `/api/v1/projects?scope=mine`, and `GET /api/v1/projects/{id}` for projects they belonged to (explicit `project_updates` only). Rejected (`403`) on all mutations, `scope=all`, `/api/v1/directions/*`, and `/api/v1/admin/*`.
  - **Active `STUDENT`:** Full read/write on own weekly reports (verifying project membership for every `project_updates[].project_id`); read-only browsing of `GET /api/v1/projects?scope=all` (blueprint metadata/stages/references/roster only); edit blueprint/stages/references and invite teammates *only* on projects they belong to; express/withdraw interest *only* on `visibility == 'LAB' AND status == 'OPEN'` directions.
  - **Active `ADMIN`:** Full lab oversight, `Lab Settings`, project completion/member-removal/demotion/archive/delete, and direction management — **except** `PRIVATE` ("Only me") directions are strictly readable/mutable only by `proposed_by == current_user.id`.

### Endpoints
- **Health & Assets:**
  - `GET /api/v1/health` (DB connectivity ping for monitoring & Docker healthchecks)
  - `GET /api/v1/avatars/{filename}` (authenticated; served with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, immutable cache)
- **Auth & Account:**
  - `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`
  - `PATCH /api/v1/account/profile`, `POST /api/v1/account/avatar` (max `2 MB`, Pillow magic-byte check allowing only `JPEG`/`PNG`/`WEBP` — never `.svg`, strips EXIF, center-crops/re-encodes to `256×256` WebP under random `<uuid>.webp` filename, deletes old file), `POST /api/v1/account/password` (clears `must_change_password`, revokes all other sessions)
  - `GET /api/v1/users` (active lab directory for collaborator pickers; active users only)
- **Lab Settings (Active Admin only):**
  - `GET /api/v1/admin/users?year=&degree=`, `POST /api/v1/admin/users` (returns one-time temp password, sets `must_change_password = true`), `PATCH /api/v1/admin/users/{id}` (updates `is_active`, `participates_in_reports` + `reporting_periods`, role, metadata; blocks last-admin/self-lockout; revokes sessions on deactivation or role downgrade; no `DELETE`)
  - `POST /api/v1/admin/users/{id}/reset-password` (issues fresh one-time temp password, sets `must_change_password = true`, revokes all active sessions)
- **Student Reports, Monthly Summary & Export:**
  - `GET /api/v1/me/timeline?year=2026` (months, weeks up to 1 week ahead + past weeks, period-aware `expected` flag, `default_week_key`, `tenure_end_year`, status tags prioritizing `Need PI` over `Seen`, reminders, tenure & logged weeks)
  - `GET /api/v1/me/reports/{week_key}`, `PUT /api/v1/me/reports/{week_key}` (active users only; requires non-empty `overall_text` & membership for every `project_updates[].project_id`; enforces `blocker_text` and smart-reset rules; clears active reminder)
  - `GET /api/v1/me/months/{year_month}` (computes fixed-format personal monthly summary with period-aware `missing` counts, chronological `overall_updates`, explicit project updates, and aggregated PI feedback deterministically)
  - `GET /api/v1/me/export?format=md|json` (lets active students and Alumni download their own multi-year reports & project notes)
- **Projects & Blueprints:**
  - `GET /api/v1/projects?scope=mine|all&status=active|completed` (`scope=all` allowed read-only for active students & Admins; Alumni restricted to `scope=mine`)
  - `POST /api/v1/projects`, `GET /api/v1/projects/{id}` (role-scoped response with bounded `explicit_updates` and non-duplicate `general_context` + `has_more_*` flags: Admins get explicit updates + all collaborator `Overall Progress` + fixed explicit-only `Recent Summary`; active members get explicit `project_updates` + teammates' `share_with_teammates=true` notes; non-member active students get read-only metadata/stages/references/roster), `PATCH /api/v1/projects/{id}` (members edit blueprint details; Admins only may change `status` to `COMPLETED`/`ACTIVE`/`ARCHIVED`; `progress_value` always recomputed server-side from stages/status)
  - `DELETE /api/v1/admin/projects/{id}` (Admin only; hard delete allowed only when 0 `project_updates` exist, otherwise returns `409` directing to soft-archive)
  - `PUT /api/v1/projects/{id}/stages` (accepts optional `id` per stage to update in place; members & Admins)
  - `POST /api/v1/projects/{id}/references`, `DELETE /api/v1/projects/{id}/references/{ref_id}` (validates `http://`/`https://` URLs; members & Admins)
  - `POST /api/v1/projects/{id}/members` (members & Admins), `DELETE /api/v1/projects/{id}/members/{user_id}` (Admin only; cannot remove last member)
  - `POST /api/v1/admin/projects/{id}/demote` (Admin only; soft-sets project to `DEMOTED` and creates/reopens a linked `research_directions` row with `ADMINS` visibility)
- **Open Research Directions:**
  - `GET /api/v1/directions` (enforces visibility: active `STUDENT` sees only `LAB` & `OPEN`; `ADMIN` sees `LAB`, `ADMINS`, and own `PRIVATE` across `OPEN`/`ARCHIVED`; Alumni rejected `403`)
  - `POST /api/v1/admin/directions`, `PATCH /api/v1/admin/directions/{id}` (enforces `proposed_by == current_user.id` when `PRIVATE`)
  - `POST /api/v1/directions/{id}/interest`, `DELETE /api/v1/directions/{id}/interest` (active users only; enforces `LAB` & `OPEN`)
  - `POST /api/v1/admin/directions/{id}/promote` (enforces `PRIVATE` ownership; creates `ACTIVE` project, seeds interested students as initial members, sets direction `status = 'PROMOTED'` + `promoted_project_id`)
- **Admin Reports, Feedback & Reminders:**
  - `GET /api/v1/admin/timeline?year=2026`
  - `GET /api/v1/admin/weeks/{week_key}` (returns fixed-format `Lab Summary` + `Needs Your Input` + `earlier_open_requests` + `Member Updates` + clickable 4-week status dots)
  - `GET /api/v1/admin/months/{year_month}` (returns fixed-format lab monthly rollup including chronological `overall_updates`)
  - `PATCH /api/v1/admin/reports/{report_id}/seen` (records `seen_by_id`; independent of `request_resolved`)
  - `PATCH /api/v1/admin/reports/{report_id}/resolve` (records `resolved_by_id`; independent of `seen_by_admin`)
  - `POST /api/v1/admin/reports/{report_id}/feedback` (appends feedback row, sets `seen_by_admin = true` + `seen_by_id`; optional `also_resolve: bool` for the `Reply & Resolve` button)
  - `POST /api/v1/admin/weeks/{week_key}/remind` (records reminder for one or all missing tracked members)
- **Admin Analytics:**
  - `GET /api/v1/admin/analytics?weeks=8` (Weekly Status Matrix via `reporting_periods` + Active Projects overview)

---

## 8. Summary Engine (Fixed Structured Style in v1 · Phase 2 LLM Plug-in)

- **v1 Implementation (`backend/app/services/summary.py`):** 100% deterministic, zero-external-API structured summaries computed directly from PostgreSQL on read:
  - **Weekly `Lab Summary`:** Coverage ratio (`8 of 10 submitted`), status counts (`On Track` / `Slow` / `Need PI` / `Missing`), attention list for `Slow` reports (with clickable student links; open `Need PI` requests live in `Needs Your Input` plus a quiet earlier-week link), and per-project activity grouping from that week's `project_updates`.
  - **4-Week Student Context:** Clickable 4-week status dots (`W48 ● · W49 ● · W50 ● · W51 ▲`) + factual count (`4 of 4 submitted · 3 On Track, 1 Need PI`).
  - **Monthly Rollups (`Lab` & `Student`):** Submission coverage across the month's weeks, status breakdown, chronological `Overall Progress` entries, explicit project updates, and (for students) aggregated PI feedback.
  - **Project `Recent Summary`:** Direct update count over the last 4 weeks, current active stage(s), and latest contributor/week.
- **Phase 2 Optional LLM Upgrade:** Keeping all summary formatting behind `backend/app/services/summary.py` allows plugging in a domestic OpenAI-compatible LLM (**DeepSeek**, **Alibaba Qwen / DashScope**, or local **Ollama**) later with zero UI or core-schema changes—adding local name pseudonymization (`M1`, `M2`, ...), `<report>` prompt delimiters, `input_hash` caching in `ai_summaries`, and single-flight locks when enabled.

---

## 9. Project Directory Structure

Single monorepo under `/Users/rains/rainworkspace/1-ZJNU/labplatform` keeping the React (JavaScript) frontend, FastAPI (Python) backend, deployment scripts, and Docker files cleanly separated but deployable as one unit:

```text
labplatform/
├── frontend/                     # React 19 (JavaScript) + Vite + Tailwind CSS v4
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js            # Proxies /api/* → http://127.0.0.1:8000 in local dev
│   └── src/
│       ├── main.jsx
│       ├── App.jsx               # Top-level auth guard + Student / Admin view routing
│       ├── api/                  # Thin fetch() wrappers grouped by domain
│       ├── components/           # Shared UI (Header, Timeline, StatusPill, AccountMenu)
│       ├── pages/
│       │   ├── student/          # WeekWorkspace, MonthlySummary, ProjectBlueprint, OpenDirection
│       │   ├── admin/            # ReportsOverview, ProjectsManager, Analytics, LabSettings
│       │   └── shared/           # SignIn, AccountSettings
│       ├── styles/               # Tailwind v4 entry + design tokens from labwebsite-revision
│       └── __tests__/            # Vitest + React Testing Library UI behavior tests
│
├── backend/                      # Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic
│   ├── pyproject.toml
│   ├── entrypoint.sh             # Runs alembic upgrade head → exec uvicorn --workers 1
│   ├── alembic.ini
│   ├── alembic/
│   │   └── versions/             # Auto-generated schema migration scripts
│   ├── tests/                    # pytest + httpx async API, auth, privacy, & calendar test suite
│   └── app/
│       ├── main.py               # FastAPI app, API routers, static SPA mount in production
│       ├── config.py             # Reads .env (DATABASE_URL, APP_ORIGIN, COOKIE_SECURE, FORWARDED_ALLOW_IPS, etc.)
│       ├── database.py           # Async SQLAlchemy engine + session factory
│       ├── models/               # SQLAlchemy ORM tables (users, reporting_periods, projects, reports, directions, audit)
│       ├── schemas/              # Pydantic request/response contracts
│       ├── routers/              # Endpoint handlers (auth, me, projects, directions, admin)
│       ├── services/             # Business logic (summary.py, reports.py, projects.py, auth.py, audit.py, calendar.py)
│       └── cli.py                # One-off commands: create-admin, seed-demo, audit
│
├── scripts/
│   ├── deploy.sh                 # Build versioned image → pre-deploy pg_dump → stream over SSH → restart app (plus --bootstrap-base)
│   ├── rollback.sh               # Switch app back to a previous image tag (+ optional pre-deploy DB restore)
│   ├── backup-db.sh              # Daily pg_dump + ./data/avatars archive with retention (30 daily / 12 monthly)
│   └── pull-backup.sh            # Pull compressed DB + avatar backup off-VPS to local machine
│
├── prototype/                    # Interactive HTML prototypes (visual & UX reference)
├── docs/                         # Design specifications and implementation plans
├── Dockerfile                    # Multi-stage: builds frontend/ (with @fontsource fonts) → Python runtime
├── docker-compose.yml            # Stage 1 Ubuntu LAN staging (app + postgres)
├── docker-compose.dev.yml        # Local Mac dev override (exposes 127.0.0.1:5432 for host uvicorn)
├── docker-compose.prod.yml       # Stage 2 VPS production (caddy + app + postgres, zero host :8000 bind)
├── Caddyfile                     # 3-line auto-HTTPS config mounted into Caddy container
├── .env.example                  # Documented environment variable template
└── README.md
```

**Local Development vs. Production Runtime:**
- **Local Dev (2 terminal processes + local DB container):** `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres` (binding `127.0.0.1:5432:5432` only in dev), `uvicorn app.main:app --reload --port 8000` (inside `backend/`), and `npm run dev` (inside `frontend/` on `:5173`, with `vite.config.js` proxying `/api/*` to `http://127.0.0.1:8000`).
- **Stage 1 Staging (2 containers on Ubuntu laptop):** `docker compose up -d` (`app` + `postgres` on LAN port `8000`).
- **Stage 2 Production (3 containers on VPS):** `docker compose -f docker-compose.prod.yml up -d` (`caddy` + `app` + `postgres` on a private Docker bridge network, exposing only `80`/`443` on Caddy).

---

## 10. Deployment & Network Architecture

```mermaid
flowchart LR
    Browser["Student / PI Browser (No Extra Apps)"] -->|"HTTPS (443)"| Caddy["Docker: caddy (Auto-HTTPS)"]
    Caddy -->|"Docker Internal (app:8000)"| App["Docker: app (FastAPI + Static SPA)"]
    App -->|"Docker Internal (postgres:5432)"| PG["Docker: postgres (PostgreSQL 16)"]
    App -.->|"Optional Phase 2 (Pseudonymized)"| LLM["Domestic LLM API (DeepSeek / Qwen / Ollama)"]
```

### 10.1 Container & Port Isolation
All services run on a dedicated Docker bridge network (`labplatform_internal`, fixed subnet e.g. `172.28.0.0/24`):
1. **`postgres` container (`postgres:16-alpine`, zero host port exposure in prod):** Attached only to `labplatform_internal` with a `pg_isready` healthcheck (`depends_on: { postgres: { condition: service_healthy } }`). Data lives in `./data/pgdata`, backed up daily along with `./data/avatars` via `./scripts/backup-db.sh` (30 daily + 12 monthly retention) and synced off-VPS via `./scripts/pull-backup.sh`.
2. **`app` container (zero host port exposure in prod):** Container `entrypoint.sh` runs `alembic upgrade head` cleanly before `exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-172.28.0.0/24}"`. Because `FORWARDED_ALLOW_IPS` matches `labplatform_internal`'s subnet, `X-Forwarded-For` and `X-Forwarded-Proto` from Caddy are trusted accurately (fixing the Docker bridge `127.0.0.1` pitfall). Stores uploaded WebP avatars in `./data/avatars`.
3. **`caddy` container (`caddy:2-alpine`, Stage 2 production only):** Publishes only `80:80` and `443:443`, auto-provisions & renews Let's Encrypt TLS certificates, and proxies directly to `app:8000` over `labplatform_internal` (zero host port `8000` exposed).

### 10.2 Two-Stage Hosting Path (Zero School IT, Zero Member Apps)
Controlled purely via compose file + `.env` (`COOKIE_SECURE`, `APP_ORIGIN`, `DOMAIN`) with zero code changes between stages:

- **Stage 1 — Local Ubuntu Server Test Laptop (Staging / Verification, ¥0):**
  - Uses `docker-compose.yml` (`app` + `postgres`, binding `0.0.0.0:8000:8000`) with `COOKIE_SECURE=false` and `APP_ORIGIN=http://<ubuntu-lan-ip>:8000`.
  - Deploy over local Wi-Fi with `./scripts/deploy.sh` and verify the full stack from any device on your LAN.
- **Stage 2 — Single Linux VPS for Lab Rollout (Recommended Production):**
  - Uses `docker-compose.prod.yml` (`caddy` + `app` + `postgres`) on one Ubuntu VPS (1–2 vCPU, 2 GB RAM)—no extra NAS machine to tune, no school IT authorization, and **zero apps for students or the PI to install**.
  - Firewall (`ufw`) allows only ports `22` (SSH), `80`, and `443`. Set `COOKIE_SECURE=true`, `DOMAIN=lab.yourdomain.com`, and `APP_ORIGIN=https://lab.yourdomain.com`.
  - **Bundled `Caddyfile` (automatic SSL renewal):**
    ```caddyfile
    {$DOMAIN} {
        reverse_proxy app:8000
    }
    ```
  - **Domain & ICP choice:**
    - *Overseas VPS (HK / SG / JP):* Point a low-cost personal domain (~¥30–¥60/yr, e.g. `.com`/`.org`/`.top`) to the VPS IP → instant HTTPS with **zero ICP filing**. *(Avoid `duckdns.org` as it is frequently flaky/throttled on China campus networks.)*
    - *Mainland China VPS (Aliyun / Tencent Cloud):* Point a personal domain after completing free personal ICP filing (个人备案, ~1–2 weeks).
- **Optional Future Move to Lab Synology NAS:** Because state lives solely in PostgreSQL (`pg_dump`) and `./data/avatars`, migrating onto a lab NAS later requires zero application changes.

### 10.3 China-Friendly Update, Logging, & Rollback Workflow (Zero GitHub / Docker Hub Needed on Server)
- **One-Time Base Image Bootstrap (`./scripts/deploy.sh --bootstrap-base`):** On Mainland VPS servers that cannot pull `postgres:16-alpine` or `caddy:2-alpine` from Docker Hub, streams those two base images once over SSH from the developer's Mac (or pulls from an Aliyun ACR mirror).
- **Primary Deploys (`./scripts/deploy.sh`):** Parameterized by `.env.deploy` (`DEPLOY_HOST`, `DEPLOY_DIR`, `DEPLOY_PLATFORM` — `linux/amd64` or `linux/arm64`, `COMPOSE_FILE`):
  1. Build a timestamp-tagged image locally on the developer's Mac (`labplatform:<YYYYMMDD-HHMM>`, also tagged `latest`) via `docker buildx build --platform "$DEPLOY_PLATFORM" --load`.
  2. Stream the compressed image over SSH (`docker save labplatform:<tag> | gzip | ssh "$DEPLOY_HOST" "gunzip | docker load"`), retaining the last 3 release tags on the server.
  3. Automatically run a pre-migration `pg_dump` snapshot on the server (`./backups/pre-deploy-<tag>.sql.gz`) before restarting the `app` container (`APP_IMAGE_TAG=<tag> docker compose -f "$COMPOSE_FILE" up -d app`), leaving PostgreSQL untouched (~2s restart), then ping `GET /api/v1/health` to verify the container booted cleanly and connected to PostgreSQL.
- **Fast Rollback (`./scripts/rollback.sh <tag>`):** Switches `app` back to a previously loaded image tag in seconds (with an optional `--restore-db` flag to restore `./backups/pre-deploy-<tag>.sql.gz` if a schema migration also needs reversing).
- **Application & Audit Logs:** Backend emits structured request/error logs to `stdout` (rotated by Docker's json-file log driver, viewable via `docker compose logs app`), while all domain mutations are recorded in PostgreSQL `audit_logs` (`before_json` / `after_json`).
- **Optional Alternative:** Push prebuilt images to **Alibaba Cloud ACR Personal Edition (Hangzhou, free)** so the server can `docker compose pull` domestically without streaming from the developer's laptop.

---

## 11. Testing & Verification Strategy

Verification runs in three layers alongside implementation so every security, privacy, and workflow rule in this spec is proven before deployment:

1. **Backend API & Domain Tests (`backend/tests/` — `pytest` + `httpx.AsyncClient` against a real test PostgreSQL database):**
   - **Auth, CSRF, & Security:** Email normalization, login/logout, `must_change_password` enforcement, `Origin` CSRF validation on all mutations, `(client_ip, email)` login rate limiting, Admin `Reset Password` & deactivation revoking active sessions, and last-admin / self-lockout protection.
   - **Authorization & Privacy Matrix:** Alumni read-only limits (allowed on own reports/projects/export; `403` on writes, `scope=all`, Open Directions, and Admin endpoints); per-report `share_with_teammates` filtering (teammates never receive unshared `Overall Progress`, `blocker_text`, or `PI Feedback`); lab-wide read-only project browsing (`scope=all` never exposes edit actions or teammates' `Overall Progress`); Admin B blocked from Admin A's `PRIVATE` directions; non-members blocked from submitting `project_updates` on projects they do not belong to.
   - **Workflows, Temporal Math, & Data Integrity:** `Seen` ≠ `Resolve` independence, smart-reset on post-review edits (minor edit preserves `Seen` with `Edited` tag; `Need PI` switch or `blocker_text` edit reopens request and clears `Seen`), empty `overall_text` / empty `Need PI` blocker rejection, `reporting_periods` historical denominators across toggles/reactivation/alumni, ISO-8601 53-week boundaries (`2026-W53`) & Thursday `bucket_year_month`, non-destructive `demote` / `promote` & `ON DELETE SET NULL` stage snapshots, hard-delete rejection (`409`) when a project has logged updates, Pillow `256×256` WebP avatar re-encoding (rejecting `.svg` & oversized files), `http(s)://` reference URL validation, deterministic fixed-format `Lab Summary` / monthly rollups, and `audit_logs` capturing `before_json` / `after_json`.
2. **Frontend UI Behavior Tests (`frontend/src/__tests__/` — `Vitest` + React Testing Library):**
   - **Student View:** `Need PI` reveals blocker input; `Share with project teammates` toggle updates payload; `+ Log in W51` mounts/removes adaptive project update cards; Alumni view renders read-only with Save/Edit actions hidden; reminder notice displays for reminded weeks.
   - **Admin View:** Marking a report `Seen` never removes an open item from `Needs Your Input`; `Resolve` / `Undo` operates independently; clicking a `Lab Summary` student link or 4-week status dot expands and highlights the matching row; `Reply` vs. `Reply & Resolve` dispatch the right flags.
3. **End-to-End & Deployment Smoke Verification:**
   - **Seeded Live Walkthrough:** `python -m app.cli seed-demo` loads the prototype lab dataset for real-browser verification of full cross-role flows (Student submits `Need PI` → Admin reviews, sees fixed `Lab Summary`, replies, resolves → Student sees PI feedback → Admin toggles Alumni read-only & tests history export).
   - **Build & Deploy Health Check:** `npm run build` (verifying zero external font CDN URLs in `dist/`), `docker compose` boot check, and automated `GET /api/v1/health` verification at the end of `./scripts/deploy.sh` (with `./scripts/rollback.sh` verified on the Ubuntu test laptop before VPS rollout).

---

## 12. What Is Left to the Builder

- Password hashing (`argon2` / `bcrypt`) and concrete rate-limit window parameters (e.g., 10 attempts / 15 min per `(client_ip, email)`).
- Initial CLI bootstrap command (`python -m app.cli create-admin`), optional demo seed script matching the prototype dataset (`seed-demo`), and `audit` inspection helper.
- Clean React component architecture and client-side state management (keeping UI copy easy to extract for future Chinese i18n).
