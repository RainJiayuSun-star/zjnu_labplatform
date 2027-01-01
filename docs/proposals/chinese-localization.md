# Proposal: Simplified Chinese Language Support (i18n)

**Status:** Proposal (for discussion before implementation)
**Date:** 2026-12-31
**Scope:** Frontend-only i18n layer + authentic Simplified Chinese UI copy, punctuation, and date formatting

---

## 1. Goals

1. Support **Simplified Chinese (`zh-CN`)** alongside **English (`en`)** with a clean, instant language switcher (no page reload, persisted per browser in `localStorage`).
2. Use **authentic, idiomatic academic Chinese** — natural lab language a Chinese PI and graduate students actually say, **not** stiff machine-translated English.
3. Follow **standard Chinese typographic notation and punctuation** consistently across every label, date, tooltip, and placeholder.
4. Keep **zero backend schema changes**: user-authored content (student reports, project titles, stages, feedback notes) stays verbatim in whatever language the author wrote it.

---

## 2. Chinese Typography & Notation Standards

`frontend/src/styles/index.css` already includes `"PingFang SC", "Microsoft YaHei"` (sans) and `"Songti SC", "SimSun"` (serif). When `lang="zh-CN"` is active:

- **Full-width punctuation** in Chinese prose: `，。；：？！（）` (no mixed half-width `, . : ( )` inside Chinese sentences).
- **Chinese quotation marks:** `“……”` (and `‘……’` nested).
- **Consistent dash/range:** `–` or `—` for week date ranges (`12月14日 – 12月20日`), `——` for Chinese em-dash clauses.
- **Natural CJK + Latin/number spacing:** subtle visual spacing between Chinese characters and numbers/abbreviations (e.g., `第 51 周`, `3 / 10 已提交`, `W51`).
- **Date formatting** via `Intl.DateTimeFormat('zh-CN', ...)` (or lightweight helpers in `dates.js`):
  - `Week 51` → **`第 51 周`**
  - `Dec 14 – Dec 20, 2026` → **`2026年12月14日 – 12月20日`**
  - `December 2026` → **`2026年12月`**
  - `Dec 19, 06:00 PM` → **`12月19日 18:00`** (24-hour clock is more natural in Chinese)
- **HTML `lang` attribute:** switch `<html lang="zh-CN">` dynamically so browsers apply proper CJK line-breaking and font fallback.
- **Minimum readable font size:** pair with [readable-typography-scale.md](./readable-typography-scale.md) so dense Hanzi characters stay crisp at `≥ 13px`.

---

## 3. Authentic Terminology Glossary (Draft)

A shared glossary prevents inconsistent translations across pages:

### Navigation & Layout
| English | Authentic Chinese (`zh-CN`) | Avoid (Literal / Stiff) |
| :--- | :--- | :--- |
| Reports | 周报 | 报告 |
| Projects | 课题 / 项目 | 工程 |
| Analytics | 统计 | 分析学 |
| Lab Settings | 实验室设置 | 实验室设定 |
| Account Settings | 账号设置 | 账户配置 |
| Sign Out | 退出登录 | 登出 |
| Timeline | 时间线 | 时间轴 |
| Past | 往期 | 过去 |
| Back to Reports | ← 返回周报 | ← 回到报告 |

### Weekly Report Status & Actions
| English | Authentic Chinese (`zh-CN`) |
| :--- | :--- |
| On Track | 进展顺利 |
| Slow | 进展偏慢 |
| Need PI | 需要导师协助 |
| Seen / ✓ Seen | 已阅 / ✓ 已阅 |
| Resolve / Resolved | 标记已解决 / 已解决 |
| Edited | 已更新 |
| Draft | 草稿 |
| Unsaved changes | 有未保存的更改 |
| Updates available | 有新内容可更新 |
| Remind All | 一键提醒 |
| In-app reminder sent | 已发送站内提醒 |
| In-app reminders only — no email or WeChat message is sent. | 仅发送站内提醒，不会发送邮件或微信消息。 |

### Student Workspace Prompts (Natural & Conversational)
| English | Authentic Chinese (`zh-CN`) |
| :--- | :--- |
| Overall Progress | 本周进展 |
| Next Week's Goal | 下周计划 |
| Feedback | 导师反馈 |
| Last week's goal: | 上周计划： |
| Admins only | 仅导师可见 |
| Project teammates | 课题组成员可见 |
| What moved forward in W51—and what surprised you or got stuck? (rough notes are fine) | 第 51 周推进了什么？有没有意外发现或卡住的地方？（随手写就行） |
| What's the main thing to finish next week, and what does 'done' look like? | 下周最核心要完成什么？做到什么程度算完成？ |
| What actually changed on `<Project>` this week, or what's still unclear? | 这周「`<Project>`」实际推进了什么，或者还有哪里没想清楚？ |
| What's the exact question or decision you need help with from the PI / lab admins? | 需要导师协助决定或解决的具体问题是什么？ |
| Save W51 Update | 保存第 51 周周报 |
| + Add project update | + 添加课题进展 |

### Project Stages & People
| English | Authentic Chinese (`zh-CN`) |
| :--- | :--- |
| Active / Open / Done | 进行中 / 待认领 / 已完成 |
| Active Members | 在读成员 |
| Alumni | 往届成员 / 校友 |
| Master Student / PhD Student / Undergrad | 硕士生 / 博士生 / 本科生 |

---

## 4. Technical Architecture (Minimal & Zero Heavy Dependencies)

Rather than pulling in a large framework right away, a tiny React context fits this codebase cleanly:

```text
frontend/src/i18n/
  I18nContext.jsx     # locale state ('en' | 'zh-CN'), localStorage, sets document.documentElement.lang
  en.js               # English dictionary (keys grouped by area: nav, report, student, admin, settings, auth)
  zh-CN.js            # Authentic Simplified Chinese dictionary with same keys + interpolation helpers
```

- **Helper:** `const { t, locale, setLocale } = useI18n();` supporting simple interpolation like `t('student.saveWeek', { week: 51 })`.
- **Date utilities:** update `frontend/src/utils/dates.js` to accept an optional `locale` parameter (`'en' | 'zh-CN'`).
- **Switcher placement:** quiet `EN / 中文` toggle inside `AccountMenu` (and on `SignInPage`), so the top nav stays clean and uncluttered.
- **Default locale:** configurable (either `'zh-CN'` for ZJNU lab members or `'en'` with browser-language auto-detect on first visit).

### Rollout Order (Incremental, Low-Risk)
1. **Phase 1:** `I18nContext`, `EN / 中文` switcher, `dates.js` locale formatting, and shared nav/status/sidebar strings.
2. **Phase 2:** Student flow (`WeekWorkspace`, `StudentMonthlySummary`, `ProjectBlueprint`, `OpenDirectionDetail`).
3. **Phase 3:** Admin flow (`ReportsOverview`, `ProjectsManager`, `Analytics`, `LabSettingsPage`, `AccountSettingsPage`, `SignInPage`).
4. **Phase 4:** Parity check script/test ensuring every key in `en.js` exists in `zh-CN.js` (and vice versa).

---

## 5. Open Questions

1. **Default language** for first-time visitors: **`zh-CN`**, **`en`**, or auto-detect from `navigator.language`?
2. **Preferred lab term** for `Projects`: **`课题`** (more academic) or **`项目`** (more general)?
3. **Preferred wording** for `Alumni`: **`往届成员`** or **`校友`**?
4. **Sign-in page:** keep bilingual brand header or translate cleanly with the switcher?
