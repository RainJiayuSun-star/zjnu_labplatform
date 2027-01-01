# Proposal: Readable Typography Scale (Larger, Accessible Font Sizes)

**Status:** Proposal (for discussion before implementation)
**Date:** 2026-12-31
**Scope:** Frontend-only — Tailwind type scale / `index.css` + incremental cleanup across `frontend/src/`

---

## 1. Problem & Current Audit

A quick count across `frontend/src/` shows the UI leans heavily on small font sizes:

| Class | Size | Count | Typical Use Today |
| :--- | :--- | ---: | :--- |
| `text-[11px]` | `11px` | 12 | Tooltips, section labels, tiny status hints |
| `text-xs` | `12px` | **269** | Member rows, buttons, pills, metadata, form labels, sidebar items |
| `text-[13px]` | `13px` | 16 | Top nav links, secondary actions |
| `text-sm` | `14px` | 83 | Report textareas, body prose, project descriptions |
| `text-[15px]` | `15px` | 31 | Card headings |
| `text-base` | `16px` | 6 | Subheadings |
| `text-lg` | `18px` | 6 | Brand / modal titles |

At `12px` (`text-xs`) for primary interactive rows and labels — and `11px` for hints — the interface feels crisp on a laptop at close range, but **strains readers with weaker eyesight or older users** (and feels even tighter once Simplified Chinese characters are introduced, since dense Hanzi strokes lose legibility below `13–14px`).

---

## 2. Target Type Scale (Calm, Readable, Still Compact)

Keep the clean Notion-like hierarchy without bloating card padding or turning headings oversized:

| Role | Current | Proposed | Notes |
| :--- | :--- | :--- | :--- |
| Micro-hints / tooltips / `Replied ✓` | `11px` | **`12.5–13px`** | Eliminate `text-[11px]` completely |
| Pills, timestamps, secondary metadata | `12px` (`text-xs`) | **`13px`** | Still visually quiet via color (`#515f74` / `#8a96a8`), not microscopic size |
| Compact rows, buttons, nav links, sidebar weeks | `12–13px` | **`14px` (`text-sm`)** | Comfortable default for scanning & clicking |
| Primary body prose & textareas | `14px` (`text-sm`) | **`15px` (`1.6` line-height)** | Easy reading for weekly updates & Chinese text |
| Card headings (`Member Updates`, `Overall Progress`) | `15px` | **`16px` (`text-base`)** | Clear anchor without shouting |
| Page title (`Week 51`, `Lab Settings`) | `24px` (`text-2xl`) | **`26px`** | Gentle bump for visual balance |

**Design rule:** Create hierarchy through **weight and contrast** (`font-semibold #1c2430` vs `font-normal #515f74`) rather than shrinking text below `13px`.

---

## 3. Implementation Approaches

| Approach | Summary | Trade-off | Verdict |
| :--- | :--- | :--- | :--- |
| **A. Root `html { font-size: 17px }` or `18px` only** | Scales all `rem`-based Tailwind classes globally in 1 line. | Quick preview, **but** leaves `text-[11px]` / `text-[13px]` / `text-[15px]` untouched and slightly inflates `rem` padding/gaps/sidebar widths too. | Good only for quick testing |
| **B. Override `--text-*` tokens in `@theme` (`index.css`)** | Lift `--text-xs` (`0.8125rem` / `13px`), `--text-sm` (`0.9375rem` / `15px`), etc., plus replace the 12 `text-[11px]` usages. | Zero churn across 269 class sites; preserves exact spacing, layout widths, and `rem` heights! | **Recommended (Phase 1)** |
| **C. Optional user text-size preference (`Default` / `Large`)** | Add a quiet toggle in `Account Settings` persisted in `localStorage` that sets `data-text-size="large"` on `<html>`. | Great for individual PI/older-user comfort without forcing one size on everyone. | Optional Phase 2 |

---

## 4. Layout & Overflow Checks

Before merging, verify these areas at both `1280px` and `1440px` desktop widths:
- **Top nav bar:** Ensure links (`Reports` · `Projects` · `Analytics`) and lab title don't wrap awkwardly.
- **Left Timeline sidebar (`272px` default):** Check 1-line week rows (`W51  Dec 14–20  2/3`) fit without truncation.
- **Admin `Reports` rows & right peek panel:** Check `Resolve` / `Seen` pills stay on one line (`whitespace-nowrap`).
- **Student `WeekWorkspace`:** Check `Admins only` / `Project teammates` pills and status pills don't wrap awkwardly beside headings.
- **Modals & `Lab Settings`:** Verify form labels and helper text maintain clean vertical rhythm.

---

## 5. Open Questions

1. Start with **Approach B** (global `@theme` scale lift + removing `text-[11px]`), or also add an optional **`Default` / `Large`** toggle in `Account Settings`?
2. Should this land **before** Chinese localization so CJK stroke legibility is dialed in from day one? *(Recommended: yes.)*
