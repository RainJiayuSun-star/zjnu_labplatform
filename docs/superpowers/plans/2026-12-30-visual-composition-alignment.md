# Visual Composition Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the visual composition of all Admin, Student, and shared workspace pages with the balanced, centered layout of Admin `AnalyticsPage` (`max-w-* mx-auto space-y-6`), eliminating the dead right-side whitespace in `ProjectsManager`, `ReportsOverview`, and Student views.

**Architecture:** Extract a single shared layout convention (no heavy abstraction — consistent Tailwind utility classes across pages) anchored on `AnalyticsPage`'s centered composition. Replace fixed 12-column ultrawide-stretching sidebars in `ProjectsManager` and `ReportsOverview` with predictable fixed-track sticky sidebars matching `StudentLayout`, widen left-pinned detail panes from `max-w-3xl`/`max-w-4xl` to centered `max-w-5xl mx-auto w-full` (Admin) and `max-w-4xl mx-auto w-full` (Student), and apply matching `mx-auto` containers to all loading, error, and empty states so pages never jump horizontally during state transitions.

**Tech Stack:** React 19 (plain JS/JSX), Tailwind CSS v4, Vitest + React Testing Library, Vite 6.

**Spec:** `docs/superpowers/specs/2026-12-29-labplatform-design.md` (Section 2 `Positive UX Principles (D01)` — consistent visual hierarchy and balanced desktop/mobile layouts).

## Global Constraints

- Plain JavaScript only (`.js` / `.jsx`); zero TypeScript.
- Zero external CDN references (`vite build` + grep check on `dist/`).
- Preserve all existing functional behavior, accessibility attributes (`aria-*`, `role="alert"`, sticky offsets), and `StrictMode` fetch guards.
- Do NOT break `AnalyticsPage`'s existing `max-w-5xl mx-auto space-y-6` assertion in `admin_view.test.jsx`.
- Keep sidebars readable and predictable from `1024px` (`lg`) through ultrawide displays (`1920px+`), collapsing cleanly to single-column stacked layouts below `lg`.
- Do NOT create unnecessary wrapper components if a class alignment + one tiny shared layout token check is cleaner and easier to maintain.

## Review Focus

1. **Right-side whitespace eliminated on widescreen (`ProjectsManager` & `ReportsOverview`):** Every detail pane, form, loading card, error card, and empty state uses `mx-auto w-full` inside `<main>` (no left-pinned `max-w-3xl` / `max-w-4xl` leaving a dead right column).
2. **State-transition alignment stability:** Loading, error, empty, and loaded views inside the same page share the exact same `max-w-* mx-auto w-full` width so cards do not jump left/right when async data resolves.
3. **Ultrawide sidebar proportions:** `ProjectsManager` and `ReportsOverview` sidebars use fixed desktop widths (`288px`/`312px` and `248px`/`264px`) instead of `lg:col-span-4 xl:col-span-3`, preventing overly wide card rails on large monitors.
4. **Student 3-column symmetry:** All Student routes (`WeekWorkspace`, `StudentMonthlySummary`, `ProjectBlueprint`, `OpenDirectionDetail`, `NewProjectForm`) center cleanly inside the middle track with `mx-auto w-full`, including `ProjectBlueprint` (which previously lacked a max-width wrapper).
5. **Alumni sticky offset preserved:** Changing `StudentLayout` or `<main>` spacing must not break the Alumni banner clearance on `lg:sticky` sidebars (`lg:top-[6.25rem]` / `lg:top-16`).

---

## File Structure

- Modify: `frontend/src/pages/admin/ProjectsManager.jsx` — fixed-track sticky sidebar (`lg:grid-cols-[288px_minmax(0,1fr)] xl:grid-cols-[312px_minmax(0,1fr)]`), widen and center all main-pane containers (`ProjectDetailPane`, `DirectionDetailPane`, `New Research Direction`, loading/error/empty states) to `max-w-5xl mx-auto w-full space-y-6`.
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx` — fixed-track sticky sidebar (`lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)]`), widen and center `ReportsOverview` + `MonthlyRollupView` + loading/error/empty states to `max-w-5xl mx-auto w-full space-y-6`.
- Modify: `frontend/src/pages/admin/LabSettingsPage.jsx` — widen centered container from `max-w-3xl` to `max-w-4xl mx-auto w-full space-y-6` so roster table and inline member editor match the airier composition of `AnalyticsPage`.
- Modify: `frontend/src/pages/shared/AccountSettingsPage.jsx` — normalize wrapper to `max-w-3xl mx-auto w-full space-y-6` (matching `AnalyticsPage` vertical `space-y-6` rhythm and `p-6 sm:p-8` breathing room).
- Modify: `frontend/src/pages/student/StudentLayout.jsx` — align `<main>` padding to `p-5 sm:p-6 lg:p-8 bg-[#f9f9fd] min-w-0 flex flex-col`.
- Modify: `frontend/src/pages/student/WeekWorkspace.jsx` — center & align to `max-w-4xl mx-auto w-full space-y-6` (loaded, loading, error states).
- Modify: `frontend/src/pages/student/StudentMonthlySummary.jsx` — center & align to `max-w-4xl mx-auto w-full space-y-6` (loaded, loading, error states).
- Modify: `frontend/src/pages/student/ProjectBlueprint.jsx` — add `max-w-4xl mx-auto w-full space-y-6` wrapper (loaded, loading, error states).
- Modify: `frontend/src/pages/student/OpenDirectionDetail.jsx` — center & align to `max-w-4xl mx-auto w-full space-y-6` (loaded, loading, error states).
- Modify: `frontend/src/pages/student/NewProjectForm.jsx` — add `max-w-3xl mx-auto w-full space-y-6` wrapper so the focused creation form centers cleanly.
- Test: `frontend/src/__tests__/admin_view.test.jsx` — composition assertions for `ProjectsManager`, `ReportsOverview`, `LabSettingsPage`.
- Test: `frontend/src/__tests__/student_view.test.jsx` — composition assertions for `WeekWorkspace`, `StudentMonthlySummary`, `ProjectBlueprint`, `OpenDirectionDetail`, `NewProjectForm`.
- Test: `frontend/src/__tests__/auth_and_account.test.jsx` — composition assertion for `AccountSettingsPage`.

---

### Task 1: Align Admin Composition (`ProjectsManager`, `ReportsOverview`, `LabSettingsPage`)

**Files:**
- Modify: `frontend/src/pages/admin/ProjectsManager.jsx` (`DirectionDetailPane`, `ProjectDetailPane`, outer grid, `New Research Direction`, loading/error/empty states)
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx` (`MonthlyRollupView`, outer grid, loading/error/empty states, weekly overview wrapper)
- Modify: `frontend/src/pages/admin/LabSettingsPage.jsx` (`<main>` inner wrapper)
- Test: `frontend/src/__tests__/admin_view.test.jsx`

**Interfaces:**
- Consumes: `AnalyticsPage.jsx` composition reference (`max-w-5xl mx-auto space-y-6`, `<main className="p-6 sm:p-8 bg-[#f9f9fd] min-w-0">`).
- Produces: Consistent centered composition across all 4 Admin pages (`Reports`, `Projects`, `Analytics`, `Lab Settings`).

- [ ] **Step 1: Write failing composition tests in `frontend/src/__tests__/admin_view.test.jsx`**

Add focused test(s) verifying:
1. `ProjectsManager` active project detail pane sits inside `.max-w-5xl.mx-auto` (not left-pinned `.max-w-3xl`), and its outer grid uses fixed-track desktop sidebar sizing (no `xl:col-span-3`).
2. `ReportsOverview` weekly view and `MonthlyRollupView` sit inside `.max-w-5xl.mx-auto` (matching `AnalyticsPage`).
3. `LabSettingsPage` sits inside `.max-w-4xl.mx-auto`.

- [ ] **Step 2: Run targeted test to verify RED**

Run: `cd frontend && npm test -- --run --maxWorkers=1 src/__tests__/admin_view.test.jsx`
Expected: FAIL on `.max-w-5xl.mx-auto` / `.max-w-4xl.mx-auto` assertions.

- [ ] **Step 3: Update `ProjectsManager.jsx`, `ReportsOverview.jsx`, and `LabSettingsPage.jsx`**

Apply exact container updates:
- `ProjectsManager.jsx`:
  - Outer grid: `grid grid-cols-1 lg:grid-cols-[288px_minmax(0,1fr)] xl:grid-cols-[312px_minmax(0,1fr)] min-h-[calc(100vh-4rem)]`
  - Sidebar `<aside>`: remove `lg:col-span-4 xl:col-span-3`, keep `bg-white border-b lg:border-b-0 lg:border-r border-[#e2e6ee] p-4 space-y-3 lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-4rem)] lg:overflow-y-auto`
  - Main pane `<main>`: remove `lg:col-span-8 xl:col-span-9`, keep `p-6 sm:p-8 bg-[#f9f9fd] min-w-0`
  - Replace all left-pinned `max-w-3xl` wrappers (`DirectionDetailPane`, `ProjectDetailPane`, `New Research Direction`, loading/error/empty cards) with `max-w-5xl mx-auto w-full space-y-6` (preserving card padding/border classes on loading/error/empty sections).
- `ReportsOverview.jsx`:
  - Outer grid: `grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)] min-h-[calc(100vh-4rem)]`
  - `<Timeline>`: pass `className="lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-4rem)] lg:overflow-y-auto"` (remove `lg:col-span-3 xl:col-span-2`)
  - `<main>`: remove `lg:col-span-9 xl:col-span-10`, keep `p-6 sm:p-8 bg-[#f9f9fd] min-w-0`
  - Replace all left-pinned `max-w-4xl` wrappers (`MonthlyRollupView`, weekly view, loading/error/empty sections) with `max-w-5xl mx-auto w-full space-y-6` (preserving card styling on error/loading sections).
- `LabSettingsPage.jsx`:
  - Inner wrapper: `max-w-4xl mx-auto w-full space-y-6`.

- [ ] **Step 4: Run targeted test to verify GREEN**

Run: `cd frontend && npm test -- --run --maxWorkers=1 --testTimeout=15000 src/__tests__/admin_view.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/admin/ frontend/src/__tests__/admin_view.test.jsx
git commit -m "style: align Admin Projects, Reports, and Lab Settings with centered Analytics composition"
```

---

### Task 2: Align Student & Account Composition (`StudentLayout`, 5 Student Views, `AccountSettingsPage`)

**Files:**
- Modify: `frontend/src/pages/student/StudentLayout.jsx`
- Modify: `frontend/src/pages/student/WeekWorkspace.jsx`
- Modify: `frontend/src/pages/student/StudentMonthlySummary.jsx`
- Modify: `frontend/src/pages/student/ProjectBlueprint.jsx`
- Modify: `frontend/src/pages/student/OpenDirectionDetail.jsx`
- Modify: `frontend/src/pages/student/NewProjectForm.jsx`
- Modify: `frontend/src/pages/shared/AccountSettingsPage.jsx`
- Test: `frontend/src/__tests__/student_view.test.jsx`
- Test: `frontend/src/__tests__/auth_and_account.test.jsx`

**Interfaces:**
- Consumes: `AnalyticsPage.jsx` centered composition rhythm (`mx-auto w-full space-y-6`).
- Produces: Symmetric centered main-column alignment across all Student routes and `AccountSettingsPage`, with consistent container width across loading, error, empty, and loaded states.

- [ ] **Step 1: Write failing composition tests in `student_view.test.jsx` and `auth_and_account.test.jsx`**

Add focused assertions verifying:
1. `WeekWorkspace`, `StudentMonthlySummary`, `ProjectBlueprint`, and `OpenDirectionDetail` each render inside `.max-w-4xl.mx-auto.w-full`.
2. `NewProjectForm` and `AccountSettingsPage` render inside `.max-w-3xl.mx-auto.w-full` with `space-y-6`.

- [ ] **Step 2: Run targeted tests to verify RED**

Run: `cd frontend && npm test -- --run --maxWorkers=1 --testTimeout=15000 src/__tests__/student_view.test.jsx src/__tests__/auth_and_account.test.jsx`
Expected: FAIL on `.max-w-4xl.mx-auto` / `.space-y-6` assertions.

- [ ] **Step 3: Update Student views and `AccountSettingsPage.jsx`**

Apply exact container updates:
- `StudentLayout.jsx`: `<main className="p-5 sm:p-6 lg:p-8 bg-[#f9f9fd] min-w-0 flex flex-col">`, preserving existing 3-column tracks (`lg:grid-cols-[232px_minmax(0,1fr)_256px] xl:grid-cols-[248px_minmax(0,1fr)_288px]`) and Alumni `stickySidebarClass`.
- `WeekWorkspace.jsx`: wrap loaded, loading, and error root containers in `max-w-4xl mx-auto w-full space-y-6`.
- `StudentMonthlySummary.jsx`: wrap loaded, loading, and error root containers in `max-w-4xl mx-auto w-full space-y-6`.
- `ProjectBlueprint.jsx`: wrap loaded, loading, and error root containers in `max-w-4xl mx-auto w-full space-y-6`.
- `OpenDirectionDetail.jsx`: wrap loaded, loading, and error root containers in `max-w-4xl mx-auto w-full space-y-6`.
- `NewProjectForm.jsx`: wrap root container in `max-w-3xl mx-auto w-full space-y-6`.
- `AccountSettingsPage.jsx`: update root `<main>` to `max-w-3xl mx-auto w-full px-5 sm:px-6 py-8 space-y-6`.

- [ ] **Step 4: Run targeted tests to verify GREEN**

Run: `cd frontend && npm test -- --run --maxWorkers=1 --testTimeout=15000 src/__tests__/student_view.test.jsx src/__tests__/auth_and_account.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/student/ frontend/src/pages/shared/AccountSettingsPage.jsx frontend/src/__tests__/student_view.test.jsx frontend/src/__tests__/auth_and_account.test.jsx
git commit -m "style: center Student and Account views with balanced Analytics-style spacing"
```

---

### Task 3: Full Verification & Docker Image Refresh

**Files:**
- Verify only (no code edits expected unless a test/build flags an issue).

- [ ] **Step 1: Run full frontend test suite, production build, and CDN check**

Run:
```bash
cd frontend && npx vitest run --maxWorkers=1 --testTimeout=15000 && npm run build && (grep -rnE "https?://(cdn|fonts|unpkg|jsdelivr|googleapis|gstatic|cdnjs)" dist/ || echo "NO_EXTERNAL_CDN_REFS")
```
Expected: All 3 test files PASS (`exit 0`, 0 errors), `vite build` succeeds, `NO_EXTERNAL_CDN_REFS`.

- [ ] **Step 2: Rebuild local Docker image (`--pull=false`)**

Run: `docker build --pull=false -t labplatform:latest .`
Expected: `exit 0`. Remind user to run `docker compose up -d app` to refresh the running container without touching Postgres.

- [ ] **Step 3: Visual spot-check checklist (manual browser check at `1280px`, `1440px`, `1920px`, and `390px`)**
  - Admin `Projects` (`Active`, `Directions`, `Done`): balanced left/right margins inside main pane, no dead right-side gutter, sidebar stays compact on `1920px`.
  - Admin `Reports` (weekly + monthly): matches `Analytics` width and centered alignment.
  - Admin `Lab Settings`: centered roster table and inline editor.
  - Student `WeekWorkspace`, `Monthly Summary`, `ProjectBlueprint`, `OpenDirectionDetail`, `NewProjectForm`: centered cleanly between left Timeline and right Projects rail on desktop; crisp stacked flow on `390px`.
