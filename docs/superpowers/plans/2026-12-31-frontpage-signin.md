# Frontpage / Sign-In Redesign (Option C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/login` (`SignInPage.jsx`) as a non-scrollable, dark obsidian frosted-glass (`磨砂质感`) frontpage with a 3-scene full-bleed background loop (`Blue Binary Rain` → `Translucent Glass Brain / Tractography` → `3-Plane Cut-Slice fMRI`) and a fixed centered dark-glass Sign in card.

**Architecture:** Extract the cycling ambient background into a dedicated `SignInBackdrop.jsx` component (plus a focused `BinaryRainCanvas.jsx` helper) that renders one active full-bleed scene at a time with 2s opacity crossfades underneath a single continuous matte frosted-glass veil and subtle inline SVG grain overlay. Locally generated high-res dark brain visuals live under `frontend/src/assets/` (zero external CDN URLs), layered with CSS/SVG pulse and scanning crosshair animations. `SignInPage.jsx` stays focused on auth flow, keeping all existing redirect, error handling, and accessibility contracts intact.

**Tech Stack:** React (plain JS/JSX), Tailwind CSS, HTML5 `<canvas>`, CSS keyframes/transitions, Vite static asset imports, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-31-frontpage-signin-design.md`

## Global Constraints
- Plain JavaScript (`.js`/`.jsx`) only — zero TypeScript.
- Zero external CDN URLs — all fonts, noise textures, and brain imagery must be local/bundled.
- Never commit changes before the user reviews and explicitly approves.
- Do not modify `Header.jsx` (used by authenticated workspaces and asserted by existing tests).
- No redundant lab tagline below the `Sign in` heading.
- Preserve existing `useAuth().login`, `resolveSafeRedirect`, `role="alert"` error banner, and form labels (`School Email`, `Password`, `Sign in with School Email`).
- Support `prefers-reduced-motion: reduce` (no continuous canvas loop or auto-cycling).

## Review Focus
1. `jsdom` lacks a full 2D `<canvas>` implementation (`getContext('2d')` returns `null`) — `BinaryRainCanvas` must bail gracefully without throwing during unit tests.
2. `window.matchMedia` may be undefined in some test environments — reduced-motion checks must safely guard `typeof window.matchMedia === 'function'`.
3. Clicking a bottom-center scene indicator dot must immediately jump to that scene and reset the auto-advance timer so it doesn't flip away 100ms later.
4. Component unmount must cancel `requestAnimationFrame` and clear the scene interval timer to prevent leaks.
5. Error banner (`role="alert"`) and form inputs must retain high contrast over the dark frosted glass card, and page overflow must stay locked (`h-screen overflow-hidden`).

---

### Task 1: Generate and Bundle Local Dark Brain Assets

**Files:**
- Create: `frontend/src/assets/glass-brain.png` (or `.jpg`)
- Create: `frontend/src/assets/fmri-slices.png` (or `.jpg`)

**Interfaces:**
- Produces: Static Vite-importable image assets:
  - `glassBrainImg` from `../assets/glass-brain.jpg` (pure black `#03070d` background, ghostly slate-blue translucent 3D brain shell with warm amber/gold tractography glow inside)
  - `fmriSlicesImg` from `../assets/fmri-slices.jpg` (pure black `#03070d` background, crisp 3-plane sagittal/coronal/axial gray brain slices with muted warm-orange and cool-blue fMRI activation regions, **no text labels or numbers**)

- [ ] **Step 1: Generate both dark brain visuals locally with `image-generator`** (16:9 widescreen, pure `#03070d` black background, zero text/watermarks, high contrast for viewing under frosted glass).
- [ ] **Step 2: Inspect both images and copy them into `frontend/src/assets/`**.
- [ ] **Step 3: Confirm no external URLs are referenced anywhere**.

---

### Task 2: Add Subtle Keyframe Animations to `frontend/src/styles/index.css`

**Files:**
- Modify: `frontend/src/styles/index.css`

**Interfaces:**
- Produces CSS classes usable by `SignInBackdrop.jsx`:
  - `.signin-grain` (subtle tiled inline SVG `feTurbulence` noise overlay, `opacity: 0.045`, `pointer-events: none`)
  - `.animate-brain-drift` (very slow gentle scale/translate breathing for the glass brain image, 16s ease-in-out infinite alternate)
  - `.animate-fmri-pulse` (smooth amber/blue activation pulse glow, 4.5s ease-in-out infinite)
  - `.animate-crosshair-x` / `.animate-crosshair-y` (slow drifting crosshair sweep across the 3-plane fMRI slices, 9s–11s ease-in-out infinite alternate)
  - `@media (prefers-reduced-motion: reduce)` rule disabling these animations.

- [ ] **Step 1: Append the `.signin-grain`, keyframes, utility classes, and reduced-motion override to `frontend/src/styles/index.css`**.
- [ ] **Step 2: Confirm existing styles remain untouched**.

---

### Task 3: Build `BinaryRainCanvas.jsx`

**Files:**
- Create: `frontend/src/components/BinaryRainCanvas.jsx`

**Interfaces:**
- Props: `{ active: boolean, reducedMotion: boolean }`
- Behavior:
  - Full-bleed `<canvas aria-hidden="true" className="w-full h-full block" />`.
  - Guards `const ctx = canvas.getContext('2d')` (returns cleanly if `null`).
  - Handles DPR scaling and `resize` events.
  - Renders depth-layered falling `0` / `1` columns in steel-blue & ice-blue (`#6fb6ff`, `#3b82c4`, `#1d3f66`, `#d8eeff` for occasional lead glyph — zero green).
  - Draws one static crisp frame when `reducedMotion` is `true`, and cancels `requestAnimationFrame` when `!active` or unmounted.

- [ ] **Step 1: Write `frontend/src/components/BinaryRainCanvas.jsx`**.

---

### Task 4: Build `SignInBackdrop.jsx` (3-Scene Loop + Frosted Glass Veil)

**Files:**
- Create: `frontend/src/components/SignInBackdrop.jsx`
- Test: `frontend/src/__tests__/auth_and_account.test.jsx`

**Interfaces:**
- Exports:
  - `SCENES`: `[{ id: 'binary', label: 'Binary data stream', durationMs: 7000 }, { id: 'glass-brain', label: 'Glass brain tractography', durationMs: 8000 }, { id: 'fmri-slices', label: 'fMRI three-plane slices', durationMs: 8000 }]`
  - Default component `SignInBackdrop({ activeIndex, onSelectScene })` (or internal state with optional controlled override for testing).
- Visual stack (back → front):
  1. Base `#03070d` container (`absolute inset-0 overflow-hidden`).
  2. Scene 0 (`BinaryRainCanvas`), Scene 1 (`glassBrainImg` + layered warm amber CSS pulse glows + `.animate-brain-drift`), Scene 2 (`fmriSlicesImg` + subtle pulsing orange/blue activation halos + animated thin steel-blue crosshair lines). Each scene wrapper transitions `opacity` over `duration-[2000ms] ease-in-out`.
  3. **Unified Frosted Glass Veil (`磨砂质感`)**: `absolute inset-0 pointer-events-none bg-[#050910]/40 backdrop-blur-[14px]` plus subtle radial edge vignette (`bg-[radial-gradient(ellipse_at_center,rgba(5,9,16,0.12)_0%,rgba(3,7,13,0.72)_100%)]`) — zero circular cutout rings.
  4. **Fine Grain Overlay**: `absolute inset-0 pointer-events-none signin-grain`.
- Scene indicator dots rendered via a small bottom-center `<div role="group" aria-label="Background scenes">` with 3 accessible `<button>` dots (`aria-pressed={idx === activeIndex}`, `aria-label={Show ${scene.label}}`), clicking switches immediately and resets the auto-advance timer.

- [ ] **Step 1: Add failing tests in `frontend/src/__tests__/auth_and_account.test.jsx`** verifying:
  - Scene indicator renders 3 accessible buttons and defaults to scene 0 (`Binary data stream`).
  - Clicking a dot updates `aria-pressed` immediately.
  - Auto-advancing timers cycle `0 → 1 → 2 → 0` using each scene's duration, and respect `prefers-reduced-motion: reduce` (no auto-advance).
- [ ] **Step 2: Run the new tests and confirm they fail**.
  - Command: `cd /Users/rains/rainworkspace/1-ZJNU/labplatform/frontend && npx vitest run src/__tests__/auth_and_account.test.jsx --maxWorkers=1 --testTimeout=15000`
- [ ] **Step 3: Implement `frontend/src/components/SignInBackdrop.jsx`**.
- [ ] **Step 4: Re-run tests to verify pass**.

---

### Task 5: Redesign `SignInPage.jsx`

**Files:**
- Modify: `frontend/src/pages/shared/SignInPage.jsx`
- Test: `frontend/src/__tests__/auth_and_account.test.jsx`

**Interfaces:**
- Removes standard `<Header />` bar from `/login` (replaces with quiet floating top-left `ZJNU NeuroLab` wordmark).
- Root container: `relative h-screen w-screen overflow-hidden bg-[#03070d] text-[#f3f5f8] flex items-center justify-center`.
- Renders `<SignInBackdrop />` behind the centered fixed card.
- Centered card: `relative z-10 w-full max-w-sm mx-5 rounded-3xl border border-white/12 bg-[#0c121b]/70 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-8 space-y-6`.
- Preserves exact labels & contracts:
  - Heading: `Sign in` (no subtitle/tagline underneath).
  - Input `id="signin-email"` labeled `School Email`, placeholder `name@zjnu.edu.cn`, dark translucent surface (`bg-white/[0.06] border-white/12 text-white placeholder:text-white/35 focus:border-[#7ab8ff]`).
  - Input `id="signin-password"` labeled `Password`, matching dark translucent surface.
  - Error banner: `role="alert"` dark-friendly high-contrast crimson (`bg-[#3a1214]/80 border-[#f87171]/35 text-[#fecaca]`).
  - Submit button: `rounded-full` crisp light-silver/ice-blue pill (`bg-[#e6eef8] hover:bg-white text-[#07111e] font-medium py-2.5`).

- [ ] **Step 1: Update `SignInPage.jsx`**.
- [ ] **Step 2: Run full frontend test suite + production build**.
  - Command: `cd /Users/rains/rainworkspace/1-ZJNU/labplatform/frontend && npx vitest run --maxWorkers=1 --testTimeout=15000 && npm run build`
  - Expected: all tests pass (`exit 0`), `vite build` succeeds cleanly.
- [ ] **Step 3: Report results to user for visual review before any commit**.
