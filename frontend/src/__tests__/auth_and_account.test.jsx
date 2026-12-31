import { useState } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { apiRequest, ApiError, SESSION_EXPIRED_EVENT } from '../api/client.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ProjectCard from '../components/ProjectCard.jsx';
import StatusPill from '../components/StatusPill.jsx';
import Timeline from '../components/Timeline.jsx';
import SignInBackdrop, { BRAIN_STAGES, SCENES } from '../components/SignInBackdrop.jsx';
import BinaryRainCanvas from '../components/BinaryRainCanvas.jsx';

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function makeUser(overrides = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'lin.wei@zjnu.edu.cn',
    name: 'Lin Wei',
    avatar_url: null,
    role: 'STUDENT',
    is_active: true,
    participates_in_reports: true,
    enrolled_year: 2025,
    cohort_year: 2029,
    degree_track: 'PhD Candidate',
    must_change_password: false,
    password_updated_at: '2026-10-01T08:00:00Z',
    joined_at: '2025-09-01T08:00:00Z',
    deactivated_at: null,
    ...overrides,
  };
}

function renderApp(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Auth, Forced Password Rotation, Account Settings, and Alumni UI', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders SignInPage with School Email and Password and no WeChat/Phase 2 placeholders when unauthenticated', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({ detail: 'Not authenticated' }, { status: 401 }));

    renderApp(['/student/weeks']);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText(/school email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in with school email/i })).toBeInTheDocument();

    expect(screen.queryByText(/wechat/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/phase 2/i)).not.toBeInTheDocument();
  });

  it('blocks main routes with ForcePasswordChangeModal when must_change_password is true until password is updated', async () => {
    const user = userEvent.setup();
    const forcedUser = makeUser({ must_change_password: true });
    const updatedUser = makeUser({ must_change_password: false });

    fetch.mockImplementation(async (url, options = {}) => {
      if (url === '/api/v1/auth/me') {
        return jsonResponse(fetch._rotated ? updatedUser : forcedUser);
      }
      if (url === '/api/v1/account/password' && options.method === 'POST') {
        const payload = JSON.parse(options.body);
        expect(payload).toEqual({
          current_password: 'TempPassword123',
          new_password: 'NewStrongPassword456',
        });
        expect(options.credentials).toBe('include');
        fetch._rotated = true;
        return jsonResponse({
          ok: true,
          must_change_password: false,
          password_updated_at: '2026-12-29T16:00:00Z',
        });
      }
      return jsonResponse({ detail: 'Not Found' }, { status: 404 });
    });
    fetch._rotated = false;

    renderApp(['/account']);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Account Settings' })).not.toBeInTheDocument();
    const header = screen.getByRole('banner', { hidden: true });
    const inertEl = header.closest('[inert]');
    expect(inertEl).not.toBeNull();
    expect(inertEl.className).toContain('sticky');
    const currentPasswordInput = within(dialog).getByLabelText(/current.*password/i);
    expect(currentPasswordInput).toHaveFocus();

    await user.type(currentPasswordInput, 'TempPassword123');
    await user.type(within(dialog).getByLabelText(/^new password$/i), 'NewStrongPassword456');
    await user.type(within(dialog).getByLabelText(/confirm new password/i), 'NewStrongPassword456');
    await user.click(within(dialog).getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('banner').closest('[inert]')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
  });

  it('shows academic fields and Administrator/Student View switch for dual-role ADMIN, while STUDENT sees only Account Settings and Sign out', async () => {
    const user = userEvent.setup();
    const dualRoleAdmin = makeUser({
      email: 'co.pi@zjnu.edu.cn',
      name: 'Dr. Lin',
      role: 'ADMIN',
      participates_in_reports: true,
      enrolled_year: 2024,
      cohort_year: 2028,
      degree_track: 'Visiting / Postdoc',
    });

    fetch.mockResolvedValueOnce(jsonResponse(dualRoleAdmin));

    const { unmount } = renderApp(['/account']);

    expect(await screen.findByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
    expect(screen.getByLabelText(/enrollment year/i)).toHaveValue(2024);
    expect(screen.getByLabelText(/class \/ graduation year/i)).toHaveValue(2028);
    expect(screen.getByLabelText(/program \/ track/i)).toHaveValue('Visiting / Postdoc');

    await user.click(screen.getByRole('button', { name: /dr\. lin/i }));
    const adminMenu = screen.getByRole('menu');
    expect(within(adminMenu).getByText('Account Settings')).toBeInTheDocument();
    expect(within(adminMenu).getByText('Administrator View')).toBeInTheDocument();
    expect(within(adminMenu).getByText('Student View')).toBeInTheDocument();
    expect(within(adminMenu).getByText('Sign out')).toBeInTheDocument();

    unmount();

    const studentUser = makeUser({
      role: 'STUDENT',
      participates_in_reports: true,
    });
    fetch.mockResolvedValueOnce(jsonResponse(studentUser));

    renderApp(['/account']);
    expect(await screen.findByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /lin wei/i }));
    const studentMenu = screen.getByRole('menu');
    expect(within(studentMenu).getAllByRole('menuitem').map((el) => el.textContent.trim())).toEqual([
      'Account Settings',
      'Sign out',
    ]);
    expect(within(studentMenu).queryByText(/administrator view/i)).not.toBeInTheDocument();
    expect(within(studentMenu).queryByText(/student view/i)).not.toBeInTheDocument();
    expect(within(studentMenu).queryByText(/lab settings/i)).not.toBeInTheDocument();
  });

  it('hides academic fields for non-reporting ADMIN', async () => {
    const pureAdmin = makeUser({
      email: 'sun@zjnu.edu.cn',
      name: 'Dr. Sun',
      role: 'ADMIN',
      participates_in_reports: false,
      enrolled_year: null,
      cohort_year: null,
      degree_track: null,
    });
    fetch.mockResolvedValueOnce(jsonResponse(pureAdmin));

    renderApp(['/account']);

    expect(await screen.findByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/enrollment year/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/class \/ graduation year/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/program \/ track/i)).not.toBeInTheDocument();
  });

  it('displays Alumni · Read-Only banner, Download my history action, and disables edit controls when is_active is false', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const alumniUser = makeUser({
      name: 'Wu Jing',
      email: 'wu.jing@zjnu.edu.cn',
      is_active: false,
      participates_in_reports: false,
      deactivated_at: '2026-06-30T10:00:00Z',
    });

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-history');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fetch.mockImplementation(async (url, options = {}) => {
      if (url === '/api/v1/auth/me') {
        return jsonResponse(alumniUser);
      }
      if (url.startsWith('/api/v1/me/export')) {
        expect(options.credentials).toBe('include');
        return new Response('# Lab History\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': 'attachment; filename="lab-history.md"',
          },
        });
      }
      return jsonResponse({ detail: 'Not Found' }, { status: 404 });
    });

    renderApp(['/account']);

    expect(await screen.findByText('Alumni · Read-Only')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
    expect(screen.getByText('Alumni Account')).toBeInTheDocument();
    expect(screen.getByText('Alumni')).toBeInTheDocument();

    expect(screen.getByLabelText(/display name/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /change photo/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /change password/i })).toBeDisabled();

    const downloadBtn = screen.getByRole('button', { name: /download my history/i });
    expect(downloadBtn).toBeEnabled();
    await user.click(downloadBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/me/export?format=md',
        expect.objectContaining({ credentials: 'include' }),
      );
      expect(clickSpy).toHaveBeenCalled();
    });

    vi.advanceTimersByTime(1500);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-history');
  });

  it('guards URL.revokeObjectURL timer when revokeObjectURL is unavailable during export cleanup', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const alumniUser = makeUser({
      name: 'Wu Jing',
      email: 'wu.jing@zjnu.edu.cn',
      is_active: false,
      participates_in_reports: false,
      deactivated_at: '2026-06-30T10:00:00Z',
    });

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-no-revoke');
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fetch.mockImplementation(async (url) => {
      if (url === '/api/v1/auth/me') return jsonResponse(alumniUser);
      if (url.startsWith('/api/v1/me/export')) {
        return new Response('# Lab History\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': 'attachment; filename="lab-history.md"',
          },
        });
      }
      return jsonResponse({ detail: 'Not Found' }, { status: 404 });
    });

    renderApp(['/account']);
    await user.click(await screen.findByRole('button', { name: /download my history/i }));
    await waitFor(() => expect(createObjectUrlSpy).toHaveBeenCalledTimes(1));

    expect(() => vi.advanceTimersByTime(1500)).not.toThrow();
  });

  it('sends credentials: include and parses FastAPI error details in apiRequest', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({ detail: 'Invalid email or password' }, { status: 401 }),
    );

    await expect(
      apiRequest('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'bad@zjnu.edu.cn', password: 'wrong' },
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Invalid email or password',
    });
    expect(ApiError).toBeDefined();
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ email: 'bad@zjnu.edu.cn', password: 'wrong' }),
      }),
    );
  });

  it('labels inactive former-admin as Alumni with neutral avatar styling instead of Student or active Administrator', async () => {
    const formerAdmin = makeUser({
      name: 'Prof. Retired',
      email: 'retired@zjnu.edu.cn',
      role: 'ADMIN',
      is_active: false,
      participates_in_reports: false,
      deactivated_at: '2026-08-01T10:00:00Z',
    });

    fetch.mockResolvedValueOnce(jsonResponse(formerAdmin));

    renderApp(['/account']);

    expect(await screen.findByText('Alumni · Read-Only')).toBeInTheDocument();
    expect(screen.getByText('Alumni Account')).toBeInTheDocument();
    expect(screen.getByText('Alumni')).toBeInTheDocument();
    expect(screen.queryByText('Student Account')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Student$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Administrator Account')).not.toBeInTheDocument();

    const avatars = screen.getAllByText('PR');
    avatars.forEach((avatar) => {
      expect(avatar.className).toContain('bg-[#f1f3f7]');
      expect(avatar.className).not.toContain('bg-[#194d79]');
    });
  });

  it('renders ProjectCard without any percentage numbers, StatusPill variants, and Timeline navigation', async () => {
    const onSelectWeek = vi.fn();
    const { container } = render(
      <div>
        <ProjectCard
          project={{
            id: 'p1',
            title: 'Teacher Empathy Hyperscanning',
            status: 'ACTIVE',
            progress_value: 65,
            active_stage_label: '3. Experiments',
          }}
        />
        <StatusPill status="NEED_PI" />
        <StatusPill status="NEED_PI" resolved />
        <StatusPill status="COMPLETED" variant="badge" />
        <StatusPill status="DEMOTED" variant="badge" />
        <StatusPill status="ARCHIVED" variant="badge" />
        <StatusPill status="OPEN" variant="badge" />
        <StatusPill status="PROMOTED" variant="badge" />
        <Timeline
          year={2026}
          availableYears={[2026, 2025]}
          onYearChange={() => {}}
          months={[
            {
              year_month: '2026-12',
              label: 'December 2026',
              weeks: [
                {
                  week_key: '2026-W51',
                  week_start: '2026-12-14',
                  week_end: '2026-12-20',
                },
              ],
            },
          ]}
          activeWeekKey="2026-W51"
          onSelectWeek={onSelectWeek}
          onSelectMonth={() => {}}
        />
      </div>,
    );

    expect(screen.getByText('Teacher Empathy Hyperscanning')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d+\s*%/);
    expect(screen.getByText('Need PI')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Demoted')).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Promoted')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /W51/i }));
    expect(onSelectWeek).toHaveBeenCalledWith('2026-W51');
  });

  it('removes WeChat/Phase 2 copy from AccountSettingsPage, hides redundant Alumni banner link on /account, and defers URL.revokeObjectURL', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const alumniUser = makeUser({
      name: 'Wu Jing',
      email: 'wu.jing@zjnu.edu.cn',
      is_active: false,
      participates_in_reports: false,
      deactivated_at: '2026-06-30T10:00:00Z',
    });

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-history');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fetch.mockImplementation(async (url) => {
      if (url === '/api/v1/auth/me') return jsonResponse(alumniUser);
      if (url.startsWith('/api/v1/me/export')) {
        return new Response('# Lab History\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': 'attachment; filename="lab-history.md"',
          },
        });
      }
      return jsonResponse({ detail: 'Not Found' }, { status: 404 });
    });

    renderApp(['/account']);

    expect(await screen.findByRole('heading', { name: 'Account Settings' })).toBeInTheDocument();
    expect(screen.queryByText(/wechat/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/phase 2/i)).not.toBeInTheDocument();
    // Redundant banner link hidden when already on /account
    expect(screen.queryByRole('link', { name: /download my history/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /download my history/i }));
    await waitFor(() => expect(createObjectUrlSpy).toHaveBeenCalledTimes(1));
    expect(revokeObjectUrlSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1500);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-history');
  });

  it('gives AccountMenu an explicit aria-label and shows Back to Admin View pill and compact mobile title in Header', async () => {
    const adminUser = makeUser({
      name: 'Dr. Sun',
      email: 'sun@zjnu.edu.cn',
      role: 'ADMIN',
      participates_in_reports: false,
    });

    fetch.mockImplementation(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(adminUser);
      if (url.pathname === '/api/v1/me/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W52',
          months: [],
          logged_weeks_total: 0,
        });
      }
      if (url.pathname === '/api/v1/projects') return jsonResponse([]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([]);
      if (url.pathname === '/api/v1/users') return jsonResponse([]);
      if (url.pathname.startsWith('/api/v1/me/reports/')) {
        return jsonResponse({
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          can_edit: true,
          report: null,
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/student/weeks/2026-W52']);

    expect(
      await screen.findByRole('button', { name: 'Account menu for Dr. Sun' }),
    ).toBeInTheDocument();
    const backLink = screen.getByRole('link', { name: 'Back to Admin View' });
    expect(backLink).toHaveAttribute('href', '/admin/reports');
    expect(screen.getByText('ZJNU NeuroLab')).toBeInTheDocument();
    expect(screen.getByText('ZJNU Neuroscience Laboratory for Teacher Education')).toBeInTheDocument();
  });

  it('shows startup Retry screen on non-401 /auth/me failure and handles 401 session expiry without discarding form text', async () => {
    const user = userEvent.setup();
    let meCalls = 0;
    const expiredEvents = [];
    const listener = (evt) => expiredEvents.push(evt.detail);
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);

    fetch.mockImplementation(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') {
        meCalls += 1;
        if (meCalls === 1) {
          return jsonResponse({ detail: 'Server temporarily unavailable' }, { status: 503 });
        }
        return jsonResponse(makeUser());
      }
      if (url.pathname === '/api/v1/auth/login') {
        return jsonResponse({ detail: 'Invalid credentials' }, { status: 401 });
      }
      if (url.pathname === '/api/v1/me/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W52',
          months: [],
          logged_weeks_total: 0,
        });
      }
      if (url.pathname === '/api/v1/projects') return jsonResponse([]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([]);
      if (url.pathname === '/api/v1/users') return jsonResponse([]);
      if (url.pathname.startsWith('/api/v1/me/reports/')) {
        return jsonResponse({
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          can_edit: true,
          report: null,
        });
      }
      if (url.pathname === '/api/v1/me/reports/2026-W52' || url.pathname === '/api/v1/protected-test') {
        return jsonResponse({ detail: 'Session expired' }, { status: 401 });
      }
      return jsonResponse({ detail: 'Not found' }, { status: 404 });
    });

    try {
      renderApp(['/student/weeks/2026-W52']);

      // Startup 503 shows Retry instead of redirecting to /login
      expect(await screen.findByText(/Server temporarily unavailable/i)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Retry/i }));
      const textarea = await screen.findByPlaceholderText(/What moved forward in W52/i);
      await user.type(textarea, 'Draft note to preserve');

      // 401 on /auth/login does NOT trigger session-expired banner
      await expect(
        apiRequest('/api/v1/auth/login', { method: 'POST', body: { email: 'a@b.c', password: 'x' } }),
      ).rejects.toMatchObject({ status: 401 });
      expect(expiredEvents).toHaveLength(0);
      expect(screen.queryByText(/Your session expired/i)).not.toBeInTheDocument();

      // 401 on non-auth endpoint triggers non-destructive banner and preserves textarea text
      await act(async () => {
        await expect(apiRequest('/api/v1/protected-test')).rejects.toMatchObject({ status: 401 });
      });
      expect(expiredEvents).toHaveLength(1);
      expect(
        await screen.findByText(/Your session expired\. Sign in again to save changes\./i),
      ).toBeInTheDocument();
      expect(textarea).toHaveValue('Draft note to preserve');

      // Clicking Sign in opens /login without bouncing back
      await user.click(screen.getByRole('link', { name: /^Sign in$/i }));
      expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
    }
  });

  it('renders static year, aria-current, mobile History toggle, and inline Retry on Timeline, and non-interactive div on ProjectCard', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onCardClick = vi.fn();

    render(
      <div>
        <Timeline
          year={2026}
          availableYears={[2026]}
          months={[
            {
              year_month: '2026-12',
              label: 'December 2026',
              weeks: [
                {
                  week_key: '2026-W52',
                  week_start: '2026-12-21',
                  week_end: '2026-12-27',
                },
              ],
            },
          ]}
          activeWeekKey="2026-W52"
          error="Could not refresh timeline"
          onRetry={onRetry}
          mobileSummaryLabel="W52 · Dec 21 – Dec 27"
        />
        <ProjectCard
          project={{ id: 'static-p', title: 'Static Blueprint', status: 'ACTIVE', progress_value: 40 }}
        />
        <ProjectCard
          project={{ id: 'btn-p', title: 'Selectable Blueprint', status: 'ACTIVE', progress_value: 55 }}
          selected
          onClick={onCardClick}
        />
      </div>,
    );

    // Single year renders plain text instead of select
    expect(screen.queryByRole('combobox', { name: /select year/i })).not.toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();

    // Active week button has aria-current="page"
    expect(screen.getByRole('button', { name: /W52/i })).toHaveAttribute('aria-current', 'page');

    // Inline error + Retry callback
    expect(screen.getByText('Could not refresh timeline')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    // Mobile History toggle starts collapsed with summary label
    expect(screen.getByText('W52 · Dec 21 – Dec 27')).toBeInTheDocument();
    const historyBtn = screen.getByRole('button', { name: /History/i });
    expect(historyBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(historyBtn);
    expect(historyBtn).toHaveAttribute('aria-expanded', 'true');

    // Static ProjectCard renders no button/link; interactive renders button with aria-pressed
    expect(screen.getByText('Static Blueprint').closest('button')).toBeNull();
    expect(screen.getByText('Static Blueprint').closest('a')).toBeNull();
    const selBtn = screen.getByRole('button', { name: /Selectable Blueprint/i });
    expect(selBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(selBtn);
    expect(onCardClick).toHaveBeenCalledTimes(1);
  });

  it('surfaces projects and directions load errors with Retry in StudentLayout instead of fake empty lists (R16)', async () => {
    const user = userEvent.setup();
    let projAttempts = 0;
    let dirAttempts = 0;

    fetch.mockImplementation(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeUser());
      if (url.pathname === '/api/v1/me/timeline') {
        return jsonResponse({
          year: 2026,
          available_years: [2026],
          current_week_key: '2026-W52',
          months: [],
          logged_weeks_total: 0,
        });
      }
      if (url.pathname === '/api/v1/users') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects') {
        projAttempts += 1;
        if (projAttempts <= 2) {
          return jsonResponse({ detail: 'Projects unavailable' }, { status: 500 });
        }
        return jsonResponse([
          { id: 'p1', title: 'Recovered Project', status: 'ACTIVE', progress_value: 30, is_member: true },
        ]);
      }
      if (url.pathname === '/api/v1/directions') {
        dirAttempts += 1;
        if (dirAttempts === 1) {
          return jsonResponse({ detail: 'Directions unavailable' }, { status: 500 });
        }
        return jsonResponse([
          { id: 'd1', title: 'Recovered Direction', status: 'OPEN', visibility: 'LAB', methods: 'EEG' },
        ]);
      }
      if (url.pathname.startsWith('/api/v1/me/reports/')) {
        return jsonResponse({
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          can_edit: true,
          report: null,
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByText(/Projects unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/No active projects yet/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/Directions unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/No open directions right now/i)).not.toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: 'Retry' });
    await user.click(retryButtons[0]);
    expect(await screen.findByText('Recovered Project')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered Direction')).toBeInTheDocument();
  });

  it('handles ConfirmDialog Escape cancellation, confirm click, focus placement, and focus restoration', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Dialog
          </button>
          <ConfirmDialog
            open={open}
            title="Deactivate member"
            description="They will lose active access immediately."
            confirmLabel="Deactivate"
            confirmVariant="danger"
            onConfirm={() => {
              onConfirm();
              setOpen(false);
            }}
            onCancel={() => {
              onCancel();
              setOpen(false);
            }}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open Dialog' });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Danger variant safely focuses Cancel first
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
  });

  it('traps Tab/Shift+Tab inside ConfirmDialog when busy or focus leaves dialog, and blocks Escape/backdrop while busy', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    function BusyHarness() {
      const [busy, setBusy] = useState(false);
      return (
        <div>
          <button type="button">Background Button</button>
          <button type="button" onClick={() => setBusy((prev) => !prev)}>
            Toggle Busy
          </button>
          <ConfirmDialog
            open
            title="Delete project"
            description="Permanent action."
            confirmLabel="Delete"
            confirmVariant="danger"
            busy={busy}
            onConfirm={() => {}}
            onCancel={onCancel}
          />
        </div>
      );
    }

    render(<BusyHarness />);
    const dialog = await screen.findByRole('dialog');
    const bgButton = screen.getByRole('button', { name: 'Background Button' });
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    const deleteBtn = within(dialog).getByRole('button', { name: 'Delete' });

    // If focus moves outside dialog while idle, Tab pulls into first control and Shift+Tab pulls into last
    bgButton.focus();
    expect(bgButton).toHaveFocus();
    await user.tab();
    expect(cancelBtn).toHaveFocus();

    bgButton.focus();
    await user.tab({ shift: true });
    expect(deleteBtn).toHaveFocus();

    // Switch to busy (both dialog buttons disabled) -> Tab/Shift+Tab stay inside dialog and Escape/backdrop do not cancel
    await user.click(screen.getByRole('button', { name: 'Toggle Busy' }));
    expect(cancelBtn).toBeDisabled();
    expect(deleteBtn).toBeDisabled();

    bgButton.focus();
    await user.tab();
    expect(dialog).toHaveFocus();
    await user.tab({ shift: true });
    expect(dialog).toHaveFocus();

    await user.keyboard('{Escape}');
    fireEvent.mouseDown(dialog.parentElement);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cycles SignInBackdrop scenes with timers, allows clicking scene dots, and respects prefers-reduced-motion', () => {
    vi.useFakeTimers();
    try {
      const { unmount } = render(<SignInBackdrop />);
      const group = screen.getByRole('group', { name: 'Background scenes' });
      const buttons = within(group).getAllByRole('button');
      expect(buttons).toHaveLength(3);
      expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
      expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');

      // Dot buttons use p-2 hit-target padding around an inner visual dot span
      buttons.forEach((btn) => {
        expect(btn).toHaveClass('p-2');
        expect(btn.querySelector('span[aria-hidden="true"]')).toBeInTheDocument();
      });

      // Hidden scenes do not run idle CSS animations
      expect(document.querySelector('.animate-brain-drift')).not.toBeInTheDocument();
      expect(document.querySelector('.animate-crosshair-x')).not.toBeInTheDocument();
      expect(document.querySelector('.animate-crosshair-y')).not.toBeInTheDocument();

      // Auto-advance 0 -> 1 -> 2
      act(() => {
        vi.advanceTimersByTime(SCENES[0].durationMs);
      });
      expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
      expect(document.querySelector('.animate-brain-drift')).toBeInTheDocument();
      expect(document.querySelector('.animate-crosshair-x')).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(SCENES[1].durationMs);
      });
      expect(buttons[2]).toHaveAttribute('aria-pressed', 'true');
      expect(document.querySelector('.animate-brain-drift')).not.toBeInTheDocument();
      expect(document.querySelector('.animate-crosshair-x')).toBeInTheDocument();
      expect(document.querySelector('.animate-crosshair-y')).toBeInTheDocument();

      // Verify all 4 sequential cortical HRF stages are mounted for both brain scenes
      BRAIN_STAGES.forEach((stage) => {
        expect(document.querySelector(`[data-brain-stage="${stage.id}"]`)).toBeInTheDocument();
        expect(document.querySelector(`[data-fmri-stage="${stage.id}"]`)).toBeInTheDocument();
      });

      // Manual jump resets timer for the full SCENES[0].durationMs
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      fireEvent.click(buttons[0]);
      expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
      act(() => {
        vi.advanceTimersByTime(SCENES[0].durationMs - 1);
      });
      expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
      unmount();

      // Reduced motion prevents auto-cycling
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockImplementation((query) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      render(<SignInBackdrop />);
      const reducedButtons = within(
        screen.getByRole('group', { name: 'Background scenes' }),
      ).getAllByRole('button');
      expect(reducedButtons[0]).toHaveAttribute('aria-pressed', 'true');
      act(() => {
        vi.advanceTimersByTime(SCENES[0].durationMs * 2);
      });
      expect(reducedButtons[0]).toHaveAttribute('aria-pressed', 'true');
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('manages BinaryRainCanvas rAF loop across active, fade, visibility, and reducedMotion', () => {
    let nowMs = 1000;
    let hidden = false;
    let nextId = 1;
    const rafCallbacks = new Map();

    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });
    const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
    const mockCtx = {
      fillStyle: '',
      font: '',
      textAlign: '',
      globalAlpha: 1,
      setTransform: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
    };
    const ctxSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx);

    const flushOneFrame = (ts) => {
      nowMs = ts;
      const entries = [...rafCallbacks.entries()];
      rafCallbacks.clear();
      entries.forEach(([, cb]) => cb(ts));
    };

    try {
      // Mounting inactive starts zero rAF frames (no fade buffer on initial inactive mount)
      const { rerender, unmount } = render(
        <BinaryRainCanvas active={false} reducedMotion={false} />,
      );
      expect(rafSpy).toHaveBeenCalledTimes(0);

      // Activating starts the loop
      rerender(<BinaryRainCanvas active={true} reducedMotion={false} />);
      expect(rafCallbacks.size).toBe(1);
      flushOneFrame(1016);
      expect(rafCallbacks.size).toBe(1);

      // Switching active -> inactive keeps running during 2.6s fade, then stops cleanly
      rerender(<BinaryRainCanvas active={false} reducedMotion={false} />);
      flushOneFrame(2000);
      expect(rafCallbacks.size).toBe(1);
      flushOneFrame(4000);
      expect(rafCallbacks.size).toBe(0);

      // Reactivating resumes rAF
      rerender(<BinaryRainCanvas active={true} reducedMotion={false} />);
      expect(rafCallbacks.size).toBe(1);

      // Tab hidden pauses rAF; tab visible resumes it
      hidden = true;
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(rafCallbacks.size).toBe(0);
      hidden = false;
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(rafCallbacks.size).toBe(1);

      // reducedMotion toggled false -> true cancels rAF; true -> false restarts it
      rerender(<BinaryRainCanvas active={true} reducedMotion={true} />);
      expect(rafCallbacks.size).toBe(0);
      rerender(<BinaryRainCanvas active={true} reducedMotion={false} />);
      expect(rafCallbacks.size).toBe(1);

      unmount();
      expect(rafCallbacks.size).toBe(0);
      expect(cafSpy).toHaveBeenCalled();
    } finally {
      perfSpy.mockRestore();
      rafSpy.mockRestore();
      cafSpy.mockRestore();
      ctxSpy.mockRestore();
      if (hiddenDescriptor) {
        Object.defineProperty(document, 'hidden', hiddenDescriptor);
      } else {
        delete document.hidden;
      }
    }
  });

  it('renders full lab name at top-left of SignInPage and keeps Sign in card free of tagline copy', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({ detail: 'Not authenticated' }, { status: 401 }));

    renderApp(['/login']);

    const heading = await screen.findByRole('heading', { name: 'Sign in' });
    const fullNames = screen.getAllByText('ZJNU Neuroscience Laboratory for Teacher Education');
    expect(fullNames).toHaveLength(1);
    expect(heading.closest('main')).not.toHaveTextContent(
      'ZJNU Neuroscience Laboratory for Teacher Education',
    );
  });
});
