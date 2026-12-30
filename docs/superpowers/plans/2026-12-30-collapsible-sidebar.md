# Notion-Style Collapsible & Resizable Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Notion-style left sidebar to the Admin View (`Reports` and `Projects`) that can collapse/expand cleanly and optionally drag-to-resize, while keeping `<main>` content smoothly aligned with `Analytics`.

**Architecture:** Extract sidebar state into a tiny hook (`useSidebarState.js`) that persists `{ collapsed, width }` in `localStorage` and drives both the sidebar width and `<main>`'s centering math through a single CSS custom property (`--sidebar-w`). Reuse one `SidebarLayout` / `SidebarToggleButton` pair across `ReportsOverview.jsx` (via a `headerEnd` prop or slot on `Timeline.jsx`) and `ProjectsManager.jsx`.

**Tech Stack:** React 19 (plain JS), Tailwind CSS v4, Vite 6, Vitest + React Testing Library.

**Spec:** Admin View layout refinements in current session (builds on uncommitted `272px` sidebar, foldable `Projects` sections, `min-h-[2rem]` header parity, and `scrollbar-gutter: stable`).

## Global Constraints

- Plain JavaScript (`.js`/`.jsx`) only; zero TypeScript; zero external icon/CDN packages (use inline SVGs).
- Preserve `<lg` mobile behavior unchanged: `Timeline` keeps its existing `History` mobile toggle; sidebar collapse/resize controls apply at `lg:` and above (`>=1024px`).
- Keep `Analytics` centered (`max-w-5xl mx-auto`) and drive `<main>` left padding from `lg:pl-[max(2rem,calc(50vw-32rem-var(--sidebar-w)))]` so collapsing to `0px` aligns `Reports` and `Projects` exactly with `Analytics`.
- Accessible controls: explicit `aria-label` (`Collapse sidebar` / `Expand sidebar`), `aria-expanded`, keyboard focus ring (`focus-visible:ring-2 focus-visible:ring-[#194d79]`).
- Safe `localStorage` access: guard against missing globals, private-mode quota errors, and corrupted/out-of-range stored values.
- Do not commit until the user has reviewed the diff.

## Review Focus

1. **Corrupted or out-of-range `localStorage`:** Non-JSON values, `NaN`, or widths like `50` / `2000` must fall back cleanly to `{ collapsed: false, width: 272 }` (or clamp to `[220, 420]`).
2. **Mobile viewport (`<lg`):** Desktop collapse state must NOT hide the mobile `History` bar or leave `<main>` with stray left padding.
3. **Focus management:** Clicking `Collapse sidebar` should move focus to the newly revealed `Expand sidebar` button (and vice versa) instead of dropping focus to `<body>`.
4. **Pointer drag termination:** Releasing the mouse outside the handle (or blurring the window mid-drag) must still clean up `pointermove`/`pointerup` listeners and restore normal text selection (`user-select`).
5. **Cross-tab consistency:** Collapsing on `Reports` and switching to `Projects` must stay collapsed immediately (shared `localStorage` key read on mount).

---

## File Structure

- **Create:** `frontend/src/utils/sidebar.js` — pure storage helpers (`SIDEBAR_STORAGE_KEY`, `DEFAULT_SIDEBAR_WIDTH = 272`, `MIN_SIDEBAR_WIDTH = 220`, `MAX_SIDEBAR_WIDTH = 420`, `loadSidebarPrefs()`, `saveSidebarPrefs(prefs)`, `clampSidebarWidth(w)`).
- **Create:** `frontend/src/components/SidebarControls.jsx` — `useSidebarState()` hook + `SidebarToggleButton` (`collapse` / `expand` inline SVG icons) + `SidebarResizeHandle` (Task 2).
- **Modify:** `frontend/src/components/Timeline.jsx` — add optional `headerAction` prop rendered beside the year control inside the `TIMELINE` header (desktop `lg:` only).
- **Modify:** `frontend/src/pages/admin/ReportsOverview.jsx` — wire `useSidebarState()`, set `--sidebar-w` on the flex container, collapse `Timeline` width to `0` on `lg:` when collapsed, render floating/top-left `Expand sidebar` button inside `<main>` when collapsed.
- **Modify:** `frontend/src/pages/admin/ProjectsManager.jsx` — same `useSidebarState()` + `--sidebar-w` wiring around the foldable `PROJECTS` `<aside>`.
- **Modify:** `frontend/src/styles/index.css` — add `[data-resizing="true"]` rule disabling sidebar/`<main>` transitions during pointer drag.
- **Test:** `frontend/src/__tests__/admin_view.test.jsx` — unit tests for prefs clamping/recovery, collapse/expand + persistence across tabs, focus handoff, and drag-to-resize clamping + double-click reset.

---

### Task 1: Shared Collapse/Expand State & Wiring (`Reports` + `Projects`)

**Files:**
- Create: `frontend/src/utils/sidebar.js`
- Create: `frontend/src/components/SidebarControls.jsx`
- Modify: `frontend/src/components/Timeline.jsx:155-225`
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx:720-760`
- Modify: `frontend/src/pages/admin/ProjectsManager.jsx:1480-1505`
- Test: `frontend/src/__tests__/admin_view.test.jsx`

**Interfaces:**
- Produces (`frontend/src/utils/sidebar.js`):
  - `SIDEBAR_STORAGE_KEY = 'labplatform_admin_sidebar'`
  - `DEFAULT_SIDEBAR_WIDTH = 272`, `MIN_SIDEBAR_WIDTH = 220`, `MAX_SIDEBAR_WIDTH = 420`
  - `clampSidebarWidth(value) -> number`
  - `loadSidebarPrefs() -> { collapsed: boolean, width: number }`
  - `saveSidebarPrefs({ collapsed, width }) -> void`
- Produces (`frontend/src/components/SidebarControls.jsx`):
  - `useSidebarState() -> { collapsed, width, effectiveWidth, toggleCollapsed, setWidth, resetWidth }`
    (`effectiveWidth` is `0` when `collapsed`, else `width`.)
  - `SidebarToggleButton({ collapsed, onClick, className })` — renders `aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}` and `aria-expanded={!collapsed}` with inline `PanelLeftOpen` / `PanelLeftClose` SVG.
- Consumes (`Timeline.jsx`):
  - Optional prop `headerAction = null` rendered at the right end of the `TIMELINE` header row on `lg:` (`hidden lg:inline-flex`).

- [ ] **Step 1: Write failing tests in `frontend/src/__tests__/admin_view.test.jsx`**

Add tests covering:
1. `loadSidebarPrefs()` returns `{ collapsed: false, width: 272 }` on empty/corrupted JSON and clamps `100` → `220`, `999` → `420`.
2. In `ReportsOverview`, clicking `Collapse sidebar` sets `--sidebar-w: 0px`, persists `collapsed: true` to `localStorage`, reveals `Expand sidebar`, and moves focus to `Expand sidebar`; clicking `Expand sidebar` restores `--sidebar-w: 272px` and focus returns to `Collapse sidebar`.
3. Mounting `ProjectsManager` with `localStorage` containing `{ collapsed: true, width: 272 }` starts collapsed (`--sidebar-w: 0px`) with `Expand sidebar` visible.

- [ ] **Step 2: Run targeted Vitest test to verify RED**

Run: `cd frontend && npx vitest run --maxWorkers=1 src/__tests__/admin_view.test.jsx`
Expected: FAIL (missing `sidebar.js` / `SidebarControls.jsx` and `Collapse sidebar` button).

- [ ] **Step 3: Implement `sidebar.js`, `SidebarControls.jsx`, and wire `Timeline.jsx`, `ReportsOverview.jsx`, `ProjectsManager.jsx`**

- In `ReportsOverview.jsx` and `ProjectsManager.jsx`, wrap the flex container with:
  ```jsx
  style={{ '--sidebar-w': `${effectiveWidth}px` }}
  ```
- Sidebar width class at `lg:`:
  ```jsx
  className={`transition-[width,opacity] duration-200 ease-out lg:shrink-0 ${
    collapsed
      ? 'lg:w-0 lg:overflow-hidden lg:border-r-0 lg:p-0 lg:opacity-0'
      : 'lg:w-[var(--sidebar-w)] lg:opacity-100'
  }`}
  ```
  (On `Timeline.jsx`, keep mobile `History` outside the `lg:` collapse so `<lg` always stays usable.)
- `<main>` padding:
  ```jsx
  className="flex-1 min-w-0 bg-[#f9f9fd] p-6 sm:p-8 lg:pl-[max(2rem,calc(50vw-32rem-var(--sidebar-w)))] lg:pr-8 transition-[padding] duration-200 ease-out"
  ```
- Render a compact `hidden lg:inline-flex` `Expand sidebar` button at the top-left of `<main>` (or `lg:fixed` / `lg:absolute` inside a `relative` `<main>`) when `collapsed === true`, so `<main>` content doesn't shift vertically when toggled.
- Keep focus transfer refs inside each page (or inside a small `useSidebarFocusRestore(collapsed, expandBtnRef, collapseBtnRef)` helper, guarded so initial mount does not steal focus).

- [ ] **Step 4: Run tests and build to verify GREEN**

Run: `cd frontend && npx vitest run --maxWorkers=1 --testTimeout=15000 src/__tests__/admin_view.test.jsx && npm run build`
Expected: All `admin_view.test.jsx` tests PASS and `vite build` exits `0`.

- [ ] **Step 5: Pause for user review before committing**

Show `git diff --stat` and wait for user approval before `git commit`.

---

### Task 2: Drag-to-Resize Handle (Optional Notion Upgrade)

**Files:**
- Modify: `frontend/src/components/SidebarControls.jsx`
- Modify: `frontend/src/styles/index.css`
- Modify: `frontend/src/pages/admin/ReportsOverview.jsx`
- Modify: `frontend/src/pages/admin/ProjectsManager.jsx`
- Test: `frontend/src/__tests__/admin_view.test.jsx`

**Main Section Behavior During Resize:**
- **Wide screens (room available):** The `max-w-5xl` (`1024px`) content stays anchored dead-center in the viewport (aligned with `Analytics`) while the sidebar grows or shrinks beside it.
- **When the sidebar comes within `2rem` (`32px`) of `<main>` content:** `<main>` pushes gently right to preserve the `32px` gap; on narrower laptops where the right `2rem` margin is reached, the content box shrinks fluidly inside `min-w-0` with zero horizontal overflow.
- **While dragging (`data-resizing="true"`):** Both sidebar and `<main>` transitions are disabled via CSS so movement tracks the cursor immediately with zero rubber-banding. Releasing the pointer restores the 0.2s collapse/expand transition.
- **When collapsed (`--sidebar-w: 0px`):** `<main>` transitions smoothly to the exact viewport center, matching `Analytics`.

**Interfaces:**
- Produces (`frontend/src/components/SidebarControls.jsx`):
  - `SidebarResizeHandle({ width, onResize, onResizeEnd, onReset, containerRef })`
    - Positioned at the sidebar's right seam (`hidden lg:block w-1.5 -ml-[3px] cursor-col-resize relative z-10 hover:bg-[#194d79]/15 transition-colors`, `role="separator"`, `aria-orientation="vertical"`, `aria-label="Resize sidebar"`, `aria-valuemin={220}`, `aria-valuemax={420}`, `aria-valuenow={width}`).
    - On `pointerdown`, sets `containerRef.current.dataset.resizing = 'true'` and `document.body.style.userSelect = 'none'`.
    - During `pointermove`, updates `containerRef.current.style.setProperty('--sidebar-w', `${clamped}px`)` directly (zero React re-renders per pixel).
    - On `pointerup` / `window` `blur`, removes listeners, deletes `containerRef.current.dataset.resizing`, clears `document.body.style.userSelect`, and calls `onResizeEnd(finalWidth)` to commit state + persist to `localStorage`.
    - `onDoubleClick` calls `onReset()` (snaps back to `272px`).

- [ ] **Step 1: Write failing resize tests in `frontend/src/__tests__/admin_view.test.jsx`**

Add tests covering:
1. Dragging the `Resize sidebar` separator from `272px` to `360px` sets `data-resizing="true"` during drag, updates `--sidebar-w` to `360px`, clears `data-resizing` on `pointerup`, and persists `width: 360` to `localStorage`.
2. Releasing/blurring the window mid-drag removes `data-resizing` and restores `document.body.style.userSelect`.
3. Dragging past bounds clamps to `220px` (min) and `420px` (max).
4. Double-clicking the `Resize sidebar` separator resets `--sidebar-w` and `localStorage` back to `272px`.

- [ ] **Step 2: Run targeted Vitest test to verify RED**

Run: `cd frontend && npx vitest run --maxWorkers=1 src/__tests__/admin_view.test.jsx`
Expected: FAIL (missing `role="separator"` / `Resize sidebar`).

- [ ] **Step 3: Implement `SidebarResizeHandle`, the `[data-resizing="true"]` CSS rule, and mount the handle**

- In `frontend/src/styles/index.css`, add:
  ```css
  [data-resizing="true"] > * {
    transition: none !important;
  }
  ```
- In `ReportsOverview.jsx` and `ProjectsManager.jsx`, attach a shared `containerRef` to the outer flex wrapper and mount `<SidebarResizeHandle />` between the sidebar and `<main>` only when `!collapsed`.

- [ ] **Step 4: Run full frontend suite and build to verify GREEN**

Run: `cd frontend && npx vitest run --maxWorkers=1 --testTimeout=15000 && npm run build`
Expected: All frontend tests PASS (exit `0`) and `vite build` succeeds.

- [ ] **Step 5: Pause for user review before committing**

Show `git diff --stat` and wait for user approval before `git commit`.

---

## Optional Follow-Up (Out of Scope for This Plan)
- Reuse `useSidebarState` + `SidebarToggleButton` on the Student View's left `Timeline` (`StudentLayout.jsx`) once the Admin behavior feels right.
