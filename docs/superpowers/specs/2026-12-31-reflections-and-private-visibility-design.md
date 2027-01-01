# Design: Custom Written Reflections & `Private` Visibility

**Status:** Implemented *(updated 2027-01-01 with `任务` naming, recipient editing, and `auto_include_new_members`)*
**Date:** 2026-12-31
**Size:** Project (backend schema + API + Admin & Student UI)

## Intent & Why
1. **Custom Reflections:** Weekly reports follow a fixed ISO-week structure. Milestone moments (like 2026 year-end summaries and 2027 planning) need standalone, Admin-authored open-text questionnaires with deadlines, reminders, and clean review workflows.
2. **`Private` (`仅自己可见`) Visibility:** Students sometimes want to write and save notes on their account without anyone else — including Admins/PI — reading them yet. Adding a true `Private` visibility option to **both** weekly reports and reflections gives students a safe personal scratchpad stored in the database.

## Goals / Non-Goals / Anti-Goals
- **Goals:**
  - True **`Private` (`仅自己可见`)** visibility mode (**Option B**) on **both** weekly reports and reflections.
  - Standalone **`Reflections`** module (`DRAFT → OPEN → CLOSED`) with custom open-text prompts, optional due date, snapshotted recipients on publish, **`✓ Seen` toggle** (independent), and **optional append-only reply/feedback thread** (same behavior as weekly reports).
  - Clean audit logging (`audit_logs`) for publish, close, reopen, remind, and delete-draft actions.
- **Non-Goals:** No polls/ratings/branching builder, no anonymous voting, no AI auto-summarization, no changes to `Analytics` formulas beyond treating `Private` weekly reports as unsubmitted.
- **Anti-Goals:** Never leak any text or "started writing" signal from a `Private` report/reflection to Admins or teammates; never silently widen visibility after publish.

## Approaches Considered
- **A. Reuse `weekly_reports` for reflections:** Fights fixed ISO weeks, `reporting_periods`, and `Analytics`. Rejected.
- **B. Dedicated `Reflections` module + `visibility` field on `weekly_reports` and `reflection_responses`:** Clean separation, zero disruption to weekly analytics, reuses existing auth, `ConfirmDialog`, `Seen`, feedback thread, and in-app reminder patterns. **(Selected)**
- **C. `Private` visible to Admins as `"Submitted · Private"` (Option A):** Rejected by user in favor of **Option B** (true scratchpad — strictly unsubmitted to Admins until switched off `Private`).

## Key Decisions (Settled by User)
1. **`Private` (`仅自己可见`) = Option B (both Weekly Reports & Reflections):**
   - Stored on the author's account in Postgres; returned **only** to the author.
   - Completely invisible to Admins and teammates (counted as **unsubmitted** in Admin `Reports`, `Analytics`, and `Reflections` counts; Admins may therefore still send a normal in-app reminder).
   - Student's own `Timeline` / list shows a quiet `Private` / `仅自己可见` indicator so they never mistake a private save for a submitted report.
   - **`Need PI` requires switching off `Private`:** if a student selects `Need PI` while `Private` is active on a weekly report, prompt/require switching to `Admins only` or `Project teammates` (or disable `Need PI` with a short tooltip).
   - Switching a `Private` record to `Admins only` or `Project teammates` submits it normally (`submitted_at` set/updated).
2. **Feedback on Reflections:**
   - **`✓ Seen` toggle** (independent) **+** **optional append-only reply/feedback thread**, matching weekly reports' exact behavior.

## Data Model (Minimal Migration)

### 1. Weekly Reports Extension
- Add `visibility` enum (`PRIVATE` | `ADMINS` | `TEAMMATES`, default derived from existing `share_with_teammates`: `true → TEAMMATES`, `false → ADMINS`) to `weekly_reports`.
  - Keep `share_with_teammates` synced for backward compatibility or migrate cleanly inside one Alembic revision.
  - All Admin (`get_week_overview`, `get_month_summary`, `analytics`, `exports`) and teammate queries **exclude `visibility = 'PRIVATE'` rows completely** (they behave as if unsubmitted).
  - Author (`GET /api/v1/me/reports/{week_key}`, `GET /api/v1/me/timeline`) sees their own `PRIVATE` row with a `is_private` / `visibility: 'PRIVATE'` marker.

### 2. Custom Reflections Tables
- **`reflections`:** `id`, `title`, `description`, `visibility` (`ADMINS` | `LAB`, default `ADMINS`, **locked on publish**), `status` (`DRAFT` | `OPEN` | `CLOSED`), `due_date` (nullable `Date`), `auto_include_new_members` (`Boolean`, default `false`), `created_by`, `published_at`, `closed_at`, `created_at`, `updated_at`.
- **`reflection_questions`:** `id`, `reflection_id`, `position`, `prompt_text`, `helper_text` (nullable), `is_required` (default `true`).
- **`reflection_recipients`:** `(reflection_id, user_id)` composite PK (snapshotted on publish), `reminded_at`, `reminded_by`, `seen_by_admin` (default `false`), `seen_at`, `seen_by_id`.
- **`reflection_responses`:** `id`, `reflection_id`, `user_id` (unique pair), `visibility` (`PRIVATE` | `ADMINS` | `LAB`, default `ADMINS`), `submitted_at`, `updated_at`.
  - Note: a student can never widen a response to `LAB` if the reflection itself is `ADMINS`.
  - `visibility = 'PRIVATE'` behaves identically to Option B above (excluded from Admin/peer queries and submission counts).
- **`reflection_answers`:** `(response_id, question_id)` composite PK, `body_text`.
- **`reflection_feedback_notes`:** `id`, `response_id`, `author_id`, `body_text`, `created_at` (append-only, mirrors weekly report `feedback_notes`).

## API Summary
- **Admin (`/api/v1/admin/reflections`, `ADMIN` only):**
  - `GET /`, `POST /`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}` (draft only)
  - `POST /{id}/publish` (snapshot recipients; supports custom `recipient_ids` and `auto_include_new_members`)
  - `PUT /{id}/recipients` (add/remove recipients or toggle `auto_include_new_members` while `OPEN`; emits SSE `reflection.updated`)
  - `POST /{id}/close`, `POST /{id}/reopen`
  - `PATCH /{id}/recipients/{user_id}/seen`
  - `POST /{id}/responses/{response_id}/feedback` (optional append-only reply)
  - `POST /{id}/remind` (single `user_id` or all unsubmitted/unreminded)
  - `GET /{id}/export?format=md|csv`
- **Member (`/api/v1/me/reflections`, authenticated):**
  - `GET /` (pending count + list of reflections for user)
  - `GET /{id}` (prompts, user's own response even if `PRIVATE`, peer non-private responses only when reflection `visibility == LAB`)
  - `PUT /{id}/response` (create/update answers + `visibility` while `status == OPEN`)

## Left to the Builder (Reasonable Defaults)
- **Default recipients on publish:** active members with `participates_in_reports = true`, tweakable via checkboxes before hitting **Publish**.
- **Peer visibility timing when `LAB`:** show peers' non-private responses only *after* the viewer submits their own non-private response (reduces anchoring).
- **Student nav placement:** quiet **`任务` / `Questionnaires`** link in the Student top header (shown only when the user has at least one questionnaire) + a single-line pending banner inside the `StudentLayout` `space-y-2` banner stack when an `OPEN` questionnaire is unsubmitted.
- **New-member enrollment:** when creating a new active user, `admin_users.py` automatically enrolls them into any `OPEN` questionnaire with `auto_include_new_members = true` (and emits SSE `reflection.updated`).
- **Personal export:** include user's own submitted (and optionally `PRIVATE`) reflections in `Account Settings → Download my history`.
- **UI views for Admin:** toggle between `By Person` and `By Question` inside an open reflection, reusing existing card styles, `ConfirmDialog`, and right peek/inline feedback styling.
