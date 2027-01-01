# Design: Readable Typography Scale

**Status:** Implemented *(updated 2027-01-01 to reflect final bumped scale)*
**Date:** 2026-12-31
**Size:** Small change (frontend-only)

## Intent & Why
Across `frontend/src/`, `text-xs` (`12px`) appears 269 times and `text-[11px]` (`11px`) appears 12 times. This makes primary rows, buttons, pills, and labels hard to read for users with weaker eyesight or older users, and will hurt legibility further once Simplified Chinese (`zh-CN`) characters are rendered.

## Goals / Non-Goals / Anti-Goals
- **Goals:** Single comfortable default type scale for everyone; eliminate `11px` text; keep the calm, compact Notion-like layout intact.
- **Non-Goals:** No optional `Default / Large` toggle in `Account Settings`; no layout redesign or backend changes.
- **Anti-Goals:** Do not bloat card padding or sidebar widths, and do not shrink text below `13px` to fit cramped rows.

## Constraints
- Plain JavaScript/CSS only; zero new dependencies.
- Keep `1280px` and `1440px` desktop widths free of awkward nav, sidebar, or pill wrapping.

## Approaches Considered
- **A. Global `html { font-size }` bump:** 1-line change, but leaves arbitrary `text-[11px]`/`text-[13px]`/`text-[15px]` untouched and inflates `rem` padding/gaps/widths.
- **B. Override Tailwind `@theme` `--text-*` tokens in `index.css` + remove `text-[11px]`:** Minimal churn across 269 class sites, preserves exact spacing and widths, and scales cleanly. **(Selected)**
- **C. Per-user `Default / Large` toggle:** Explicitly declined by user; one well-tuned default is cleaner.

## Design
Override the type tokens in `frontend/src/styles/index.css`:

| Role | Before | After (Final) |
| :--- | :--- | :--- |
| Micro-hints / tooltips / `Replied ✓` | `text-[11px]` (`11px`) | `text-xs` (`14px`) |
| Pills, timestamps, secondary metadata | `text-xs` (`12px`) | `14px` (`0.875rem`) |
| Rows, buttons, nav links, sidebar items | `12–13px` | `14–16px` (`text-xs` / `text-[14px]` / `text-sm`) |
| Body prose & textareas | `text-sm` (`14px`) | `16px` (`1rem`, line-height `1.6`) |
| Card headings | `text-[15px]` | `17px` (`1.0625rem`, `text-base`) |
| Page titles | `text-2xl` (`24px`) | `28px` (`1.75rem`) |

### Left to the Builder
- Replace the 12 `text-[11px]` occurrences with `text-xs` (`13px`).
- Check top nav, left `Timeline` (`272px`), Admin `Reports` rows + right peek panel, Student `WeekWorkspace` header/status pills, and `Lab Settings` modals at `1280px` and `1440px` and nudge `whitespace-nowrap` / minor spacing only where wrapping occurs.
- Run existing Vitest suite and `npm run build`, then visually check in Docker.
