# Student and Admin experience review

Date: 2026-12-30  
Source revision: `adb1587`, plus the README/architecture documentation additions present at the end of the review.  
Scope: documentation, frontend implementation, supporting reporting/project services, and local browser walkthroughs.

## Assessment

The platform has substantial feature coverage and a coherent academic visual identity. It needs a refinement pass before wider lab use. The main weaknesses are task hierarchy, truthful state feedback, and the amount of interface presented at once.

The generated feeling comes from repeated information, similar white cards for very different tasks, small pill controls everywhere, vague progress labels, and implementation terminology appearing in the product. The blue palette and restrained typography already suit the lab. Changing the visual theme would leave the more consequential problems intact.

The two intended workflows are good evaluation criteria:

- A student can submit an ordinary weekly update in under two minutes, with optional detail available when needed.
- An administrator can identify who needs help, understand the request, and act within about a minute.

The current implementation adds avoidable friction to both. There are also several concrete reliability issues to address before visual polish.

## Evidence and boundaries

Reviewed the README, architecture overview, design specification, implementation plan, relevant prototype markup, all Student/Admin page implementations, shared UI components, frontend tests, and the supporting reporting, summary, project, and membership services. The README links and architecture overview appeared during the review and were checked before finalizing this document.

Browser walkthroughs used the existing local app at `http://localhost:8000`, with seeded Student, Admin, and Alumni accounts. Inspected weekly reports, personal and lab monthly summaries, project blueprints, new-project entry, open directions and interest entry, Admin request expansion, project/direction management, Analytics drill-through, Lab Settings, account settings, and role switching. Desktop layout was inspected at an effective CSS viewport of approximately 1200 × 833; small-screen layout at 390 × 845. These are the dimensions reported by the page, rather than the browser viewport override values.

No reports, project records, directions, memberships, or credentials were saved or changed. A temporary unsaved report was used to verify draft loss, then discarded by navigation. Demo sessions were signed out and temporary browser sizing was reset.

Verification:

- Installed the locked frontend dependencies offline in an isolated `/private/tmp` copy; the repository's frontend files were not modified.
- Existing frontend suite: **31 passed** across three files.
- Production frontend build: **passed**.
- Repeated two existing Admin tests with their render helper wrapped in React `StrictMode`, matching `src/main.jsx`: **both failed**, reproducing the loading issue in R01. Only the temporary test copy was changed for this experiment.
- Backend tests were inspected, not rerun. Their fixture truncates the configured test database; an isolated database was not established during this review.
- Accessibility findings below are targeted source/browser observations, not a full assistive-technology or conformance audit. Slow-network and multi-user concurrency scenarios were assessed from code where noted, not exercised against live records.

## Preserve these decisions

- Keep `Seen` and request resolution independent. This is a useful domain distinction, and the API/tests deliberately support it.
- Keep students' original wording available beside summaries.
- Keep optional project detail optional. The fast overall-only check-in should remain a complete, useful workflow.
- Keep explicit privacy boundaries and alumni history preservation.
- Keep deterministic summaries in v1. The immediate need is better selection and presentation of facts.
- Keep route-based report/project navigation and the working Analytics-to-member drill-through.
- Keep shared project sections across roles, while allowing different viewing and editing emphasis.

## Priority map

P1 = reliability or trust issue to address before wider use. P2 = substantial usability refinement. P3 = secondary cleanup. Evidence labels distinguish browser observation, source-confirmed behavior, and a reproduced test failure.

| ID | Priority | Area | Finding |
| --- | --- | --- | --- |
| R01 | P1 | Admin implementation | Development `StrictMode` can leave Reports and Projects loading indefinitely |
| R02 | P1 | Student writing | Navigating away silently loses unsaved report text |
| R03 | P1 | Student/Alumni history | Reporting expectations are inconsistent with Admin tracking periods |
| R04 | P1 | Member administration | Consequential account actions look like ordinary status badges |
| R05 | P1 | Member creation | A roster refresh failure can prevent the temporary password from being shown |
| R06 | P2 | Weekly check-in | Save placement and “Logged” feedback obscure actual submission state |
| R07 | P2 | Student timeline | `Seen` takes visual precedence over an unresolved PI request |
| R08 | P2 | Responsive layout | History and navigation displace the primary task on small screens |
| R09 | P2 | Admin Reports | Repeated summaries consume space before actionable member detail |
| R10 | P2 | Shared projects | Manual progress duplicates the stage model and renders twice |
| R11 | P2 | Team activity | General member notes and project-specific updates form a noisy mixed feed |
| R12 | P2 | Monthly summaries | Overall-only reporting produces an impoverished recap |
| R13 | P2 | Admin metrics | Coverage and activity labels need clearer units and time scope |
| R14 | P2 | Review controls | Action labels, priorities, and local feedback are inconsistent |
| R15 | P2 | Privacy | The audience control does not sufficiently explain the different sharing scopes |
| R16 | P2 | Resilience | Failed loads can masquerade as empty content; recovery is weak |
| R17 | P2 | Accessibility | Several controls lack adequate names, focus feedback, or non-color cues |
| R18 | P2 | Navigation | Current mode, return paths, and direction selection need stronger orientation |
| R19 | P3 | Product copy | Disabled Phase 2 features make the product feel unfinished |
| R20 | P3 | Member management | Roster language and editing affordances are incomplete |

## Student experience

### R02 — Protect writing before simplifying the screen

**Evidence: browser-confirmed and source-confirmed.** Entered text in Overall Progress, opened Monthly Summary, then returned to the same week. The text and newly attached project block were gone, with no warning. Weekly form state is local to the page; changing week also reloads fields from the saved report. There is no draft recovery or navigation guard.

This is particularly costly in a platform whose core interaction is writing. Project detail links and the timeline invite users to leave while composing.

**Refinement:** distinguish an editable local draft from the published report. Preserve a draft per account/week or warn before discarding it. Make publication explicit: saving currently makes the report visible to admins immediately. Any local persistence must be account-scoped and cleared appropriately on sign-out.

**Acceptance:** moving between weeks, project details, and monthly history does not silently destroy text; the user can tell whether changes are published.

Source: [WeekWorkspace.jsx:80](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/WeekWorkspace.jsx:80).

### R03 — Use the same reporting expectations in Student and Admin views

**Evidence: browser-confirmed and source-confirmed.** The Alumni account lands on the current empty week and still sees `Due Fri`, followed by missing-report labels after its reporting period ended. Its tenure footer also ends in `Present`. An Admin with weekly reporting off similarly sees due/missing labels in Student View.

The Student timeline enumerates all weeks in the selected year and assigns due tags to unsubmitted weeks without consulting `reporting_periods`. Personal monthly counts also count elapsed calendar weeks without checking that person's expected reporting periods. Admin denominators use the period model. New members can therefore see missing weeks before tracking began, and inactive members can appear to owe reports they cannot submit.

**Refinement:** derive expected/not-expected states from the same period rules in both roles. Preserve optional backfill where desired without describing every empty historical week as an obligation. Land alumni on their latest submitted report or a useful history overview; end tenure at departure.

**Acceptance:** weeks before tracking, during a reporting pause, or after deactivation do not accrue missing/due obligations.

Sources: [reports.py:604](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/reports.py:604), [summary.py:309](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/summary.py:309), [StudentLayout.jsx:329](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentLayout.jsx:329).

### R06 — Separate “added to this form” from “saved”

**Evidence: browser-confirmed and source-confirmed.** Clicking `+ Log in W53` immediately changes the right-rail action to green `✓ Logged in W53`, even with an empty project note and no save. That label derives from the form's project blocks, not persisted updates. It also resets when leaving the week workspace, making the same project appear unlogged while browsing its blueprint.

The Save button sits after the content in a `justify-between` main column. In the inspected desktop week it was below the visible viewport, at roughly y=1103 while the viewport was 833px high. Saved reports reopen as editable forms without a prominent saved timestamp or unsaved-change indicator.

**Refinement:** use `Added to update` while composing and `Saved` only after persistence. Put a stable action/status area near the writing task, using a sticky footer if appropriate. Show the last saved time and whether changes remain unsaved. Avoid implying a separate draft-submission workflow unless one is implemented.

Sources: [StudentRightRail.jsx:56](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentRightRail.jsx:56), [WeekWorkspace.jsx:133](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/WeekWorkspace.jsx:133), [WeekWorkspace.jsx:659](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/WeekWorkspace.jsx:659).

### R07 — An acknowledgment must not visually hide an open request

**Evidence: source-confirmed.** Student timeline metadata returns `Seen` before checking `NEED_PI`. A report that is seen but unresolved therefore loses its request status in the timeline, although the request remains open in the backend. This weakens the otherwise sound `Seen` versus `Resolve` distinction.

**Refinement:** prioritize an open help request, with acknowledgment as secondary metadata. Consider clearer wording such as `Help requested`, `Seen`, and `Resolved`; retain the existing domain semantics.

**Acceptance:** marking a request seen never makes it appear resolved or merely routine in either role.

Source: [StudentLayout.jsx:20](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentLayout.jsx:20).

### R08 — Give the weekly task priority at each screen size

**Evidence: browser-confirmed.** At 390px CSS width, the full year of month headings sits above the Student workspace. The main region starts about 707px down the page. The project action needed to add optional notes is below the form, while helper copy still tells users to click cards “on the right.” At desktop width, the three columns also keep the writing canvas fairly narrow.

**Refinement:** use a compact current-week/date selector above the form and open full history on demand on small screens. Put `Add project update` inside the composing flow. Keep broader project exploration available separately or in a collapsible secondary area. Define intentional tablet behavior rather than simply stacking the desktop columns.

**Acceptance:** the current report's first input and submission state are accessible immediately on a phone; adding a project note does not require hunting beyond the form.

Sources: [Timeline.jsx:141](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/Timeline.jsx:141), [StudentLayout.jsx:391](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentLayout.jsx:391).

### R12 — Make monthly history useful to overall-only reporters

**Evidence: browser/source review.** The personal recap shows counts, project-specific update rows, and PI feedback. A student who follows the intended minimal workflow and writes only Overall Progress receives counts and week links, but no readable recap of that work. “Project Updates & Milestones” is a list of ordinary project logs; there is no separate milestone concept identifying those entries as milestones.

The lab monthly view similarly emphasizes aggregate status counts and a chronological log list. This is factual, but not yet a particularly useful monthly reading experience.

**Refinement:** include a compact chronological overview of original overall updates, optionally grouped by project where explicit links exist. Preserve source links and distinguish unresolved questions from historical resolved requests. Label ordinary logs honestly. This can remain entirely deterministic.

**Acceptance:** a month containing four overall-only reports produces a useful research history without requiring extra tagging or AI prose.

Sources: [StudentMonthlySummary.jsx:46](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentMonthlySummary.jsx:46), [ReportsOverview.jsx:120](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:120).

### R15 — Make sharing scope understandable at the point of writing

**Evidence: browser/source review.** `Admins only` and `Share with project teammates` appear as a small switch in the Overall Progress card. Project-specific notes have their own sharing behavior, while blocker text and PI feedback remain private. Those distinctions are not clearly explained in the composing UI.

The result is uncertainty about what “Admins only” covers and which project's teammates can read the overall update when a person belongs to several projects. This is a clarity finding, not a finding that the backend exposes unshared report text.

**Refinement:** provide a plainly named audience control with brief scope information: who can read the overall update, that project notes are visible to the relevant project team, and that the PI question/feedback remains private. Make the two possible audience choices discoverable without first toggling the setting.

Source: [WeekWorkspace.jsx:436](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/WeekWorkspace.jsx:436).

## Shared project and direction experience

### R10 — Decide what project progress is meant to represent

**Evidence: browser-confirmed and source-confirmed.** Project details render both a progress bar and a native range slider showing essentially the same quantity. Manual progress is independent of stage completion, but the heading calls it `Overall Stage Progress`. Arbitrary ranges produce labels such as `Advanced`. A stored value of 62 was announced as 62 by the progress bar while the step-5 native slider represented it as 60.

**Refinement:** choose one primary model. Stage status is already concrete and useful. If manual overall progress remains, label it as an estimate, explain its relationship to stages, and provide one editing control. Hiding percentage text does not resolve the ambiguity of the underlying percentage model.

**Acceptance:** people can explain what moving progress means and why it differs from marking a stage done.

Source: [ProjectSections.jsx:49](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/ProjectSections.jsx:49).

### R11 — Organize team activity by meaning, not record type alone

**Evidence: browser-confirmed and source-confirmed.** The feed can show the same member/week twice, including identical text once as an explicit project update and once as Overall Progress. General notes are loaded by current project membership rather than an explicit relationship between the note and that project. That context is useful, but it should not appear to be verified project-specific activity.

Week labels omit the year and are not source links. The Admin feed already contains a next-year `W01` alongside `W53`, making the missing year material. All explicit project updates are loaded without a corresponding recent-window limit, despite the “Recent” heading.

**Refinement:** group by member and week, show explicit project notes first, and place general member context in a clearly labeled secondary section. Consolidate repeated display text without deleting source records. Include dates/year where needed, source links, and a bounded initial history with load-more.

Sources: [projects.py:322](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/projects.py:322), [ProjectSections.jsx:861](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/ProjectSections.jsx:861).

### R18 — Strengthen orientation across modes and detail pages

**Evidence: browser/source review.** Student View has no persistent mode label or top-level Projects entry; it is largely navigated through the timeline and side rail. Switching an Admin into Student View removes the Admin navigation, while the lab-name home link still returns to Admin Reports. The same surrounding rails remain visible during project editing, new-project creation, and direction browsing.

Admin open-direction selection is component state under `?tab=open`; the selected direction is not encoded in its own URL. Refreshing or sharing the page does not preserve the particular direction. Existing project pages expose stage reorder/edit/remove controls throughout the reading surface.

**Refinement:** establish an obvious current mode and a small, stable set of destinations. Preserve week context when opening and returning from a project. Give directions stable selection URLs. Group stage management behind an explicit edit mode so project reading is calmer.

Sources: [Header.jsx:8](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/Header.jsx:8), [AccountMenu.jsx:89](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/AccountMenu.jsx:89), [ProjectsManager.jsx:1068](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ProjectsManager.jsx:1068), [ProjectSections.jsx:337](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/ProjectSections.jsx:337).

## Administrator experience

### R04 — Make account changes deliberate and their consequences visible

**Evidence: source-confirmed; actions intentionally not executed.** `● Active` looks like a status badge but immediately deactivates a member when clicked. `Reset Password` immediately resets the password and revokes existing sessions. Reporting on/off also changes expectations immediately, with little explanation of its effective period.

**Refinement:** separate read-only status from actions, preferably through a member detail surface or action menu. Before deactivation/reset, name the person and state the concrete consequence. For reporting changes, state when the change takes effect and that prior history remains available. Use confirmations selectively for these consequential changes, not every ordinary edit.

**Acceptance:** an admin can inspect a member's status without accidentally changing access or interrupting the member's session.

Source: [LabSettingsPage.jsx:455](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/LabSettingsPage.jsx:455).

### R05 — Do not make password handoff depend on a subsequent read

**Evidence: source-confirmed failure path, not live fault-injected.** After successful member creation, `handleAddMember` awaits a fresh roster request before opening the one-time temporary-password modal. If that read fails, the catch path reports failure to add the member and never shows the returned password, although the account was already created. Retrying creation then encounters an existing email.

**Refinement:** show and retain the successful creation result immediately. Refresh the roster independently, with a distinct refresh error if necessary. The member's identity, temporary credential, and next sign-in step should remain available until the admin deliberately dismisses them.

**Acceptance:** a successful create response followed by a failed roster refresh still produces a usable password handoff and accurate success state.

Source: [LabSettingsPage.jsx:179](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/LabSettingsPage.jsx:179).

### R09 — Compress the brief and get to the decision sooner

**Evidence: browser-confirmed.** The weekly overview displays an open question in Needs Attention, again in Needs Your Input, and again in the expanded member row. The summary repeats both project titles and status labels because the backend's formatted text includes information the frontend has already rendered. Examples include `Need PI` followed by `Need PI: …`, and a linked project title followed by that same title again.

The summary and request cards occupy much of the initial desktop viewport before the member records. Much of the project “summary” describes how many updates were logged rather than what changed.

**Refinement:** present a compact coverage line, actionable requests, and member detail with a clear handoff between them. Retain a separate slower-progress signal without repeating the same question. Render structured fields once; surface a short original update excerpt where useful. Preserve the student's wording and source navigation.

**Acceptance:** an admin can locate a question, inspect its context, and reply without scanning repeated versions of it.

Sources: [ReportsOverview.jsx:643](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:643), [summary.py:112](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/summary.py:112), [summary.py:165](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/summary.py:165).

### R13 — Define metric units and time windows in the interface

**Evidence: browser/source review.** The monthly header shows `Avg 3.0 / 10.6 submitted`; a fractional member denominator is mathematically explainable but difficult to interpret quickly. Monthly Missing counts aggregate member-week obligations, whereas a weekly Missing count means people. Current-week not-yet-submitted reports are also displayed as Missing before the Student due deadline.

Project activity uses explicit project logs for freshness and summary counts, even when the team feed contains overall updates. This is narrower than the README's broad promise of summaries across both sources. The Analytics range selector changes the matrix while project activity remains a fixed four-week measure; `Updated W53 (4)` does not explain what the number represents.

**Refinement:** label counts with their units and scope, distinguish pending from overdue where appropriate, and explain direct project notes versus general member context. Use coverage over clearly identified expected reports; exclude zero-obligation periods from misleading averages. Identify the fixed project window beside that table.

Sources: [ReportsOverview.jsx:168](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:168), [AnalyticsPage.jsx:206](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/AnalyticsPage.jsx:206), [projects.py:268](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/projects.py:268), [summary.py:389](/Users/rains/rainworkspace/1-ZJNU/labplatform/backend/app/services/summary.py:389).

### R14 — Use one predictable action vocabulary and feedback location

**Evidence: browser/source review.** Request actions include `Open`, `Resolve`, `Mark Resolved`, `Reopen`, and `✓ Resolved · Undo`. The expanded row also exposes Seen controls twice. The short `Seen` label functions as an action before being seen and a state afterward. Some errors appear above the entire overview, far from the row or composer that produced them.

`Remind` uses `Sending…`, `Sent`, and “Reminder sent,” although v1 records an in-app reminder and sends no email or WeChat message. A PI can reasonably overestimate its reach.

**Refinement:** use a consistent action/state vocabulary, one main reply action, and a separate explicit resolve option while preserving their independent semantics. Keep row errors and success feedback beside their controls. Name reminders as in-app and disclose the channel near the action. Do not add outbound delivery merely to justify the existing label.

Sources: [ReportsOverview.jsx:520](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:520), [ReportsOverview.jsx:704](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:704).

### R20 — Finish the routine roster maintenance workflow

**Evidence: browser/source review.** The degree filter mixes defaults such as `PhD` and `Master` with stored values such as `PhD Candidate` and `Master Student`. The year filter starts with hardcoded years. Add-member fields mainly rely on placeholders. Existing member rows expose reporting, password, and active-state controls, but no normal edit surface for academic metadata or role, although the API supports those updates.

**Refinement:** use a consistent vocabulary for program/track, derive years from relevant data, label fields persistently, and provide a compact member edit surface. Put the roster first, with Add Member as a deliberate secondary action. Treat role changes as a separate explicit permission-changing workflow.

Source: [LabSettingsPage.jsx:137](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/LabSettingsPage.jsx:137).

## Cross-cutting implementation and interface findings

### R01 — Fix request lifecycles under the actual app wrapper

**Evidence: reproduced test failure.** `src/main.jsx` enables `StrictMode`. The Admin Reports timeline effect records a fetched-year ref before the request resolves. Its cleanup marks the request inactive; when development StrictMode replays the effect, the ref guard prevents the replacement request. A bare Reports route then has no timeline/current week and remains loading.

Projects uses the same pattern with `listFetchedRef`: the first effect's response is discarded and the replay skips fetching. The original tests render the app without StrictMode, so all pass while missing this case.

**Refinement:** make effects safe to clean up and replay. Avoid using a “fetched” ref to represent an abandoned in-flight request. Add focused coverage using the real root wrapper.

**Acceptance:** fresh Admin Reports and Projects loads work in local Vite development with StrictMode enabled. This finding concerns development effect replay; the inspected production bundle loaded successfully.

Sources: [main.jsx:13](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/main.jsx:13), [ReportsOverview.jsx:345](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ReportsOverview.jsx:345), [ProjectsManager.jsx:833](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/ProjectsManager.jsx:833), [admin_view.test.jsx:494](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/__tests__/admin_view.test.jsx:494).

Reproduction: in an isolated frontend copy, import `StrictMode` in the Admin test file and wrap its `renderApp` helper's `MemoryRouter` in it. Run the existing tests matching `renders fixed-format Lab Summary` and `supports ProjectsManager Active/Open/Done`. Both failed waiting for their first page heading; the rendered states remained `Loading weekly reports…` and `Loading… / No project selected.`

### R16 — Distinguish empty, loading, stale, and unavailable

**Evidence: source-confirmed.** Student project/direction list loaders swallow some errors. Initial failures can look like “No active projects” or “No open directions,” while refresh failures retain previous content without a stale indicator. Many page error surfaces provide no direct retry. Session failures are thrown by the API helper but do not consistently refresh the authenticated shell into a reauthentication flow.

**Refinement:** define shared loading, empty, error, and stale-content patterns. Add a nearby retry where it helps. Preserve form text during failures, and guide expired-session recovery without discarding writing. Avoid turning a network problem into a false claim about lab data.

Sources: [StudentLayout.jsx:186](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/StudentLayout.jsx:186), [client.js:79](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/api/client.js:79).

### R17 — Make restrained styling usable with keyboard, touch, and low vision

**Evidence: targeted browser/source review.** Most secondary content and many controls use 12px text with small hit areas. Borderless report textareas remove focus outlines without a clear replacement. The blocker field relies on placeholder text rather than a visible persistent question label. The Analytics matrix uses the same dot shape for several statuses, differentiated visually by color; accessible labels exist, but a visible non-color distinction would help.

On small screens, the account button's name is hidden with `hidden sm:inline` while its initials avatar is `aria-hidden`, leaving it unnamed in the observed accessibility tree. The temporary-password modal declares itself modal without implementing focus containment/restoration. The forced-password modal has more deliberate focus handling, so modal behavior is inconsistent.

**Refinement:** create a compact shared set of controls with readable typography, adequate touch areas, visible keyboard focus, stable accessible names, labeled fields, and consistent dialog behavior. Use distinct status shapes or short text where color alone carries meaning. Test the two main workflows with keyboard and a screen reader.

Sources: [AccountMenu.jsx:112](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/components/AccountMenu.jsx:112), [WeekWorkspace.jsx:474](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/student/WeekWorkspace.jsx:474), [AnalyticsPage.jsx:128](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/AnalyticsPage.jsx:128), [LabSettingsPage.jsx:11](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/admin/LabSettingsPage.jsx:11).

### R19 — Remove development roadmap language from ordinary tasks

**Evidence: browser-confirmed.** Sign-in and account settings display disabled WeChat controls and `Phase 2` labels. These occupy useful space and advertise incompleteness without helping a person sign in or maintain an account.

**Refinement:** show supported sign-in methods in the live product. Keep future integration plans in documentation or a deliberate product-roadmap surface. Similar cleanup should favor concrete labels such as “Project update” over implementation language when the latter does not help users.

Sources: [SignInPage.jsx:114](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/shared/SignInPage.jsx:114), [AccountSettingsPage.jsx](/Users/rains/rainworkspace/1-ZJNU/labplatform/frontend/src/pages/shared/AccountSettingsPage.jsx).

## Documentation review

### D01 — The anti-slop rules are mostly visual prohibitions

The spec/plan ban gradients, sparkle icons, percentages, decorative accents, and vanity charts. These prevent recognizable generated styling, but do not establish hierarchy, information density, truthful feedback, or the intended interaction for each task. Some current friction follows the prescribed design closely: persistent three-column Student layout, a full optional goal card, and manual progress alongside stages.

Add positive rules: a clear primary action per task; progressive disclosure for optional authoring; no success state before persistence; meaningful audience labels; distinct loading/empty/error states; and layouts defined for desktop, tablet, and phone. Keep domain invariants separate from exact component arrangements so useful layout changes do not require revisiting privacy or reporting policy.

### D02 — Reconcile product promises with implemented summary scope

The README describes project activity summaries across explicit logs and collaborator overall updates. The implementation's recent summary and activity counts use explicit project updates; overall text is available in the team feed. The detailed spec itself distinguishes those concepts more carefully in places. Decide what each summary promises and align the README, labels, API contracts, and acceptance checks.

Likewise, document in-app-only reminders and immediate report publication in the user-facing workflow. They are documented technically but remain easy to misunderstand in the interface.

### D03 — Separate the historical plan from the current operating guide

The new architecture overview provides a useful concise map of components, deployment shape, and invariants, and the README now links to it and the implementation plan. The spec still says `Ready for Approval`, and the implementation plan's steps remain unchecked despite the implemented repository. The README has no concise operational quickstart. It remains difficult to distinguish intended behavior, completed work, actual verification, and future work.

Retain the original plan as history, add an implementation-status/verification record, and provide short instructions for local development, demo access, isolated testing, and deployment links. The next UX plan should include task-based acceptance criteria and unusual states rather than only component-presence checks.

Sources: [README.md](/Users/rains/rainworkspace/1-ZJNU/labplatform/README.md), [architecture overview](/Users/rains/rainworkspace/1-ZJNU/labplatform/docs/architecture.md), [design specification](/Users/rains/rainworkspace/1-ZJNU/labplatform/docs/superpowers/specs/2026-12-29-labplatform-design.md), [implementation plan](/Users/rains/rainworkspace/1-ZJNU/labplatform/docs/superpowers/plans/2026-12-29-labplatform-implementation.md).

## Recommended refinement order

This is a proposed sequence for subsequent planning, not an implementation plan or approval to change product behavior.

1. **Restore trust in state and actions.** Address R01–R07, including draft protection, reporting expectations, deliberate member changes, credential handoff, and truthful saved/request states. Add focused regressions for the reproduced defects.
2. **Refine the Student weekly workflow.** Establish responsive navigation, an obvious writing area, clear audience selection, and a stable save/status area. Keep optional project notes close to the form and move broader exploration out of its way.
3. **Refine Admin triage.** Compress the brief, remove repeated information, improve request/reply controls, clarify reminder delivery, and keep errors local. Preserve original reports and separate acknowledgment from resolution.
4. **Simplify project reading and maintenance.** Resolve the progress model, group team notes, introduce a clearer stage-editing mode, and clarify direction-to-project transitions.
5. **Improve history and finish shared UI patterns.** Make monthly recaps valuable for overall-only reporters, clarify metric units, complete roster maintenance, and apply the same typography, focus, form, and recovery patterns across both roles.

Useful success checks for the next plan:

- A first-time student can complete an ordinary check-in in under two minutes and correctly identify whether it is published.
- Navigating for context never silently loses writing.
- The Student workflow is immediately reachable at 390px width, and remains comfortable at tablet and desktop widths.
- A PI can identify an open question, inspect context, reply, and deliberately resolve it in about a minute.
- A seen-but-unresolved request remains visibly open in both roles.
- New, paused, and Alumni members receive accurate reporting expectations.
- An overall-only reporting month still produces useful history.
- Creation followed by refresh failure, expired sessions, and unavailable lists produce accurate recoverable states.

## Product decisions to settle during planning

- Should open PI requests also have a cross-week inbox? The current queue is scoped to the selected week, as designed; older unresolved requests can require historical navigation. A persistent inbox would be a scope decision, not a correction to the current weekly contract.
- Should project progress be stage-led, manually estimated, or a combination with explicitly different meanings?
- Is the default Student destination primarily Weekly Update, with History and Projects as separate destinations, or should the three-column workspace remain the desktop organizing model?
- Should expressing interest merely notify admins, or also imply potential team enrollment? Promotion currently uses interested members to seed the project. A clear roster preview and student-facing explanation would make this transition more predictable.
- Which monthly facts matter most to the PI: unresolved decisions, project changes, reporting coverage, or a combination? Their order should determine the recap layout.

The next planning pass should make those choices around one Student check-in and one Admin review flow, then extend the resulting patterns to the remaining features.
