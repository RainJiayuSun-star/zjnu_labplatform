import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { LOCALE_STORAGE_KEY } from '../i18n/I18nContext.jsx';
import en from '../i18n/en.js';
import zhCN from '../i18n/zh-CN.js';
import {
  formatShortDate,
  formatTimestamp,
  formatWeekDateRange,
  formatWeekWithYear,
  weekLongLabel,
} from '../utils/dates.js';

function collectKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v, full));
    } else {
      keys.push([full, v]);
    }
  }
  return keys;
}

function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('i18n — Simplified Chinese (zh-CN) & English (en)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    document.documentElement.lang = '';
  });

  it('keeps 100% key parity and non-empty values between en.js and zh-CN.js', () => {
    const enEntries = collectKeys(en);
    const zhEntries = collectKeys(zhCN);
    const enMap = new Map(enEntries);
    const zhMap = new Map(zhEntries);

    const missingInZh = [...enMap.keys()].filter((k) => !zhMap.has(k));
    const missingInEn = [...zhMap.keys()].filter((k) => !enMap.has(k));
    expect(missingInZh).toEqual([]);
    expect(missingInEn).toEqual([]);

    for (const [k, v] of [...enEntries, ...zhEntries]) {
      expect(typeof v, `key ${k}`).toBe('string');
      expect(v.trim().length, `empty key ${k}`).toBeGreaterThan(0);
    }
  });

  it('formats week labels, ranges, and 24-hour timestamps naturally in zh-CN and en', () => {
    expect(weekLongLabel('2026-W51', 'zh-CN')).toBe('第 51 周');
    expect(weekLongLabel('2026-W51', 'en')).toBe('Week 51');
    expect(formatWeekWithYear('2026-W51', '2026-12-14', 2026, 'zh-CN')).toBe('2026年12月 · W51');
    expect(formatWeekDateRange('2026-12-14', '2026-12-20', 'zh-CN')).toBe('2026年12月14日 – 12月20日');
    expect(formatWeekDateRange('2026-12-28', '2027-01-03', 'zh-CN')).toBe('2026年12月28日 – 2027年1月3日');
    expect(formatShortDate('2026-12-19T10:00:00Z', 'zh-CN')).toMatch(/12月19日/);
    expect(formatTimestamp('2026-12-19T10:05:00Z', 'zh-CN')).toMatch(/12月19日 \d{2}:05/);
  });

  it('defaults to zh-CN on SignInPage when localStorage is empty and persists switching to EN', async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') {
        return jsonResponse({ detail: 'Not authenticated' }, { status: 401 });
      }
      return jsonResponse({ detail: 'Unhandled' }, { status: 404 });
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: '登录' })).toBeInTheDocument();
    expect(screen.getByLabelText('学校邮箱')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('zh-CN');

    // Switch to English via corner toggle
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    unmount();

    // Remount simulates refresh -> stays English
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('switches language inside AccountMenu and updates nav items immediately', async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') {
        return jsonResponse({
          id: 'admin-1',
          email: 'pi@zjnu.edu.cn',
          name: 'Dr. Sun',
          role: 'ADMIN',
          is_active: true,
          must_change_password: false,
        });
      }
      if (url.pathname === '/api/v1/admin/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W51',
          months: [],
        });
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') {
        return jsonResponse({
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          lab_summary: { counts: { expected: 0, submitted: 0 } },
          member_updates: [],
          earlier_open_requests: [],
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports/2026-W51']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    // Default zh-CN nav items
    expect(await screen.findByRole('link', { name: '周报' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '课题' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '统计' })).toBeInTheDocument();

    // Open Account menu and switch to EN
    await user.click(screen.getByRole('button', { name: /Dr\. Sun 的账号菜单/ }));
    await user.click(screen.getByRole('button', { name: 'EN' }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Reports' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Analytics' })).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
  });

  it('shows student Weekly Report status banner card and hides jump link on current week', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') {
        return jsonResponse({
          id: 'stu-1',
          email: 'lin@zjnu.edu.cn',
          name: 'Lin Wei',
          role: 'STUDENT',
          is_active: true,
          must_change_password: false,
        });
      }
      if (url.pathname === '/api/v1/me/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W53',
          default_week_key: '2026-W53',
          months: [
            {
              year_month: '2026-12',
              label: 'Dec 2026',
              weeks: [
                {
                  week_key: '2026-W53',
                  week_start: '2026-12-28',
                  week_end: '2027-01-03',
                  submitted: false,
                  is_private: false,
                  expected: true,
                  due_tag: 'Due Fri',
                },
              ],
            },
          ],
        });
      }
      if (url.pathname === '/api/v1/me/reflections') {
        return jsonResponse({ items: [], pending_count: 0 });
      }
      if (url.pathname === '/api/v1/me/reports/2026-W53') {
        return jsonResponse({
          week_key: '2026-W53',
          week_start: '2026-12-28',
          week_end: '2027-01-03',
          can_edit: true,
          report: null,
          project_updates: [],
          feedback_notes: [],
          active_projects: [],
        });
      }
      if (url.pathname === '/api/v1/projects' || url.pathname === '/api/v1/directions' || url.pathname === '/api/v1/users/directory') {
        return jsonResponse([]);
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/student/weeks/2026-W53']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('本周周报（第 53 周）尚未提交。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '去填写 →' })).not.toBeInTheDocument();
  });

  it('shows pending project invitation banner and accepts invitation inline', async () => {
    const user = userEvent.setup();
    let accepted = false;
    global.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') {
        return jsonResponse({
          id: 'stu-1',
          email: 'lin@zjnu.edu.cn',
          name: 'Lin Wei',
          role: 'STUDENT',
          is_active: true,
          must_change_password: false,
        });
      }
      if (url.pathname === '/api/v1/me/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W53',
          default_week_key: '2026-W53',
          months: [],
        });
      }
      if (url.pathname === '/api/v1/me/reflections') {
        return jsonResponse({ items: [], pending_count: 0 });
      }
      if (url.pathname === '/api/v1/me/invitations') {
        return jsonResponse(
          accepted
            ? []
            : [
                {
                  project_id: 'proj-9',
                  project_title: 'Classroom Empathy',
                  member_role: 'COLLABORATOR',
                  invited_by: 'admin-1',
                  invited_by_name: 'Dr. Sun',
                  joined_at: '2027-01-01T00:00:00Z',
                  active_stage_label: null,
                },
              ],
        );
      }
      if (url.pathname === '/api/v1/projects/proj-9/invitation/accept' && init?.method === 'POST') {
        accepted = true;
        return jsonResponse({
          id: 'proj-9',
          title: 'Classroom Empathy',
          thesis: '',
          proposal_note: '',
          status: 'ACTIVE',
          progress_value: 15,
          is_member: true,
          my_invite_status: 'ACCEPTED',
          can_edit: true,
          members: [],
          stages: [],
          references: [],
          team_notes: [],
          explicit_updates: [],
          general_context: [],
        });
      }
      if (url.pathname === '/api/v1/me/reports/2026-W53') {
        return jsonResponse({
          week_key: '2026-W53',
          week_start: '2026-12-28',
          week_end: '2027-01-03',
          can_edit: true,
          report: null,
          project_updates: [],
          feedback_notes: [],
          active_projects: [],
        });
      }
      if (url.pathname === '/api/v1/projects' || url.pathname === '/api/v1/directions' || url.pathname === '/api/v1/users/directory') {
        return jsonResponse([]);
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/student/weeks/2026-W53']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Dr. Sun 邀请你加入课题「Classroom Empathy」。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '查看 →' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '接受' }));

    await waitFor(() => {
      expect(screen.queryByText('Dr. Sun 邀请你加入课题「Classroom Empathy」。')).not.toBeInTheDocument();
    });
    expect(accepted).toBe(true);
  });
});
