# Proposal: Reports "By Person" Mode (Student Progression View)

**Status:** Proposal (deferred until current UI refinements settle)
**Date:** 2026-12-31
**Scope:** Admin View (`Reports`) + one small Admin API endpoint

---

## 1. Problem

The current Admin `Reports` view is strictly week-first (`Timeline` → `Lab Summary` → `Needs Your Input` → `Member Updates`). That works well for weekly triage across the whole lab, but makes it slow for a PI to review **one student's progression over time** (for example before a 1-on-1 meeting, thesis check-in, or semester review).

Today, reading a single student's last 8–12 weeks requires clicking week by week in the timeline or jumping out from individual cells in the `Analytics` matrix.

---

## 2. Proposed Experience

Add a lightweight **`By Week` | `By Person`** toggle at the top of the Admin `Reports` left sidebar:

- **`By Week` (default):** unchanged current timeline and weekly overview.
- **`By Person`:**
  - **Left sidebar:** compact list of lab members (active tracked members first; optional collapsed `Alumni` / `Inactive` section so institutional history stays accessible without cluttering active mentoring). Keep the existing collapsible/resizable sidebar behavior intact.
  - **Main pane (for selected member):**
    1. **Quiet header:** student name, enrollment year / track (if set), and active project links (no decorative badges or redundant counters).
    2. **Compact status strip:** recent weekly status markers (`On Track`, `Slow`, `Need PI`, `Resolved`, `Missing` — period-aware via `reporting_periods`, so weeks before tracking or after departure aren't flagged). Clicking a marker scrolls to that week.
    3. **Chronological week list (bounded + `Load older weeks`):** clean cards reusing existing report content (`Overall Progress`, `Project Updates`, `Next Week's Goal`, private `blocker_text` when `Need PI`, and append-only `PI Feedback` thread).
    4. **Direct triage actions:** inline `Seen`, `Send Reply`, `Reply & Resolve` reusing the exact same semantics as `By Week` (`Seen` stays strictly independent of `Resolve`).

### URL & Navigation
- Support direct linking via `/admin/reports/members/:userId` (or `/admin/reports?mode=person&member=:userId`) so browser Back/Forward, bookmarks, and links from `Lab Settings` or `Analytics` work predictably.

---

## 3. Minimal Backend Addition

Add one paginated Admin-only endpoint (no schema changes required):

- **`GET /api/v1/admin/users/{user_id}/reports?limit=20&offset=0`** (optional `year` filter)
  - Returns member header metadata, period-aware status history for the strip, paginated weekly reports (newest first) with nested `project_updates` and `feedback_notes`, and `has_more`.
  - Reuses the existing report serializer and `reporting_periods` expectation helper.
  - Preserves existing authz: `ADMIN` role only (`403` for students and Alumni).

---

## 4. Non-Goals & Guardrails

- **No extra charts or "AI insights" banners:** keep it calm and editorial — status strip + readable weekly entries, no vanity graphs or generated prose.
- **No duplicate business logic:** reuse existing feedback/seen/resolve mutations and `StatusMarker` / `StatusPill` components.
- **Alumni safe:** inactive/graduated members remain readable historically with zero post-departure `Missing` obligations.
- **No student-facing change in v1 of this feature:** this is an Admin oversight mode only (students already have their own timeline and `Monthly Summary`).

---

## 5. Open Questions (to settle before implementation)

1. Should `By Person` default the member list to **tracked members only** (`participates_in_reports = true`) with a collapsed group for `Alumni`, or include all active students?
2. Should `Analytics` matrix row names (student names) link straight into this `By Person` view while individual week cells keep linking to `/admin/reports/:weekKey?expand=:userId`?
3. Initial page size: `12` weeks (~one quarter) or `20` weeks before `Load older weeks`?
