import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { apiRequest, ApiError } from '../api/client.js';
import ProjectCard from '../components/ProjectCard.jsx';
import StatusPill from '../components/StatusPill.jsx';
import Timeline from '../components/Timeline.jsx';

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

  it('renders SignInPage with School Email, Password, and Phase 2 WeChat placeholder when unauthenticated', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({ detail: 'Not authenticated' }, { status: 401 }));

    renderApp(['/student/weeks']);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText(/school email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in with school email/i })).toBeInTheDocument();

    const wechatButton = screen.getByRole('button', { name: /wechat/i });
    expect(wechatButton).toBeInTheDocument();
    expect(wechatButton).toBeDisabled();
    expect(wechatButton.textContent).toMatch(/phase 2/i);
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
    const user = userEvent.setup();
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
});
