import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { previousIsoWeekKey } from '../utils/dates.js';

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

function makeTimeline(overrides = {}) {
  return {
    year: 2026,
    available_years: [2026, 2025],
    current_week_key: '2026-W52',
    months: [
      {
        year_month: '2026-12',
        label: 'December 2026',
        weeks: [
          {
            week_key: '2026-W52',
            week_start: '2026-12-21',
            week_end: '2026-12-27',
            bucket_year_month: '2026-12',
            submitted: false,
            status: null,
            due_tag: 'Due Fri',
            has_reminder: false,
            seen_by_admin: false,
            request_resolved: false,
            edited_after_seen: false,
          },
          {
            week_key: '2026-W51',
            week_start: '2026-12-14',
            week_end: '2026-12-20',
            bucket_year_month: '2026-12',
            submitted: false,
            status: null,
            due_tag: 'Missing',
            has_reminder: true,
            seen_by_admin: false,
            request_resolved: false,
            edited_after_seen: false,
          },
          {
            week_key: '2026-W50',
            week_start: '2026-12-07',
            week_end: '2026-12-13',
            bucket_year_month: '2026-12',
            submitted: true,
            status: 'ON_TRACK',
            due_tag: null,
            has_reminder: false,
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
          },
        ],
      },
    ],
    joined_at: '2025-09-01T08:00:00Z',
    lab_tenure_months: 16,
    logged_weeks_total: 24,
    logged_weeks_year: 20,
    is_read_only: false,
    ...overrides,
  };
}

const OWN_PROJECT = {
  id: 'proj-own-1',
  title: 'Teacher Empathy Hyperscanning',
  thesis: 'Does rTPJ synchronization predict empathic accuracy?',
  proposal_note: 'Ethics #2026-041 approved.',
  status: 'ACTIVE',
  progress_value: 65,
  completed_at: null,
  origin_direction_id: null,
  created_by: '11111111-1111-1111-1111-111111111111',
  lead_names: 'Lin Wei',
  active_stage_label: '3. Experiments',
  member_count: 2,
  is_member: true,
  can_edit: true,
  can_manage_lifecycle: false,
  created_at: '2026-02-01T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
  members: [
    {
      user_id: '11111111-1111-1111-1111-111111111111',
      name: 'Lin Wei',
      avatar_url: null,
      member_role: 'LEAD',
      is_active: true,
      invited_by: '11111111-1111-1111-1111-111111111111',
      joined_at: '2026-02-01T08:00:00Z',
    },
    {
      user_id: '22222222-2222-2222-2222-222222222222',
      name: 'Chen Yu',
      avatar_url: null,
      member_role: 'COLLABORATOR',
      is_active: true,
      invited_by: '11111111-1111-1111-1111-111111111111',
      joined_at: '2026-03-01T08:00:00Z',
    },
  ],
  stages: [
    {
      id: 'stage-1',
      project_id: 'proj-own-1',
      position: 0,
      name: '1. Literature Review',
      timeframe_label: 'Feb – Mar 2026',
      status: 'DONE',
    },
    {
      id: 'stage-2',
      project_id: 'proj-own-1',
      position: 1,
      name: '3. Experiments',
      timeframe_label: 'Sep – Dec 2026',
      status: 'ACTIVE',
    },
  ],
  references: [
    {
      id: 'ref-1',
      project_id: 'proj-own-1',
      citation_text: 'Pan et al. (2023) — Interpersonal neural synchronization',
      url: 'https://example.org/pan2023',
      added_by: '11111111-1111-1111-1111-111111111111',
      created_at: '2026-02-10T08:00:00Z',
    },
  ],
  team_notes: [
    {
      id: 'note-1',
      kind: 'project_update',
      label: '3. Experiments',
      body_text: 'Verified channel SNR across 6 dyads.',
      author_id: '22222222-2222-2222-2222-222222222222',
      author_name: 'Chen Yu',
      author_avatar_url: null,
      report_id: 'rep-50',
      week_key: '2026-W50',
      week_start: '2026-12-07',
      stage_id: 'stage-2',
      stage_label: '3. Experiments',
      share_with_teammates: null,
      created_at: '2026-12-12T08:00:00Z',
    },
  ],
  recent_summary: {
    direct_update_count_4w: 1,
    active_stage_label: '3. Experiments',
    latest_contributor: 'Chen Yu',
    latest_week_key: '2026-W50',
  },
};

const OTHER_PROJECT = {
  id: 'proj-other-1',
  title: 'Metacognition Eye-Tracking',
  thesis: 'How gaze transitions reflect self-monitoring during teaching simulations.',
  proposal_note: 'Pilot dataset collected.',
  status: 'ACTIVE',
  progress_value: 45,
  completed_at: null,
  origin_direction_id: null,
  created_by: '33333333-3333-3333-3333-333333333333',
  lead_names: 'Zhou Min',
  active_stage_label: '2. Data Collection',
  member_count: 1,
  is_member: false,
  can_edit: false,
  can_manage_lifecycle: false,
  created_at: '2026-04-01T08:00:00Z',
  updated_at: '2026-12-18T08:00:00Z',
  members: [
    {
      user_id: '33333333-3333-3333-3333-333333333333',
      name: 'Zhou Min',
      avatar_url: null,
      member_role: 'LEAD',
      is_active: true,
      invited_by: '33333333-3333-3333-3333-333333333333',
      joined_at: '2026-04-01T08:00:00Z',
    },
  ],
  stages: [
    {
      id: 'stage-other-1',
      project_id: 'proj-other-1',
      position: 0,
      name: '2. Data Collection',
      timeframe_label: 'Oct – Dec 2026',
      status: 'ACTIVE',
    },
  ],
  references: [],
  team_notes: [],
  recent_summary: {
    direct_update_count_4w: 0,
    active_stage_label: '2. Data Collection',
    latest_contributor: null,
    latest_week_key: null,
  },
};

const OPEN_DIRECTION = {
  id: 'dir-1',
  title: 'Novice Teacher Emotional Regulation (fNIRS)',
  methods: 'fNIRS, Behavioral coding',
  description: 'Investigate prefrontal-rTPJ neural dynamics during high-stress classroom vignettes.',
  visibility: 'LAB',
  status: 'OPEN',
  source_project_id: null,
  promoted_project_id: null,
  proposed_by: '99999999-9999-9999-9999-999999999999',
  interest_count: 1,
  my_interest: false,
  my_interest_note: null,
  interests: [],
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-10T08:00:00Z',
};

const DIRECTORY_USERS = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'lin.wei@zjnu.edu.cn',
    name: 'Lin Wei',
    avatar_url: null,
    role: 'STUDENT',
    participates_in_reports: true,
    enrolled_year: 2025,
    cohort_year: 2029,
    degree_track: 'PhD Candidate',
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'chen.yu@zjnu.edu.cn',
    name: 'Chen Yu',
    avatar_url: null,
    role: 'STUDENT',
    participates_in_reports: true,
    enrolled_year: 2025,
    cohort_year: 2028,
    degree_track: 'Master Student',
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    email: 'zhou.min@zjnu.edu.cn',
    name: 'Zhou Min',
    avatar_url: null,
    role: 'STUDENT',
    participates_in_reports: true,
    enrolled_year: 2024,
    cohort_year: 2028,
    degree_track: 'PhD Candidate',
  },
  {
    id: '99999999-9999-9999-9999-999999999999',
    email: 'pi@zjnu.edu.cn',
    name: 'Prof. Wang',
    avatar_url: null,
    role: 'ADMIN',
    participates_in_reports: false,
    enrolled_year: null,
    cohort_year: null,
    degree_track: null,
  },
];

function summarizeProject(p) {
  const { proposal_note, members, stages, references, team_notes, recent_summary, ...summary } = p;
  return summary;
}

function renderApp(initialEntries = ['/student/weeks/2026-W52']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Student View — Week Workspace, Monthly Summary, Project Blueprint & Open Directions', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  function setupDefaultMocks({
    user = makeUser(),
    timeline = makeTimeline(),
    myProjects = [OWN_PROJECT],
    otherProjects = [OTHER_PROJECT],
    directions = [OPEN_DIRECTION],
    reports = {},
    monthSummaries = {},
    savedPayloads = [],
    onPatchProject,
    onDirectionInterest,
    onDirectionWithdraw,
  } = {}) {
    const dirState = directions.map((d) => ({ ...d }));
    const projectMap = new Map(
      [...myProjects, ...otherProjects].map((p) => [p.id, structuredClone(p)]),
    );

    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      const path = parsed.pathname;
      const method = options.method || 'GET';

      if (path === '/api/v1/auth/me') return jsonResponse(user);
      if (path === '/api/v1/users') return jsonResponse(DIRECTORY_USERS);
      if (path === '/api/v1/me/timeline') return jsonResponse(timeline);

      if (path === '/api/v1/projects' && method === 'GET') {
        const scope = parsed.searchParams.get('scope') || 'mine';
        if (scope === 'mine') {
          return jsonResponse(myProjects.map((p) => summarizeProject(projectMap.get(p.id))));
        }
        if (!user.is_active) {
          return jsonResponse({ detail: 'Account is inactive' }, { status: 403 });
        }
        return jsonResponse(
          [...myProjects, ...otherProjects].map((p) => summarizeProject(projectMap.get(p.id))),
        );
      }

      if (path.startsWith('/api/v1/projects/') && method === 'GET') {
        const id = path.split('/')[4];
        const found = projectMap.get(id);
        return found
          ? jsonResponse(found)
          : jsonResponse({ detail: 'Project not found' }, { status: 404 });
      }

      if (path.startsWith('/api/v1/projects/') && method === 'PATCH') {
        const id = path.split('/')[4];
        const body = JSON.parse(options.body);
        const existing = projectMap.get(id);
        if (!existing) return jsonResponse({ detail: 'Not found' }, { status: 404 });
        const updated = { ...existing, ...body };
        projectMap.set(id, updated);
        onPatchProject?.(id, body);
        return jsonResponse(updated);
      }

      if (path === '/api/v1/directions' && method === 'GET') {
        return jsonResponse(dirState);
      }

      if (path.endsWith('/interest') && method === 'POST') {
        const id = path.split('/')[4];
        const body = JSON.parse(options.body);
        const d = dirState.find((item) => item.id === id);
        if (d) {
          d.my_interest = true;
          d.my_interest_note = body.note;
          d.interest_count = 1;
        }
        onDirectionInterest?.(id, body);
        return jsonResponse({
          user_id: user.id,
          name: user.name,
          avatar_url: user.avatar_url,
          note: body.note,
          created_at: '2026-12-22T08:00:00Z',
        });
      }

      if (path.endsWith('/interest') && method === 'DELETE') {
        const id = path.split('/')[4];
        const d = dirState.find((item) => item.id === id);
        if (d) {
          d.my_interest = false;
          d.my_interest_note = null;
          d.interest_count = 0;
        }
        onDirectionWithdraw?.(id);
        return jsonResponse(null, { status: 204 });
      }

      if (path.startsWith('/api/v1/me/reports/') && method === 'GET') {
        const wk = path.split('/')[5];
        if (reports[wk]) return jsonResponse(reports[wk]);
        return jsonResponse({
          week_key: wk,
          week_start: wk === '2026-W51' ? '2026-12-14' : '2026-12-21',
          week_end: wk === '2026-W51' ? '2026-12-20' : '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: wk === '2026-W51' ? 'Missing' : 'Due Fri',
          has_reminder: wk === '2026-W51',
          reminded_at: wk === '2026-W51' ? '2026-12-21T09:00:00Z' : null,
          can_edit: user.is_active,
          is_within_window: true,
          report: null,
        });
      }

      if (path.startsWith('/api/v1/me/reports/') && method === 'PUT') {
        const wk = path.split('/')[5];
        const body = JSON.parse(options.body);
        savedPayloads.push({ weekKey: wk, body });
        return jsonResponse({
          id: 'rep-saved',
          user_id: user.id,
          week_key: wk,
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          overall_text: body.overall_text,
          share_with_teammates: body.share_with_teammates,
          next_goal_text: body.next_goal_text,
          status: body.status,
          blocker_text: body.blocker_text,
          request_resolved: false,
          request_resolved_at: null,
          resolved_by_id: null,
          resolved_by_name: null,
          seen_by_admin: false,
          seen_at: null,
          seen_by_id: null,
          seen_by_name: null,
          edited_after_seen: false,
          submitted_at: '2026-12-22T10:00:00Z',
          updated_at: '2026-12-22T10:00:00Z',
          project_updates: (body.project_updates || []).map((pu, i) => ({
            id: `pu-${i}`,
            report_id: 'rep-saved',
            project_id: pu.project_id,
            project_title: projectMap.get(pu.project_id)?.title || 'Project',
            stage_id: pu.stage_id,
            stage_label:
              projectMap.get(pu.project_id)?.stages?.find((s) => s.id === pu.stage_id)?.name || '',
            body_text: pu.body_text,
            created_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:00:00Z',
          })),
          feedback: [],
        });
      }

      if (path.startsWith('/api/v1/me/months/') && method === 'GET') {
        const ym = path.split('/')[5];
        if (monthSummaries[ym]) return jsonResponse(monthSummaries[ym]);
        return jsonResponse({
          year_month: ym,
          label: 'December 2026',
          total_weeks: 3,
          submitted_weeks: 1,
          counts: { on_track: 1, slow: 0, need_pi: 0, missing: 2 },
          submitted_week_keys: ['2026-W50'],
          weeks: timeline.months[0].weeks,
          project_updates: [
            {
              report_id: 'rep-50',
              week_key: '2026-W50',
              project_id: OWN_PROJECT.id,
              project_title: OWN_PROJECT.title,
              stage_label: '3. Experiments',
              body_text: 'Verified channel SNR across 6 dyads.',
              user_id: user.id,
              user_name: user.name,
              created_at: '2026-12-12T08:00:00Z',
            },
          ],
          feedback: [
            {
              id: 'fb-1',
              report_id: 'rep-50',
              week_key: '2026-W50',
              author_id: '99999999-9999-9999-9999-999999999999',
              author_name: 'Prof. Wang',
              body_text: 'Great pace — review montage next Tuesday.',
              created_at: '2026-12-13T09:00:00Z',
            },
          ],
        });
      }

      return jsonResponse({ detail: `Unhandled ${method} ${path}` }, { status: 404 });
    });
  }

  it('reveals role-generic Need PI blocker input and submits share_with_teammates: true on Save', async () => {
    const user = userEvent.setup();
    const savedPayloads = [];
    setupDefaultMocks({ savedPayloads });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();

    // Initially Admins only (share_with_teammates: false)
    const visibilityGroup = await screen.findByRole('radiogroup', {
      name: /overall progress visibility/i,
    });
    expect(visibilityGroup).toBeInTheDocument();
    const adminsOnlyBtn = screen.getByRole('radio', { name: /admins only/i });
    const teammatesBtn = screen.getByRole('radio', { name: /project teammates/i });
    expect(adminsOnlyBtn).toHaveAttribute('aria-checked', 'true');
    expect(teammatesBtn).toHaveAttribute('aria-checked', 'false');

    await user.click(screen.getByRole('button', { name: /need pi/i }));

    const blockerInput = screen.getByPlaceholderText(/from the PI \/ lab admins/i);
    expect(blockerInput).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Dr\. Sun/);

    await user.type(
      screen.getByPlaceholderText(/What moved forward in W52/i),
      'Finished artifact rejection on Subjects 14–19.',
    );
    await user.type(blockerInput, 'Confirm FDR threshold before finalizing Fig. 3.');
    await user.click(teammatesBtn);
    expect(adminsOnlyBtn).toHaveAttribute('aria-checked', 'false');
    expect(teammatesBtn).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: /save w52 update/i }));

    await waitFor(() => {
      expect(savedPayloads).toHaveLength(1);
    });
    expect(savedPayloads[0]).toEqual({
      weekKey: '2026-W52',
      body: {
        overall_text: 'Finished artifact rejection on Subjects 14–19.',
        share_with_teammates: true,
        visibility: 'TEAMMATES',
        next_goal_text: null,
        status: 'NEED_PI',
        blocker_text: 'Confirm FDR threshold before finalizing Fig. 3.',
        project_updates: [],
      },
    });
    expect(await screen.findByRole('button', { name: /saved/i })).toBeInTheDocument();
  });

  it('mounts adaptive project update block when clicking + Log in W52 and submits project_updates[]', async () => {
    const user = userEvent.setup();
    const savedPayloads = [];
    setupDefaultMocks({ savedPayloads });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /\+ Log in W52/i }));

    const stageSelect = await screen.findByLabelText(/Stage for Teacher Empathy Hyperscanning/i);
    await waitFor(() => {
      expect(within(stageSelect).getByRole('option', { name: '1. Literature Review' })).toBeInTheDocument();
    });
    await user.selectOptions(stageSelect, 'stage-1');

    await user.type(
      screen.getByPlaceholderText(/What moved forward in W52/i),
      'Completed weekly preprocessing.',
    );
    await user.type(
      screen.getByPlaceholderText(/Teacher Empathy Hyperscanning/i),
      'Updated the citation table with 3 recent hyperscanning papers.',
    );
    await user.click(screen.getByRole('button', { name: /save w52 update/i }));

    await waitFor(() => {
      expect(savedPayloads).toHaveLength(1);
    });
    expect(savedPayloads[0].body.project_updates).toEqual([
      {
        project_id: 'proj-own-1',
        stage_id: 'stage-1',
        body_text: 'Updated the citation table with 3 recent hyperscanning papers.',
      },
    ]);
  });

  it('shows quiet amber Reminder badge in Timeline and notice banner in WeekWorkspace for reminded unsubmitted week', async () => {
    setupDefaultMocks();

    renderApp(['/student/weeks/2026-W51']);

    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();
    const timelineAside = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    expect(await within(timelineAside).findByText('Reminder')).toBeInTheDocument();

    const banner = await screen.findByRole('status');
    expect(banner.textContent).toMatch(/reminder/i);
  });

  it('renders Other Lab Projects read-only without edit controls and own ProjectBlueprint with stage-led progress, no slider, and zero % text', async () => {
    const user = userEvent.setup();
    setupDefaultMocks();

    const { container } = renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d+\s*%/);

    // Expand Other Lab Projects and open non-member project
    await user.click(screen.getByRole('button', { name: /other lab projects/i }));
    await user.click(await screen.findByRole('link', { name: /Metacognition Eye-Tracking/i }));

    expect(await screen.findByRole('heading', { name: 'Metacognition Eye-Tracking' })).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /invite collaborator/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit stages/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add stage/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reorder /i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add reference/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d+\s*%/);

    // Now navigate to own project
    await user.click(screen.getByRole('link', { name: /Teacher Empathy Hyperscanning/i }));
    const main = screen.getByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    expect(within(main).queryByRole('slider')).not.toBeInTheDocument();
    expect(within(main).getByRole('progressbar', { name: /Teacher Empathy Hyperscanning progress/i })).toHaveAttribute(
      'aria-valuenow',
      '65',
    );
    expect(within(main).getByRole('button', { name: /invite collaborator/i })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: /\+ add stage/i })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: /reorder 1\. literature review/i })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: /\+ add reference/i })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/%/);
  });

  it('keeps Alumni WeekWorkspace read-only without Save and hides Other Lab Projects and Open Directions in StudentRightRail', async () => {
    const alumni = makeUser({
      is_active: false,
      participates_in_reports: false,
      deactivated_at: '2026-06-30T10:00:00Z',
    });
    setupDefaultMocks({
      user: alumni,
      timeline: makeTimeline({ is_read_only: true }),
      reports: {
        '2026-W50': {
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_end: '2026-12-13',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-50',
            user_id: alumni.id,
            week_key: '2026-W50',
            week_start: '2026-12-07',
            week_end: '2026-12-13',
            bucket_year_month: '2026-12',
            overall_text: 'Wrapped up final manuscript revision.',
            share_with_teammates: false,
            next_goal_text: 'Archive scripts on NAS.',
            status: 'ON_TRACK',
            blocker_text: null,
            request_resolved: false,
            request_resolved_at: null,
            resolved_by_id: null,
            resolved_by_name: null,
            seen_by_admin: true,
            seen_at: '2026-12-14T08:00:00Z',
            seen_by_id: '99999999-9999-9999-9999-999999999999',
            seen_by_name: 'Prof. Wang',
            edited_after_seen: false,
            submitted_at: '2026-12-12T10:00:00Z',
            updated_at: '2026-12-12T10:00:00Z',
            project_updates: [],
            feedback: [
              {
                id: 'fb-50',
                report_id: 'rep-50',
                author_id: '99999999-9999-9999-9999-999999999999',
                author_name: 'Prof. Wang',
                author_avatar_url: null,
                body_text: 'Well done!',
                created_at: '2026-12-14T08:00:00Z',
              },
            ],
          },
        },
      },
    });

    renderApp(['/student/weeks/2026-W50']);

    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
    expect(await screen.findByText('Wrapped up final manuscript revision.')).toBeInTheDocument();
    expect(screen.getByText('Well done!')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save w50 update/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Log in W50/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/other lab projects/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/open directions/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /\+ New/i })).not.toBeInTheDocument();

    const calledUrls = fetch.mock.calls.map(([url]) => String(url));
    expect(calledUrls.some((u) => u.includes('scope=all'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/api/v1/directions'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/api/v1/users'))).toBe(false);
  });

  it('renders StudentMonthlySummary with submission count, clickable week jumps, milestones, and PI feedback', async () => {
    const user = userEvent.setup();
    setupDefaultMocks();

    renderApp(['/student/months/2026-12']);

    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
    expect(screen.getByText(/1 of 3 weekly reports submitted/i)).toBeInTheDocument();
    expect(screen.getByText('Verified channel SNR across 6 dyads.')).toBeInTheDocument();
    expect(screen.getByText(/Great pace — review montage next Tuesday/i)).toBeInTheDocument();

    const feedbackHeading = screen.getByRole('heading', { name: 'PI Feedback' });
    const feedbackSection = feedbackHeading.closest('section');
    await user.click(within(feedbackSection).getByRole('link', { name: /W50 →/i }));
    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
  });

  it('handles Day-1 empty state calmly with zero reports, zero projects, and zero open directions', async () => {
    setupDefaultMocks({
      timeline: makeTimeline({
        months: [],
        current_week_key: '2026-W52',
        logged_weeks_total: 0,
        logged_weeks_year: 0,
      }),
      myProjects: [],
      otherProjects: [],
      directions: [],
    });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    expect(await screen.findByText(/no active projects yet/i)).toBeInTheDocument();
    expect(await screen.findByText(/no open directions right now/i)).toBeInTheDocument();
    expect(await screen.findByText(/0 weeks/i)).toBeInTheDocument();
  });

  it('supports express, update, and withdraw interest in OpenDirectionDetail', async () => {
    const user = userEvent.setup();
    const interestCalls = [];
    const withdrawCalls = [];
    setupDefaultMocks({
      onDirectionInterest: (id, body) => interestCalls.push({ id, body }),
      onDirectionWithdraw: (id) => withdrawCalls.push(id),
    });

    renderApp(['/student/directions/dir-1']);

    expect(await screen.findByRole('heading', { name: 'Novice Teacher Emotional Regulation (fNIRS)' })).toBeInTheDocument();
    expect(await screen.findByText('Prof. Wang')).toBeInTheDocument();

    const noteInput = screen.getByPlaceholderText(/Optional note/i);
    await user.type(noteInput, 'I have dual-fNIRS preprocessing experience.');
    await user.click(screen.getByRole('button', { name: /express interest/i }));

    await waitFor(() => {
      expect(interestCalls).toEqual([
        { id: 'dir-1', body: { note: 'I have dual-fNIRS preprocessing experience.' } },
      ]);
    });
    expect(await screen.findByText(/your interest has been shared/i)).toBeInTheDocument();

    // Update note
    const updateInput = screen.getByDisplayValue('I have dual-fNIRS preprocessing experience.');
    await user.clear(updateInput);
    await user.type(updateInput, 'Can start in Spring 2027.');
    await user.click(screen.getByRole('button', { name: /update note/i }));
    await waitFor(() => {
      expect(interestCalls).toHaveLength(2);
      expect(interestCalls[1].body).toEqual({ note: 'Can start in Spring 2027.' });
    });

    // Withdraw interest
    await user.click(screen.getByRole('button', { name: /withdraw interest/i }));
    await waitFor(() => {
      expect(withdrawCalls).toEqual(['dir-1']);
    });
    expect(await screen.findByRole('button', { name: /express interest/i })).toBeInTheDocument();
  });

  it('keeps + Log in W52 project block mounted when triggered from ProjectBlueprint before getReport settles', async () => {
    const user = userEvent.setup();
    let resolveReport;
    const reportPromise = new Promise((resolve) => {
      resolveReport = resolve;
    });

    setupDefaultMocks();
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/v1/me/reports/2026-W52' && (options.method || 'GET') === 'GET') {
        await reportPromise;
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/projects/proj-own-1']);

    expect(
      await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    // Navigate from ProjectBlueprint via "+ Log in W52" while getReport is still pending
    await user.click(await screen.findByRole('button', { name: /\+ Log in W52/i }));
    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();

    // Now settle getReport — the mounted project update block must survive
    resolveReport();
    expect(
      await screen.findByLabelText(/Stage for Teacher Empathy Hyperscanning/i),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Notes for Teacher Empathy Hyperscanning/i),
    ).toBeInTheDocument();
  });

  it('preserves historical stage_label and stage_id: null on saved editable reports without auto-defaulting', async () => {
    const user = userEvent.setup();
    const savedPayloads = [];
    setupDefaultMocks({
      savedPayloads,
      reports: {
        '2026-W50': {
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_end: '2026-12-13',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: {
            id: 'rep-50',
            user_id: '11111111-1111-1111-1111-111111111111',
            week_key: '2026-W50',
            week_start: '2026-12-07',
            week_end: '2026-12-13',
            bucket_year_month: '2026-12',
            overall_text: 'Saved report with legacy stage.',
            share_with_teammates: false,
            next_goal_text: null,
            status: 'ON_TRACK',
            blocker_text: null,
            request_resolved: false,
            request_resolved_at: null,
            resolved_by_id: null,
            resolved_by_name: null,
            seen_by_admin: false,
            seen_at: null,
            seen_by_id: null,
            seen_by_name: null,
            edited_after_seen: false,
            submitted_at: '2026-12-12T10:00:00Z',
            updated_at: '2026-12-12T10:00:00Z',
            project_updates: [
              {
                id: 'pu-legacy',
                report_id: 'rep-50',
                project_id: 'proj-own-1',
                project_title: 'Teacher Empathy Hyperscanning',
                stage_id: null,
                stage_label: 'Legacy Pilot Stage',
                body_text: 'Historical pilot run before stage reorganization.',
                created_at: '2026-12-12T10:00:00Z',
                updated_at: '2026-12-12T10:00:00Z',
              },
            ],
            feedback: [],
          },
        },
      },
    });

    renderApp(['/student/weeks/2026-W50']);

    const stageSelect = await screen.findByLabelText(/Stage for Teacher Empathy Hyperscanning/i);
    // Wait for project detail (with current stages) to finish loading
    await waitFor(() => {
      expect(
        within(stageSelect).getByRole('option', { name: '1. Literature Review' }),
      ).toBeInTheDocument();
    });
    expect(stageSelect).toHaveValue('');
    expect(
      within(stageSelect).getByRole('option', { name: 'Legacy Pilot Stage' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save w50 update/i }));
    await waitFor(() => {
      expect(savedPayloads).toHaveLength(1);
    });
    expect(savedPayloads[0].body.project_updates).toEqual([
      {
        project_id: 'proj-own-1',
        stage_id: null,
        body_text: 'Historical pilot run before stage reorganization.',
      },
    ]);
  });

  it('fetches timeline once for the URL year when deep-linking to a prior-year week without duplicate refetch', async () => {
    const timeline2025 = makeTimeline({
      year: 2025,
      available_years: [2026, 2025],
      current_week_key: '2026-W52',
      months: [
        {
          year_month: '2025-03',
          label: 'March 2025',
          weeks: [
            {
              week_key: '2025-W10',
              week_start: '2025-03-03',
              week_end: '2025-03-09',
              bucket_year_month: '2025-03',
              submitted: false,
              status: null,
              due_tag: 'Missing',
              has_reminder: false,
              seen_by_admin: false,
              request_resolved: false,
              edited_after_seen: false,
            },
          ],
        },
      ],
    });
    setupDefaultMocks({ timeline: timeline2025 });

    renderApp(['/student/weeks/2025-W10']);

    expect(await screen.findByRole('heading', { name: 'Week 10' })).toBeInTheDocument();
    expect(await screen.findByText('March 2025')).toBeInTheDocument();

    const timelineCalls = fetch.mock.calls
      .map(([url]) => String(url))
      .filter((u) => u.startsWith('/api/v1/me/timeline'));
    expect(timelineCalls).toEqual(['/api/v1/me/timeline?year=2025']);
  });

  it('handles reference/member delete failures inline and preserves overlapping stage and reference updates', async () => {
    const user = userEvent.setup();
    const admin = makeUser({
      role: 'ADMIN',
      participates_in_reports: true,
    });

    let resolveStages;
    let resolveRef;
    const stagesPromise = new Promise((resolve) => {
      resolveStages = resolve;
    });
    const refPromise = new Promise((resolve) => {
      resolveRef = resolve;
    });

    setupDefaultMocks({ user: admin });
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      const method = options.method || 'GET';

      if (parsed.pathname === '/api/v1/projects/proj-own-1/references/ref-1' && method === 'DELETE') {
        return jsonResponse({ detail: 'Cannot delete reference right now' }, { status: 500 });
      }
      if (parsed.pathname.startsWith('/api/v1/projects/proj-own-1/members/') && method === 'DELETE') {
        return jsonResponse({ detail: 'Cannot remove member right now' }, { status: 500 });
      }
      if (parsed.pathname === '/api/v1/projects/proj-own-1/stages' && method === 'PUT') {
        await stagesPromise;
        const body = JSON.parse(options.body);
        return jsonResponse(
          body.stages.map((s, idx) => ({
            id: s.id || `stage-new-${idx}`,
            project_id: 'proj-own-1',
            position: idx,
            name: s.name,
            timeframe_label: s.timeframe_label,
            status: s.status,
          })),
        );
      }
      if (parsed.pathname === '/api/v1/projects/proj-own-1/references' && method === 'POST') {
        await refPromise;
        const body = JSON.parse(options.body);
        return jsonResponse(
          {
            id: 'ref-new',
            project_id: 'proj-own-1',
            citation_text: body.citation_text,
            url: body.url,
            added_by: admin.id,
            created_at: '2026-12-22T10:00:00Z',
          },
          { status: 201 },
        );
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/projects/proj-own-1']);

    expect(
      await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    // Delete reference error shows inline after inline confirmation without unhandled rejection
    const litSection = screen.getByRole('heading', { name: 'Literature Reviewed' }).closest('section');
    await user.click(within(litSection).getByRole('button', { name: 'Remove' }));
    await user.click(within(litSection).getByRole('button', { name: 'Confirm Remove' }));
    expect(await within(litSection).findByText('Cannot delete reference right now')).toBeInTheDocument();

    // Remove member error shows inline after inline confirmation without unhandled rejection
    await user.click(screen.getByRole('button', { name: 'Remove Chen Yu' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Remove' }));
    expect(await screen.findByText('Cannot remove member right now')).toBeInTheDocument();

    // Start overlapping stage add + reference add
    await user.click(screen.getByRole('button', { name: '+ Add stage' }));
    await user.type(screen.getByLabelText('New stage name'), '4. Manuscript Draft');
    await user.click(screen.getByRole('button', { name: /^Add Stage$/i }));

    await user.click(screen.getByRole('button', { name: /\+ Add Reference/i }));
    await user.type(screen.getByLabelText('Citation text'), 'Zheng et al. (2024) — Wavelet fNIRS');
    await user.click(screen.getByRole('button', { name: /^Add Reference$/i }));

    resolveStages();
    resolveRef();

    expect(await screen.findByText('4. Manuscript Draft')).toBeInTheDocument();
    expect(await screen.findByText('Zheng et al. (2024) — Wavelet fNIRS')).toBeInTheDocument();
  });

  it('protects unsaved drafts in sessionStorage, shows In draft vs Saved truthfully, warns on beforeunload, and clears drafts on sign out', async () => {
    const user = userEvent.setup();
    const savedPayloads = [];
    setupDefaultMocks({ savedPayloads });
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/v1/auth/logout' && (options.method || 'GET') === 'POST') {
        return jsonResponse(null, { status: 204 });
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();

    const overallInput = await screen.findByLabelText('Overall Progress');
    await user.type(overallInput, 'Drafting fNIRS GLM script.');

    // Add project update directly from WeekWorkspace button (no right-rail hunt)
    await user.click(screen.getByRole('button', { name: /\+ add project update/i }));

    // Truthful unsaved / draft states
    expect(await screen.findByText(/unsaved changes/i)).toBeInTheDocument();
    const rightRail = screen.getByRole('complementary', { name: /projects and directions/i });
    const inDraftBtn = await within(rightRail).findByRole('button', { name: /^in draft$/i });
    expect(inDraftBtn).toBeInTheDocument();
    expect(rightRail.textContent).not.toMatch(/✓\s*Logged/i);
    expect(rightRail.textContent).not.toMatch(/✓\s*Saved/i);

    const projectNotes = screen.getByLabelText(/Notes for Teacher Empathy Hyperscanning/i);
    await user.type(projectNotes, 'Ran batch QA on 4 dyads.');

    // Clicking "In draft" focuses the block textarea and applies .row-highlight
    overallInput.focus();
    await user.click(inDraftBtn);
    expect(projectNotes).toHaveFocus();
    expect(projectNotes.closest('section')).toHaveClass('row-highlight');

    // Draft exists under account-scoped key
    const draftKey = 'labplatform_draft:11111111-1111-1111-1111-111111111111:2026-W52';
    expect(window.sessionStorage.getItem(draftKey)).not.toBeNull();

    // beforeunload warns when dirty
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    // Navigate to project blueprint and return — draft restores
    await user.click(within(rightRail).getByRole('link', { name: /Teacher Empathy Hyperscanning/i }));
    expect(await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /back to/i }));

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Drafting fNIRS GLM script.')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Ran batch QA on 4 dyads.')).toBeInTheDocument();
    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();
    expect(within(screen.getByRole('complementary', { name: /projects and directions/i })).getByRole('button', { name: /^in draft$/i })).toBeInTheDocument();

    // Save switches to Saved and clears draft
    await user.click(screen.getByRole('button', { name: /save w52 update/i }));
    await waitFor(() => {
      expect(savedPayloads).toHaveLength(1);
    });
    expect(await screen.findByRole('button', { name: /✓ W52 Saved/i })).toBeInTheDocument();
    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
    expect(
      await within(screen.getByRole('complementary', { name: /projects and directions/i })).findByRole(
        'button',
        { name: /✓ saved in w52/i },
      ),
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();

    // Create a new draft, then sign out — drafts must be cleared for that user
    await user.type(screen.getByLabelText('Overall Progress'), ' Extra unsaved note.');
    await waitFor(() => {
      expect(window.sessionStorage.getItem(draftKey)).not.toBeNull();
    });
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: /sign out/i }));
    await waitFor(() => {
      expect(window.sessionStorage.getItem(draftKey)).toBeNull();
    });
  });

  it('redirects Alumni to default_week_key, hides post-departure Due Fri/Missing tags, auto-expands Completed Projects, hides empty Active Projects, and shows tenure end year', async () => {
    const alumni = makeUser({
      is_active: false,
      participates_in_reports: false,
      joined_at: '2024-09-01T08:00:00Z',
      deactivated_at: '2026-06-30T10:00:00Z',
    });
    const completedProject = {
      ...OWN_PROJECT,
      id: 'proj-done-1',
      title: 'Finished EEG Empathy Study',
      status: 'COMPLETED',
      progress_value: 100,
      completed_at: '2026-06-15',
      active_stage_label: null,
    };
    const alumniTimeline = makeTimeline({
      year: 2026,
      current_week_key: '2026-W52',
      default_week_key: '2026-W26',
      tenure_end_year: 2026,
      joined_at: '2024-09-01T08:00:00Z',
      is_read_only: true,
      months: [
        {
          year_month: '2026-12',
          label: 'December 2026',
          weeks: [
            {
              week_key: '2026-W52',
              week_start: '2026-12-21',
              week_end: '2026-12-27',
              bucket_year_month: '2026-12',
              submitted: false,
              expected: false,
              status: null,
              due_tag: 'Due Fri',
              has_reminder: false,
              seen_by_admin: false,
              request_resolved: false,
              edited_after_seen: false,
            },
            {
              week_key: '2026-W51',
              week_start: '2026-12-14',
              week_end: '2026-12-20',
              bucket_year_month: '2026-12',
              submitted: false,
              expected: false,
              status: null,
              due_tag: 'Missing',
              has_reminder: false,
              seen_by_admin: false,
              request_resolved: false,
              edited_after_seen: false,
            },
          ],
        },
        {
          year_month: '2026-06',
          label: 'June 2026',
          weeks: [
            {
              week_key: '2026-W26',
              week_start: '2026-06-22',
              week_end: '2026-06-28',
              bucket_year_month: '2026-06',
              submitted: true,
              expected: true,
              status: 'NEED_PI',
              due_tag: null,
              has_reminder: false,
              seen_by_admin: true,
              request_resolved: true,
              edited_after_seen: false,
            },
          ],
        },
      ],
    });

    setupDefaultMocks({
      user: alumni,
      timeline: alumniTimeline,
      myProjects: [completedProject],
      reports: {
        '2026-W26': {
          week_key: '2026-W26',
          week_start: '2026-06-22',
          week_end: '2026-06-28',
          bucket_year_month: '2026-06',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-26',
            user_id: alumni.id,
            week_key: '2026-W26',
            week_start: '2026-06-22',
            week_end: '2026-06-28',
            bucket_year_month: '2026-06',
            overall_text: 'Submitted final thesis archive.',
            share_with_teammates: false,
            next_goal_text: null,
            status: 'NEED_PI',
            blocker_text: 'Final sign-off on archive drive.',
            request_resolved: true,
            request_resolved_at: '2026-06-29T08:00:00Z',
            resolved_by_id: '99999999-9999-9999-9999-999999999999',
            resolved_by_name: 'Prof. Wang',
            seen_by_admin: true,
            seen_at: '2026-06-29T08:00:00Z',
            seen_by_id: '99999999-9999-9999-9999-999999999999',
            seen_by_name: 'Prof. Wang',
            edited_after_seen: false,
            submitted_at: '2026-06-26T10:00:00Z',
            updated_at: '2026-06-26T10:00:00Z',
            project_updates: [],
            feedback: [],
          },
        },
      },
    });

    renderApp(['/student/weeks']);

    expect(await screen.findByRole('heading', { name: 'Week 26' })).toBeInTheDocument();
    expect(await screen.findByText('Submitted final thesis archive.')).toBeInTheDocument();
    // Single Resolved badge on read-only resolved NEED_PI (no duplicate)
    const mainEl = screen.getByRole('main');
    expect(within(mainEl).getAllByText('Resolved')).toHaveLength(1);

    // No Due Fri / Missing tags on post-departure non-expected weeks
    const timelineNav = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    expect(within(timelineNav).queryByText('Due Fri')).not.toBeInTheDocument();
    expect(within(timelineNav).queryByText('Missing')).not.toBeInTheDocument();

    // Footer shows 2024 – 2026 (never Present)
    expect(screen.getByText('2024 – 2026')).toBeInTheDocument();
    expect(screen.queryByText(/2024\s*–\s*Present/i)).not.toBeInTheDocument();

    // Empty Active Projects hidden; Completed Projects auto-expanded
    expect(screen.queryByText(/Active Projects/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Completed Projects \(1\)/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('link', { name: /Finished EEG Empathy Study/i })).toBeInTheDocument();
  });

  it('prioritizes unresolved NEED_PI ahead of Seen in the Student Timeline', async () => {
    setupDefaultMocks({
      timeline: makeTimeline({
        months: [
          {
            year_month: '2026-12',
            label: 'December 2026',
            weeks: [
              {
                week_key: '2026-W50',
                week_start: '2026-12-07',
                week_end: '2026-12-13',
                bucket_year_month: '2026-12',
                submitted: true,
                expected: true,
                status: 'NEED_PI',
                due_tag: null,
                has_reminder: false,
                seen_by_admin: true,
                request_resolved: false,
                edited_after_seen: true,
              },
            ],
          },
        ],
      }),
    });

    renderApp(['/student/weeks/2026-W50']);

    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
    const timelineNav = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    const w50Btn = await within(timelineNav).findByRole('button', { name: /W50/i });
    expect(within(w50Btn).getByText('Need PI')).toBeInTheDocument();
    expect(within(w50Btn).queryByText('Seen')).not.toBeInTheDocument();
    expect(within(w50Btn).queryByText('Edited')).not.toBeInTheDocument();
  });

  it('renders visible EDITED marker and sr-only labels for compact timeline statuses', async () => {
    setupDefaultMocks({
      timeline: makeTimeline({
        months: [
          {
            year_month: '2026-12',
            label: 'December 2026',
            weeks: [
              {
                week_key: '2026-W51',
                week_start: '2026-12-14',
                week_end: '2026-12-20',
                bucket_year_month: '2026-12',
                submitted: true,
                expected: true,
                status: 'ON_TRACK',
                due_tag: null,
                has_reminder: false,
                seen_by_admin: true,
                request_resolved: false,
                edited_after_seen: true,
              },
              {
                week_key: '2026-W50',
                week_start: '2026-12-07',
                week_end: '2026-12-13',
                bucket_year_month: '2026-12',
                submitted: true,
                expected: true,
                status: 'ON_TRACK',
                due_tag: null,
                has_reminder: false,
                seen_by_admin: true,
                request_resolved: false,
                edited_after_seen: false,
              },
            ],
          },
        ],
      }),
    });

    renderApp(['/student/weeks/2026-W51']);
    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();

    const timelineNav = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    const w51Btn = await within(timelineNav).findByRole('button', { name: /W51/i });
    const editedSvg = w51Btn.querySelector('svg[aria-hidden="true"]');
    expect(editedSvg).not.toBeNull();
    expect(editedSvg.querySelectorAll('circle').length).toBeGreaterThanOrEqual(2);
    expect(within(w51Btn).getByText('Edited since seen')).toBeInTheDocument();

    const w50Btn = await within(timelineNav).findByRole('button', { name: /W50/i });
    expect(within(w50Btn).getByText('Seen')).toBeInTheDocument();
  });

  it('caps both StudentLayout sidebars at 340px and clamps oversized saved widths', async () => {
    window.localStorage.setItem(
      'labplatform_student_left_sidebar',
      JSON.stringify({ collapsed: false, width: 420 }),
    );
    window.localStorage.setItem(
      'labplatform_student_right_sidebar',
      JSON.stringify({ collapsed: false, width: 410 }),
    );
    setupDefaultMocks();

    try {
      renderApp(['/student/weeks/2026-W51']);
      expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();

      const leftHandle = screen.getByRole('separator', { name: 'Resize sidebar' });
      const rightHandle = screen.getByRole('separator', { name: 'Resize projects sidebar' });
      expect(leftHandle).toHaveAttribute('aria-valuemax', '340');
      expect(leftHandle).toHaveAttribute('aria-valuenow', '340');
      expect(rightHandle).toHaveAttribute('aria-valuemax', '340');
      expect(rightHandle).toHaveAttribute('aria-valuenow', '340');
    } finally {
      window.localStorage.removeItem('labplatform_student_left_sidebar');
      window.localStorage.removeItem('labplatform_student_right_sidebar');
    }
  });

  it('renders StudentMonthlySummary chronological Overall Progress when project_updates is empty and guards zero/excess total_weeks', async () => {
    setupDefaultMocks({
      monthSummaries: {
        '2026-12': {
          year_month: '2026-12',
          label: 'December 2026',
          total_weeks: 0,
          submitted_weeks: 2,
          counts: { on_track: 1, slow: 1, need_pi: 0, missing: 0 },
          submitted_week_keys: ['2026-W49', '2026-W50'],
          weeks: [],
          overall_updates: [
            {
              report_id: 'rep-50',
              week_key: '2026-W50',
              week_start: '2026-12-07',
              week_end: '2026-12-13',
              user_id: '11111111-1111-1111-1111-111111111111',
              user_name: 'Lin Wei',
              status: 'SLOW',
              request_resolved: false,
              overall_text: 'Recalibrated optode caps after pilot drift.',
            },
            {
              report_id: 'rep-49',
              week_key: '2026-W49',
              week_start: '2026-11-30',
              week_end: '2026-12-06',
              user_id: '11111111-1111-1111-1111-111111111111',
              user_name: 'Lin Wei',
              status: 'ON_TRACK',
              request_resolved: false,
              overall_text: 'Finalized consent script and booking calendar.',
            },
          ],
          project_updates: [],
          feedback: [],
        },
      },
    });

    const { container } = renderApp(['/student/months/2026-12']);

    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/0\/0|0 of 0|NaN/i);
    expect(screen.getByRole('heading', { name: 'Overall Progress' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Project Updates' })).toBeInTheDocument();
    expect(screen.getByText('No project updates recorded for this month.')).toBeInTheDocument();

    const firstIdx = container.textContent.indexOf('Finalized consent script and booking calendar.');
    const secondIdx = container.textContent.indexOf('Recalibrated optode caps after pilot drift.');
    expect(firstIdx).toBeGreaterThan(-1);
    expect(secondIdx).toBeGreaterThan(firstIdx);
  });

  it('shows persistent privacy scope caption, persistent Need PI blocker label, and clears inline field errors on edit', async () => {
    const user = userEvent.setup();
    setupDefaultMocks();

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();

    // Each visibility pill carries its own concise hover/focus tooltip
    const adminsTooltipBtn = await screen.findByRole('radio', { name: 'Admins only' });
    const teammatesTooltipBtn = screen.getByRole('radio', { name: 'Project teammates' });
    expect(document.getElementById(adminsTooltipBtn.getAttribute('aria-describedby'))).toHaveTextContent(
      'Only lab admins can read this update.',
    );
    expect(document.getElementById(teammatesTooltipBtn.getAttribute('aria-describedby'))).toHaveTextContent(
      'Admins and your project teammates can read this.',
    );

    // Select Need PI and verify persistent visible label above 2-row textarea
    await user.click(screen.getByRole('button', { name: /need pi/i }));
    const blockerField = screen.getByLabelText(/Decision or help needed from PI \/ lab admins/i);
    expect(blockerField.tagName).toBe('TEXTAREA');
    expect(blockerField).toHaveAttribute('rows', '2');

    // Submit empty to trigger inline field errors, then clear each on edit
    await user.click(screen.getByRole('button', { name: /save w52 update/i }));
    expect(
      await screen.findByText('Please enter your overall progress before saving.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Please describe the decision or help you need from the PI / lab admins.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Overall Progress'), 'Finished preprocessing.');
    expect(
      screen.queryByText('Please enter your overall progress before saving.'),
    ).not.toBeInTheDocument();

    await user.type(blockerField, 'Need approval on channel exclusion rule.');
    expect(
      screen.queryByText('Please describe the decision or help you need from the PI / lab admins.'),
    ).not.toBeInTheDocument();

    // Selecting visibility button updates scope caption audience and radio state
    const adminsOnlyRadio = screen.getByRole('radio', { name: /admins only/i });
    const teammatesRadio = screen.getByRole('radio', { name: /project teammates/i });
    expect(adminsOnlyRadio).toHaveAttribute('aria-checked', 'true');
    expect(teammatesRadio).toHaveAttribute('aria-checked', 'false');

    await user.click(teammatesRadio);
    expect(adminsOnlyRadio).toHaveAttribute('aria-checked', 'false');
    expect(teammatesRadio).toHaveAttribute('aria-checked', 'true');

    await user.click(adminsOnlyRadio);
    expect(adminsOnlyRadio).toHaveAttribute('aria-checked', 'true');
    expect(teammatesRadio).toHaveAttribute('aria-checked', 'false');
  });

  it('uses placeholder instead of default initial stage and omits progress_value in NewProjectForm', async () => {
    const user = userEvent.setup();
    let createdPayload = null;
    setupDefaultMocks();
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/v1/projects' && (options.method || 'GET') === 'POST') {
        createdPayload = JSON.parse(options.body);
        return jsonResponse(
          {
            ...OWN_PROJECT,
            id: 'proj-created-1',
            title: createdPayload.title,
            progress_value: 0,
            stages: [
              {
                id: 'stage-c1',
                project_id: 'proj-created-1',
                position: 0,
                name: 'Design & Proposal',
                timeframe_label: '',
                status: 'ACTIVE',
              },
            ],
          },
          { status: 201 },
        );
      }
      if (parsed.pathname === '/api/v1/projects/proj-created-1' && (options.method || 'GET') === 'GET') {
        return jsonResponse({
          ...OWN_PROJECT,
          id: 'proj-created-1',
          title: createdPayload?.title || 'New Study',
          progress_value: 0,
        });
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/projects/new']);

    const stageInput = await screen.findByLabelText('Initial Stage');
    expect(stageInput).toHaveValue('');
    expect(stageInput).toHaveAttribute('placeholder', 'e.g., Literature Review');

    await user.type(screen.getByLabelText('Project Title'), 'Dyadic Listening Pilot');
    await user.click(screen.getByRole('button', { name: /create project/i }));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
    });
    expect(createdPayload).not.toHaveProperty('progress_value');
  });

  it('merges duplicate green notices in OpenDirectionDetail and clears notice on edit', async () => {
    const user = userEvent.setup();
    setupDefaultMocks({
      directions: [
        {
          ...OPEN_DIRECTION,
          my_interest: true,
          my_interest_note: 'Interested in pilot coding.',
        },
      ],
    });

    renderApp(['/student/directions/dir-1']);

    const noteInput = await screen.findByLabelText('Interest note');
    await screen.findByText('Prof. Wang');
    await user.clear(noteInput);
    await user.type(noteInput, 'Available next semester.');
    await user.click(screen.getByRole('button', { name: /update note/i }));

    expect(
      await screen.findByText(/interest note updated and shared with Prof\. Wang/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/your interest has been shared/i)).not.toBeInTheDocument();

    await user.type(noteInput, ' Also happy to help with IRB.');
    expect(
      screen.queryByText(/interest note updated and shared/i),
    ).not.toBeInTheDocument();
  });

  it('fetches getReport only once on cold load even when getTimeline settles with is_read_only: false', async () => {
    let resolveTimeline;
    const timelinePromise = new Promise((resolve) => {
      resolveTimeline = resolve;
    });
    const reportCalls = [];

    setupDefaultMocks();
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      const method = options.method || 'GET';
      if (parsed.pathname === '/api/v1/me/timeline' && method === 'GET') {
        await timelinePromise;
      }
      if (parsed.pathname === '/api/v1/me/reports/2026-W52' && method === 'GET') {
        reportCalls.push(parsed.pathname);
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/weeks/2026-W52']);

    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    expect(reportCalls).toHaveLength(1);

    resolveTimeline();
    expect(await screen.findByText('December 2026')).toBeInTheDocument();
    expect(reportCalls).toHaveLength(1);
  });

  it('clears stale Saved/In draft right-rail badges while switching to another loading week', async () => {
    const user = userEvent.setup();
    let resolveW51;
    const w51Promise = new Promise((resolve) => {
      resolveW51 = resolve;
    });

    setupDefaultMocks({
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: {
            id: 'rep-52',
            user_id: '11111111-1111-1111-1111-111111111111',
            week_key: '2026-W52',
            week_start: '2026-12-21',
            week_end: '2026-12-27',
            bucket_year_month: '2026-12',
            overall_text: 'Saved W52 progress.',
            share_with_teammates: false,
            next_goal_text: null,
            status: 'ON_TRACK',
            blocker_text: null,
            request_resolved: false,
            request_resolved_at: null,
            resolved_by_id: null,
            resolved_by_name: null,
            seen_by_admin: false,
            seen_at: null,
            seen_by_id: null,
            seen_by_name: null,
            edited_after_seen: false,
            submitted_at: '2026-12-22T10:00:00Z',
            updated_at: '2026-12-22T10:00:00Z',
            project_updates: [
              {
                id: 'pu-52',
                report_id: 'rep-52',
                project_id: 'proj-own-1',
                project_title: 'Teacher Empathy Hyperscanning',
                stage_id: 'stage-2',
                stage_label: '3. Experiments',
                body_text: 'Collected two more dyads.',
                created_at: '2026-12-22T10:00:00Z',
                updated_at: '2026-12-22T10:00:00Z',
              },
            ],
            feedback: [],
          },
        },
      },
    });
    const baseFetch = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/v1/me/reports/2026-W51' && (options.method || 'GET') === 'GET') {
        await w51Promise;
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/weeks/2026-W52']);

    const rightRail = await screen.findByRole('complementary', { name: /projects and directions/i });
    expect(
      await within(rightRail).findByRole('button', { name: /✓ saved in w52/i }),
    ).toBeInTheDocument();

    // Switch to W51 while its report fetch is still pending
    const timelineNav = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    await user.click(await within(timelineNav).findByRole('button', { name: /W51/i }));

    expect(await screen.findByText('Loading Week 51...')).toBeInTheDocument();
    expect(within(rightRail).queryByRole('button', { name: /saved in w51/i })).not.toBeInTheDocument();
    expect(within(rightRail).queryByRole('button', { name: /saved in w52/i })).not.toBeInTheDocument();
    expect(within(rightRail).queryByRole('button', { name: /^in draft$/i })).not.toBeInTheDocument();
    expect(within(rightRail).getByRole('button', { name: /\+ Log in W51/i })).toBeInTheDocument();

    resolveW51();
    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    expect(within(rightRail).getByRole('button', { name: /\+ Log in W51/i })).toBeInTheDocument();
  });

  it('recomputes AutoGrowTextarea height on ResizeObserver width change and window resize fallback', async () => {
    const originalRO = globalThis.ResizeObserver;
    const observers = [];

    class MockResizeObserver {
      constructor(cb) {
        this.cb = cb;
        this.targets = [];
        observers.push(this);
      }
      observe(target) {
        this.targets.push(target);
      }
      disconnect() {}
    }

    setupDefaultMocks();

    try {
      vi.stubGlobal('ResizeObserver', MockResizeObserver);
      const { unmount } = renderApp(['/student/weeks/2026-W52']);

      const textarea = await screen.findByLabelText('Overall Progress');
      let mockScrollHeight = 72;
      Object.defineProperty(textarea, 'scrollHeight', {
        configurable: true,
        get: () => mockScrollHeight,
      });

      const roInstance = await waitFor(() => {
        const found = observers.find((obs) => obs.targets.includes(textarea));
        expect(found).toBeTruthy();
        return found;
      });

      mockScrollHeight = 144;
      roInstance.cb([{ contentRect: { width: 320 } }]);
      expect(textarea.style.height).toBe('144px');
      unmount();

      // Fallback to window resize listener when ResizeObserver is unavailable
      vi.stubGlobal('ResizeObserver', undefined);
      renderApp(['/student/weeks/2026-W52']);

      const fallbackTextarea = await screen.findByLabelText('Overall Progress');
      let fallbackHeight = 80;
      Object.defineProperty(fallbackTextarea, 'scrollHeight', {
        configurable: true,
        get: () => fallbackHeight,
      });

      fallbackHeight = 180;
      await waitFor(() => {
        window.dispatchEvent(new Event('resize'));
        expect(fallbackTextarea.style.height).toBe('180px');
      });
    } finally {
      vi.stubGlobal('ResizeObserver', originalRO);
    }
  });

  it('renders stage-led progress without slider, direct-manipulation stage cards, grouped Team & Recent Notes with year/links, and 2-row citation textarea (R10, R11, R18)', async () => {
    const user = userEvent.setup();
    const projectWithNotes = {
      ...OWN_PROJECT,
      progress_value: 70,
      explicit_updates: [
        {
          id: 'exp-chen',
          kind: 'project_update',
          label: '3. Experiments',
          body_text: 'Ran dyadic sync check across cohort B.',
          author_id: '22222222-2222-2222-2222-222222222222',
          author_name: 'Chen Yu',
          author_avatar_url: null,
          report_id: 'rep-chen',
          week_key: '2026-W53',
          week_start: '2026-12-28',
          week_year: 2026,
          stage_id: 'stage-2',
          stage_label: '3. Experiments',
          share_with_teammates: null,
          created_at: '2026-12-30T08:00:00Z',
        },
        {
          id: 'exp-self',
          kind: 'project_update',
          label: '1. Literature Review',
          body_text: 'Updated citation matrix.',
          author_id: '11111111-1111-1111-1111-111111111111',
          author_name: 'Lin Wei',
          author_avatar_url: null,
          report_id: 'rep-50',
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_year: 2026,
          stage_id: 'stage-1',
          stage_label: '1. Literature Review',
          share_with_teammates: null,
          created_at: '2026-12-10T08:00:00Z',
        },
      ],
      general_context: [
        {
          id: 'gen-chen',
          kind: 'overall_progress',
          label: 'Overall Progress',
          body_text: 'Completed lab ethics refresher.',
          author_id: '22222222-2222-2222-2222-222222222222',
          author_name: 'Chen Yu',
          author_avatar_url: null,
          report_id: 'rep-52',
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_year: 2026,
          stage_id: null,
          stage_label: null,
          share_with_teammates: true,
          created_at: '2026-12-24T08:00:00Z',
        },
      ],
      has_more_explicit: false,
      has_more_general: false,
    };

    setupDefaultMocks({ myProjects: [projectWithNotes] });
    renderApp(['/student/projects/proj-own-1']);

    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    // No manual range slider
    expect(within(main).queryByRole('slider')).not.toBeInTheDocument();

    // Direct-manipulation stages without "Edit stages" toggle
    expect(within(main).queryByRole('button', { name: 'Edit stages' })).not.toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '1. Literature Review' })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: 'Reorder 1. Literature Review' })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '+ Add stage' })).toBeInTheDocument();

    // Reference external link includes ↗ icon and + Add Reference uses a 2-row textarea
    const refLink = within(main).getByRole('link', { name: /Pan et al\. \(2023\)/i });
    expect(refLink.textContent).toContain('↗');
    await user.click(within(main).getByRole('button', { name: /\+ Add Reference/i }));
    const citationField = within(main).getByLabelText('Citation text');
    expect(citationField.tagName).toBe('TEXTAREA');
    expect(citationField).toHaveAttribute('rows', '2');

    // Team & Recent Notes shows explicit project updates only (no general context or member-count note)
    expect(within(main).getByText('Ran dyadic sync check across cohort B.')).toBeInTheDocument();
    expect(within(main).getByText('Dec 2026 · W53')).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: /Dec 2026 · W50/i })).toHaveAttribute(
      'href',
      '/student/weeks/2026-W50',
    );
    expect(within(main).queryByText(/General Context/i)).not.toBeInTheDocument();
    expect(within(main).queryByText('Completed lab ethics refresher.')).not.toBeInTheDocument();
    expect(within(main).queryByText(/lab members? on this project/i)).not.toBeInTheDocument();
  });

  it('preserves unsaved ProjectMetaCard drafts when clicking Edit details while already editing', async () => {
    const user = userEvent.setup();
    setupDefaultMocks();
    renderApp(['/student/projects/proj-own-1']);

    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    const editDetailsBtn = within(main).getByRole('button', { name: 'Edit details' });
    await user.click(editDetailsBtn);
    const titleInput = within(main).getByLabelText('Project Title');
    const thesisInput = within(main).getByLabelText('Research Question / Thesis');
    expect(titleInput).toHaveFocus();

    await user.clear(titleInput);
    await user.type(titleInput, 'Draft Title In Progress');
    await user.clear(thesisInput);
    await user.type(thesisInput, 'Draft thesis text');

    // Clicking Edit details again preserves in-progress edits and focuses title input
    await user.click(editDetailsBtn);
    expect(titleInput).toHaveFocus();
    expect(titleInput).toHaveValue('Draft Title In Progress');
    expect(thesisInput).toHaveValue('Draft thesis text');
  });

  it('renders ProjectBlueprint load-more notes errors inline without replacing blueprint and ignores stale responses after switching projects', async () => {
    const user = userEvent.setup();
    const ownWithMore = {
      ...OWN_PROJECT,
      explicit_updates: [
        {
          id: 'exp-own',
          kind: 'project_update',
          label: '3. Experiments',
          body_text: 'Initial own update.',
          author_id: '11111111-1111-1111-1111-111111111111',
          author_name: 'Lin Wei',
          author_avatar_url: null,
          report_id: 'rep-50',
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_year: 2026,
          stage_id: 'stage-2',
          stage_label: '3. Experiments',
          share_with_teammates: null,
          created_at: '2026-12-10T08:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: true,
      has_more_general: false,
    };
    const otherWithNotes = {
      ...OTHER_PROJECT,
      explicit_updates: [
        {
          id: 'exp-other',
          kind: 'project_update',
          label: '2. Data Collection',
          body_text: 'Other project explicit update.',
          author_id: '33333333-3333-3333-3333-333333333333',
          author_name: 'Zhou Min',
          author_avatar_url: null,
          report_id: 'rep-other',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_year: 2026,
          stage_id: 'stage-other-1',
          stage_label: '2. Data Collection',
          share_with_teammates: null,
          created_at: '2026-12-16T08:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: false,
      has_more_general: false,
    };

    setupDefaultMocks({ myProjects: [ownWithMore], otherProjects: [otherWithNotes] });
    const baseFetch = fetch.getMockImplementation();
    let loadMoreAttempt = 0;
    let resolveStaleOwn;
    const staleOwnPromise = new Promise((resolve) => {
      resolveStaleOwn = resolve;
    });

    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (
        parsed.pathname === '/api/v1/projects/proj-own-1' &&
        parsed.searchParams.get('notes_limit') === '40'
      ) {
        loadMoreAttempt += 1;
        if (loadMoreAttempt === 1) {
          return jsonResponse({ detail: 'Notes load failed' }, { status: 500 });
        }
        await staleOwnPromise;
        return jsonResponse({
          ...ownWithMore,
          explicit_updates: [
            ...ownWithMore.explicit_updates,
            {
              ...ownWithMore.explicit_updates[0],
              id: 'exp-stale-own',
              body_text: 'Stale proj-own-1 note',
            },
          ],
          has_more_explicit: false,
        });
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/projects/proj-own-1']);

    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    // Error shows inline inside collaboration section without replacing the page
    await user.click(within(main).getByRole('button', { name: 'Load older notes' }));
    const collabCard = within(main)
      .getByRole('heading', { name: /Collaboration & Team Activity/i })
      .closest('section');
    expect(await within(collabCard).findByRole('alert')).toHaveTextContent('Notes load failed');
    expect(within(main).getByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();
    expect(within(collabCard).getByRole('button', { name: 'Load older notes' })).toBeEnabled();

    // Start second load-more, switch to other project, then settle stale response
    await user.click(within(collabCard).getByRole('button', { name: 'Load older notes' }));
    await user.click(screen.getByRole('button', { name: /other lab projects/i }));
    await user.click(await screen.findByRole('link', { name: /Metacognition Eye-Tracking/i }));
    expect(await within(main).findByRole('heading', { name: 'Metacognition Eye-Tracking' })).toBeInTheDocument();
    expect(within(main).getByText('Other project explicit update.')).toBeInTheDocument();

    resolveStaleOwn();
    await Promise.resolve();
    await Promise.resolve();
    expect(within(main).getByRole('heading', { name: 'Metacognition Eye-Tracking' })).toBeInTheDocument();
    expect(within(main).getByText('Other project explicit update.')).toBeInTheDocument();
    expect(within(main).queryByText('Stale proj-own-1 note')).not.toBeInTheDocument();
  });

  it('clamps ProjectBlueprint notes pagination at 500 and hides Load older notes with a quiet cap notice', async () => {
    const user = userEvent.setup();
    const ownWithMany = {
      ...OWN_PROJECT,
      explicit_updates: [
        {
          id: 'exp-many-1',
          kind: 'project_update',
          label: '3. Experiments',
          body_text: 'Latest project note.',
          author_id: '11111111-1111-1111-1111-111111111111',
          author_name: 'Lin Wei',
          author_avatar_url: null,
          report_id: 'rep-50',
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_year: 2026,
          stage_id: 'stage-2',
          stage_label: '3. Experiments',
          share_with_teammates: null,
          created_at: '2026-12-10T08:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: true,
      has_more_general: false,
    };

    setupDefaultMocks({ myProjects: [ownWithMany] });
    const baseFetch = fetch.getMockImplementation();
    const requestedLimits = [];
    fetch.mockImplementation(async (url, options = {}) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/v1/projects/proj-own-1' && parsed.searchParams.get('notes_limit')) {
        requestedLimits.push(Number(parsed.searchParams.get('notes_limit')));
        return jsonResponse(ownWithMany);
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/projects/proj-own-1']);

    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();

    for (let expected = 40; expected <= 500; expected += 20) {
      await user.click(within(main).getByRole('button', { name: 'Load older notes' }));
      await waitFor(() => expect(requestedLimits).toContain(expected));
    }

    expect(requestedLimits).toContain(120);
    expect(requestedLimits[requestedLimits.length - 1]).toBe(500);
    expect(within(main).queryByRole('button', { name: 'Load older notes' })).not.toBeInTheDocument();
    expect(within(main).getByText('Showing the latest 500 notes')).toBeInTheDocument();
  });

  it('hides + Log in Wxx on read-only weeks while keeping Saved status and restoring + Log on editable weeks', async () => {
    const user = userEvent.setup();
    const secondOwnProject = {
      ...OWN_PROJECT,
      id: 'proj-own-2',
      title: 'Classroom Discourse Coding',
    };

    setupDefaultMocks({
      myProjects: [OWN_PROJECT, secondOwnProject],
      reports: {
        '2026-W50': {
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_end: '2026-12-13',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-50',
            user_id: '11111111-1111-1111-1111-111111111111',
            week_key: '2026-W50',
            week_start: '2026-12-07',
            week_end: '2026-12-13',
            bucket_year_month: '2026-12',
            overall_text: 'Completed literature coding.',
            share_with_teammates: false,
            next_goal_text: null,
            status: 'ON_TRACK',
            blocker_text: null,
            request_resolved: false,
            request_resolved_at: null,
            resolved_by_id: null,
            resolved_by_name: null,
            seen_by_admin: true,
            seen_at: '2026-12-14T08:00:00Z',
            seen_by_id: 'admin-1',
            seen_by_name: 'Dr. Sun',
            edited_after_seen: false,
            submitted_at: '2026-12-12T10:00:00Z',
            updated_at: '2026-12-12T10:00:00Z',
            project_updates: [
              {
                id: 'pu-2',
                project_id: 'proj-own-2',
                project_title: 'Classroom Discourse Coding',
                stage_id: 'stage-2',
                stage_label: '3. Experiments',
                body_text: 'Finished coding batch.',
                created_at: '2026-12-12T10:00:00Z',
                updated_at: '2026-12-12T10:00:00Z',
              },
            ],
            feedback: [],
          },
        },
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
      },
    });

    renderApp(['/student/weeks/2026-W50']);

    const rightRail = await screen.findByRole('complementary', { name: /projects and directions/i });
    expect(await screen.findByText('Completed literature coding.')).toBeInTheDocument();

    // Saved project still shows "✓ Saved in W50" as non-interactive text
    expect(await within(rightRail).findByText('✓ Saved in W50')).toBeInTheDocument();
    expect(within(rightRail).queryByRole('button', { name: /✓ Saved in W50/i })).not.toBeInTheDocument();
    // Unlogged project has no dead "+ Log in W50" button on a read-only week
    expect(within(rightRail).queryByRole('button', { name: /\+ Log in W50/i })).not.toBeInTheDocument();

    // Switching to an editable week restores "+ Log in W52"
    const timelineNav = screen.getByRole('navigation', { name: /timeline months and weeks/i });
    await user.click(await within(timelineNav).findByRole('button', { name: /W52/i }));
    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    expect(await within(rightRail).findAllByRole('button', { name: /\+ Log in W52/i })).toHaveLength(2);
  });

  it('shows quiet Last week goal anchor inside Overall Progress when previous week has a goal, and hides it otherwise', async () => {
    const timelineWithPrev = makeTimeline();
    timelineWithPrev.months[0].weeks = [
      {
        week_key: '2026-W52',
        week_start: '2026-12-21',
        week_end: '2026-12-27',
        bucket_year_month: '2026-12',
        submitted: false,
        status: null,
        due_tag: 'Due Fri',
        has_reminder: false,
        seen_by_admin: false,
        request_resolved: false,
        edited_after_seen: false,
      },
      {
        week_key: '2026-W51',
        week_start: '2026-12-14',
        week_end: '2026-12-20',
        bucket_year_month: '2026-12',
        submitted: true,
        status: 'ON_TRACK',
        due_tag: null,
        has_reminder: false,
        seen_by_admin: true,
        request_resolved: false,
        edited_after_seen: false,
      },
    ];

    setupDefaultMocks({
      timeline: timelineWithPrev,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
        '2026-W51': {
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-51',
            week_key: '2026-W51',
            status: 'ON_TRACK',
            overall_text: 'Wrapped pilot.',
            share_with_teammates: false,
            next_goal_text: 'Confirm January slots and check Cap B impedance.',
            blocker_text: '',
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
      },
    });

    const { unmount } = renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByText(/Last week's goal:/i)).toBeInTheDocument();
    expect(screen.getByText(/Confirm January slots and check Cap B impedance\./i)).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/What moved forward in W52—and what surprised you or got stuck\? \(rough notes are fine\)/i),
    ).toBeInTheDocument();
    unmount();

    // Hidden when previous week has no next_goal_text
    setupDefaultMocks({
      timeline: timelineWithPrev,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
        '2026-W51': {
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-51',
            week_key: '2026-W51',
            status: 'ON_TRACK',
            overall_text: 'Wrapped pilot.',
            share_with_teammates: false,
            next_goal_text: '',
            blocker_text: '',
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
      },
    });
    renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    expect(screen.queryByText(/Last week's goal:/i)).not.toBeInTheDocument();
  });

  it('fetches previous ISO week across a year boundary (2027-W01 -> 2026-W53) for Last week goal anchor', async () => {
    const timeline2027 = makeTimeline({
      year: 2027,
      current_week_key: '2027-W01',
      default_week_key: '2027-W01',
      months: [
        {
          year_month: '2027-01',
          label: 'January 2027',
          weeks: [
            {
              week_key: '2027-W01',
              week_start: '2027-01-04',
              week_end: '2027-01-10',
              bucket_year_month: '2027-01',
              submitted: false,
              status: null,
              due_tag: 'Due Fri',
              has_reminder: false,
              seen_by_admin: false,
              request_resolved: false,
              edited_after_seen: false,
            },
          ],
        },
      ],
    });

    setupDefaultMocks({
      timeline: timeline2027,
      reports: {
        '2027-W01': {
          week_key: '2027-W01',
          week_start: '2027-01-04',
          week_end: '2027-01-10',
          bucket_year_month: '2027-01',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
        '2026-W53': {
          week_key: '2026-W53',
          week_start: '2026-12-28',
          week_end: '2027-01-03',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-53',
            week_key: '2026-W53',
            status: 'ON_TRACK',
            overall_text: 'Wrapped end-of-year dataset.',
            share_with_teammates: false,
            next_goal_text: 'Kick off cohort C recruitment on Monday.',
            blocker_text: '',
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
      },
    });

    renderApp(['/student/weeks/2027-W01']);
    expect(await screen.findByText(/Last week's goal:/i)).toBeInTheDocument();
    expect(screen.getByText(/Kick off cohort C recruitment on Monday\./i)).toBeInTheDocument();
  });

  it('previousIsoWeekKey handles 52/53-week boundaries, mid-year dates, and invalid calendar dates', () => {
    expect(previousIsoWeekKey('2027-01-04')).toBe('2026-W53');
    expect(previousIsoWeekKey('2021-01-04')).toBe('2020-W53');
    expect(previousIsoWeekKey('2025-12-29')).toBe('2025-W52');
    expect(previousIsoWeekKey('2024-01-01')).toBe('2023-W52');
    expect(previousIsoWeekKey('2026-12-21')).toBe('2026-W51');

    expect(previousIsoWeekKey(null)).toBeNull();
    expect(previousIsoWeekKey('')).toBeNull();
    expect(previousIsoWeekKey('not-a-date')).toBeNull();
    expect(previousIsoWeekKey('2026-02-31')).toBeNull();
    expect(previousIsoWeekKey('2026-13-01')).toBeNull();
  });

  it('clears stale Last week goal immediately when switching between editable weeks', async () => {
    const user = userEvent.setup();
    const timeline3Weeks = makeTimeline();
    timeline3Weeks.months[0].weeks = [
      {
        week_key: '2026-W52',
        week_start: '2026-12-21',
        week_end: '2026-12-27',
        bucket_year_month: '2026-12',
        submitted: false,
        status: null,
        due_tag: 'Due Fri',
        has_reminder: false,
        seen_by_admin: false,
        request_resolved: false,
        edited_after_seen: false,
      },
      {
        week_key: '2026-W51',
        week_start: '2026-12-14',
        week_end: '2026-12-20',
        bucket_year_month: '2026-12',
        submitted: true,
        status: 'ON_TRACK',
        due_tag: null,
        has_reminder: false,
        seen_by_admin: false,
        request_resolved: false,
        edited_after_seen: false,
      },
      {
        week_key: '2026-W50',
        week_start: '2026-12-07',
        week_end: '2026-12-13',
        bucket_year_month: '2026-12',
        submitted: true,
        status: 'ON_TRACK',
        due_tag: null,
        has_reminder: false,
        seen_by_admin: true,
        request_resolved: false,
        edited_after_seen: false,
      },
    ];

    let resolveW50Goal = null;
    const w50GoalPromise = new Promise((resolve) => {
      resolveW50Goal = resolve;
    });
    let w50Calls = 0;

    setupDefaultMocks({
      timeline: timeline3Weeks,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
        '2026-W51': {
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: {
            id: 'rep-51',
            week_key: '2026-W51',
            status: 'ON_TRACK',
            overall_text: 'Wrapped W51.',
            share_with_teammates: false,
            next_goal_text: 'W51 unique goal text',
            blocker_text: '',
            seen_by_admin: false,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
        '2026-W50': {
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_end: '2026-12-13',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-50',
            week_key: '2026-W50',
            status: 'ON_TRACK',
            overall_text: 'Wrapped W50.',
            share_with_teammates: false,
            next_goal_text: 'W50 unique goal text',
            blocker_text: '',
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
      },
    });

    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      if (String(url).includes('/api/v1/me/reports/2026-W50')) {
        w50Calls += 1;
        if (w50Calls === 1) return w50GoalPromise;
      }
      return baseFetch(url, options);
    });

    renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByText(/W51 unique goal text/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /W51/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Last week's goal:/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/W50 unique goal text/i)).not.toBeInTheDocument();

    resolveW50Goal(
      jsonResponse({
        week_key: '2026-W50',
        week_start: '2026-12-07',
        week_end: '2026-12-13',
        bucket_year_month: '2026-12',
        due_tag: null,
        has_reminder: false,
        reminded_at: null,
        can_edit: false,
        is_within_window: false,
        report: {
          id: 'rep-50',
          week_key: '2026-W50',
          status: 'ON_TRACK',
          overall_text: 'Wrapped W50.',
          share_with_teammates: false,
          next_goal_text: 'W50 unique goal text',
          blocker_text: '',
          seen_by_admin: true,
          request_resolved: false,
          edited_after_seen: false,
          project_updates: [],
          feedback: [],
        },
      }),
    );

    expect(await screen.findByText(/W50 unique goal text/i)).toBeInTheDocument();
  });

  it('skips previous-week goal fetch when readOnly or when immediately preceding week is unsubmitted, and degrades silently on error', async () => {
    const timeline = makeTimeline();
    timeline.months[0].weeks = [
      {
        week_key: '2026-W52',
        week_start: '2026-12-21',
        week_end: '2026-12-27',
        bucket_year_month: '2026-12',
        submitted: false,
        status: null,
        due_tag: 'Due Fri',
        has_reminder: false,
        seen_by_admin: false,
        request_resolved: false,
        edited_after_seen: false,
      },
      {
        week_key: '2026-W51',
        week_start: '2026-12-14',
        week_end: '2026-12-20',
        bucket_year_month: '2026-12',
        submitted: true,
        status: 'ON_TRACK',
        due_tag: null,
        has_reminder: false,
        seen_by_admin: true,
        request_resolved: false,
        edited_after_seen: false,
      },
      {
        week_key: '2026-W50',
        week_start: '2026-12-07',
        week_end: '2026-12-13',
        bucket_year_month: '2026-12',
        submitted: true,
        status: 'ON_TRACK',
        due_tag: null,
        has_reminder: false,
        seen_by_admin: true,
        request_resolved: false,
        edited_after_seen: false,
      },
    ];

    // 1. readOnly skips extra fetch
    setupDefaultMocks({
      timeline,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: null,
          has_reminder: false,
          reminded_at: null,
          can_edit: false,
          is_within_window: false,
          report: {
            id: 'rep-52',
            week_key: '2026-W52',
            status: 'ON_TRACK',
            overall_text: 'Read only week.',
            share_with_teammates: false,
            next_goal_text: '',
            blocker_text: '',
            seen_by_admin: true,
            request_resolved: false,
            edited_after_seen: false,
            project_updates: [],
            feedback: [],
          },
        },
      },
    });
    const first = renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByText('Read only week.')).toBeInTheDocument();
    expect(
      global.fetch.mock.calls.some(([url]) => String(url).includes('/api/v1/me/reports/2026-W51')),
    ).toBe(false);
    first.unmount();

    // 2. Unsubmitted immediately preceding week skips fetch (does not skip back to W50)
    const timelineGap = makeTimeline();
    timelineGap.months[0].weeks = timeline.months[0].weeks.map((w) =>
      w.week_key === '2026-W51' ? { ...w, submitted: false, status: null } : w,
    );
    setupDefaultMocks({
      timeline: timelineGap,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
      },
    });
    const second = renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    expect(
      global.fetch.mock.calls.some(([url]) => String(url).includes('/api/v1/me/reports/2026-W51')),
    ).toBe(false);
    expect(
      global.fetch.mock.calls.some(([url]) => String(url).includes('/api/v1/me/reports/2026-W50')),
    ).toBe(false);
    second.unmount();

    // 3. Error on preceding-week fetch degrades silently without alert banner
    setupDefaultMocks({
      timeline,
      reports: {
        '2026-W52': {
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_end: '2026-12-27',
          bucket_year_month: '2026-12',
          due_tag: 'Due Fri',
          has_reminder: false,
          reminded_at: null,
          can_edit: true,
          is_within_window: true,
          report: null,
        },
      },
    });
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      if (String(url).includes('/api/v1/me/reports/2026-W51')) {
        return Promise.resolve(jsonResponse({ detail: 'Server error' }, { status: 500 }));
      }
      return baseFetch(url, options);
    });
    renderApp(['/student/weeks/2026-W52']);
    expect(await screen.findByLabelText('Overall Progress')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        global.fetch.mock.calls.some(([url]) => String(url).includes('/api/v1/me/reports/2026-W51')),
      ).toBe(true);
    });
    expect(screen.queryByText(/Last week's goal:/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
