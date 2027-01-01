# UI Style & Interaction Guide

Concise baseline established by the Admin View cleanup. Reuse these patterns across Student View and new pages instead of inventing one-off layouts or extra chrome.

---

## 1. Page Width & Alignment
- **Primary canvas:** `bg-[#f9f9fd]`
- **Content container:** `max-w-5xl w-full` (with `mx-auto` on standalone pages like `Analytics`, `Account Settings`, `Lab Settings`).
- **Outer padding:** `p-6 sm:p-8` (pages with a left sidebar use `lg:pl-[max(3.5rem,calc(50vw-32rem-var(--sidebar-w)))] lg:pr-8` so content stays aligned with standalone pages).
- **Page title:** `text-2xl font-semibold tracking-tight text-[#194d79]` (`Source Serif 4` is reserved for the top-left lab brand title only).
- **Section heading:** `text-base font-semibold text-[#1c2430] tracking-tight`.
- **Readable typography scale (`index.css` `@theme`):** `--text-xs: 0.875rem` (`14px`), `--text-sm: 1rem` (`16px`), `--text-base: 1.0625rem` (`17px`), `--text-2xl: 1.75rem` (`28px`). Do not introduce arbitrary `text-[11px]`, `text-[13px]`, or `text-[15px]` sizes.
- **Localization:** Defaults to Simplified Chinese (`zh-CN`), switchable to `EN` inside the top-right `AccountMenu` dropdown (and corner toggle on `SignInPage`). Keep 100% key parity between `en.js` and `zh-CN.js`.
- **No vertical/horizontal layout shifts:** keep `font-medium` constant on tabs and pill toggles; use `border-transparent` on clickable inline text that swaps to a bordered `<input>`.
- **Scrollbar stability:** `html { scrollbar-gutter: stable; }` (global in `index.css`).

---

## 2. Sidebars & Peek Panels
Reuse `useSidebarState`, `SidebarToggleButton`, and `SidebarResizeHandle` from `frontend/src/components/SidebarControls.jsx`:
- **Collapsible & resizable left sidebar:** animate width on a zero-padding, zero-border outer `<aside>` with a fixed-width inner wrapper (`--sidebar-panel-w`) so content never snaps or reflows during collapse. Collapsed expand buttons use `lg:fixed lg:top-20` (`lg:top-[7.25rem]` for Alumni to clear the read-only banner) so they stay floating while scrolling.
- **Student top banner stack:** place contextual status bars (Weekly Report status/waived, pending Project Invitations, pending Questionnaires) inside a tight `space-y-2` wrapper at the top of `<main>` with `24px` (`space-y-6`) below the stack.
- **Right peek panel (detail drawer):** use a sticky, independently scrollable `<aside role="complementary">` with `SidebarResizeHandle` (`side="right"`), shrinking `<main>` smoothly on desktop (`lg:`) and sliding over with a backdrop on mobile (`<lg`). Close on `×`, clicking the active row again, or `Escape`.
- **During drag resize:** set `data-resizing="true"` on the shell to disable CSS transitions.
- **Accordion sections:** default to `Active` open, secondary sections collapsed (`Timeline` and `Projects` header spacing `p-3`, `pb-2 border-b`, `min-h-[2rem]`).

---

## 3. Cards, Rows & Controls
- **Primary card:** `bg-white rounded-xl border border-[#e2e6ee] p-6`
- **Inner list rows:** hairline-divided (`divide-y divide-[#eef0f5]`) inside white cards — avoid stacking tinted boxes inside white cards.
- **Soft row items** (e.g., direct-manipulation stages, compact missing-member chips): `rounded-xl bg-[#f5f7fb] px-4 py-3`.
- **Segmented progress bar:** reuse `SegmentedProgressBar.jsx` (`size="md"` in detail views, `size="sm"` in sidebar cards) — empty = Planned, half-filled = Active, filled = Done. Never show arbitrary `%` labels on research projects.
- **Summary stat cards:** single horizontal row per card (`flex items-center justify-between`) with `tabular-nums` on counts.
- **Action pills:** comfortable targets (`h-9 px-4 rounded-full` on direct-manipulation stage controls). Destructive hover actions use a soft red pill (`hover:bg-[#fdecea] hover:text-[#b42318]`).
- **Completed / non-editable states:** calm read-only rendering with no edit controls, drag handles, or `cursor-not-allowed` error cursors on completed passive labels (use `cursor-default`).

---

## 4. Modals & Inline Forms
- **Centered modal** (Add / Edit records): `fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]` with `rounded-3xl bg-white shadow-2xl p-6 sm:p-7`, circular bordered `×` close button, soft filled inputs (`bg-[#f4f6f9] rounded-xl px-4 py-2.5`), bottom-left pill actions (`Primary` + soft neutral `Cancel`), `Escape` and backdrop dismiss, and inline validation errors inside the modal.
- **Inline confirmations** (e.g., Remove): swap straight to `Cancel` + red `Confirm Remove` pills — no `"Remove?"` prompt text and no row background tint/jump.
- **Multi-state selection (3+ options):** use a clean dropdown (`listbox`), not click-to-cycle buttons.

---

## 5. Anti-Clutter Rules
- **Show each fact once:** no duplicate summary prose cards repeating rows right below (e.g., removed `Lab Summary`, `Recent Summary`, `X of Y stages done` subtitle, and redundant `● Active` / `○ Alumni` bullet badges).
- **Hide occasional disclaimers in tooltips:** move rare caveats (e.g., in-app-only reminders, non-deletion account policy) into a `relative group` + `role="tooltip"` + `aria-describedby` hover/focus tooltip (`group-hover:opacity-100 group-has-[:focus-visible]:opacity-100`, not `group-focus-within`, so mouse clicks don't leave tooltips stuck open) instead of permanent subtitle text.
- **Restrained emphasis:** mark active stages with **bold text** (`font-bold text-[#1c2430]`), not colored boxes, thick left borders, or extra dots.
- **Avoid AI-style punctuation:** prefer structured columns with explicit labels (e.g., `Stage: <name>`) over inline `Name · Stage — Note` or semicolon prose chains.
- **Explicit access scope:** use labeled pill button groups (`Admins only` | `Project teammates`) instead of ambiguous toggle switches.
