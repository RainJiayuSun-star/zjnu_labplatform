# Frontpage / Sign-In Redesign (Option C)

Date: 2026-12-31
Status: Approved design — ready for planning

## Intent & Why
Replace the plain light-card sign-in screen with a single, non-scrollable, atmospheric dark frontpage that immediately signals **a modern, serious neuroscience lab** — contrasting a moody dark entry screen against the clear light-themed internal workspace.

## Goals
- Single full-viewport, **non-scrollable** (`h-screen w-screen overflow-hidden`) dark frontpage (`#03070d` base).
- **Centered, stationary Sign in card** anchored in place while the background cycles smoothly underneath.
- **One continuous matte dark frosted-glass veil (`磨砂质感`)** with fine subtle grain across the entire viewport — no hard circular spotlight holes or bright ring halos.
- **Three-scene full-bleed loop** (one scene visible at a time, ~2s smooth opacity crossfade):
  1. **Scene 1 — Blue Binary Rain (~7s):** Full-bleed depth-layered falling `0` / `1` columns in steel-blue and ice-blue (no green Matrix rain). Varied speeds, crisp foreground digits, softer dim background digits.
  2. **Scene 2 — Translucent Glass Brain / Tractography (~8s):** Full-bleed ghostly blue-slate 3D brain shell on pure black with animated glowing amber/gold neural tractography pulses flowing smoothly through pathways.
  3. **Scene 3 — 3-Plane Cut-Slice fMRI (~8s):** Full-bleed sagittal, coronal, and axial brain cross-sections with slowly scanning blue crosshair lines and pulsing warm-orange / cool-blue fMRI activation clusters.
- Subtle 3-dot bottom-center indicator (optional click to preview any scene immediately).
- Zero external CDN dependencies; all image assets bundled locally under `frontend/src/assets/`.
- Full `prefers-reduced-motion: reduce` support (calm static frosted frame with no continuous motion or auto-cycling).

## Non-Goals
- Changing the light theme of the internal Admin or Student workspaces.
- Adding public marketing sections, scrolling content, or unauthenticated lab data.
- Adding heavy 3D WebGL libraries (e.g., Three.js).

## Anti-Goals
- Green hacker/Matrix aesthetics.
- Hard circular cutout halos/rings around scenes.
- Simultaneous split scenes colliding behind the form.
- Re-introducing redundant taglines like *"ZJNU Neuroscience Laboratory for Teacher Education"* below the Sign in heading.

## Constraints
- Plain JavaScript (`.js`/`.jsx`) only, no TypeScript, no external CDN URLs.
- Existing `useAuth().login`, `resolveSafeRedirect`, `role="alert"` error banner, and `SignInPage` test contract (`School Email`, `Password`, `Sign in with School Email`) must remain intact.
- Crisp text contrast and calm legibility inside the centered dark-glass Sign in card.
- Avoid disrupting `Header.jsx` (used by authenticated workspaces and covered by existing header tests).

## Approaches Considered
1. **Glass brain only (Image 2)** — Cinematic warm amber contrast after blue binary, but less immediately recognizable as quantitative fMRI analysis.
2. **3-plane fMRI slice only (Image 3)** — Unmistakably authentic neuroscience, but slightly more clinical/geometric on its own.
3. **3-scene full-bleed loop (Option C — Selected)** — `Blue Binary Rain (7s)` → `Glass Brain tractography (8s)` → `3-Plane fMRI slices (8s)` → loop. Combines cinematic wow factor with unmistakable neuroscience authenticity while keeping zero clutter because only one scene plays at a time.

## Visual & Layer Stack (back → front)
1. **Base:** `#03070d` deep obsidian canvas.
2. **Scene Layer (one active at a time, 2s crossfade):**
   - `BinaryRainCanvas.jsx` (real-time `<canvas>` with DPR scaling, layered falling `0`/`1` steel/ice-blue columns).
   - `GlassBrainScene.jsx` (bundled dark high-res translucent brain image + soft animated CSS/canvas amber pathway glow pulses + gentle scale drift).
   - `FmriSlicesScene.jsx` (bundled dark high-res 3-plane sagittal/coronal/axial image + animated scanning blue crosshair lines + smoothly pulsing orange/blue activation highlights).
3. **Unified Frosted Glass Veil (`磨砂质感`):** Full-screen `backdrop-blur-[18px]` + dark translucent tint (`rgba(5, 9, 16, 0.42)`) with a gentle wide edge vignette so the center breathes softly without circular cutout rings.
4. **Fine Grain Overlay:** Subtle inline SVG noise texture (`opacity ~0.045`, `pointer-events-none`) for tactile matte glass feel.
5. **Top-left brand mark:** Quiet floating `ZJNU NeuroLab` wordmark (`text-white/75`, no header bar).
6. **Centered Sign in Card:** Fixed `max-w-sm rounded-3xl` dark frosted glass card (`bg-[#0d131c]/70 backdrop-blur-2xl border border-white/12 shadow-2xl`), clean `Sign in` heading, dark translucent inputs (`School Email`, `Password`), crisp `rounded-full` light-silver/ice-blue submit button (`Sign in with School Email`).
7. **Bottom-center scene indicator:** Three tiny minimal dots (`aria-label` per scene, clickable to jump immediately).

## Left to the Builder
- Exact canvas font/column density tuned for smooth 60fps performance.
- Exact pulse keyframe timings and crosshair sweep ranges aligned to the generated brain slice images.
- Exact blur strength (`14px`–`22px`) tuned so the binary digits and brain anatomy read clearly yet feel authentically frosted.
