# Proposal: Custom Written Reflections (Ad-Hoc & Year-End Check-Ins)

**Status:** Proposal (for discussion before design approval & planning)
**Date:** 2026-12-31
**Scope:** New lightweight module — backend schema/API + Admin `Reflections` tab + Student in-app prompt & response view

---

## 1. Problem & Motivation

Weekly reports in `labplatform` are built around a fixed ISO-week structure (`Overall Progress`, `Next Week's Goal`, status, private blocker). That keeps weekly check-ins fast and predictable, but doesn't fit milestone moments like **end-of-2026 summaries and start-of-2027 planning**, where the PI wants to:

1. Define a custom set of **written reflection prompts** (e.g., 3–6 open-text questions).
2. Send those prompts to everyone in the group with an optional deadline.
3. Notify members so they know there is something waiting to be filled out.
4. Track who has submitted and read responses cleanly across the lab.

---

## 2. Approaches Considered

| Approach | Summary | Trade-off | Verdict |
| :--- | :--- | :--- | :--- |
| **A. Reuse `weekly_reports`** | Add custom prompt fields onto special "annual" ISO weeks. | Fights the fixed ISO-week calendar, `reporting_periods`, `Analytics` matrix, and fixed report columns. | Rejected |
| **B. Dedicated `Reflections` module** | Small, standalone prompt-sheet model alongside weekly reports, reusing existing auth, `ConfirmDialog`, `sessionStorage` drafts, `Seen`, and in-app reminder patterns. | One small migration + focused API/UI; zero disruption to weekly check-ins or `Analytics`. | **Recommended** |
| **C. Full form / poll builder** | Support multiple choice, rating scales, branching logic, charts, and anonymous voting. | Much heavier UI and schema than written reflections need; risks cluttering a calm internal tool. | Deferred (Phase 2 if ever needed) |

---

## 3. Core Design & Experience

### 3.1 What a Reflection Is (v1)
- A **named, standalone written questionnaire** created by an Admin — e.g., *"2026 Year-End Reflection & 2027 Plan"*.
- Contains:
  - **Title** and optional short **intro / instructions**
  - **Optional due date** (date only, `Asia/Shanghai` — no time-zone confusion)
  - **Audience / visibility** — proposed default: **Admin picks per reflection** (`Admins only` [default] or `All recipients`). **Locked once published** so members can always trust the audience caption they saw when writing.
  - **Ordered list of open-text prompts** (each with `prompt_text`, optional `helper_text`, and `is_required` toggle). Reorderable while `DRAFT`.
- Lifecycle: **`DRAFT` → `OPEN` (published) → `CLOSED`** (Admins can reopen a closed reflection if late edits are needed).

### 3.2 Admin Experience (`Reflections` tab)

Add a 4th quiet item in the Admin top navigation: `Reports` · `Projects` · `Analytics` · **`Reflections`**.

```text
Reflections                                     [+ New Reflection]

Open
  2026 Year-End Reflection & 2027 Plan
  Due Jan 5, 2027 · Admins only · 7 / 10 submitted          Open →

Draft
  Spring 2027 Lab Retreat Prep
  4 prompts · Not yet sent                                  Edit →

Closed
  (none yet)
```

Inside an **open reflection**, the Admin gets:
- **Completion strip:** `7 / 10 submitted`, `Remind All (K)` (in-app only, counting only un-reminded missing recipients), and a **`Copy WeChat announcement`** button (copies title, due date, and direct link `${origin}/student/reflections/:id` for pasting into the lab group chat).
- **View toggle: `By Person` | `By Question`**
  - **`By Person`** — mirrors weekly `Member Updates`: list of all recipients (`Submitted` / `Missing`), expandable full answers, independent `✓ Seen` toggle, and per-row `Remind (in-app)`.
  - **`By Question`** — groups every submitted member's answer under each prompt (`Q1: What were your biggest takeaways from 2026?`), which makes drafting a lab-wide year-end summary dramatically faster.
- **Export:** Download as **Markdown** (clean, readable archive for the PI) or **CSV** (spreadsheet backup).
- **Controls:** `Close reflection` / `Reopen` (with inline confirm or `ConfirmDialog`).

### 3.3 Member / Student Experience

- **Discovery & in-app notification:**
  - When an active member has at least one `OPEN` reflection they have **not yet submitted**, show a calm, single-line banner at the top of `/student/*` (below the header):
    > **Open reflection:** *2026 Year-End Reflection & 2027 Plan* · Due Jan 5, 2027 — **[Fill out →]**
  - Add a quiet **`Reflections`** link (with a subtle count badge when pending) in the Student header / account-adjacent nav or sidebar so members can always revisit open and past reflections.
- **Writing form:**
  ```text
  ← Reflections

  2026 Year-End Reflection & 2027 Plan
  Due Jan 5, 2027 · Visible to: Admins only (locked)

  [Short intro from the PI...]

  1. Looking back at 2026, what progress are you most proud of? *
     ┌──────────────────────────────────────────────────────────┐
     │ Auto-growing textarea...                                 │
     └──────────────────────────────────────────────────────────┘

  2. What slowed you down or remained unfinished?
     ...

  3. What are your main goals for the first half of 2027? *
     ...

  Unsaved changes                        [Save / Submit Reflection]
  ```
  - Reuses the Student weekly workspace patterns: **auto-growing textareas**, account-scoped **`sessionStorage` draft protection** (cleared on logout), `beforeunload` warning when dirty, inline field errors that clear on edit, and immediate publication on submit.
  - Members can **edit their submitted answers while the reflection is `OPEN`**; once `CLOSED`, responses become read-only.
  - If the reflection's visibility is `All recipients`, submitted members (or all recipients — see Open Question #2) can browse peer responses under a clean `Team Responses` section.
- **Alumni safety:**
  - Deactivated/Alumni accounts are **not** added as recipients to newly published reflections and see no pending banners.
  - Historical reflections they submitted remain read-only and should be included in their personal data export.

---

## 4. Notifications Reality Check

Today, `labplatform` is **in-app only** — there is no email, SMS, or WeChat push backend configured. This proposal stays honest about that boundary:

- Publishing or clicking `Remind (in-app)` immediately surfaces the reflection banner and badge inside the app when members sign in (same disclosure pattern as weekly `Remind (in-app)`).
- To bridge the gap to lab group chats with zero external dependencies, the Admin view provides a one-click **`Copy WeChat announcement`** button (title, due date, direct URL).
- External email / WeChat notifications remain a separate future integration (Phase 2).

---

## 5. Minimal Data Model & API Surface

### 5.1 Database Tables (1 Alembic migration)

1. **`reflections`**
   - `id` (UUID PK), `title` (Text), `description` (Text, default `""`)
   - `visibility` enum (`ADMINS` | `LAB`, default `ADMINS`, **immutable once published**)
   - `status` enum (`DRAFT` | `OPEN` | `CLOSED`, default `DRAFT`)
   - `due_date` (Date, nullable)
   - `created_by` (FK `users.id`), `published_at`, `closed_at`, `created_at`, `updated_at`
2. **`reflection_questions`**
   - `id` (UUID PK), `reflection_id` (FK `reflections.id` ON DELETE CASCADE)
   - `position` (Int), `prompt_text` (Text), `helper_text` (Text, nullable), `is_required` (Bool, default `true`)
   - Question structure locks once published (minor typo edits allowed? — builder call or keep editable text without changing `id`/deleting questions that have answers).
3. **`reflection_recipients`** *(snapshotted on publish)*
   - `reflection_id` (FK ON DELETE CASCADE), `user_id` (FK `users.id`), composite PK
   - `reminded_at`, `reminded_by` (nullable)
   - `seen_by_admin` (Bool, default `false`), `seen_at`, `seen_by_id`
   - Snapshotting on publish prevents later cohort changes or graduations from silently distorting the denominator (`7 / 10 submitted`), and lets Admins explicitly choose whether to include non-reporting Admins or specific active members.
4. **`reflection_responses`** & **`reflection_answers`**
   - `reflection_responses`: `id`, `reflection_id`, `user_id` (unique pair), `submitted_at`, `updated_at`
   - `reflection_answers`: `response_id` (FK ON DELETE CASCADE), `question_id` (FK ON DELETE CASCADE), `body_text` (Text), composite PK `(response_id, question_id)`

All lifecycle and triage actions (`publish`, `close`, `reopen`, `remind`, `remind_all`, `delete_draft`) write entries to the existing **`audit_logs`** table.

### 5.2 API Endpoints

**Admin (`/api/v1/admin/reflections`, `ADMIN` role only):**
- `GET /api/v1/admin/reflections` — list grouped/sorted reflections with recipient & submitted counts
- `POST /api/v1/admin/reflections` — create `DRAFT` with ordered questions
- `GET /api/v1/admin/reflections/{id}` — full detail (questions, recipient statuses, responses, answers; supports both `By Person` and `By Question` rendering client-side)
- `PATCH /api/v1/admin/reflections/{id}` — edit draft fields & replace questions (while `DRAFT`; metadata like `due_date` / `title` / `description` editable while `OPEN`)
- `DELETE /api/v1/admin/reflections/{id}` — delete `DRAFT` only
- `POST /api/v1/admin/reflections/{id}/publish` — snapshot recipients (default: active users with `participates_in_reports = true`, optional explicit `recipient_ids` override), set `status = OPEN`, `published_at`
- `POST /api/v1/admin/reflections/{id}/close` and `/reopen`
- `POST /api/v1/admin/reflections/{id}/recipients/{user_id}/seen` — toggle `seen_by_admin`
- `POST /api/v1/admin/reflections/{id}/remind` (single `user_id` or all un-submitted/un-reminded)
- `GET /api/v1/admin/reflections/{id}/export?format=md|csv` — download responses archive

**Member (`/api/v1/me/reflections`, any authenticated user):**
- `GET /api/v1/me/reflections` — pending `OPEN` count + list of reflections where the user is a recipient (plus any `OPEN`/`CLOSED` `LAB`-visible ones if appropriate)
- `GET /api/v1/me/reflections/{id}` — prompts, user's own saved response, and (strictly when `visibility == LAB` and viewer is allowed) peer responses
- `PUT /api/v1/me/reflections/{id}/response` — submit or update answers while `status == OPEN` and user is an active recipient

---

## 6. Non-Goals & Guardrails

- **No choice/poll/rating/branching builder in v1:** strictly open-text written prompts.
- **No anonymous mode in v1:** reflections are attributed by member name so the PI can track completion and follow up.
- **No AI/LLM auto-summarization in v1:** aligns with the project's deterministic v1 rule; `By Question` view + Markdown export already make manual or offline synthesis effortless.
- **No changes to `weekly_reports` or `Analytics`:** attendance percentages and weekly timelines stay completely isolated from ad-hoc reflections.
- **No silent visibility upgrades:** `ADMINS` ↔ `LAB` is locked once published so trust in the audience label is never broken.
- **Project constraints preserved:** plain JavaScript frontend, zero external CDN dependencies, zero real-time WebSocket requirement, full rollback/audit records.

---

## 7. Open Questions (to Settle Before Implementation)

1. **Visibility policy:** Confirm **Admin picks per reflection (`Admins only` default vs `All recipients`), locked on publish** — or should reflections always be `Admins only`?
2. **Peer visibility timing (if `LAB` visibility is enabled):** Should members be able to read others' answers immediately, or only *after* submitting their own (to reduce anchoring)?
3. **Admin feedback / replies:** Is the `✓ Seen` toggle enough for v1, or does the PI also want an append-only comment thread on each member's reflection (similar to weekly `PI Feedback`)?
4. **Default recipient list on publish:** Default to all active members with `participates_in_reports = true` (excluding Alumni and non-reporting Admins), with checkboxes to tweak before hitting **Publish**?
5. **Personal export:** Should submitted reflections be included inside `Account Settings → Download my history` so departing students / Alumni take them along too?
6. **Student navigation placement:** Quiet `Reflections` link next to the account menu in the top header (only rendered when at least one reflection exists for the user), plus the single-line pending banner — or always visible in the Student header?
