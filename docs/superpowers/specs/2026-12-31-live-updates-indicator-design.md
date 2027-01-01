# Design: Real-Time SSE Sync & Manual-Apply Updates Indicator

**Date:** 2027-01-01 *(supersedes 2026-12-31 polling draft)*
**Status:** Implemented
**Scope:** Backend (`EventHub` + SSE stream, zero DB migrations) & Frontend (`useEventStream.js` + existing refresh handlers)

---

## 1. Intent & Why

When a student saves a report, changes a project member's role, or accepts/declines an invitation—or when an admin publishes a questionnaire (`问卷`)—other open tabs should reflect the change immediately without manual refresh or constant `30s` polling.

At the same time, silently reordering rows while a PI is mid-read or mid-reply in **Reports** risks jarring layout shifts or losing drafts.

Our current design combines **both** cleanly:
- **Server-Sent Events (SSE) push** notifies open tabs within ~50–200ms whenever a mutation commits.
- **No `30s` `setInterval` timers remain anywhere in the frontend.**
- **Admin Reports (`ReportsOverview`)** keeps the calm, manual-apply **`[↻ Updates available]`** pill so unsaved replies and open peek panels are never clobbered.
- **Projects, Invitations, and Questionnaires** auto-refresh seamlessly in the background (with `ProjectsManager` skipping auto-overwrite while `detailDirty` is true).

---

## 2. Architecture

```text
Admin / Student mutation ──▶ PostgreSQL commit ──▶ event_hub.publish(type, id)
                                                            │
                                                            ▼
                                               GET /api/v1/events/stream (SSE)
                                                            │
                                                            ▼
                                          useEventStream (1 shared EventSource/tab)
                                                            │
                              ┌─────────────────────────────┬─────────────────────────────┬─────────────────────────────┐
                              ▼                             ▼                             ▼                             ▼
                   project.updated                  report.updated              reflection.updated               user.updated
        (StudentLayout, ProjectBlueprint,       (useLiveUpdateCheck →             (App nav link,            (LabSettingsPage
                 ProjectsManager)             [↻ Updates available] pill)         StudentLayout)           Invited → Active)
```

### Backend (`backend/app/`)
- **`services/events.py`**: In-memory `EventHub` suited for our single-worker Docker deployment (`asyncio.Queue` per connected client, bounded `maxsize=64`, drops oldest if a tab stalls).
- **`routers/events.py`**: Authenticated `GET /api/v1/events/stream` returning `text/event-stream` (`Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`) with a `25s` `: keepalive` comment.
- **Published event types (IDs only — zero private report content):**
  - `project.updated` (`{ project_id }`) — emitted by `routers/projects.py` after project create/update, stage replace, reference add/delete, member invite/role update/remove, and invitation accept/decline.
  - `report.updated` (`{ week_key }`) — emitted by `routers/me.py` after saving a weekly report.
  - `reflection.updated` (`{ reflection_id }`) — emitted by `services/reflections.py` after publish, close/reopen, recipient updates, and response submit (and `routers/admin_users.py` when a new user auto-enrolls).
  - `user.updated` (`{ user_id }`) — emitted by `routers/auth.py` when an invited user activates their account (`activated_at` set on first password change) and by `routers/admin_users.py` on user creation.

### Frontend (`frontend/src/`)
- **`utils/useEventStream.js`**: Ref-counted shared `EventSource('/api/v1/events/stream', { withCredentials: true })` per browser tab (auto-reconnects natively; safely no-ops when `EventSource` is unavailable in jsdom tests).
- **`utils/liveUpdates.js`**: Pure `buildWeekOverviewFingerprint(overview)` helper used by Admin Reports to decide whether to show **`[↻ Updates available]`**.
- **`utils/useLiveUpdateCheck.js`**: Subscribes to `report.updated` SSE events (and runs one catch-up check on `visibilitychange` / `window.focus`), keeping fingerprint comparison and draft preservation intact.
- **`App.jsx`**, **`StudentLayout.jsx`**, **`ProjectBlueprint.jsx`**, **`ProjectsManager.jsx`**, **`LabSettingsPage.jsx`**: Subscribe to matching events and invoke their existing refresh callbacks.

---

## 3. Privacy & Safety Invariants
- **Zero private content on SSE:** Payloads contain only `{ type, id }` invalidation signals; actual data is always fetched via authenticated REST endpoints enforcing `PRIVATE` visibility and role permissions.
- **Catch-up on wake:** Lightweight `visibilitychange` / `window.focus` checks remain so a tab waking from sleep or recovering from a brief network drop catches up immediately (since the in-memory hub does not replay missed events).
- **Draft safety:**
  - `ReportsOverview` never silently mutates visible rows — it surfaces `[↻ Updates available]` (`有新内容可更新`), which preserves `expandedUserId` and `replyDrafts` when clicked.
  - `ProjectsManager` skips auto-refreshing the open project detail pane while `detailDirty` is true.
- **No polling timers:** All three legacy `30s` `setInterval` timers have been removed.
- **UI restraint:** No pulsing dots, no middle-circle badges, no full-width shifting alert banners.
