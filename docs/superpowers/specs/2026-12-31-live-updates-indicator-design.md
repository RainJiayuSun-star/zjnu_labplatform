# Design: Manual-Apply Live Updates Indicator (`ReportsOverview`)

**Date:** 2026-12-31
**Status:** Proposed
**Scope:** Frontend only (zero backend or database changes)

---

## 1. Intent & Why

When a student saves or edits a weekly report, an already-open Admin **Reports** tab stays frozen until the browser is manually refreshed. For an 8–15 person lab, silently replacing rows while a PI is mid-read or mid-reply risks jarring layout shifts.

Instead, detect upstream changes quietly in the background and surface a calm, explicit **`[↻ Updates available]`** pill button in the week header so the Admin applies fresh data on their own timing — preserving open peek panels and unsaved reply drafts.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Detect changes immediately when returning to the tab (`visibilitychange` / `focus`) and every **30 seconds** while the tab is visible.
- Surface a restrained, zero-jump pill button directly inside the week header row (beside `X / Y reported`).
- Apply the already-fetched snapshot instantly on click while preserving `expandedUserId` (open right peek panel) and `replyDrafts`.
- Require **zero backend changes** and zero persistent SSE/WebSocket connections through Caddy.

### Non-Goals
- Sub-second push via SSE or WebSockets (unnecessary overhead for an 8–15 user internal lab).
- Silent background mutation of visible DOM rows while reading.
- Applying to `Student` / `Projects` in this first pass (keep the polling helper reusable so those views can opt in later).

### Anti-Goals
- **No pulsing dot / middle circle indicator** on the button.
- **No full-width alert banner** shifting page content down when new updates arrive.
- **No wasted fetches** when the tab is hidden, mid-mutation, loading, or in an error state.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs |
| :--- | :--- | :--- |
| **1. Silent refetch on focus + poll** | Silently replace state on tab focus and every 30–60s. | Zero extra click, but rows can shift or reorder while the PI is reading. |
| **2. Server-Sent Events (SSE)** | Persistent `/api/v1/events` stream from FastAPI pushing invalidation signals. | Sub-second updates, but adds Caddy buffering config, reconnect handling, and multi-worker pub/sub complexity. |
| **3. Focus + poll with explicit indicator pill *(Selected)*** | Background check stores the latest snapshot and shows a quiet `[↻ Updates available]` pill when the fingerprint differs. | One deliberate click to apply, zero surprise shifts, zero backend changes, instant apply (already fetched). |

---

## 4. UI & Interaction Design

Place the pill button inside the existing `Week 51  Dec 14 – Dec 20, 2026` header row, right beside the `X / Y reported` readout:

```text
Week 51  Dec 14 – Dec 20, 2026         [↻ Updates available]   8 / 10 reported
```

- **Styling:** `inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#c7d9ea] bg-[#eef4f9] text-xs font-medium text-[#194d79] hover:bg-[#dfe9f4] transition-colors cursor-pointer`
- **Icon:** thin-stroke inline SVG refresh arrow (`w-3.5 h-3.5`, `strokeWidth="1.75"`). **No dot or circle badge.**
- **Accessibility:** standard `<button type="button">` with visible focus ring; no aggressive `aria-live="assertive"` interruptions.
- **Click behavior:**
  1. Applies the buffered `pendingOverview` (and `pendingTimeline`, if fetched) straight into state.
  2. Clears the pill immediately.
  3. Preserves `expandedUserId`, `replyDrafts`, and `replyErrors` (only clearing a draft if the user explicitly submitted it).

---

## 5. Change Detection & Guardrails

### Reusable Fingerprint Helper
Compute a deterministic string fingerprint from the week overview payload:
- `week_key`
- `counts.submitted`, `counts.expected`
- Per-row tuple sorted by `user_id`:
  `user_id`, `submitted`, `has_reminder`, `report.id`, `report.updated_at`, `report.status`, `report.seen_by_admin`, `report.request_resolved`, `report.edited_after_seen`, `report.feedback.length`
- `earlier_open_requests` summary (`week_key:open_count`)

### Polling & Focus Hook (`useLiveUpdateCheck`)
- Triggers a silent background fetch on:
  - `document.visibilitychange` when transitioning to `visible`
  - `window.focus`
  - `setInterval` every `30_000` ms while `document.visibilityState === 'visible'`
- **Debounces** duplicate focus + visibilitychange events (e.g., skip if last check started < `2_000` ms ago).
- **Skips / discards** stale results when:
  - Route/week changed (`reqSeq` or `activeWeekKey` mismatch)
  - Initial load or error state is active
  - Any admin mutation is in flight (`seenBusyId`, `resolveBusyId`, `feedbackBusyId`, `remindBusyKey`)
- **Clears pending snapshot** immediately whenever the Admin navigates to another week or executes their own mutation (so their own `Seen` / `Resolve` / `Reply` never triggers a false "Updates available" pill!).
- **Fails silently:** transient background network errors never replace visible data or show a jarring error banner.

---

## 6. Files to Touch (When Approved)

- **[NEW]** `frontend/src/utils/liveUpdates.js` — `buildWeekOverviewFingerprint(overview)` helper (pure JS, easy to unit test).
- **[MODIFY]** `frontend/src/pages/admin/ReportsOverview.jsx` — wire background check hook, buffer `pendingSnapshot`, render `[↻ Updates available]` pill in the header row, clear pending snapshot on week switch or local mutation.
- **[MODIFY]** `frontend/src/__tests__/admin_view.test.jsx` — test:
  1. Pill is hidden when background poll returns identical fingerprint.
  2. Pill appears on tab focus / visibilitychange when a student submission changes the fingerprint (without mutating visible rows yet).
  3. Clicking the pill applies the new data immediately, clears the pill, and preserves an open peek panel + non-empty reply draft.
  4. Switching weeks or performing a local `Seen` / `Resolve` action clears any stale pending pill.
  5. Background fetch errors fail silently without disrupting the view.

---

## 7. Left to the Builder

- Exact debounce window (`2s` default) and poll interval (`30s` default).
- Whether to also buffer a refreshed `timeline` in parallel so left-sidebar `submitted/expected` counts stay in sync when clicking `[↻ Updates available]`. *(Recommended: yes, using `Promise.all`.)*
