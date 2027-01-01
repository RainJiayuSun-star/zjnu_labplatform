# Design: Simplified Chinese Language Support (`zh-CN`)

**Status:** Implemented *(full sweep completed 2027-01-01)*
**Date:** 2026-12-31
**Size:** Medium (frontend-only)

## Intent & Why
ZJNU lab members and PIs work primarily in Chinese. Supporting authentic Simplified Chinese as the default — with a clean toggle to English — makes the platform feel native while keeping pages uncluttered and preserving English access whenever needed.

## Goals / Non-Goals / Anti-Goals
- **Goals:**
  - Default locale is **`zh-CN`**.
  - Users can switch between `中文` and `English` inside the **top-right Account menu** (alongside `Sign Out`).
  - Once switched, preference persists in `localStorage` across refreshes until manually changed again.
  - Natural, idiomatic academic Chinese with proper full-width punctuation (`，。；：？！（）`), Chinese quotes (`“……”`), `「……」` for project titles, and 24-hour `zh-CN` date formatting.
  - Dynamic `<html lang="zh-CN" | "en">` attribute for proper CJK font fallback and line-breaking.
- **Non-Goals:** Zero backend schema changes; user-authored content (report bodies, project titles, stages, feedback notes) is never translated.
- **Anti-Goals:** No permanent language pill cluttering the main pages or top nav bar; no stiff machine-translated English phrasing.

## Decisions Settled by User
- **Default language:** `zh-CN`.
- **Switcher placement:** inside the top-right **Account menu** dropdown (keeps pages clean). Sign-in page gets a quiet corner toggle sharing the same `localStorage` key.
- **Persistence:** `localStorage` (stays `en` across refreshes until manually switched back to `zh-CN`).
- **Key terms:** `Projects` → **`课题`**, `Alumni` → **`往届成员`**, `Reflections` → **`任务`** / **`Questionnaires`**, `Open Directions` → **`方向`**, `Completed Projects` → **`已完成课题`**, `Weekly Status Matrix` → **`每周提交汇总`**.

## Approaches Considered
- **A. Heavy i18n framework (`react-i18next`):** Full feature set, overkill for two locales and adds bundle/config overhead.
- **B. Lightweight `I18nContext` + `en.js` / `zh-CN.js` dictionaries:** Zero new dependencies, tiny footprint, simple `t(key, params)` helper, matches existing plain-JS architecture. **(Selected)**

## Design
```text
frontend/src/i18n/
  I18nContext.jsx   # locale ('zh-CN' | 'en'), localStorage('labplatform_locale'), sets <html lang>
  en.js             # structured English keys (nav, common, report, student, admin, settings, auth)
  zh-CN.js          # matching authentic Simplified Chinese keys
```
- **Dates:** `frontend/src/utils/dates.js` helpers accept `locale` (`Week 51` ↔ `第 51 周`, `Dec 14 – Dec 20, 2026` ↔ `2026年12月14日 – 12月20日`, `Dec 19, 06:00 PM` ↔ `12月19日 18:00`, compact Timeline range `12.21–12.27` with years on year-crossing weeks like `2026.12.28–2027.1.3`).
- **Full coverage:** All primary Student, Admin, Project (`ProjectsManager`, `ProjectSections`, `ProjectBlueprint`, `NewProjectForm`, `OpenDirectionDetail`), Analytics, Monthly Summary, Settings (`AccountSettingsPage`, `LabSettingsPage`), and shared components are localized with 100% key parity enforced by `frontend/src/__tests__/i18n.test.jsx`.
- **Core glossary:** `Reports` → `周报`, `Projects` → `课题`, `Analytics` → `统计`, `Alumni` → `往届成员`, `Active Members` → `在读成员`, `On Track` → `进展顺利`, `Slow` → `进展偏慢`, `Need PI` → `需要导师协助`, `Seen` → `已阅`, `Resolve` → `标记已解决`, `Overall Progress` → `本周进展`, `Next Week's Goal` → `下周计划`, `Feedback` → `导师反馈`, `Private` → `仅自己可见`, `Admins only` → `仅导师可见`, `Project teammates` → `课题组成员可见`, `Updates available` → `有新内容可更新`, `Unsaved changes` → `有未保存的更改`.
- **Fonts:** already configured in `index.css` (`"PingFang SC", "Microsoft YaHei"` / `"Songti SC", "SimSun"`).

### Left to the Builder
- Roll out in order: (1) `I18nContext` + `AccountMenu` switcher + `SignInPage` corner toggle + `dates.js`; (2) Student pages; (3) Admin pages & modals; (4) parity test checking every key exists in both `en.js` and `zh-CN.js`.
- Update existing tests to either wrap with `I18nProvider` defaulting to `en` in test setup or assert the appropriate locale strings.
