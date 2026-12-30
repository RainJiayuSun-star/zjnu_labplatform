# ZJNU Lab Platform — UX & Reliability Refinement Plan (v1.1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve every reliability, trust, visual-clutter, responsive-layout, accessibility, and workflow finding identified across the live browser UX audit (`docs/reviews/2026-12-30-student-admin-ux-review.md`) and codebase UX review so Student check-ins stay calm and under 2 minutes and Admin oversight works cleanly in ~60 seconds.

**Architecture:** Builds cleanly on the existing FastAPI + PostgreSQL 16 + React 19 (JavaScript) + Tailwind v4 stack on `master`. Backend adjustments align Student timeline/monthly obligations with `reporting_periods`, derive project progress automatically from `project_stages`, structure `Lab Summary` / `Team & Recent Notes` / `Monthly Summary` without duplicated prefixes or text, and expose earlier-week unresolved PI request links. Frontend changes eliminate React `StrictMode` fetch stalls, add account-scoped draft protection, restore balanced sticky 3-column desktop and compact mobile layouts, remove visual clutter (read-first stage lists, removed manual progress slider, removed disabled Phase 2 buttons), and guard consequential Admin actions with clear confirmations.

**Tech Stack:** Python 3.12 (`uv`), FastAPI, SQLAlchemy 2 (async), PostgreSQL 16, `pytest`; React 19 (plain JavaScript `.jsx`/`.js`), Vite 6, Tailwind CSS v4, React Router v7, Vitest + React Testing Library; Docker Compose.

**Spec & Review Inputs:**
- `docs/superpowers/specs/2026-12-29-labplatform-design.md`
- `docs/reviews/2026-12-30-student-admin-ux-review.md` (`R01`–`R20`, `D01`–`D03`)

## Global Constraints

- **Preserve ratified domain invariants:** `Seen` and `Resolve` remain strictly independent; students' original wording stays visible; optional project detail stays optional; explicit privacy boundaries (`share_with_teammates`, private `blocker_text`/`PI Feedback`, Alumni read-only history) stay intact; deterministic summaries remain LLM-free in v1.
- **Ratified v1.1 product calls:**
  - **Stage-led project progress (`R10`):** Derive `progress_value` deterministically from `project_stages` (`DONE = 1.0`, `ACTIVE = 0.4`, `PLANNED = 0.0`, clamped `[12, 95]` for `ACTIVE` projects, `100` for `COMPLETED`, baseline `15` when 0 stages) and remove the manual progress slider from Student & Admin UI.
  - **3-column Student desktop workspace (`R08`/`R18`):** Keep the 3-column desktop layout with balanced sticky tracks (`lg:grid-cols-[232px_minmax(0,1fr)_256px] xl:grid-cols-[248px_minmax(0,1fr)_288px]`), add an in-form `+ Add project update` picker, and use a compact mobile week selector above the form.
  - **Weekly `Needs Your Input` + quiet earlier-week link:** Keep `Needs Your Input` scoped to the selected week, plus render a quiet 1-line link when earlier weeks still have unresolved `NEED_PI` requests (`e.g., "1 unresolved request from earlier weeks: W51 →"`).
  - **No disabled Phase 2 UI clutter (`R19`):** Remove disabled `"WeChat (Phase 2)"` buttons from live Sign-in and Account Settings (keep WeChat in docs only).
- **Positive UX principles (`D01`):** One clear primary action per task; no green "Saved/Logged" state before server persistence; distinct loading/empty/error states with local retry; meaningful audience labels; keyboard-accessible controls with visible focus rings and readable hit targets; plain JavaScript only; zero external CDN references.

## Review Focus

1. **React `StrictMode` mount-cleanup-replay in dev (`R01`):** Rendering Admin `ReportsOverview` and `ProjectsManager` inside `<StrictMode>` must complete their initial timeline/projects fetch and never stall on `"Loading..."`. *(Pinned in Task 2 & Task 4)*
2. **Alumni & non-reporting Admin timeline/monthly obligations (`R03`):** Alumni accounts and `participates_in_reports = false` Admins must see zero `Due Fri`/`Missing` tags outside their `reporting_periods`, and Alumni landing on `/student/weeks` must land on their latest submitted report (not an empty current week). *(Pinned in Task 1 & Task 3)*
3. **Account-scoped draft protection & truthful `+ Log` state (`R02`, `R06`):** Switching from a dirty week to a project blueprint and back preserves typed text in `sessionStorage` scoped by `user.id`, clears on save and logout, never shows `✓ Saved` before server persistence, and never leaks drafts across two users on the same browser. *(Pinned in Task 3)*
4. **Temp password handoff under roster-refresh failure (`R05`):** If `POST /api/v1/admin/users` succeeds and the follow-up `GET /api/v1/admin/users` fails, `TempPasswordModal` must still open immediately with the returned one-time password while surfacing the roster refresh error separately. *(Pinned in Task 5)*
5. **Stage-led progress consistency & deduplicated team activity (`R10`, `R11`):** Updating stages (`DONE`/`ACTIVE`/`PLANNED`) or marking a project `COMPLETED` must immediately recompute `progress_value` server-side; identical text logged in the same member/week as both a `project_update` and `Overall Progress` must not appear duplicated in `Team & Recent Notes`. *(Pinned in Task 1 & Task 5)*

---

## File Map

- **Backend (`backend/`):** `app/services/projects.py`, `app/services/reports.py`, `app/services/summary.py`, `app/routers/projects.py`, `app/routers/admin_reports.py`, `app/schemas/{projects,reports,admin}.py`, `tests/{test_projects_and_directions,test_reports_summary_analytics}.py`
- **Frontend Shared (`frontend/src/`):** `App.jsx`, `api/client.js`, `context/AuthContext.jsx`, `components/{Header,AccountMenu,Timeline,StatusPill,ProjectCard,ProjectSections,ConfirmDialog}.jsx`, `pages/shared/{SignInPage,AccountSettingsPage}.jsx`
- **Frontend Student (`frontend/src/pages/student/`):** `StudentLayout.jsx`, `WeekWorkspace.jsx`, `StudentRightRail.jsx`, `StudentMonthlySummary.jsx`, `ProjectBlueprint.jsx`, `NewProjectForm.jsx`, `OpenDirectionDetail.jsx`, `utils/drafts.js`
- **Frontend Admin (`frontend/src/pages/admin/`):** `ReportsOverview.jsx`, `ProjectsManager.jsx`, `AnalyticsPage.jsx`, `LabSettingsPage.jsx`
- **Frontend Tests:** `frontend/src/__tests__/{auth_and_account,student_view,admin_view}.test.jsx`
- **Docs:** `README.md`, `docs/superpowers/specs/2026-12-29-labplatform-design.md`

---

### Task 1: Backend Alignments — Period-Aware Student Timeline, Stage-Led Progress, Clean Summaries, Earlier Requests & Overall Monthly Recaps

**Files:**
- Modify: `backend/app/services/projects.py`, `backend/app/routers/projects.py`, `backend/app/schemas/projects.py`
- Modify: `backend/app/services/reports.py`, `backend/app/services/summary.py`, `backend/app/schemas/reports.py`, `backend/app/schemas/admin.py`
- Test: `backend/tests/test_projects_and_directions.py`, `backend/tests/test_reports_summary_analytics.py`

**Interfaces:**
- Produces:
  - `compute_stage_progress(stages: Sequence[ProjectStage], status: ProjectStatus) -> int` (`app.services.projects` — `100` if `COMPLETED`, `15` if no stages, else `round(clamp(12, 95, 100 * (done + 0.4 * active) / total))`); auto-applied on create, `PUT /stages`, `PATCH /projects/{id}` status transition, and direction promotion.
  - `TeamNotesGroup` / structured fields on `ProjectDetailOut`: `explicit_updates` (each with `week_key`, `week_start`, `week_year`, `author_name`, `stage_label`, `body_text`), `general_context` (collaborators' non-duplicate `Overall Progress` notes separated cleanly from explicit updates), `has_more_explicit: bool`, `has_more_general: bool` (keeping `team_notes` backwards-compatible if helpful or replacing cleanly and updating frontend in Task 5).
  - `StudentTimelineOut`: adds `default_week_key: str` (latest submitted week for Alumni or current week for active users), `tenure_end_year: int | None` (`deactivated_at.year` for Alumni, `None` for active), and `TimelineWeekItem.expected: bool` (computed from user's `reporting_periods`; `due_tag` is `None` for unsubmitted weeks where `expected == False` and `week_start <= current_week.week_start`).
  - `LabSummaryOut` (`summary.py`): `attention_items` split cleanly or exclude open `NEED_PI` duplicates; `summary_text` no longer duplicates `project_title` or `"Need PI: "`/`"Slow: "` prefixes; `AdminWeekOverviewOut` adds `earlier_open_requests: list[EarlierOpenRequestOut]` (`week_key`, `week_start`, `week_end`, `open_count`, `member_names`) for all weeks `< week_key` with unresolved `NEED_PI`.
  - `StudentMonthSummaryOut` & `AdminMonthSummaryOut`: add `overall_updates` (chronological list of original `Overall Progress` entries for that month with `week_key`, `user_id`, `user_name`, `status`, `request_resolved`, `overall_text`) and honest `project_logs` naming; student monthly `missing` counts only `expected == True` elapsed weeks from `reporting_periods`.

- [ ] **Step 1: Write failing backend tests covering `R03`, `R09`, `R10`, `R11`, `R12` and cross-week open requests**

Add tests in `test_projects_and_directions.py` and `test_reports_summary_analytics.py`:
1. `test_stage_led_progress_auto_recomputes_on_stage_and_status_changes` (creating project with 1 active stage computes baseline progress; marking 2 of 4 stages `DONE` and 1 `ACTIVE` updates `progress_value` to `60`; marking `COMPLETED` sets `100`; reopening recomputes from stages).
2. `test_team_notes_separates_explicit_and_general_and_deduplicates_same_text` (**Review Focus #5**: explicit `project_updates` and collaborator `Overall Progress` returned in distinct sections with `week_year`, bounded recent limit, and identical text in same `(user_id, week_key)` excluded from `general_context`).
3. `test_student_timeline_and_monthly_respect_reporting_periods_for_alumni_and_non_reporting_admin` (**Review Focus #2**: Alumni gets `expected=False` & `due_tag=None` on post-departure weeks, `default_week_key` points to their latest submitted report, `tenure_end_year` set; non-reporting Admin sees `expected=False` and `missing=0` on student monthly summary).
4. `test_admin_week_overview_surfaces_earlier_open_requests_and_clean_summary_text` (an unresolved `NEED_PI` in `W51` appears in `W52`'s `earlier_open_requests`; `Lab Summary` `project_activity[].summary_text` does not repeat `project_title`; `attention_items` does not repeat `"Need PI: "`/`"Slow: "` prefixes or include resolved items).
5. `test_monthly_summaries_include_chronological_overall_updates_for_overall_only_reporters` (a student submitting 2 overall-only reports with 0 project updates gets both entries in `overall_updates` on `/me/months/{ym}` and `/admin/months/{ym}`).

- [ ] **Step 2: Run targeted pytest to confirm RED**

Run: `cd backend && uv run pytest tests/test_projects_and_directions.py tests/test_reports_summary_analytics.py -k "stage_led or team_notes_separates or respect_reporting_periods or earlier_open_requests or overall_only_reporters" -v`
Expected: FAIL on missing functions/fields.

- [ ] **Step 3: Implement backend service, schema, and router updates**

Update `services/projects.py`, `routers/projects.py`, `schemas/projects.py`, `services/reports.py`, `services/summary.py`, `schemas/reports.py`, `schemas/admin.py`. Update `seed-demo` in `cli.py` if needed so seeded project `progress_value` matches `compute_stage_progress`. Ensure zero warnings and clean audit snapshots.

- [ ] **Step 4: Run full backend test suite**

Run: `cd backend && uv run pytest -v`
Expected: All tests PASS with **0 warnings**.

- [ ] **Step 5: Commit**

```bash
git add backend/
git commit -m "feat: align student reporting periods, derive stage-led progress, and enrich summaries"
```

---

### Task 2: Frontend Reliability — React `StrictMode` Fix, Honest Error/Retry States & Clean Shared Chrome

**Files:**
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx` (StrictMode-safe timeline effect)
- Modify: `frontend/src/pages/admin/ProjectsManager.jsx` (StrictMode-safe initial fetch effect)
- Modify: `frontend/src/pages/student/StudentLayout.jsx` (surface project/direction load errors + retry instead of swallowing into fake empty states)
- Modify: `frontend/src/api/client.js`, `frontend/src/context/AuthContext.jsx` (global `401` session-expired notification event without discarding form text; surface non-401 startup error with Retry)
- Modify: `frontend/src/components/Header.jsx`, `frontend/src/components/AccountMenu.jsx`, `frontend/src/components/Timeline.jsx`, `frontend/src/components/ProjectCard.jsx`
- Modify: `frontend/src/pages/shared/SignInPage.jsx`, `frontend/src/pages/shared/AccountSettingsPage.jsx`
- Create: `frontend/src/components/ConfirmDialog.jsx` (reusable accessible confirmation dialog / inline-confirm helper with Escape & focus handling for Tasks 3–5)
- Test: `frontend/src/__tests__/auth_and_account.test.jsx`, `frontend/src/__tests__/admin_view.test.jsx`

**Interfaces:**
- Produces:
  - `ConfirmDialog` (`frontend/src/components/ConfirmDialog.jsx` — props: `open`, `title`, `description`, `confirmLabel`, `confirmVariant` (`'danger'|'primary'`), `busy`, `onConfirm`, `onCancel`; traps Escape, restores focus, auto-focuses primary/cancel button safely).
  - `Header`: shows compact short title `ZJNU NeuroLab` on `<sm` screens, shows a quiet `"Back to Admin View"` pill when an active Admin visits `/student/*`, hides redundant Alumni `"Download my history →"` link when already on `/account`.
  - `AccountMenu`: explicit `aria-label={`Account menu for ${user.name}`}` so small-screen trigger always has an accessible name.
  - `Timeline`: supports `loading`, `error`, `onRetry`, `emptyMessage`; renders plain text year (`2026`) when `yearOptions.length === 1`; adds `aria-current="page"` on active week/month; supports compact mobile week selector trigger (`mobileSummaryLabel` + collapsible history).
  - `SignInPage` & `AccountSettingsPage`: zero disabled `"WeChat (Phase 2)"` buttons or `"Phase 2"` copy; `AccountSettingsPage` defers `URL.revokeObjectURL` briefly for Safari compatibility.

- [ ] **Step 1: Write failing tests reproducing `R01` under `<StrictMode>`, `R16`, `R17`, `R18`, `R19`**

Add tests verifying:
1. **Review Focus #1 (`R01`):** Wrapping Admin `ReportsOverview` and `ProjectsManager` in `<StrictMode>` completes initial loading and renders the `Lab Summary` and active project list (never stuck on `Loading...`).
2. `SignInPage` and `AccountSettingsPage` contain zero `"WeChat"` / `"Phase 2"` disabled buttons; `AccountMenu` trigger has an accessible name even when display name is visually hidden.
3. Active Admin on `/student/weeks` sees a `"Back to Admin View"` navigation link in `Header`; `Timeline` with 1 year renders static text instead of a `<select>` and shows an inline error + `Retry` button when `error` is passed.
4. `ConfirmDialog` invokes `onCancel` on `Escape` and `onConfirm` on confirm click.

- [ ] **Step 2: Run targeted Vitest tests to verify RED**

Run: `cd frontend && npm test -- --run src/__tests__/auth_and_account.test.jsx src/__tests__/admin_view.test.jsx`
Expected: FAIL on `<StrictMode>` loading stall and new chrome assertions.

- [ ] **Step 3: Implement StrictMode-safe effects, error/session-expiry recovery, `ConfirmDialog`, and shared chrome refinements**

In `ReportsOverview.jsx` and `ProjectsManager.jsx`, remove premature ref marking before `await` resolves (only record `loadedYearRef` / `listFetchedRef` *after* a non-cancelled response resolves, or use `AbortController` / per-effect cleanup without suppressing replayed mounts). In `StudentLayout.jsx`, expose `projectsError` / `directionsError` with retry handlers instead of swallowing errors. In `client.js` / `AuthContext.jsx`, emit a lightweight custom event (`labplatform:session-expired`) on `401` for non-auth endpoints showing a non-destructive `"Your session expired — sign in again"` banner so active form text is preserved.

- [ ] **Step 4: Run frontend test suite and build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: All frontend tests PASS and build succeeds with zero CDN references.

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "fix: resolve StrictMode loading stalls, surface load errors, and polish shared chrome"
```

---

### Task 3: Student Weekly Check-in — Draft Protection, Truthful Saved State, Clear Privacy Switch, Responsive Layout & Monthly Recap

**Files:**
- Create: `frontend/src/utils/drafts.js` (account-scoped `sessionStorage` draft store keyed by `labplatform_draft:<userId>:<weekKey>`, with `loadDraft`, `saveDraft`, `clearDraft`, `clearAllDraftsForUser`)
- Modify: `frontend/src/context/AuthContext.jsx` (clear drafts for user on `logout`)
- Modify: `frontend/src/pages/student/StudentLayout.jsx`, `frontend/src/pages/student/WeekWorkspace.jsx`, `frontend/src/pages/student/StudentRightRail.jsx`, `frontend/src/pages/student/StudentMonthlySummary.jsx`, `frontend/src/pages/student/OpenDirectionDetail.jsx`, `frontend/src/pages/student/NewProjectForm.jsx`
- Test: `frontend/src/__tests__/student_view.test.jsx`

**Interfaces:**
- Consumes: Task 1's `default_week_key`, `tenure_end_year`, `week.expected`, `overall_updates`; Task 2's `Timeline` loading/error/mobile props and `ConfirmDialog`.
- Produces:
  - Account-scoped draft persistence (`utils/drafts.js`) + `Unsaved changes` / `Saved <time>` indicator + `beforeunload` warning when dirty.
  - Real compact toggle switch (`Share with teammates`) with clear persistent scope caption explaining: overall update audience (`Admins only` vs `Project teammates`), project-tagged notes are visible to that project's team, and PI blocker/feedback stays strictly private (`R15`).
  - Truthful right-rail + in-form project logging (`R06`, `R08`): `+ Add project update` button directly inside `WeekWorkspace` (works on phones & desktop without hunting right rail); right rail distinguishes `"In draft"` (added to unsaved form) from `"✓ Saved in Wxx"` (actually persisted on backend); clicking either scrolls to, highlights (`.row-highlight`), and focuses that block's textarea.
  - Balanced sticky 3-column desktop grid (`lg:grid-cols-[232px_minmax(0,1fr)_256px] xl:grid-cols-[248px_minmax(0,1fr)_288px]`) + compact mobile week switcher above the form (`R08`).
  - Timeline prioritizes unresolved `NEED_PI` ahead of `SEEN` (`R07`); shows zero `Due Fri`/`Missing` outside `expected` periods; Alumni lands on `default_week_key`, hides empty `Active Projects`, auto-expands `Completed Projects`, and displays `{joinedYear} – {tenureEndYear || 'Alumni'}` (`R03`).
  - `WeekWorkspace`: auto-growing textareas with `focus-within:border-[#9fb0c7]` card highlight, persistent visible label above 2-row `Need PI` blocker textarea, inline field-level error cues that clear on edit, anchored Save bar right below the form (no `justify-between` gap), single `Resolved` badge (no duplicate on read-only `NEED_PI`).
  - `StudentRightRail`: calmer `bg-[#fcfcfd]` + subtle `Read-only` pill on `Other Lab Projects`; `StudentMonthlySummary`: renders chronological `Overall Progress` entries with week links alongside honest `"Project Updates"` list and PI feedback (`R12`).

- [ ] **Step 1: Write failing Student View tests covering `R02`, `R03`, `R06`, `R07`, `R08`, `R12`, `R15`**

Add tests in `frontend/src/__tests__/student_view.test.jsx`:
1. **Review Focus #3 (`R02`, `R06`):** Typing in `Overall Progress` + clicking `+ Add project update` shows `"Unsaved changes"` and `"In draft"` (NOT `"✓ Logged"` / `"✓ Saved"`); navigating to a project blueprint and returning restores the typed draft from `sessionStorage`; saving switches to `"✓ Saved"` and clears the draft; signing out clears drafts so another user sees none.
2. **Review Focus #2 (`R03`):** Alumni landing on `/student/weeks` redirects to `default_week_key`, sees no `Due Fri`/`Missing` tags on post-departure weeks, sees `Completed Projects` auto-expanded, and footer shows `{joinedYear} – 2026` (never `Present`).
3. **`R07`:** An unresolved `NEED_PI` week marked `seen_by_admin: true` renders `Need PI` (not `Seen`) in the Student Timeline.
4. **`R12` & `R15`:** `StudentMonthlySummary` renders chronological `Overall Progress` entries even when `project_updates` is empty; `WeekWorkspace` renders the toggle switch with explicit audience scope caption and persistent blocker field label.

- [ ] **Step 2: Run targeted Vitest tests to verify RED**

Run: `cd frontend && npm test -- --run src/__tests__/student_view.test.jsx`
Expected: FAIL on new assertions.

- [ ] **Step 3: Implement `utils/drafts.js` and Student View refinements**

Keep `OpenDirectionDetail.jsx` clean too (merge duplicate green status notices into one line, clear notice on edit, avoid `'Lab Admin'` flash before directory resolves) and `NewProjectForm.jsx` (use placeholder `'e.g., Literature Review'` instead of hardcoded default value, no silent `progress_value: 15`).

- [ ] **Step 4: Run frontend test suite and build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: All frontend tests PASS and build succeeds.

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "feat: add student draft protection, truthful saved state, responsive layout, and monthly overall recap"
```

---

### Task 4: Admin Reports Triage, Cross-Week Request Link, Honest Reminders & Analytics Polish

**Files:**
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx`
- Modify: `frontend/src/pages/admin/AnalyticsPage.jsx`
- Modify: `frontend/src/components/StatusPill.jsx` (mute `Need PI` KPI count color when `open_need_pi === 0`; add subtle non-color shape/symbol option for Analytics dots)
- Test: `frontend/src/__tests__/admin_view.test.jsx`

**Interfaces:**
- Consumes: Task 1's clean `Lab Summary` fields, `earlier_open_requests`, and `AdminMonthSummaryOut.overall_updates`.
- Produces:
  - `ReportsOverview`:
    - Non-repetitive `Lab Summary`: project title appears once per `Project Activity` item, no duplicate `"Need PI: "`/`"Slow: "` prefix, open `NEED_PI` owned cleanly by `Needs Your Input` (never triple-listed), and a quiet 1-line cross-week link (`"1 unresolved request from earlier weeks: W51 →"`) when `earlier_open_requests.length > 0`.
    - Calm empty state on `Draft` / 0-submission weeks (no 4 zero KPI boxes, no `Remind` buttons).
    - Single clear `Seen` / `✓ Seen` toggle per row (removed duplicate `Mark Seen` inside reply composer), `"Edited since seen by <name>"` note inside expanded drawer, disabled `Send Reply` / `Reply & Resolve` when draft is empty + local inline error below textarea (not only at top of page).
    - Honest `"In-app reminder"` copy (`Remind (in-app)` / `In-app reminder sent`, disclosing no email/WeChat sent), disabled already-sent per-row button, and `Remind All (K)` counting only un-reminded missing members (`"All missing reminded"` when `K === 0`).
    - `scroll-mt-20` on `#member-row-*`, strip consumed `?expand=` query param via `replace`, clean `MonthlyRollupView` displaying chronological `overall_updates` and removing the duplicate week-links row above `Weekly Breakdown`.
  - `AnalyticsPage`:
    - Capped at `max-w-5xl mx-auto`, sticky `Member` column (`sticky left-0 bg-white`), `—` when `expectedCount === 0` (fixing `0 / 8`), `— Not expected` in legend, subtle non-color visual cues on status dots (e.g., triangle/ring/fill/dash), clickable week headers with date tooltips linking to `/admin/reports/:wk`, clear `Last 4 weeks` label and `2 updates · W51` unit on `Active Projects`, and actionable empty-state links.

- [ ] **Step 1: Write failing Admin Reports & Analytics tests covering `R09`, `R12`, `R13`, `R14`, `R17` and cross-week requests**

Add tests in `frontend/src/__tests__/admin_view.test.jsx`:
1. `Lab Summary` renders each project title once (no `Title Title`), does not triple-list `NEED_PI`, and shows the quiet earlier-week unresolved request link (`W50 →`) navigating to `/admin/reports/2026-W50`.
2. Empty/`Draft` week hides zero KPI boxes and `Remind` buttons; `Send Reply` is disabled when empty; `Remind` displays `"In-app reminder"` wording and disables already-reminded rows; `Remind All` counts only un-reminded members.
3. `AnalyticsPage` renders `—` when `expectedCount === 0` (never `0 / 8`), includes `Not expected` in the legend, and renders `2 updates · W51` (never ambiguous `Updated W51 (2)`).
4. Admin `MonthlyRollupView` renders chronological `Overall Progress` entries without duplicating the week links above `Weekly Breakdown`.

- [ ] **Step 2: Run targeted Vitest tests to verify RED**

Run: `cd frontend && npm test -- --run src/__tests__/admin_view.test.jsx`
Expected: FAIL on new assertions.

- [ ] **Step 3: Implement `ReportsOverview.jsx`, `AnalyticsPage.jsx`, and `StatusPill.jsx` updates**

Also add unsaved `replyDrafts` protection (`beforeunload` when any non-empty reply draft exists) and highlight the active week dot inside the expanded 4-week strip.

- [ ] **Step 4: Run frontend test suite and build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: All frontend tests PASS and build succeeds.

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "feat: refine Admin Reports triage, cross-week request links, honest reminders, and Analytics clarity"
```

---

### Task 5: Stage-Led Projects, Calm Stage Edit Mode, Grouped Team Activity, Direction URLs & Safe Lab Settings

**Files:**
- Modify: `frontend/src/components/ProjectSections.jsx` (remove manual `ProjectProgressCard` slider; add calm `"Edit stages"` mode on `ProjectStagesSection`; inline confirmation on destructive stage/reference/collaborator removals; group `Team & Recent Notes` into explicit updates + secondary general context with year/source links & load-more; `<optgroup>` Students/Admins in invite picker; 2-row citation textarea + external `↗` icon + header edit affordance)
- Modify: `frontend/src/pages/student/ProjectBlueprint.jsx` (remove `ProjectProgressCard`, pass stage-led progress cleanly)
- Modify: `frontend/src/pages/admin/ProjectsManager.jsx` (remove `ProjectProgressCard`; read-only default on `COMPLETED`/`ARCHIVED` projects with `Reopen`; inline confirmation on `Mark Completed`/`Archive`; rename `"Open"` tab → `"Directions"`; standardize `"Only me"` label for `PRIVATE`; encode selected direction in `?tab=directions&direction=:id`; remember selected item per tab; group Interested Students first in Promote lead picker; dirty-draft guard on switches)
- Modify: `frontend/src/pages/admin/LabSettingsPage.jsx` (fix `R05` by opening `TempPasswordModal` immediately before independent roster refresh; add HTTP clipboard fallback + `"Copy login message"` + Escape/focus trap + dismiss confirm if not copied; separate read-only `Active`/`Alumni` badge from confirmed `Deactivate` / `Reset Password` actions via `ConfirmDialog` (`R04`); collapse `Add Lab Member` behind `+ Add Member`; dynamic `yearOptions`; persistent field labels; inline **Edit Member** form (`R20`); `navigate(-1)` back-link fallback)
- Test: `frontend/src/__tests__/admin_view.test.jsx`, `frontend/src/__tests__/student_view.test.jsx`

**Interfaces:**
- Consumes: Task 1's stage-led `progress_value` and structured `explicit_updates` / `general_context`; Task 2's `ConfirmDialog`.

- [ ] **Step 1: Write failing tests covering `R04`, `R05`, `R10`, `R11`, `R18`, `R20`**

Add tests in `admin_view.test.jsx` and `student_view.test.jsx`:
1. **Review Focus #4 (`R05`):** When `adminApi.createUser` succeeds and the follow-up `adminApi.listUsers` rejects, `TempPasswordModal` STILL opens immediately with the returned temporary password while showing a separate roster-refresh warning.
2. **`R04` & `R20`:** Clicking `Deactivate` or `Reset Password` opens `ConfirmDialog` naming the member and stating consequences (session revocation) before calling the API; `Add Lab Member` starts collapsed behind `+ Add Member`; clicking `Edit` on an existing member updates `degree_track`/`enrolled_year` via `adminApi.updateUser`; `yearOptions` derives from loaded users (not hardcoded `2023–2026`).
3. **`R10` & `R18`:** Neither `ProjectBlueprint` nor `ProjectsManager` renders a manual `<input type="range">` progress slider; `ProjectStagesSection` renders calm read-only rows until `"Edit stages"` is clicked; `COMPLETED` projects default to read-only in `ProjectsManager`; selecting an Open Direction updates `?tab=directions&direction=<id>` and restores selection on reload.
4. **`R11`:** `ProjectCollaborationSection` displays explicit project updates (with year `Dec 2026 · W53` and clickable week links) separately from general collaborator `Overall Progress` context.

- [ ] **Step 2: Run targeted Vitest tests to verify RED**

Run: `cd frontend && npm test -- --run src/__tests__/admin_view.test.jsx src/__tests__/student_view.test.jsx`
Expected: FAIL on new assertions.

- [ ] **Step 3: Implement `ProjectSections.jsx`, `ProjectBlueprint.jsx`, `ProjectsManager.jsx`, and `LabSettingsPage.jsx` refinements**

Preserve clean shared component reuse between Student and Admin views via `ProjectSections.jsx` and `ConfirmDialog.jsx`.

- [ ] **Step 4: Run full frontend test suite and build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: All frontend tests PASS and build succeeds with zero CDN references.

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "feat: switch to stage-led progress, calm project editing, grouped team notes, and safe Lab Settings"
```

---

### Task 6: Documentation Alignment (`D01`–`D03`), Full Verification Suite & Docker Image Refresh

**Files:**
- Modify: `README.md` (add concise Quickstart / Demo Accounts / Testing / Deployment section; align project summary copy with explicit-vs-general feed design)
- Modify: `docs/superpowers/specs/2026-12-29-labplatform-design.md` (update Status to `Implemented (v1.1 UX Refinement)`, update the 4 ratified product changes: stage-led progress, earlier-week open-request link, overall-only monthly recaps, WeChat removed from v1 live UI, and add Positive UX Principles from `D01`)

- [ ] **Step 1: Update `README.md` and `docs/superpowers/specs/2026-12-29-labplatform-design.md`**

Keep `docs/superpowers/plans/2026-12-29-labplatform-implementation.md` untouched as historical record; link the v1.1 refinement plan and UX review cleanly from `README.md`.

- [ ] **Step 2: Run full backend + frontend verification suites and rebuild `labplatform:latest`**

1. `cd backend && uv run pytest -v` (Expected: all PASS, **0 warnings**)
2. `cd frontend && npm test -- --run && npm run build` (Expected: all PASS, zero `fonts.googleapis.com` in `dist/`)
3. `bash -n backend/entrypoint.sh scripts/*.sh` (Expected: exit `0`)
4. `docker build --pull=false -t labplatform:latest .` (Expected: exit `0`, non-root `UID 1000`, zero `fonts.googleapis.com` in `/app/static`)

- [ ] **Step 3: Commit**

```bash
git add README.md docs/
git commit -m "docs: align README quickstart and design spec with v1.1 UX refinements"
```
