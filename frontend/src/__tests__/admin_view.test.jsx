import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

import App from '../App.jsx';
import SegmentedProgressBar from '../components/SegmentedProgressBar.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import {
  DEFAULT_SIDEBAR_WIDTH,
  SIDEBAR_STORAGE_KEY,
  clampSidebarWidth,
  loadSidebarPrefs,
} from '../utils/sidebar.js';

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

function makeAdmin(overrides = {}) {
  return {
    id: 'admin-1',
    email: 'sun@zjnu.edu.cn',
    name: 'Dr. Sun',
    avatar_url: null,
    role: 'ADMIN',
    is_active: true,
    participates_in_reports: false,
    enrolled_year: null,
    cohort_year: null,
    degree_track: null,
    must_change_password: false,
    password_updated_at: '2026-09-01T08:00:00Z',
    joined_at: '2020-09-01T08:00:00Z',
    activated_at: '2020-09-01T08:00:00Z',
    deactivated_at: null,
    ...overrides,
  };
}

function makeTimeline(overrides = {}) {
  return {
    year: 2026,
    available_years: [2026, 2025],
    current_week_key: '2026-W51',
    active_tracked_members: 3,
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
            expected_count: 3,
            submitted_count: 2,
            open_need_pi_count: 1,
            due_tag: null,
          },
          {
            week_key: '2026-W50',
            week_start: '2026-12-07',
            week_end: '2026-12-13',
            bucket_year_month: '2026-12',
            expected_count: 3,
            submitted_count: 3,
            open_need_pi_count: 0,
            due_tag: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function makeWeekOverview(overrides = {}) {
  return {
    week_key: '2026-W51',
    week_start: '2026-12-14',
    week_end: '2026-12-20',
    bucket_year_month: '2026-12',
    lab_summary: {
      week_key: '2026-W51',
      coverage_text: '2 of 3 tracked members submitted (1 missing)',
      counts: {
        expected: 3,
        submitted: 2,
        on_track: 1,
        slow: 0,
        need_pi: 1,
        open_need_pi: 1,
        resolved_need_pi: 0,
        missing: 1,
      },
      attention_items: [],
      project_activity: [
        {
          project_id: 'proj-1',
          project_title: 'Teacher Empathy Hyperscanning',
          contributors: ['Lin Wei'],
          contributor_ids: ['stu-lin'],
          stage_labels: ['3. Experiments'],
          update_count: 1,
          summary_text: '1 update by Lin Wei (3. Experiments).',
        },
      ],
    },
    needs_your_input: [
      {
        report_id: 'rep-zhao',
        user_id: 'stu-zhao',
        user_name: 'Zhao Lei',
        avatar_url: null,
        blocker_text: '6 teacher participants rescheduled; need approval for January extension.',
        overall_text: 'Recorded 2 EEG sessions early in the week (n = 34/40).',
        seen_by_admin: false,
        seen_by_id: null,
        seen_by_name: null,
        request_resolved: false,
        request_resolved_at: null,
        resolved_by_id: null,
        resolved_by_name: null,
        submitted_at: '2026-12-19T08:00:00Z',
        updated_at: '2026-12-19T08:00:00Z',
      },
    ],
    member_updates: [
      {
        user_id: 'stu-zhao',
        user_name: 'Zhao Lei',
        email: 'zhao.lei@zjnu.edu.cn',
        avatar_url: null,
        is_active: true,
        participates_in_reports: true,
        enrolled_year: 2025,
        cohort_year: 2029,
        degree_track: 'PhD',
        expected_this_week: true,
        submitted: true,
        has_reminder: false,
        reminded_at: null,
        report: {
          id: 'rep-zhao',
          user_id: 'stu-zhao',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          bucket_year_month: '2026-12',
          overall_text: 'Recorded 2 EEG sessions early in the week (n = 34/40).',
          share_with_teammates: true,
          next_goal_text: 'Confirm January slots and check Cap B impedance.',
          status: 'NEED_PI',
          blocker_text: '6 teacher participants rescheduled; need approval for January extension.',
          request_resolved: false,
          request_resolved_at: null,
          resolved_by_id: null,
          resolved_by_name: null,
          seen_by_admin: false,
          seen_at: null,
          seen_by_id: null,
          seen_by_name: null,
          edited_after_seen: true,
          submitted_at: '2026-12-19T08:00:00Z',
          updated_at: '2026-12-19T09:00:00Z',
          project_updates: [
            {
              id: 'pu-1',
              report_id: 'rep-zhao',
              project_id: 'proj-2',
              project_title: 'Occupational Burnout EEG',
              stage_id: 'st-2',
              stage_label: 'Data Collection',
              body_text: 'Completed Subjects 33 and 34.',
              created_at: '2026-12-19T08:00:00Z',
              updated_at: '2026-12-19T08:00:00Z',
            },
          ],
          feedback: [
            {
              id: 'fb-1',
              report_id: 'rep-zhao',
              author_id: 'admin-1',
              author_name: 'Dr. Sun',
              author_avatar_url: null,
              body_text: 'Thanks for flagging the reschedules early.',
              created_at: '2026-12-19T10:00:00Z',
            },
          ],
        },
        four_week_strip: {
          dots: [
            { week_key: '2026-W48', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W49', submitted: true, status: 'SLOW', request_resolved: false, expected: true },
            { week_key: '2026-W50', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W51', submitted: true, status: 'NEED_PI', request_resolved: false, expected: true },
          ],
          submitted_count: 4,
          window_size: 4,
          on_track_count: 2,
          slow_count: 1,
          need_pi_count: 1,
          summary_text: '4 of 4 submitted · 2 On Track, 1 Slow, 1 Need PI',
        },
      },
      {
        user_id: 'stu-lin',
        user_name: 'Lin Wei',
        email: 'lin.wei@zjnu.edu.cn',
        avatar_url: null,
        is_active: true,
        participates_in_reports: true,
        enrolled_year: 2025,
        cohort_year: 2029,
        degree_track: 'PhD',
        expected_this_week: true,
        submitted: true,
        has_reminder: false,
        reminded_at: null,
        report: {
          id: 'rep-lin',
          user_id: 'stu-lin',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_end: '2026-12-20',
          bucket_year_month: '2026-12',
          overall_text: 'Preprocessed fNIRS data for Subjects 14–19.',
          share_with_teammates: true,
          next_goal_text: 'Run group-level FDR correction.',
          status: 'ON_TRACK',
          blocker_text: null,
          request_resolved: false,
          request_resolved_at: null,
          resolved_by_id: null,
          resolved_by_name: null,
          seen_by_admin: true,
          seen_at: '2026-12-19T12:00:00Z',
          seen_by_id: 'admin-1',
          seen_by_name: 'Dr. Sun',
          edited_after_seen: false,
          submitted_at: '2026-12-19T07:00:00Z',
          updated_at: '2026-12-19T07:00:00Z',
          project_updates: [],
          feedback: [],
        },
        four_week_strip: {
          dots: [
            { week_key: '2026-W48', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W49', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W50', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W51', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
          ],
          submitted_count: 4,
          window_size: 4,
          on_track_count: 4,
          slow_count: 0,
          need_pi_count: 0,
          summary_text: '4 of 4 submitted · 4 On Track',
        },
      },
      {
        user_id: 'stu-li',
        user_name: 'Li Tao',
        email: 'li.tao@zjnu.edu.cn',
        avatar_url: null,
        is_active: true,
        participates_in_reports: true,
        enrolled_year: 2026,
        cohort_year: 2029,
        degree_track: 'Master',
        expected_this_week: true,
        submitted: false,
        has_reminder: false,
        reminded_at: null,
        report: null,
        four_week_strip: {
          dots: [
            { week_key: '2026-W48', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W49', submitted: false, status: null, request_resolved: false, expected: true },
            { week_key: '2026-W50', submitted: true, status: 'ON_TRACK', request_resolved: false, expected: true },
            { week_key: '2026-W51', submitted: false, status: null, request_resolved: false, expected: true },
          ],
          submitted_count: 2,
          window_size: 4,
          on_track_count: 2,
          slow_count: 0,
          need_pi_count: 0,
          summary_text: '2 of 4 submitted · 2 On Track',
        },
      },
    ],
    ...overrides,
  };
}

const ACTIVE_PROJ_1 = {
  id: 'proj-1',
  title: 'Teacher Empathy Hyperscanning',
  thesis: 'Does rTPJ synchronization predict empathic accuracy?',
  proposal_note: 'Ethics #2026-041 approved.',
  status: 'ACTIVE',
  progress_value: 65,
  completed_at: null,
  origin_direction_id: null,
  created_by: 'stu-lin',
  lead_names: 'Lin Wei',
  active_stage_label: '3. Experiments',
  member_count: 2,
  is_member: true,
  can_edit: true,
  can_manage_lifecycle: true,
  created_at: '2026-02-01T08:00:00Z',
  updated_at: '2026-12-20T08:00:00Z',
  members: [
    { user_id: 'stu-lin', name: 'Lin Wei', avatar_url: null, member_role: 'LEAD', is_active: true, invited_by: 'admin-1', joined_at: '2026-02-01T08:00:00Z' },
    { user_id: 'stu-chen', name: 'Chen Yu', avatar_url: null, member_role: 'COLLABORATOR', is_active: true, invited_by: 'stu-lin', joined_at: '2026-02-05T08:00:00Z' },
  ],
  stages: [
    { id: 'st-1', project_id: 'proj-1', position: 0, name: '3. Experiments', timeframe_label: 'Sep – Dec 2026', status: 'ACTIVE' },
  ],
  references: [
    { id: 'ref-1', project_id: 'proj-1', citation_text: 'Redcay & Schilbach (2019) — Second-person neuroscience', url: 'https://example.com/paper', added_by: 'stu-lin', created_at: '2026-03-01T08:00:00Z' },
  ],
  team_notes: [
    {
      id: 'note-1',
      kind: 'project_update',
      label: '3. Experiments',
      body_text: 'Cohort B video coding reached kappa = 0.86.',
      author_id: 'stu-chen',
      author_name: 'Chen Yu',
      author_avatar_url: null,
      report_id: 'rep-chen',
      week_key: '2026-W51',
      week_start: '2026-12-14',
      stage_id: 'st-1',
      stage_label: '3. Experiments',
      share_with_teammates: true,
      created_at: '2026-12-19T08:00:00Z',
    },
    {
      id: 'note-2',
      kind: 'overall_progress',
      label: 'Overall Progress',
      body_text: 'Preprocessed 6 classroom dyads.',
      author_id: 'stu-lin',
      author_name: 'Lin Wei',
      author_avatar_url: null,
      report_id: 'rep-lin',
      week_key: '2026-W51',
      week_start: '2026-12-14',
      stage_id: null,
      stage_label: null,
      share_with_teammates: true,
      created_at: '2026-12-19T07:00:00Z',
    },
  ],
  recent_summary: {
    direct_update_count_4w: 2,
    active_stage_label: '3. Experiments',
    latest_contributor: 'Chen Yu',
    latest_week_key: '2026-W51',
  },
};

const ACTIVE_PROJ_EMPTY = {
  ...ACTIVE_PROJ_1,
  id: 'proj-empty',
  title: 'Classroom Prosody Pilot',
  thesis: 'Exploratory voice prosody design.',
  lead_names: 'Dr. Sun',
  active_stage_label: '1. Proposal',
  progress_value: 15,
  members: [
    { user_id: 'admin-1', name: 'Dr. Sun', avatar_url: null, member_role: 'ADMIN', is_active: true, invited_by: 'admin-1', joined_at: '2026-12-01T08:00:00Z' },
  ],
  team_notes: [],
  recent_summary: {
    direct_update_count_4w: 0,
    active_stage_label: '1. Proposal',
    latest_contributor: null,
    latest_week_key: null,
  },
};

const DONE_PROJ = {
  ...ACTIVE_PROJ_1,
  id: 'proj-done',
  title: 'Preservice Empathy Meta-Analysis',
  status: 'COMPLETED',
  progress_value: 100,
  completed_at: '2025-11-30',
  active_stage_label: '4. Published',
  team_notes: [],
  recent_summary: {
    direct_update_count_4w: 0,
    active_stage_label: '4. Published',
    latest_contributor: null,
    latest_week_key: null,
  },
};

const OPEN_DIR = {
  id: 'dir-1',
  title: 'Novice Teacher Emotional Regulation (fNIRS)',
  methods: 'fNIRS, Behavioral coding',
  description: 'Investigate prefrontal-rTPJ dynamics during high-stress vignettes.',
  visibility: 'ADMINS',
  status: 'OPEN',
  source_project_id: null,
  promoted_project_id: null,
  proposed_by: 'admin-1',
  interest_count: 1,
  my_interest: false,
  my_interest_note: null,
  interests: [
    { user_id: 'stu-zhou', name: 'Zhou Min', avatar_url: null, note: 'Happy to help design vignettes.', created_at: '2026-12-10T08:00:00Z' },
  ],
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-10T08:00:00Z',
};

const ARCHIVED_DIR = {
  ...OPEN_DIR,
  id: 'dir-arch',
  title: 'Archived VR Classroom Idea',
  visibility: 'PRIVATE',
  status: 'ARCHIVED',
  interest_count: 0,
  interests: [],
};

const ROSTER_USERS = [
  makeAdmin(),
  {
    id: 'stu-zhao',
    email: 'zhao.lei@zjnu.edu.cn',
    name: 'Zhao Lei',
    avatar_url: null,
    role: 'STUDENT',
    is_active: true,
    participates_in_reports: true,
    enrolled_year: 2025,
    cohort_year: 2029,
    degree_track: 'PhD',
    must_change_password: false,
    password_updated_at: '2026-09-01T08:00:00Z',
    joined_at: '2025-09-01T08:00:00Z',
    activated_at: '2025-09-01T08:00:00Z',
    deactivated_at: null,
  },
  {
    id: 'stu-li',
    email: 'li.tao@zjnu.edu.cn',
    name: 'Li Tao',
    avatar_url: null,
    role: 'STUDENT',
    is_active: true,
    participates_in_reports: true,
    enrolled_year: 2026,
    cohort_year: 2029,
    degree_track: 'Master',
    must_change_password: false,
    password_updated_at: '2026-09-01T08:00:00Z',
    joined_at: '2026-09-01T08:00:00Z',
    activated_at: '2026-09-01T08:00:00Z',
    deactivated_at: null,
  },
  {
    id: 'stu-alum',
    email: 'wu.jing@zjnu.edu.cn',
    name: 'Wu Jing',
    avatar_url: null,
    role: 'STUDENT',
    is_active: false,
    participates_in_reports: false,
    enrolled_year: 2023,
    cohort_year: 2026,
    degree_track: 'Master',
    must_change_password: false,
    password_updated_at: '2026-01-01T08:00:00Z',
    joined_at: '2023-09-01T08:00:00Z',
    activated_at: '2023-09-01T08:00:00Z',
    deactivated_at: '2026-06-30T08:00:00Z',
  },
];

function renderApp(initialEntries = ['/admin/reports'], { strictMode = false } = {}) {
  const tree = (
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
  return render(strictMode ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('Admin View', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.localStorage.clear();
    window.localStorage.setItem('labplatform_locale', 'en');
  });

  it('renders fixed-format Lab Summary, scrolls/expands attention item, keeps Seen independent of Resolve, and handles Undo', async () => {
    let overview = makeWeekOverview();
    const timelineCalls = [];
    const seenCalls = [];
    const resolveCalls = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') {
        timelineCalls.push(url.search);
        return jsonResponse(makeTimeline());
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overview);
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/seen' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        seenCalls.push(body);
        const updatedReport = {
          ...overview.member_updates[0].report,
          seen_by_admin: body.seen,
          seen_by_id: body.seen ? 'admin-1' : null,
          seen_by_name: body.seen ? 'Dr. Sun' : null,
        };
        overview = {
          ...overview,
          needs_your_input: overview.needs_your_input.map((item) =>
            item.report_id === 'rep-zhao'
              ? { ...item, seen_by_admin: body.seen, seen_by_name: body.seen ? 'Dr. Sun' : null }
              : item,
          ),
          member_updates: overview.member_updates.map((row) =>
            row.user_id === 'stu-zhao' ? { ...row, report: updatedReport } : row,
          ),
        };
        return jsonResponse(updatedReport);
      }
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/resolve' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        resolveCalls.push(body);
        const updatedReport = {
          ...overview.member_updates[0].report,
          request_resolved: body.resolved,
          resolved_by_id: body.resolved ? 'admin-1' : null,
          resolved_by_name: body.resolved ? 'Dr. Sun' : null,
        };
        overview = {
          ...overview,
          needs_your_input: overview.needs_your_input.map((item) =>
            item.report_id === 'rep-zhao'
              ? {
                  ...item,
                  request_resolved: body.resolved,
                  resolved_by_name: body.resolved ? 'Dr. Sun' : null,
                }
              : item,
          ),
          member_updates: overview.member_updates.map((row) =>
            row.user_id === 'stu-zhao' ? { ...row, report: updatedReport } : row,
          ),
        };
        return jsonResponse(updatedReport);
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}${url.search}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports']);

    // Header shows quiet reported ratio; no redundant Lab Summary or duplicate Needs Your Input cards
    expect(await screen.findByText('2 / 3 reported')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lab Summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Needs Your Input' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Refresh/i })).not.toBeInTheDocument();

    // Only one initial timeline fetch
    expect(timelineCalls).toHaveLength(1);

    // Zhao Lei appears once at the top of Member Updates with Edited badge, blocker, inline Resolve + Seen
    const zhaoRow = document.getElementById('member-row-stu-zhao');
    expect(within(zhaoRow).getByText('Edited')).toBeInTheDocument();
    expect(within(zhaoRow).getByText(/6 teacher participants rescheduled/)).toBeInTheDocument();
    expect(within(zhaoRow).getByRole('button', { name: 'Resolve' })).toBeInTheDocument();

    // Project Updates card groups explicit project notes separately
    const projectCard = screen.getByRole('heading', { name: 'Project Updates' }).closest('section');
    expect(within(projectCard).getByRole('link', { name: 'Occupational Burnout EEG' })).toBeInTheDocument();

    // Clicking a contributor name in Project Updates opens the right peek panel and scrolls to that student's row
    await user.click(within(projectCard).getByRole('button', { name: 'Zhao Lei' }));
    await waitFor(() => expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled());
    const peekPanel = screen.getByRole('complementary', { name: 'Member report detail' });
    expect(within(peekPanel).getByText("Next Week's Goal")).toBeInTheDocument();

    // Clicking Seen updates ✓ Seen WITHOUT resolving the open request
    await user.click(within(zhaoRow).getAllByRole('button', { name: /^Seen$/i })[0]);
    await waitFor(() => expect(seenCalls).toEqual([{ seen: true }]));
    await waitFor(() => expect(within(zhaoRow).getAllByRole('button', { name: /✓ Seen/i }).length).toBeGreaterThan(0));
    expect(within(zhaoRow).getByRole('button', { name: 'Resolve' })).toBeInTheDocument();

    // Clicking inline Resolve calls /resolve independently and shows Resolved by + Reopen in the peek panel
    await user.click(within(zhaoRow).getByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(resolveCalls).toEqual([{ resolved: true }]));
    expect(await within(peekPanel).findByText(/Resolved by Dr\. Sun/i)).toBeInTheDocument();

    // Reopen reverts it
    await user.click(within(peekPanel).getByRole('button', { name: /Reopen/i }));
    await waitFor(() => expect(resolveCalls).toEqual([{ resolved: true }, { resolved: false }]));
    expect(within(zhaoRow).getByRole('button', { name: 'Resolve' })).toBeInTheDocument();
  });

  it('renders 4-week status dots, append-only feedback thread, Send Reply, Reply & Resolve, and Remind controls', async () => {
    const overviewW51 = makeWeekOverview();
    const overviewW49 = makeWeekOverview({
      week_key: '2026-W49',
      week_start: '2026-11-30',
      week_end: '2026-12-06',
      bucket_year_month: '2026-12',
    });
    const feedbackCalls = [];
    const remindCalls = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overviewW51);
      if (url.pathname === '/api/v1/admin/weeks/2026-W49') return jsonResponse(overviewW49);
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/feedback' && method === 'POST') {
        const body = JSON.parse(init.body);
        feedbackCalls.push(body);
        const rep = overviewW51.member_updates[0].report;
        const nextFb = [
          ...rep.feedback,
          {
            id: `fb-${feedbackCalls.length + 1}`,
            report_id: 'rep-zhao',
            author_id: 'admin-1',
            author_name: 'Dr. Sun',
            author_avatar_url: null,
            body_text: body.body_text,
            created_at: '2026-12-19T11:00:00Z',
          },
        ];
        const updated = {
          ...rep,
          seen_by_admin: true,
          seen_by_name: 'Dr. Sun',
          request_resolved: body.also_resolve ? true : rep.request_resolved,
          resolved_by_name: body.also_resolve ? 'Dr. Sun' : rep.resolved_by_name,
          feedback: nextFb,
        };
        overviewW51.member_updates[0].report = updated;
        return jsonResponse(updated);
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51/remind' && method === 'POST') {
        const body = JSON.parse(init.body || '{}');
        remindCalls.push(body);
        return jsonResponse({
          week_key: '2026-W51',
          reminded_user_ids: ['stu-li'],
          already_reminded_user_ids: [],
          skipped_submitted_user_ids: [],
          count_created: 1,
        });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports/2026-W51?expand=stu-zhao']);

    await screen.findByText("Next Week's Goal");
    const peekPanel = screen.getByRole('complementary', { name: 'Member report detail' });

    // 4-week status dots shown in right peek panel
    expect(within(peekPanel).getByRole('button', { name: /W49/i })).toBeInTheDocument();

    // Existing append-only feedback shown
    expect(within(peekPanel).getByText('Thanks for flagging the reschedules early.')).toBeInTheDocument();

    // Both Send Reply and Reply & Resolve exist when open Need PI request exists
    const replyBox = within(peekPanel).getByPlaceholderText(/Write a short note to Zhao Lei/i);
    await user.type(replyBox, 'Let us discuss on Monday.');
    await user.click(within(peekPanel).getByRole('button', { name: 'Send Reply' }));
    await waitFor(() =>
      expect(feedbackCalls[0]).toEqual({ body_text: 'Let us discuss on Monday.', also_resolve: false }),
    );
    expect(await within(peekPanel).findByText('Let us discuss on Monday.')).toBeInTheDocument();
    expect(within(peekPanel).getByText('Thanks for flagging the reschedules early.')).toBeInTheDocument();

    // Now Reply & Resolve
    await user.type(replyBox, 'Approved — extend through Jan 15.');
    await user.click(within(peekPanel).getByRole('button', { name: 'Reply & Resolve' }));
    await waitFor(() =>
      expect(feedbackCalls[1]).toEqual({ body_text: 'Approved — extend through Jan 15.', also_resolve: true }),
    );
    expect(await within(peekPanel).findByText('Approved — extend through Jan 15.')).toBeInTheDocument();
    expect(within(peekPanel).queryByRole('button', { name: 'Reply & Resolve' })).not.toBeInTheDocument();

    // Remind button for missing member
    const liRow = document.getElementById('member-row-stu-li');
    await user.click(within(liRow).getByRole('button', { name: 'Remind (in-app)' }));
    await waitFor(() => expect(remindCalls).toEqual([{ user_id: 'stu-li' }]));

    // Click W49 4-week dot navigates to W49 with expand=stu-zhao
    await user.click(within(peekPanel).getByRole('button', { name: /W49/i }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Week 49' })).toBeInTheDocument());
  });

  it('renders Monthly Lab Digest at /admin/months/2026-12', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/months/2026-12') {
        return jsonResponse({
          year_month: '2026-12',
          label: 'December 2026',
          week_keys: ['2026-W50', '2026-W51'],
          average_submission_rate: 83.3,
          average_submitted: 2.5,
          average_expected: 3.0,
          counts: { expected: 6, submitted: 5, on_track: 4, slow: 0, need_pi: 1, open_need_pi: 1, resolved_need_pi: 0, missing: 1 },
          weeks: [
            { week_key: '2026-W51', expected_count: 3, submitted_count: 2, on_track: 1, slow: 0, need_pi: 1, missing: 1 },
            { week_key: '2026-W50', expected_count: 3, submitted_count: 3, on_track: 3, slow: 0, need_pi: 0, missing: 0 },
          ],
          project_updates: [
            {
              report_id: 'rep-zhao',
              week_key: '2026-W51',
              project_id: 'proj-2',
              project_title: 'Occupational Burnout EEG',
              stage_label: 'Data Collection',
              body_text: 'Completed Subjects 33 and 34.',
              user_id: 'stu-zhao',
              user_name: 'Zhao Lei',
              created_at: '2026-12-19T08:00:00Z',
            },
          ],
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/months/2026-12']);
    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
    expect(screen.getByText(/Avg 2\.5 \/ 3\.0 submitted/)).toBeInTheDocument();
    expect(screen.getByText('Completed Subjects 33 and 34.')).toBeInTheDocument();
  });

  it('supports ProjectsManager Active/Open/Done tabs, reused sections, lifecycle actions, visibility pills, and promote', async () => {
    let projects = [ACTIVE_PROJ_1, ACTIVE_PROJ_EMPTY, DONE_PROJ];
    let directions = [OPEN_DIR, ARCHIVED_DIR];
    const calls = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      calls.push(`${method} ${url.pathname}`);

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') {
        return jsonResponse([
          ...ROSTER_USERS.filter((u) => u.is_active),
          {
            id: 'stu-zhou',
            email: 'zhou.min@zjnu.edu.cn',
            name: 'Zhou Min',
            role: 'STUDENT',
            is_active: true,
          },
        ]);
      }
      if (url.pathname === '/api/v1/projects' && method === 'GET') {
        return jsonResponse(projects);
      }
      if (url.pathname === '/api/v1/directions' && method === 'GET') {
        return jsonResponse(directions);
      }
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-1'));
      }
      if (url.pathname === '/api/v1/projects/proj-empty' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-empty'));
      }
      if (url.pathname === '/api/v1/projects/proj-done' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-done'));
      }
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        const updated = { ...ACTIVE_PROJ_1, ...body, completed_at: body.status === 'COMPLETED' ? '2026-12-29' : null };
        projects = projects.map((p) => (p.id === 'proj-1' ? updated : p));
        return jsonResponse(updated);
      }
      if (url.pathname === '/api/v1/admin/projects/proj-empty' && method === 'DELETE') {
        projects = projects.filter((p) => p.id !== 'proj-empty');
        return jsonResponse(null, { status: 204 });
      }
      if (url.pathname === '/api/v1/admin/directions/dir-1' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        const updated = { ...OPEN_DIR, ...body };
        directions = directions.map((d) => (d.id === 'dir-1' ? updated : d));
        return jsonResponse(updated);
      }
      if (url.pathname === '/api/v1/admin/directions/dir-1/promote' && method === 'POST') {
        const promoted = {
          ...ACTIVE_PROJ_EMPTY,
          id: 'proj-promoted',
          title: OPEN_DIR.title,
          lead_names: 'Zhou Min',
        };
        projects = [promoted, ...projects];
        directions = directions.map((d) => (d.id === 'dir-1' ? { ...d, status: 'PROMOTED', promoted_project_id: promoted.id } : d));
        return jsonResponse({ project: promoted, direction: directions.find((d) => d.id === 'dir-1') });
      }
      if (url.pathname === '/api/v1/projects/proj-promoted' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-promoted'));
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects']);

    expect(await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Active (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Directions (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done (1)' })).toBeInTheDocument();

    // Zero % numbers in main project manager
    expect(document.body.textContent).not.toMatch(/\d+%/);

    // Reused sections (no redundant Recent Summary strip)
    expect(screen.queryByRole('heading', { name: 'Recent Summary' })).not.toBeInTheDocument();
    expect(screen.queryByText('Updates (4 wks)')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Literature Reviewed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Team & Recent Notes' })).toBeInTheDocument();
    expect(screen.getByText('Cohort B video coding reached kappa = 0.86.')).toBeInTheDocument();
    expect(screen.queryByText('Preprocessed 6 classroom dyads.')).not.toBeInTheDocument();
    expect(screen.queryByText(/lab members? on this project/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Invite Collaborator' })).toBeInTheDocument();

    // Admin-only lifecycle controls on proj-1 (has updates -> no Delete)
    expect(screen.getByRole('button', { name: 'Mark Completed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move back to Directions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete Project/i })).not.toBeInTheDocument();

    // Switching to proj-empty resets inline state and shows Delete option (0 updates)
    await user.click(screen.getByRole('button', { name: /Classroom Prosody Pilot/i }));
    expect(await screen.findByRole('heading', { name: 'Classroom Prosody Pilot' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Project' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(() => expect(calls).toContain('DELETE /api/v1/admin/projects/proj-empty'));
    expect(await screen.findByRole('button', { name: 'Active (1)' })).toBeInTheDocument();

    // Directions tab with visibility radio pills and Start Active Project
    await user.click(screen.getByRole('button', { name: /Directions \(1\)/i }));
    expect(await screen.findByRole('heading', { name: 'Novice Teacher Emotional Regulation (fNIRS)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Archived \(1\)/i })).toBeInTheDocument();

    const radioGroup = screen.getByRole('radiogroup', { name: /Direction visibility/i });
    expect(within(radioGroup).getByRole('radio', { name: 'Only me' })).toBeInTheDocument();
    expect(within(radioGroup).getByRole('radio', { name: 'Admins only' })).toBeInTheDocument();
    const everyoneRadio = within(radioGroup).getByRole('radio', { name: 'Everyone in lab' });
    await user.click(everyoneRadio);
    expect(everyoneRadio).toHaveAttribute('aria-checked', 'true');
    // Optimistic visibility update must not disable Start Active Project while PATCH is in flight
    expect(screen.getByRole('button', { name: 'Start Active Project' })).toBeEnabled();
    await waitFor(() => expect(calls).toContain('PATCH /api/v1/admin/directions/dir-1'));

    await user.click(screen.getByRole('button', { name: 'Start Active Project' }));
    await waitFor(() => expect(calls).toContain('POST /api/v1/admin/directions/dir-1/promote'));
    expect(await screen.findByRole('button', { name: 'Active (2)' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Mark Completed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Novice Teacher Emotional Regulation (fNIRS)' })).toBeInTheDocument();
  });

  it('supports Analytics range selector and clicking a matrix cell jumps to /admin/reports/:weekKey?expand=:userId', async () => {
    const analyticsCalls = [];
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/analytics') {
        analyticsCalls.push(url.searchParams.get('weeks'));
        return jsonResponse({
          weeks_window: Number(url.searchParams.get('weeks') || 8),
          avg_submitted: 2.0,
          avg_expected: 2.0,
          avg_submission_rate: 100,
          weeks: [
            { week_key: '2026-W50', week_start: '2026-12-07', week_end: '2026-12-13', expected_count: 2, submitted_count: 2 },
            { week_key: '2026-W51', week_start: '2026-12-14', week_end: '2026-12-20', expected_count: 2, submitted_count: 2 },
          ],
          matrix: [
            {
              user_id: 'stu-zhao',
              user_name: 'Zhao Lei',
              avatar_url: null,
              is_active: true,
              degree_track: 'PhD',
              cohort_year: 2029,
              cells: [
                { week_key: '2026-W50', expected: true, submitted: true, status: 'ON_TRACK', request_resolved: false, report_id: 'r0' },
                { week_key: '2026-W51', expected: true, submitted: true, status: 'NEED_PI', request_resolved: false, report_id: 'rep-zhao' },
              ],
            },
          ],
          active_projects: [
            {
              project_id: 'proj-1',
              title: 'Teacher Empathy Hyperscanning',
              lead_names: 'Lin Wei',
              active_stage_label: '3. Experiments',
              progress_value: 65,
              direct_update_count_4w: 2,
              latest_contributor: 'Chen Yu',
              latest_week_key: '2026-W51',
              member_count: 2,
            },
          ],
        });
      }
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(makeWeekOverview());
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/analytics']);

    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
    expect(analyticsCalls).toEqual(['8']);

    await user.selectOptions(screen.getByRole('combobox', { name: /Analytics range/i }), '4');
    await waitFor(() => expect(analyticsCalls).toEqual(['8', '4']));

    // Clicking matrix cell navigates to /admin/reports/2026-W51?expand=stu-zhao
    await user.click(screen.getByRole('button', { name: /Zhao Lei · W51/i }));
    expect(await screen.findByText("Next Week's Goal")).toBeInTheDocument();
  });

  it('shows one-time temporary password modal on Add Lab Member and Reset Password, filters by Year/Degree, and prevents self-deactivation', async () => {
    let users = [...ROSTER_USERS];
    const userQueries = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users' && method === 'GET') {
        userQueries.push(url.search);
        const yr = url.searchParams.get('year');
        const deg = url.searchParams.get('degree');
        const filtered = users.filter((u) => {
          const yearOk = !yr || String(u.enrolled_year) === yr;
          const degOk = !deg || (u.degree_track || '').toLowerCase().includes(deg.toLowerCase());
          return yearOk && degOk;
        });
        return jsonResponse(filtered);
      }
      if (url.pathname === '/api/v1/admin/users' && method === 'POST') {
        const body = JSON.parse(init.body);
        const created = {
          id: 'stu-new',
          ...body,
          avatar_url: null,
          is_active: true,
          participates_in_reports: body.role === 'STUDENT',
          must_change_password: true,
          password_updated_at: null,
          joined_at: '2026-12-29T00:00:00Z',
          deactivated_at: null,
        };
        users = [...users, created];
        return jsonResponse({ user: created, temp_password: 'TempAdd!2026' }, { status: 201 });
      }
      if (url.pathname === '/api/v1/admin/users/stu-zhao/reset-password' && method === 'POST') {
        return jsonResponse({ user_id: 'stu-zhao', temp_password: 'TempReset#99', must_change_password: true });
      }
      if (url.pathname === '/api/v1/admin/users/stu-zhao' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        const updated = { ...users.find((u) => u.id === 'stu-zhao'), ...body };
        users = users.map((u) => (u.id === 'stu-zhao' ? updated : u));
        return jsonResponse(updated);
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/settings']);

    expect(await screen.findByRole('heading', { name: 'Lab Settings' })).toBeInTheDocument();
    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();
    expect(screen.getByText('Wu Jing')).toBeInTheDocument();

    // Self-deactivation button for Dr. Sun is disabled
    const selfRow = document.getElementById('lab-member-admin-1');
    expect(within(selfRow).getByRole('button', { name: 'Deactivate' })).toBeDisabled();

    // Expand collapsed Invite Lab Member form and create invite
    await user.click(screen.getByRole('button', { name: '+ Invite Member' }));
    await user.type(screen.getByLabelText('Full Name'), 'Song Mei');
    await user.type(screen.getByLabelText('School Email'), 'song.mei@zjnu.edu.cn');
    await user.type(screen.getByLabelText('Enrollment Year'), '2026');
    await user.click(screen.getByRole('button', { name: 'Create Invite' }));

    const addModal = await screen.findByRole('dialog');
    expect(within(addModal).getByText('TempAdd!2026')).toBeInTheDocument();
    expect(within(addModal).getByText(/shown only once/i)).toBeInTheDocument();
    await user.click(within(addModal).getByRole('button', { name: 'Done' }));
    await user.click(within(addModal).getByRole('button', { name: 'Close Without Copying' }));

    // Reset Password asks confirmation first, then opens one-time temp password modal
    const zhaoRow = document.getElementById('lab-member-stu-zhao');
    await user.click(within(zhaoRow).getByRole('button', { name: 'Reset Password' }));
    const confirmReset = await screen.findByRole('dialog');
    await user.click(within(confirmReset).getByRole('button', { name: 'Reset Password' }));
    const resetModal = await screen.findByRole('dialog');
    expect(within(resetModal).getByText('TempReset#99')).toBeInTheDocument();
    await user.click(within(resetModal).getByRole('button', { name: 'Done' }));
    await user.click(within(resetModal).getByRole('button', { name: 'Close Without Copying' }));

    // Filters by Year and Degree call backend query params
    await user.selectOptions(screen.getByRole('combobox', { name: /Filter by year/i }), '2026');
    await user.selectOptions(screen.getByRole('combobox', { name: /Filter by degree/i }), 'Master');
    await waitFor(() =>
      expect(userQueries.some((q) => q.includes('year=2026') && q.includes('degree=Master'))).toBe(true),
    );
    expect(screen.getByText('Li Tao')).toBeInTheDocument();
    expect(screen.queryByText('Zhao Lei')).not.toBeInTheDocument();

    // Reset restores roster
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();
  });

  it('keeps selection on the clicked project after mutation and syncs progress to 100 on Mark Completed', async () => {
    let projects = [ACTIVE_PROJ_1, ACTIVE_PROJ_EMPTY];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') {
        return jsonResponse([
          ...ROSTER_USERS.filter((u) => u.is_active),
          {
            id: 'stu-zhou',
            email: 'zhou.min@zjnu.edu.cn',
            name: 'Zhou Min',
            role: 'STUDENT',
            is_active: true,
          },
        ]);
      }
      if (url.pathname === '/api/v1/projects' && method === 'GET') return jsonResponse(projects);
      if (url.pathname === '/api/v1/directions' && method === 'GET') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-1'));
      }
      if (url.pathname === '/api/v1/projects/proj-empty' && method === 'GET') {
        return jsonResponse(projects.find((p) => p.id === 'proj-empty'));
      }
      if (url.pathname === '/api/v1/projects/proj-empty' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        const updated = {
          ...ACTIVE_PROJ_EMPTY,
          ...body,
          progress_value: body.status === 'COMPLETED' ? 100 : ACTIVE_PROJ_EMPTY.progress_value,
          completed_at: body.status === 'COMPLETED' ? '2026-12-29' : null,
        };
        projects = projects.map((p) => (p.id === 'proj-empty' ? updated : p));
        return jsonResponse(updated);
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);

    expect(await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    // Switch to proj-empty (starts at progress_value 15)
    await user.click(screen.getByRole('button', { name: /Classroom Prosody Pilot/i }));
    const main = screen.getByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Classroom Prosody Pilot' })).toBeInTheDocument();
    expect(within(main).getByRole('progressbar', { name: 'Classroom Prosody Pilot progress' })).toHaveAttribute(
      'aria-valuenow',
      '15',
    );

    // Mark Completed (with inline confirmation) -> stays on proj-empty, fills progress bar to 100, and hides Save Progress
    await user.click(within(main).getByRole('button', { name: 'Mark Completed' }));
    await user.click(within(main).getByRole('button', { name: 'Confirm Complete' }));
    await waitFor(() =>
      expect(within(main).getByRole('progressbar', { name: 'Classroom Prosody Pilot progress' })).toHaveAttribute(
        'aria-valuenow',
        '100',
      ),
    );
    expect(within(main).getByRole('heading', { name: 'Classroom Prosody Pilot' })).toBeInTheDocument();
    expect(within(main).queryByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).not.toBeInTheDocument();
    expect(within(main).queryByRole('button', { name: 'Save Progress' })).not.toBeInTheDocument();
  });

  it('does not refetch timeline when clicking a week in the same year after landing on /admin/reports', async () => {
    const timelineCalls = [];
    const overviewW51 = makeWeekOverview();
    const overviewW50 = makeWeekOverview({
      week_key: '2026-W50',
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      bucket_year_month: '2026-12',
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') {
        timelineCalls.push(`${url.pathname}${url.search}`);
        return jsonResponse(makeTimeline());
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overviewW51);
      if (url.pathname === '/api/v1/admin/weeks/2026-W50') return jsonResponse(overviewW50);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports']);

    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();
    expect(timelineCalls).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /W50/i }));
    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
    expect(timelineCalls).toHaveLength(1);
  });

  it('ignores stale LabSettings filter responses when filters change rapidly', async () => {
    let resolve2025;
    let resolve2026;

    global.fetch = vi.fn((input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return Promise.resolve(jsonResponse(makeAdmin()));
      if (url.pathname === '/api/v1/admin/users') {
        const yr = url.searchParams.get('year');
        if (yr === '2025') {
          return new Promise((resolve) => {
            resolve2025 = () => resolve(jsonResponse([ROSTER_USERS[1]]));
          });
        }
        if (yr === '2026') {
          return new Promise((resolve) => {
            resolve2026 = () => resolve(jsonResponse([ROSTER_USERS[2]]));
          });
        }
        return Promise.resolve(jsonResponse(ROSTER_USERS));
      }
      return Promise.resolve(jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 }));
    });

    const user = userEvent.setup();
    renderApp(['/admin/settings']);
    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();

    const yearSelect = screen.getByRole('combobox', { name: /Filter by year/i });
    await user.selectOptions(yearSelect, '2025');
    await user.selectOptions(yearSelect, '2026');

    await waitFor(() => {
      expect(typeof resolve2025).toBe('function');
      expect(typeof resolve2026).toBe('function');
    });

    // Resolve newer request first, then stale request
    resolve2026();
    expect(await screen.findByText('Li Tao')).toBeInTheDocument();
    expect(screen.queryByText('Zhao Lei')).not.toBeInTheDocument();

    resolve2025();
    await Promise.resolve();
    expect(screen.getByText('Li Tao')).toBeInTheDocument();
    expect(screen.queryByText('Zhao Lei')).not.toBeInTheDocument();
  });

  it('supports keyboard Enter/Space on member rows without hijacking nested Seen button', async () => {
    const overview = makeWeekOverview();
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overview);
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/seen') {
        return jsonResponse({ ...overview.member_updates[0].report, seen_by_admin: true });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports']);
    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();

    const rowContainer = document.getElementById('member-row-stu-zhao');
    const toggleRow = within(rowContainer).getByRole('button', { name: /Zhao Lei/i });
    expect(toggleRow).toHaveAttribute('aria-expanded', 'false');

    // Pressing Enter on nested Seen button triggers Seen without expanding row
    const seenBtn = within(toggleRow).getByRole('button', { name: 'Seen' });
    seenBtn.focus();
    await user.keyboard('{Enter}');
    expect(toggleRow).toHaveAttribute('aria-expanded', 'false');

    // Pressing Enter/Space on the row itself toggles expansion
    toggleRow.focus();
    await user.keyboard('{Enter}');
    expect(toggleRow).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(toggleRow).toHaveAttribute('aria-expanded', 'false');
  });

  it('syncs active_stage_label and lead_names in ProjectsManager and disables sibling stage buttons during edit', async () => {
    const project = {
      ...ACTIVE_PROJ_1,
      created_by: 'admin-1',
      lead_names: 'Zhao Lei',
      active_stage_label: 'Data Collection',
      stages: [
        { id: 'st-1', project_id: 'proj-1', position: 0, name: 'Literature', timeframe_label: 'Sep', status: 'DONE' },
        { id: 'st-2', project_id: 'proj-1', position: 1, name: 'Data Collection', timeframe_label: 'Oct', status: 'ACTIVE' },
      ],
      members: [
        { user_id: 'stu-zhao', name: 'Zhao Lei', avatar_url: null, member_role: 'LEAD', is_active: true, invited_by: 'admin-1', joined_at: '2026-09-01T00:00:00Z' },
        { user_id: 'stu-wu', name: 'Wu Jing', avatar_url: null, member_role: 'COLLABORATOR', is_active: true, invited_by: 'admin-1', joined_at: '2026-09-02T00:00:00Z' },
      ],
    };

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/projects' && method === 'GET') return jsonResponse([project]);
      if (url.pathname === '/api/v1/directions' && method === 'GET') return jsonResponse([]);
      if (url.pathname === '/api/v1/users' && method === 'GET') {
        return jsonResponse([
          { id: 'stu-zhao', name: 'Zhao Lei', email: 'zhao@zjnu.edu.cn' },
          { id: 'stu-wu', name: 'Wu Jing', email: 'wu@zjnu.edu.cn' },
          { id: 'stu-li', name: 'Li Tao', email: 'li@zjnu.edu.cn' },
        ]);
      }
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'GET') return jsonResponse(project);
      if (url.pathname === '/api/v1/projects/proj-1/stages' && method === 'PUT') {
        const body = JSON.parse(init.body);
        return jsonResponse(body.stages.map((s, idx) => ({ ...s, id: s.id || `st-new-${idx}`, project_id: 'proj-1', position: idx })));
      }
      if (url.pathname === '/api/v1/projects/proj-1/members' && method === 'POST') {
        const body = JSON.parse(init.body);
        return jsonResponse({
          user_id: body.user_id,
          name: 'Li Tao',
          avatar_url: null,
          member_role: body.member_role,
          is_active: true,
          invited_by: 'admin-1',
          joined_at: '2026-12-01T00:00:00Z',
        });
      }
      if (url.pathname === '/api/v1/projects/proj-1/members/stu-zhao' && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    // Select Active directly from the status dropdown
    const litStatusBtn = within(main).getByRole('button', { name: /Literature status:/i });
    await user.click(litStatusBtn);
    const statusMenu = within(main).getByRole('listbox', { name: /Literature status:/i });
    await user.click(within(statusMenu).getByRole('option', { name: 'Active' }));
    await waitFor(() =>
      expect(within(main).getByRole('button', { name: 'Literature' })).toHaveClass('font-bold'),
    );

    // Inline click-to-edit stage title + Escape cancels without saving
    await user.click(within(main).getByRole('button', { name: 'Literature' }));
    expect(within(main).getByLabelText('Stage name')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(within(main).queryByLabelText('Stage name')).not.toBeInTheDocument();

    // Keyboard reorder handle is present directly without Edit stages mode
    expect(within(main).getByRole('button', { name: 'Reorder Literature' })).toBeInTheDocument();

    // Invite Li Tao as LEAD -> Team roster updates immediately (redundant header Lead line removed)
    await user.click(within(main).getByRole('button', { name: '+ Invite Collaborator' }));
    await user.selectOptions(within(main).getByLabelText('Select collaborator'), 'stu-li');
    await user.selectOptions(within(main).getByLabelText('Member role'), 'LEAD');
    await user.click(within(main).getByRole('button', { name: 'Invite' }));
    await waitFor(() => {
      expect(within(main).getByText('Li Tao')).toBeInTheDocument();
      expect(within(main).getByText('Zhao Lei')).toBeInTheDocument();
    });

    // Remove Zhao Lei (with inline confirmation) -> roster shows only Li Tao
    await user.click(within(main).getByRole('button', { name: 'Remove Zhao Lei' }));
    await user.click(within(main).getByRole('button', { name: 'Confirm Remove' }));
    await waitFor(() => {
      expect(within(main).queryByText('Zhao Lei')).not.toBeInTheDocument();
      expect(within(main).getByText('Li Tao')).toBeInTheDocument();
    });
  });

  it('completes initial load for ReportsOverview under React StrictMode (R01)', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(makeWeekOverview());
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/reports'], { strictMode: true });

    expect(await screen.findByRole('heading', { name: 'Member Updates' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Week 51' })).toBeInTheDocument();
    expect(screen.queryByText(/Loading weekly reports/i)).not.toBeInTheDocument();
  });

  it('completes initial load for ProjectsManager under React StrictMode (R01)', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') {
        return jsonResponse([
          ...ROSTER_USERS.filter((u) => u.is_active),
          {
            id: 'stu-zhou',
            email: 'zhou.min@zjnu.edu.cn',
            name: 'Zhou Min',
            role: 'STUDENT',
            is_active: true,
          },
        ]);
      }
      if (url.pathname === '/api/v1/projects') return jsonResponse([ACTIVE_PROJ_1, ACTIVE_PROJ_EMPTY]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([OPEN_DIR]);
      if (url.pathname === '/api/v1/projects/proj-1') return jsonResponse(ACTIVE_PROJ_1);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/projects'], { strictMode: true });

    expect(
      await screen.findByRole('heading', { name: 'Teacher Empathy Hyperscanning' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Active (2)' })).toBeInTheDocument();
    expect(screen.queryByText('No project selected.')).not.toBeInTheDocument();
  });

  it('surfaces inline timeline load error with Retry instead of infinite loading in ReportsOverview (R16)', async () => {
    let timelineAttempts = 0;
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') {
        timelineAttempts += 1;
        if (timelineAttempts === 1) {
          return jsonResponse({ detail: 'Timeline service unavailable' }, { status: 500 });
        }
        return jsonResponse(makeTimeline());
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(makeWeekOverview());
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports']);

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => /Timeline service unavailable/i.test(el.textContent))).toBe(true);
    expect(screen.queryByText(/Loading weekly reports/i)).not.toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: /Retry/i });
    await user.click(retryButtons[0]);

    expect(await screen.findByRole('heading', { name: 'Member Updates' })).toBeInTheDocument();
    expect(timelineAttempts).toBe(2);
  });

  it('keeps requested year selected after failed year switch, clears error on returning to loaded year, and does not redirect later direct route visits', async () => {
    let fail2025 = true;
    const overviewW51 = makeWeekOverview();
    const overviewW50 = makeWeekOverview({
      week_key: '2026-W50',
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      bucket_year_month: '2026-12',
    });
    const overview2025W40 = makeWeekOverview({
      week_key: '2025-W40',
      week_start: '2025-09-29',
      week_end: '2025-10-05',
      bucket_year_month: '2025-09',
    });
    const timeline2025 = makeTimeline({
      year: 2025,
      available_years: [2026, 2025],
      current_week_key: '2025-W52',
      months: [
        {
          year_month: '2025-12',
          label: 'December 2025',
          weeks: [
            {
              week_key: '2025-W52',
              week_start: '2025-12-22',
              week_end: '2025-12-28',
              bucket_year_month: '2025-12',
              expected_count: 3,
              submitted_count: 3,
              open_need_pi_count: 0,
              due_tag: null,
            },
          ],
        },
        {
          year_month: '2025-09',
          label: 'September 2025',
          weeks: [
            {
              week_key: '2025-W40',
              week_start: '2025-09-29',
              week_end: '2025-10-05',
              bucket_year_month: '2025-09',
              expected_count: 3,
              submitted_count: 3,
              open_need_pi_count: 0,
              due_tag: null,
            },
          ],
        },
      ],
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') {
        const yr = url.searchParams.get('year');
        if (yr === '2025') {
          if (fail2025) {
            return jsonResponse({ detail: '2025 timeline failed' }, { status: 500 });
          }
          return jsonResponse(timeline2025);
        }
        return jsonResponse(makeTimeline());
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overviewW51);
      if (url.pathname === '/api/v1/admin/weeks/2026-W50') return jsonResponse(overviewW50);
      if (url.pathname === '/api/v1/admin/weeks/2025-W40') return jsonResponse(overview2025W40);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    function DirectJumpButton() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate('/admin/reports/2025-W40')}>
          Jump to 2025-W40
        </button>
      );
    }

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AuthProvider>
          <DirectJumpButton />
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();
    const yearSelect = screen.getByRole('combobox', { name: /Select year/i });
    expect(yearSelect).toHaveValue('2026');

    // Switch to 2025 and fail -> dropdown stays on 2025 and shows inline error
    await user.selectOptions(yearSelect, '2025');
    expect(await screen.findByText(/2025 timeline failed/i)).toBeInTheDocument();
    expect(yearSelect).toHaveValue('2025');

    // Click back into an already-loaded 2026 week -> clears stale error and syncs dropdown to 2026
    await user.click(screen.getByRole('button', { name: /W50/i }));
    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
    expect(screen.queryByText(/2025 timeline failed/i)).not.toBeInTheDocument();
    expect(yearSelect).toHaveValue('2026');

    // Later direct route visit to /admin/reports/2025-W40 stays on Week 40 (no stale pending redirect to W52)
    fail2025 = false;
    await user.click(screen.getByRole('button', { name: 'Jump to 2025-W40' }));
    expect(await screen.findByRole('heading', { name: 'Week 40' })).toBeInTheDocument();
    expect(yearSelect).toHaveValue('2025');
    expect(screen.queryByRole('heading', { name: 'Week 52' })).not.toBeInTheDocument();
  });

  it('deduplicates Lab Summary titles and NEED_PI items, shows quiet earlier-week request link, and shows single Seen control plus edited-since-seen note (R09, R14)', async () => {
    const overviewW51 = makeWeekOverview({
      lab_summary: {
        week_key: '2026-W51',
        coverage_text: 'Based on 2 of 3 submitted reports',
        counts: {
          expected: 3,
          submitted: 2,
          on_track: 0,
          slow: 1,
          need_pi: 1,
          open_need_pi: 0,
          resolved_need_pi: 1,
          missing: 1,
        },
        attention_items: [
          {
            user_id: 'stu-zhao',
            user_name: 'Zhao Lei',
            report_id: 'rep-zhao',
            status: 'NEED_PI',
            request_resolved: false,
            summary_text: 'Need PI: Need approval to extend EEG recruitment.',
          },
          {
            user_id: 'stu-lin',
            user_name: 'Lin Wei',
            report_id: 'rep-lin',
            status: 'SLOW',
            request_resolved: false,
            summary_text: 'Slow: Waiting on calibration rig parts.',
          },
        ],
        project_activity: [
          {
            project_id: 'proj-1',
            project_title: 'Teacher Empathy Hyperscanning',
            contributors: ['Lin Wei'],
            contributor_ids: ['stu-lin'],
            stage_labels: ['3. Experiments'],
            update_count: 1,
            summary_text: 'Teacher Empathy Hyperscanning (Lin Wei): 1 update logged — 3. Experiments',
          },
        ],
      },
      earlier_open_requests: [
        {
          week_key: '2026-W50',
          week_start: '2026-12-07',
          week_end: '2026-12-13',
          open_count: 1,
          member_names: ['Zhao Lei'],
        },
      ],
      member_updates: [
        {
          ...makeWeekOverview().member_updates[0],
          report: {
            ...makeWeekOverview().member_updates[0].report,
            seen_by_admin: true,
            seen_by_name: 'Dr. Sun',
            edited_after_seen: true,
          },
        },
        {
          ...makeWeekOverview().member_updates[1],
          report: {
            ...makeWeekOverview().member_updates[1].report,
            status: 'SLOW',
          },
        },
        makeWeekOverview().member_updates[2],
      ],
    });
    const overviewW50 = makeWeekOverview({
      week_key: '2026-W50',
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      bucket_year_month: '2026-12',
      earlier_open_requests: [],
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(overviewW51);
      if (url.pathname === '/api/v1/admin/weeks/2026-W50') return jsonResponse(overviewW50);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    function LocationSpy() {
      const loc = useLocation();
      return <span data-testid="location-search">{loc.search}</span>;
    }

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/admin/reports/2026-W51?expand=stu-zhao']}>
        <AuthProvider>
          <LocationSpy />
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Member Updates' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent(/^$/));

    // No redundant Lab Summary / Needs Your Input cards
    expect(screen.queryByRole('heading', { name: 'Lab Summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Needs Your Input' })).not.toBeInTheDocument();

    // Project Updates card groups project title cleanly once
    const projectCard = screen.getByRole('heading', { name: 'Project Updates' }).closest('section');
    expect(within(projectCard).getAllByRole('link', { name: 'Occupational Burnout EEG' })).toHaveLength(1);

    // Single Seen toggle per row (no duplicate Mark Seen inside right peek panel) and edited-since-seen note
    const zhaoRow = document.getElementById('member-row-stu-zhao');
    const peekPanel = screen.getByRole('complementary', { name: 'Member report detail' });
    expect(zhaoRow).toHaveClass('scroll-mt-20');
    expect(within(peekPanel).getByText(/Edited since seen by Dr\. Sun/i)).toBeInTheDocument();
    expect(within(zhaoRow).getAllByRole('button', { name: /^(?:✓\s*)?Seen$/i })).toHaveLength(1);
    expect(within(peekPanel).queryByRole('button', { name: /Mark Seen/i })).not.toBeInTheDocument();

    // Active week dot is highlighted in the 4-week strip
    expect(within(peekPanel).getByRole('button', { name: /Zhao Lei W51:/i })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Quiet earlier-week unresolved request link navigates to /admin/reports/2026-W50
    expect(screen.getByText(/1 unresolved request from earlier weeks:/i)).toBeInTheDocument();
    const earlierLink = screen.getByRole('link', { name: /W50\s*→/ });
    expect(earlierLink).toHaveAttribute('href', '/admin/reports/2026-W50');
    await user.click(earlierLink);
    expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();
  });

  it('shows calm empty state on Draft / 0-submission weeks, disables empty replies with inline error, protects unsaved reply drafts, and uses honest in-app reminder copy (R14)', async () => {
    const draftTimeline = makeTimeline({
      current_week_key: '2026-W51',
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
              expected_count: 3,
              submitted_count: 0,
              open_need_pi_count: 0,
              due_tag: 'Draft',
            },
            {
              week_key: '2026-W51',
              week_start: '2026-12-14',
              week_end: '2026-12-20',
              bucket_year_month: '2026-12',
              expected_count: 3,
              submitted_count: 1,
              open_need_pi_count: 1,
              due_tag: null,
            },
          ],
        },
      ],
    });

    const draftOverview = makeWeekOverview({
      week_key: '2026-W52',
      week_start: '2026-12-21',
      week_end: '2026-12-27',
      lab_summary: {
        week_key: '2026-W52',
        coverage_text: 'Based on 0 of 3 submitted reports',
        counts: {
          expected: 3,
          submitted: 0,
          on_track: 0,
          slow: 0,
          need_pi: 0,
          open_need_pi: 0,
          resolved_need_pi: 0,
          missing: 3,
        },
        attention_items: [],
        project_activity: [],
      },
      earlier_open_requests: [],
      needs_your_input: [],
      member_updates: [
        {
          ...makeWeekOverview().member_updates[2],
          user_id: 'stu-li',
          user_name: 'Li Tao',
          has_reminder: false,
        },
      ],
    });

    const activeOverview = makeWeekOverview({
      earlier_open_requests: [],
      member_updates: [
        makeWeekOverview().member_updates[0],
        {
          ...makeWeekOverview().member_updates[2],
          user_id: 'stu-li',
          user_name: 'Li Tao',
          has_reminder: true,
          reminded_at: '2026-12-18T08:00:00Z',
        },
        {
          ...makeWeekOverview().member_updates[2],
          user_id: 'stu-chen',
          user_name: 'Chen Yu',
          email: 'chen.yu@zjnu.edu.cn',
          has_reminder: false,
          reminded_at: null,
        },
      ],
    });

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(draftTimeline);
      if (url.pathname === '/api/v1/admin/weeks/2026-W52') return jsonResponse(draftOverview);
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(activeOverview);
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/feedback' && method === 'POST') {
        return jsonResponse({ detail: 'Reply rejected by server' }, { status: 500 });
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51/remind' && method === 'POST') {
        return jsonResponse({
          week_key: '2026-W51',
          reminded_user_ids: ['stu-chen'],
          already_reminded_user_ids: ['stu-li'],
          skipped_submitted_user_ids: [],
          count_created: 1,
        });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports/2026-W52']);

    // Draft / 0-submission week shows calm empty state and hides Not reported yet & Remind buttons
    expect(await screen.findByText(/Draft week — submissions aren't open yet\./i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Not reported yet/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remind/i })).not.toBeInTheDocument();

    // Navigate to active W51 week
    await user.click(await screen.findByRole('button', { name: /W51/i }));
    await screen.findByRole('heading', { name: 'Week 51' });

    // Honest in-app reminder copy lives in a hover/focus tooltip on Remind All, not cluttering the header
    const remindAllBtn = screen.getByRole('button', { name: 'Remind All (1)' });
    const tooltipId = remindAllBtn.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();
    const tooltipEl = document.getElementById(tooltipId);
    expect(tooltipEl).toHaveAttribute('role', 'tooltip');
    expect(tooltipEl).toHaveTextContent('In-app reminders only — no email or WeChat message is sent.');
    const liRow = document.getElementById('member-row-stu-li');
    expect(within(liRow).getByRole('button', { name: /In-app reminder sent/i })).toBeDisabled();
    const chenRow = document.getElementById('member-row-stu-chen');
    expect(within(chenRow).getByRole('button', { name: 'Remind (in-app)' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Remind All (1)' }));
    expect(await screen.findByText('All missing reminded')).toBeInTheDocument();
    expect(within(chenRow).getByRole('button', { name: /In-app reminder sent/i })).toBeDisabled();

    // Click Zhao Lei row -> opens right peek panel; Send Reply / Reply & Resolve disabled when draft is empty; inline error renders below textarea
    const zhaoRow = document.getElementById('member-row-stu-zhao');
    await user.click(within(zhaoRow).getByRole('button', { name: /Zhao Lei/i }));
    const peekPanel = screen.getByRole('complementary', { name: 'Member report detail' });
    expect(within(peekPanel).getByRole('button', { name: 'Send Reply' })).toBeDisabled();
    expect(within(peekPanel).getByRole('button', { name: 'Reply & Resolve' })).toBeDisabled();

    const replyBox = within(peekPanel).getByPlaceholderText(/Write a short note to Zhao Lei/i);
    await user.type(replyBox, 'Draft note to Zhao');

    // beforeunload warns while reply draft is non-empty
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    await user.click(within(peekPanel).getByRole('button', { name: 'Send Reply' }));
    expect(await within(peekPanel).findByRole('alert')).toHaveTextContent(/Reply rejected by server/i);
  });

  it('refines Analytics with dash for zero expected, Not expected legend, non-color markers, clickable week headers, and clear 4-week project units (R13, R17)', async () => {
    let emptyMode = false;
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/analytics') {
        if (emptyMode) {
          return jsonResponse({
            weeks_window: 8,
            avg_submitted: 0,
            avg_expected: 0,
            avg_submission_rate: 0,
            weeks: [],
            matrix: [],
            active_projects: [],
          });
        }
        return jsonResponse({
          weeks_window: 8,
          avg_submitted: 1.5,
          avg_expected: 2.0,
          avg_submission_rate: 75,
          weeks: [
            { week_key: '2026-W50', week_start: '2026-12-07', week_end: '2026-12-13', expected_count: 1, submitted_count: 1 },
            { week_key: '2026-W51', week_start: '2026-12-14', week_end: '2026-12-20', expected_count: 1, submitted_count: 1 },
          ],
          matrix: [
            {
              user_id: 'stu-zhao',
              user_name: 'Zhao Lei',
              avatar_url: null,
              is_active: true,
              degree_track: 'PhD',
              cohort_year: 2029,
              cells: [
                { week_key: '2026-W50', expected: true, submitted: true, status: 'ON_TRACK', request_resolved: false, report_id: 'r0' },
                { week_key: '2026-W51', expected: true, submitted: true, status: 'SLOW', request_resolved: false, report_id: 'r1' },
              ],
            },
            {
              user_id: 'stu-new',
              user_name: 'Song Mei',
              avatar_url: null,
              is_active: true,
              degree_track: 'Master',
              cohort_year: 2029,
              cells: [
                { week_key: '2026-W50', expected: false, submitted: false, status: null, request_resolved: false, report_id: null },
                { week_key: '2026-W51', expected: false, submitted: false, status: null, request_resolved: false, report_id: null },
              ],
            },
          ],
          active_projects: [
            {
              project_id: 'proj-1',
              title: 'Teacher Empathy Hyperscanning',
              lead_names: 'Lin Wei',
              active_stage_label: '3. Experiments',
              progress_value: 65,
              direct_update_count_4w: 2,
              latest_contributor: 'Chen Yu',
              latest_week_key: '2026-W51',
              member_count: 2,
            },
          ],
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const { unmount } = renderApp(['/admin/analytics']);
    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();

    // Capped at max-w-5xl with sticky Member header
    const memberHeader = await screen.findByRole('columnheader', { name: 'Member' });
    expect(memberHeader).toHaveClass('sticky', 'left-0');
    expect(screen.getByRole('heading', { name: 'Analytics' }).closest('.max-w-5xl')).not.toBeNull();

    // Zero expected renders "—" (never "0 / 2" or "0 / 8")
    const songRow = screen.getByText('Song Mei').closest('tr');
    const songCells = within(songRow).getAllByRole('cell');
    expect(songCells[songCells.length - 1]).toHaveTextContent('—');
    expect(songRow.textContent).not.toMatch(/0\s*\/\s*\d+/);

    // Legend includes Not expected and status markers use inline SVGs
    expect(screen.getByText('Not expected')).toBeInTheDocument();
    const zhaoSlowBtn = screen.getByRole('button', { name: /Zhao Lei · W51: Slow/i });
    expect(zhaoSlowBtn.querySelector('svg')).not.toBeNull();

    // Clickable week headers link to /admin/reports/:wk with date tooltip
    const w51HeaderLink = screen.getByRole('link', { name: 'W51' });
    expect(w51HeaderLink).toHaveAttribute('href', '/admin/reports/2026-W51');
    expect(w51HeaderLink.getAttribute('title')).toMatch(/Dec 14/i);

    // Active Projects shows "Last 4 weeks" label and "2 updates · W51" unit
    const projectsCard = screen.getByText('Active Projects').closest('section');
    expect(within(projectsCard).getByText('Last 4 weeks')).toBeInTheDocument();
    expect(within(projectsCard).getByText('2 updates · W51')).toBeInTheDocument();
    expect(within(projectsCard).queryByText(/Updated W51 \(2\)/)).not.toBeInTheDocument();

    unmount();
    emptyMode = true;
    renderApp(['/admin/analytics']);
    expect(await screen.findByRole('link', { name: /Manage members in Lab Settings/i })).toHaveAttribute(
      'href',
      '/admin/settings',
    );
    expect(screen.getByRole('link', { name: /Open Projects/i })).toHaveAttribute(
      'href',
      '/admin/projects',
    );
  });

  it('renders chronological Overall Progress in Admin MonthlyRollupView without duplicate week-links row above Weekly Breakdown (R12)', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/months/2026-12') {
        return jsonResponse({
          year_month: '2026-12',
          label: 'December 2026',
          week_keys: ['2026-W50', '2026-W51'],
          average_submission_rate: 1.0,
          average_submitted: 2.0,
          average_expected: 2.0,
          counts: { expected: 4, submitted: 4, on_track: 4, slow: 0, need_pi: 0, open_need_pi: 0, resolved_need_pi: 0, missing: 0 },
          weeks: [
            { week_key: '2026-W50', expected_count: 2, submitted_count: 2, on_track: 2, slow: 0, need_pi: 0, missing: 0 },
            { week_key: '2026-W51', expected_count: 2, submitted_count: 2, on_track: 2, slow: 0, need_pi: 0, missing: 0 },
          ],
          overall_updates: [
            {
              report_id: 'rep-w51',
              week_key: '2026-W51',
              week_start: '2026-12-14',
              week_end: '2026-12-20',
              user_id: 'stu-lin',
              user_name: 'Lin Wei',
              status: 'ON_TRACK',
              request_resolved: false,
              overall_text: 'Ran group-level FDR correction.',
            },
            {
              report_id: 'rep-w50',
              week_key: '2026-W50',
              week_start: '2026-12-07',
              week_end: '2026-12-13',
              user_id: 'stu-zhao',
              user_name: 'Zhao Lei',
              status: 'ON_TRACK',
              request_resolved: false,
              overall_text: 'Prepared EEG recruitment scripts.',
            },
          ],
          project_updates: [],
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/months/2026-12']);
    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument();

    // Duplicate week-links row removed from Monthly Summary card
    const summaryCard = screen.getByRole('heading', { name: 'Monthly Summary' }).closest('section');
    expect(within(summaryCard).queryByRole('link', { name: 'W50' })).not.toBeInTheDocument();
    expect(within(summaryCard).queryByRole('link', { name: 'W51' })).not.toBeInTheDocument();

    // Chronological Overall Progress section renders W50 before W51
    const overallSection = screen.getByRole('heading', { name: 'Overall Progress' }).closest('section');
    const items = within(overallSection).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Prepared EEG recruitment scripts.');
    expect(items[1]).toHaveTextContent('Ran group-level FDR correction.');

    // Honest section heading (no "Key Milestones &")
    expect(screen.queryByRole('heading', { name: /Key Milestones/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Project Updates' })).toBeInTheDocument();
  });

  it('shows early submitted report on a Draft week while keeping Remind and Remind All hidden', async () => {
    const draftTimeline = makeTimeline({
      current_week_key: '2026-W51',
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
              expected_count: 2,
              submitted_count: 1,
              open_need_pi_count: 0,
              due_tag: 'Draft',
            },
          ],
        },
      ],
    });

    const draftWithEarlySubmission = makeWeekOverview({
      week_key: '2026-W52',
      week_start: '2026-12-21',
      week_end: '2026-12-27',
      lab_summary: {
        week_key: '2026-W52',
        coverage_text: 'Based on 1 of 2 submitted reports',
        counts: {
          expected: 2,
          submitted: 1,
          on_track: 1,
          slow: 0,
          need_pi: 0,
          open_need_pi: 0,
          resolved_need_pi: 0,
          missing: 1,
        },
        attention_items: [],
        project_activity: [],
      },
      earlier_open_requests: [],
      needs_your_input: [],
      member_updates: [
        {
          ...makeWeekOverview().member_updates[1],
          report: {
            ...makeWeekOverview().member_updates[1].report,
            id: 'rep-lin-early',
            week_key: '2026-W52',
            overall_text: 'Submitted early ahead of conference travel.',
          },
        },
        {
          ...makeWeekOverview().member_updates[2],
          user_id: 'stu-li',
          user_name: 'Li Tao',
          has_reminder: false,
        },
      ],
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(draftTimeline);
      if (url.pathname === '/api/v1/admin/weeks/2026-W52') return jsonResponse(draftWithEarlySubmission);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/reports/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    expect(await within(screen.getByRole('main')).findByText('Draft')).toBeInTheDocument();

    const memberSection = screen.getByRole('heading', { name: 'Member Updates' }).closest('section');
    expect(within(memberSection).getByText('Lin Wei')).toBeInTheDocument();
    expect(within(memberSection).getByText('On Track')).toBeInTheDocument();
    expect(
      within(memberSection).getByText('Submitted early ahead of conference travel.'),
    ).toBeInTheDocument();
    expect(
      within(memberSection).queryByText(/No submissions yet for this upcoming week/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Not reported yet/i })).not.toBeInTheDocument();
    expect(within(memberSection).queryByRole('button', { name: /Remind/i })).not.toBeInTheDocument();
  });

  it('labels optional submitted Analytics cells with their actual status instead of Not expected', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/analytics') {
        return jsonResponse({
          weeks_window: 8,
          avg_submitted: 0,
          avg_expected: 0,
          avg_submission_rate: 0,
          weeks: [
            { week_key: '2026-W50', week_start: '2026-12-07', week_end: '2026-12-13', expected_count: 0, submitted_count: 0 },
            { week_key: '2026-W51', week_start: '2026-12-14', week_end: '2026-12-20', expected_count: 0, submitted_count: 1 },
          ],
          matrix: [
            {
              user_id: 'stu-opt',
              user_name: 'Song Mei',
              avatar_url: null,
              is_active: true,
              degree_track: 'Master',
              cohort_year: 2029,
              cells: [
                { week_key: '2026-W50', expected: false, submitted: false, status: null, request_resolved: false, report_id: null },
                { week_key: '2026-W51', expected: false, submitted: true, status: 'ON_TRACK', request_resolved: false, report_id: 'rep-opt' },
              ],
            },
          ],
          active_projects: [],
        });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/analytics']);
    await screen.findByRole('columnheader', { name: 'Member' });

    const songRow = screen.getByText('Song Mei').closest('tr');
    const notExpectedCell = within(songRow).getByTitle('Song Mei · W50: Not expected');
    expect(notExpectedCell).toHaveTextContent('—');

    const backfillBtn = within(songRow).getByRole('button', { name: 'Song Mei · W51: On Track' });
    expect(backfillBtn).toHaveAttribute('title', 'Song Mei · W51: On Track');
    expect(backfillBtn.getAttribute('aria-label')).not.toMatch(/Not expected/i);
    expect(backfillBtn.getAttribute('title')).not.toMatch(/Not expected/i);

    const cells = within(songRow).getAllByRole('cell');
    expect(cells[cells.length - 1]).toHaveTextContent('—');
    expect(cells[cells.length - 1]).toHaveAttribute('title', '1 submitted (none expected)');
  });

  it('opens TempPasswordModal immediately even when follow-up roster refresh fails after createUser (R05)', async () => {
    let getUsersCalls = 0;

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users' && method === 'GET') {
        getUsersCalls += 1;
        if (getUsersCalls === 1) return jsonResponse(ROSTER_USERS);
        return jsonResponse({ detail: 'Roster refresh timed out' }, { status: 500 });
      }
      if (url.pathname === '/api/v1/admin/users' && method === 'POST') {
        const body = JSON.parse(init.body);
        return jsonResponse(
          {
            user: {
              id: 'stu-new',
              ...body,
              avatar_url: null,
              is_active: true,
              participates_in_reports: true,
              must_change_password: true,
              password_updated_at: null,
              joined_at: '2026-12-30T00:00:00Z',
              deactivated_at: null,
            },
            temp_password: 'TempSafe!99',
          },
          { status: 201 },
        );
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/settings']);

    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Invite Member' }));
    await user.type(screen.getByLabelText('Full Name'), 'Song Mei');
    await user.type(screen.getByLabelText('School Email'), 'song.mei@zjnu.edu.cn');
    await user.click(screen.getByRole('button', { name: 'Create Invite' }));

    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('TempSafe!99')).toBeInTheDocument();
    expect(within(modal).getByText(/Song Mei/)).toBeInTheDocument();
    expect(screen.getByText(/Roster refresh timed out/i)).toBeInTheDocument();
    expect(screen.queryByText(/Unable to add lab member/i)).not.toBeInTheDocument();

    // Closing without copying triggers confirmation step inside modal
    await user.click(within(modal).getByRole('button', { name: 'Done' }));
    expect(within(modal).getByText(/not been copied yet/i)).toBeInTheDocument();
    await user.click(within(modal).getByRole('button', { name: 'Close Without Copying' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('guards Deactivate and Reset Password with ConfirmDialog, collapses Add Lab Member, edits member inline, and derives dynamic yearOptions (R04, R20)', async () => {
    let users = [
      makeAdmin(),
      {
        ...ROSTER_USERS[1],
        id: 'stu-zhao',
        name: 'Zhao Lei',
        enrolled_year: 2025,
        cohort_year: 2029,
        degree_track: 'PhD',
      },
      {
        ...ROSTER_USERS[2],
        id: 'stu-early',
        name: 'Han Lu',
        email: 'han.lu@zjnu.edu.cn',
        enrolled_year: 2021,
        cohort_year: 2025,
        degree_track: 'Master',
      },
    ];
    const patchCalls = [];
    const resetCalls = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();

      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users' && method === 'GET') {
        return jsonResponse(users);
      }
      if (url.pathname === '/api/v1/admin/users/stu-zhao' && method === 'PATCH') {
        const body = JSON.parse(init.body);
        patchCalls.push(body);
        const updated = { ...users.find((u) => u.id === 'stu-zhao'), ...body };
        users = users.map((u) => (u.id === 'stu-zhao' ? updated : u));
        return jsonResponse(updated);
      }
      if (url.pathname === '/api/v1/admin/users/stu-zhao/reset-password' && method === 'POST') {
        resetCalls.push('stu-zhao');
        return jsonResponse({
          user_id: 'stu-zhao',
          temp_password: 'TempConfirmed#42',
          must_change_password: true,
        });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/settings']);

    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();

    // Invite Lab Member starts collapsed behind + Invite Member
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Invite Member' })).toBeInTheDocument();

    // yearOptions derives strictly from loaded users (no hardcoded 2023/2024/2026)
    const yearSelect = screen.getByRole('combobox', { name: /Filter by year/i });
    const yearOptionLabels = within(yearSelect).getAllByRole('option').map((o) => o.textContent);
    expect(yearOptionLabels).toEqual(['All Years', '2025', '2021']);

    // Dedicated summary cards replace inline count; row omits redundant ● Active bullet badge
    expect(screen.getByText('Active Members')).toBeInTheDocument();
    expect(screen.getByText('Alumni')).toBeInTheDocument();
    const zhaoRow = document.getElementById('lab-member-stu-zhao');
    expect(within(zhaoRow).queryByText(/● Active/)).not.toBeInTheDocument();

    // Reset Password opens ConfirmDialog naming member and session revocation before API call
    await user.click(within(zhaoRow).getByRole('button', { name: 'Reset Password' }));
    const resetConfirm = await screen.findByRole('dialog');
    expect(resetConfirm.textContent).toMatch(/Zhao Lei/);
    expect(resetConfirm.textContent).toMatch(/revoke.*session/i);
    expect(resetCalls).toHaveLength(0);
    await user.click(within(resetConfirm).getByRole('button', { name: 'Cancel' }));
    expect(resetCalls).toHaveLength(0);

    await user.click(within(zhaoRow).getByRole('button', { name: 'Reset Password' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset Password' }));
    await waitFor(() => expect(resetCalls).toEqual(['stu-zhao']));
    const tempModal = await screen.findByRole('dialog');
    expect(within(tempModal).getByText('TempConfirmed#42')).toBeInTheDocument();
    await user.click(within(tempModal).getByRole('button', { name: 'Done' }));
    await user.click(within(tempModal).getByRole('button', { name: 'Close Without Copying' }));

    // Edit opens MemberEditModal and updates degree_track and enrolled_year via adminApi.updateUser
    await user.click(within(zhaoRow).getByRole('button', { name: 'Edit' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Edit Member' });
    const degreeInput = within(editDialog).getByLabelText('Degree Track');
    const enrolledInput = within(editDialog).getByLabelText('Enrollment Year');
    await user.clear(degreeInput);
    await user.type(degreeInput, 'PhD Candidate');
    await user.clear(enrolledInput);
    await user.type(enrolledInput, '2024');
    await user.click(within(editDialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(patchCalls[0]).toMatchObject({ degree_track: 'PhD Candidate', enrolled_year: 2024 }),
    );
    expect(await within(zhaoRow).findByText(/PhD Candidate/)).toBeInTheDocument();

    // Deactivate opens ConfirmDialog naming member and session revocation before API call
    await user.click(within(zhaoRow).getByRole('button', { name: 'Deactivate' }));
    const deactConfirm = await screen.findByRole('dialog');
    expect(deactConfirm.textContent).toMatch(/Zhao Lei/);
    expect(deactConfirm.textContent).toMatch(/revoke.*session/i);
    expect(patchCalls).toHaveLength(1);
    await user.click(within(deactConfirm).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(patchCalls[1]).toEqual({ is_active: false }));
  });

  it('uses stage-led progress without slider, direct-manipulation stage cards, read-only COMPLETED default, grouped Team & Recent Notes, and direction URLs (R10, R11, R18)', async () => {
    const richActive = {
      ...ACTIVE_PROJ_1,
      progress_value: 40,
      stages: [
        { id: 'st-1', project_id: 'proj-1', position: 0, name: '1. Lit Review', timeframe_label: 'Sep 2026', status: 'DONE' },
        { id: 'st-2', project_id: 'proj-1', position: 1, name: '2. Data Collection', timeframe_label: 'Dec 2026', status: 'PLANNED' },
      ],
      explicit_updates: [
        {
          id: 'exp-1',
          kind: 'project_update',
          label: '1. Lit Review',
          body_text: 'Finished PRISMA screening log.',
          author_id: 'stu-chen',
          author_name: 'Chen Yu',
          author_avatar_url: null,
          report_id: 'rep-chen',
          week_key: '2026-W53',
          week_start: '2026-12-28',
          week_year: 2026,
          stage_id: 'st-1',
          stage_label: '1. Lit Review',
          share_with_teammates: null,
          created_at: '2026-12-30T08:00:00Z',
        },
      ],
      general_context: [
        {
          id: 'gen-1',
          kind: 'overall_progress',
          label: 'Overall Progress',
          body_text: 'Preprocessed general lab EEG queue.',
          author_id: 'stu-lin',
          author_name: 'Lin Wei',
          author_avatar_url: null,
          report_id: 'rep-lin',
          week_key: '2026-W52',
          week_start: '2026-12-21',
          week_year: 2026,
          stage_id: null,
          stage_label: null,
          share_with_teammates: true,
          created_at: '2026-12-24T08:00:00Z',
        },
      ],
      has_more_explicit: true,
      has_more_general: false,
    };
    const dir2 = {
      ...OPEN_DIR,
      id: 'dir-2',
      title: 'Sleep Deprivation & Empathy Study',
      visibility: 'PRIVATE',
      interest_count: 0,
      interests: [],
    };
    const getDetailCalls = [];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') {
        return jsonResponse([
          ...ROSTER_USERS.filter((u) => u.is_active),
          {
            id: 'stu-zhou',
            email: 'zhou.min@zjnu.edu.cn',
            name: 'Zhou Min',
            role: 'STUDENT',
            is_active: true,
          },
        ]);
      }
      if (url.pathname === '/api/v1/projects' && method === 'GET') return jsonResponse([richActive, DONE_PROJ]);
      if (url.pathname === '/api/v1/directions' && method === 'GET') return jsonResponse([OPEN_DIR, dir2]);
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'GET') {
        getDetailCalls.push(url.search);
        return jsonResponse(richActive);
      }
      if (url.pathname === '/api/v1/projects/proj-done' && method === 'GET') {
        return jsonResponse(DONE_PROJ);
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    function LocationSpy() {
      const loc = useLocation();
      return <span data-testid="loc-full">{`${loc.pathname}${loc.search}`}</span>;
    }

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/projects/proj-1']}>
        <AuthProvider>
          <LocationSpy />
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    // No manual range slider (R10)
    expect(within(main).queryByRole('slider')).not.toBeInTheDocument();

    // Segmented progress bar renders one segment per stage with matching status
    const progressBar = within(main).getByRole('progressbar', { name: 'Teacher Empathy Hyperscanning progress' });
    expect(
      Array.from(progressBar.querySelectorAll('[data-stage-segment]')).map((el) => el.getAttribute('data-stage-status')),
    ).toEqual(['DONE', 'PLANNED']);

    // Direct-manipulation stages without "Edit stages" toggle
    expect(within(main).queryByRole('button', { name: 'Edit stages' })).not.toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '1. Lit Review' })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: /1\. Lit Review status: Done/i })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: 'Reorder 1. Lit Review' })).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '+ Add stage' })).toBeInTheDocument();
    // Clicking "+ Add stage" opens an inline editable row right at the bottom; Escape closes it
    await user.click(within(main).getByRole('button', { name: '+ Add stage' }));
    expect(within(main).getByLabelText('New stage name')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(within(main).getByRole('button', { name: '+ Add stage' })).toBeInTheDocument();

    // Team & Recent Notes shows explicit project updates only (no general context or member-count note)
    const expSection = within(main).getByRole('heading', { name: /Project Updates/i }).closest('div').parentElement;
    expect(within(expSection).getByText('Finished PRISMA screening log.')).toBeInTheDocument();
    const expLink = within(expSection).getByRole('link', { name: /Dec 2026 · W53/i });
    expect(expLink).toHaveAttribute('href', '/admin/reports/2026-W53?expand=stu-chen');
    expect(within(main).queryByText(/General Context/i)).not.toBeInTheDocument();
    expect(within(main).queryByText('Preprocessed general lab EEG queue.')).not.toBeInTheDocument();
    expect(within(main).queryByText(/lab members? on this project/i)).not.toBeInTheDocument();
    await user.click(within(main).getByRole('button', { name: /Load older notes/i }));
    await waitFor(() => expect(getDetailCalls.some((q) => q.includes('notes_limit=40'))).toBe(true));

    // Invite picker groups Students and Admins via <optgroup>
    await user.click(within(main).getByRole('button', { name: '+ Invite Collaborator' }));
    const inviteSelect = within(main).getByLabelText('Select collaborator');
    const inviteGroups = Array.from(inviteSelect.querySelectorAll('optgroup')).map((g) => g.label);
    expect(inviteGroups).toEqual(['Students', 'Admins']);
    // Dirty-draft guard prompts before discarding selected collaborator draft
    await user.selectOptions(inviteSelect, 'stu-zhao');
    await user.click(screen.getByRole('button', { name: /Done \(1\)/i }));
    const discardDialog = await screen.findByRole('dialog');
    expect(discardDialog.textContent).toMatch(/unsaved/i);
    await user.click(within(discardDialog).getByRole('button', { name: 'Cancel' }));
    expect(within(main).getByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    // COMPLETED project defaults to read-only with Reopen (after confirming discard)
    await user.click(screen.getByRole('button', { name: /Done \(1\)/i }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard & Switch' }));
    expect(await within(main).findByRole('heading', { name: 'Preservice Empathy Meta-Analysis' })).toBeInTheDocument();
    expect(within(main).getByText('Read-only')).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    expect(within(main).queryByRole('button', { name: '+ Add stage' })).not.toBeInTheDocument();
    expect(within(main).queryByRole('button', { name: /Reorder /i })).not.toBeInTheDocument();
    expect(within(main).queryByRole('button', { name: '+ Add Reference' })).not.toBeInTheDocument();

    // Directions tab encodes ?tab=directions&direction=<id>, groups Interested students first in Promote lead picker, and standardizes "Only me"
    await user.click(screen.getByRole('button', { name: /Directions \(2\)/i }));
    expect(await within(main).findByRole('heading', { name: 'Novice Teacher Emotional Regulation (fNIRS)' })).toBeInTheDocument();
    const leadSelect = within(main).getByLabelText(/Project lead/i);
    const leadGroups = Array.from(leadSelect.querySelectorAll('optgroup')).map((g) => g.label);
    expect(leadGroups[0]).toBe('Interested students');
    const dir2Card = screen.getByRole('button', { name: /Sleep Deprivation & Empathy Study/i });
    expect(within(dir2Card).getByText('Only me')).toBeInTheDocument();
    expect(within(dir2Card).queryByText('Private')).not.toBeInTheDocument();
    await user.click(dir2Card);
    await waitFor(() =>
      expect(screen.getByTestId('loc-full')).toHaveTextContent('/admin/projects?tab=directions&direction=dir-2'),
    );

    // Reloading directly at ?tab=directions&direction=dir-2 restores selection
    unmount();
    renderApp(['/admin/projects?tab=directions&direction=dir-2']);
    const reloadedMain = await screen.findByRole('main');
    expect(
      await within(reloadedMain).findByRole('heading', { name: 'Sleep Deprivation & Empathy Study' }),
    ).toBeInTheDocument();
  });

  it('keeps TempPasswordModal focus stable when async roster refresh settles and restores focus to opener on close', async () => {
    let getUsersCalls = 0;
    let resolveRefresh;
    const refreshPromise = new Promise((resolve) => {
      resolveRefresh = resolve;
    });
    const refreshedUsers = [
      ...ROSTER_USERS,
      {
        id: 'stu-new',
        email: 'song.mei@zjnu.edu.cn',
        name: 'Song Mei',
        avatar_url: null,
        role: 'STUDENT',
        is_active: true,
        participates_in_reports: true,
        enrolled_year: 2026,
        cohort_year: 2030,
        degree_track: 'PhD',
        must_change_password: true,
        password_updated_at: null,
        joined_at: '2026-12-30T00:00:00Z',
        deactivated_at: null,
      },
    ];

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users' && method === 'GET') {
        getUsersCalls += 1;
        if (getUsersCalls === 1) return jsonResponse(ROSTER_USERS);
        await refreshPromise;
        return jsonResponse(refreshedUsers);
      }
      if (url.pathname === '/api/v1/admin/users' && method === 'POST') {
        return jsonResponse({ user: refreshedUsers[4], temp_password: 'TempFocus!88' }, { status: 201 });
      }
      if (url.pathname === '/api/v1/admin/users/stu-zhao/reset-password' && method === 'POST') {
        return jsonResponse({ user_id: 'stu-zhao', temp_password: 'TempRestore!77', must_change_password: true });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/settings']);

    expect(await screen.findByText('Zhao Lei')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Invite Member' }));
    await user.type(screen.getByLabelText('Full Name'), 'Song Mei');
    await user.type(screen.getByLabelText('School Email'), 'song.mei@zjnu.edu.cn');
    await user.click(screen.getByRole('button', { name: 'Create Invite' }));

    const modal = await screen.findByRole('dialog');
    const copyMsgBtn = within(modal).getByRole('button', { name: 'Copy login message' });
    copyMsgBtn.focus();
    expect(copyMsgBtn).toHaveFocus();

    // Settling async roster refresh re-renders LabSettingsPage; focus must NOT jump back to Copy
    resolveRefresh();
    expect(await screen.findByText('Song Mei')).toBeInTheDocument();
    expect(copyMsgBtn).toHaveFocus();

    await user.click(within(modal).getByRole('button', { name: 'Done' }));
    await user.click(within(modal).getByRole('button', { name: 'Close Without Copying' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Closing TempPasswordModal opened via Reset Password restores focus to the opener button
    const zhaoRow = document.getElementById('lab-member-stu-zhao');
    const resetOpener = within(zhaoRow).getByRole('button', { name: 'Reset Password' });
    resetOpener.focus();
    await user.click(resetOpener);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset Password' }));
    const resetModal = await screen.findByRole('dialog');
    expect(within(resetModal).getByText('TempRestore!77')).toBeInTheDocument();
    await user.click(within(resetModal).getByRole('button', { name: 'Done' }));
    await user.click(within(resetModal).getByRole('button', { name: 'Close Without Copying' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(resetOpener).toHaveFocus();
  });

  it('keeps ProjectsManager detail intact on inline load-more notes error and ignores stale responses after switching projects', async () => {
    const proj1More = {
      ...ACTIVE_PROJ_1,
      explicit_updates: [
        {
          id: 'exp-p1',
          kind: 'project_update',
          label: '3. Experiments',
          body_text: 'Initial proj-1 update.',
          author_id: 'stu-chen',
          author_name: 'Chen Yu',
          author_avatar_url: null,
          report_id: 'rep-1',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_year: 2026,
          stage_id: 'st-1',
          stage_label: '3. Experiments',
          share_with_teammates: null,
          created_at: '2026-12-19T08:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: true,
      has_more_general: false,
    };
    const proj2Notes = {
      ...ACTIVE_PROJ_EMPTY,
      explicit_updates: [
        {
          id: 'exp-p2',
          kind: 'project_update',
          label: '1. Proposal',
          body_text: 'Proj 2 explicit note.',
          author_id: 'admin-1',
          author_name: 'Dr. Sun',
          author_avatar_url: null,
          report_id: 'rep-2',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_year: 2026,
          stage_id: 'st-1',
          stage_label: '1. Proposal',
          share_with_teammates: null,
          created_at: '2026-12-19T09:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: false,
      has_more_general: false,
    };

    let proj1LoadMoreAttempt = 0;
    let resolveStaleProj1;
    const stalePromise = new Promise((resolve) => {
      resolveStaleProj1 = resolve;
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') return jsonResponse(ROSTER_USERS.filter((u) => u.is_active));
      if (url.pathname === '/api/v1/projects') return jsonResponse([proj1More, proj2Notes]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects/proj-1') {
        if (url.searchParams.get('notes_limit') === '40') {
          proj1LoadMoreAttempt += 1;
          if (proj1LoadMoreAttempt === 1) {
            return jsonResponse({ detail: 'Notes service temporarily down' }, { status: 500 });
          }
          await stalePromise;
          return jsonResponse({
            ...proj1More,
            explicit_updates: [
              ...proj1More.explicit_updates,
              {
                ...proj1More.explicit_updates[0],
                id: 'exp-stale',
                body_text: 'Stale note from proj-1',
              },
            ],
            has_more_explicit: false,
          });
        }
        return jsonResponse(proj1More);
      }
      if (url.pathname === '/api/v1/projects/proj-empty') return jsonResponse(proj2Notes);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);

    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    // First load-more fails: inline error inside Team & Recent Notes, project detail stays intact
    await user.click(within(main).getByRole('button', { name: 'Load older notes' }));
    const teamCard = within(main).getByRole('heading', { name: 'Team & Recent Notes' }).closest('section');
    expect(await within(teamCard).findByRole('alert')).toHaveTextContent('Notes service temporarily down');
    expect(within(main).getByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();
    expect(within(teamCard).getByRole('button', { name: 'Load older notes' })).toBeEnabled();

    // Start second load-more, switch to proj-empty before it resolves, then resolve stale response
    await user.click(within(teamCard).getByRole('button', { name: 'Load older notes' }));
    await user.click(screen.getByRole('button', { name: /Classroom Prosody Pilot/i }));
    expect(await within(main).findByRole('heading', { name: 'Classroom Prosody Pilot' })).toBeInTheDocument();
    expect(within(main).getByText('Proj 2 explicit note.')).toBeInTheDocument();

    resolveStaleProj1();
    await Promise.resolve();
    await Promise.resolve();
    expect(within(main).getByRole('heading', { name: 'Classroom Prosody Pilot' })).toBeInTheDocument();
    expect(within(main).getByText('Proj 2 explicit note.')).toBeInTheDocument();
    expect(within(main).queryByText('Stale note from proj-1')).not.toBeInTheDocument();
  });

  it('clamps ProjectsManager notes pagination at 500 and hides Load older notes with a quiet cap notice', async () => {
    const projMany = {
      ...ACTIVE_PROJ_1,
      explicit_updates: [
        {
          id: 'exp-cap-1',
          kind: 'project_update',
          label: '3. Experiments',
          body_text: 'Latest admin project note.',
          author_id: 'stu-zhao',
          author_name: 'Zhao Lei',
          author_avatar_url: null,
          report_id: 'rep-1',
          week_key: '2026-W51',
          week_start: '2026-12-14',
          week_year: 2026,
          stage_id: 'st-1',
          stage_label: '3. Experiments',
          share_with_teammates: null,
          created_at: '2026-12-19T08:00:00Z',
        },
      ],
      general_context: [],
      has_more_explicit: true,
      has_more_general: false,
    };

    const requestedLimits = [];
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') return jsonResponse(ROSTER_USERS.filter((u) => u.is_active));
      if (url.pathname === '/api/v1/projects') return jsonResponse([projMany]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects/proj-1') {
        if (url.searchParams.get('notes_limit')) {
          requestedLimits.push(Number(url.searchParams.get('notes_limit')));
        }
        return jsonResponse(projMany);
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);

    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Teacher Empathy Hyperscanning' })).toBeInTheDocument();

    for (let expected = 40; expected <= 500; expected += 20) {
      await user.click(within(main).getByRole('button', { name: 'Load older notes' }));
      await waitFor(() => expect(requestedLimits).toContain(expected));
    }

    expect(requestedLimits).toContain(120);
    expect(requestedLimits[requestedLimits.length - 1]).toBe(500);
    expect(within(main).queryByRole('button', { name: 'Load older notes' })).not.toBeInTheDocument();
    expect(within(main).getByText('Showing the latest 500 notes')).toBeInTheDocument();
  });

  it('resets tab to Active and closes New Direction form on browser Back to bare /admin/projects', async () => {
    function BackControl() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate(-1)}>
          Test Browser Back
        </button>
      );
    }

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') return jsonResponse(ROSTER_USERS.filter((u) => u.is_active));
      if (url.pathname === '/api/v1/projects') return jsonResponse([ACTIVE_PROJ_1]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([OPEN_DIR]);
      if (url.pathname === '/api/v1/projects/proj-1') return jsonResponse(ACTIVE_PROJ_1);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/admin/projects', '/admin/projects?tab=directions']} initialIndex={1}>
        <AuthProvider>
          <BackControl />
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: OPEN_DIR.title })).toBeInTheDocument();

    // Open New Direction form, then navigate Back to bare /admin/projects
    await user.click(screen.getByRole('button', { name: /\+ New Direction/i }));
    expect(await within(main).findByRole('heading', { name: 'New Research Direction' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Test Browser Back' }));
    expect(await within(main).findByRole('heading', { name: ACTIVE_PROJ_1.title })).toBeInTheDocument();
    expect(within(main).queryByRole('heading', { name: 'New Research Direction' })).not.toBeInTheDocument();
  });

  it('does not refetch project detail when Mark Completed switches tab from Active to Completed', async () => {
    let detailGetCount = 0;
    let patchCount = 0;

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/users') return jsonResponse(ROSTER_USERS.filter((u) => u.is_active));
      if (url.pathname === '/api/v1/projects') return jsonResponse([ACTIVE_PROJ_1]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'GET') {
        detailGetCount += 1;
        return jsonResponse(ACTIVE_PROJ_1);
      }
      if (url.pathname === '/api/v1/projects/proj-1' && method === 'PATCH') {
        patchCount += 1;
        return jsonResponse({
          ...ACTIVE_PROJ_1,
          status: 'COMPLETED',
          completed_at: '2026-12-20',
          progress_value: 100,
        });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);

    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: ACTIVE_PROJ_1.title })).toBeInTheDocument();
    expect(detailGetCount).toBe(1);

    await user.click(within(main).getByRole('button', { name: 'Mark Completed' }));
    await user.click(within(main).getByRole('button', { name: 'Confirm Complete' }));

    expect(await within(main).findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    expect(patchCount).toBe(1);
    expect(detailGetCount).toBe(1);
  });

  it('shows year suffix on cross-year earlier_open_requests links while keeping same-year links compact', async () => {
    const crossYearOverview = makeWeekOverview({
      week_key: '2026-W52',
      earlier_open_requests: [
        { week_key: '2026-W50', open_count: 1, member_names: ['Zhao Lei'] },
        { week_key: '2025-W52', open_count: 1, member_names: ['Li Tao'] },
      ],
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W52') {
        return jsonResponse(crossYearOverview);
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/reports/2026-W52']);

    expect(await screen.findByText(/2 unresolved requests from earlier weeks:/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'W50 →' })).toHaveAttribute(
      'href',
      '/admin/reports/2026-W50',
    );
    expect(screen.getByRole('link', { name: 'W52 (2025) →' })).toHaveAttribute(
      'href',
      '/admin/reports/2025-W52',
    );
  });

  it('recovers from corrupted/empty localStorage and clamps sidebar widths safely', () => {
    window.localStorage.clear();
    window.localStorage.setItem('labplatform_locale', 'en');
    expect(loadSidebarPrefs()).toEqual({ collapsed: false, width: DEFAULT_SIDEBAR_WIDTH });

    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, '{not-valid-json');
    expect(loadSidebarPrefs()).toEqual({ collapsed: false, width: DEFAULT_SIDEBAR_WIDTH });

    window.localStorage.setItem(
      SIDEBAR_STORAGE_KEY,
      JSON.stringify({ collapsed: 'yes', width: 'NaN' }),
    );
    expect(loadSidebarPrefs()).toEqual({ collapsed: false, width: DEFAULT_SIDEBAR_WIDTH });

    expect(clampSidebarWidth(100)).toBe(220);
    expect(clampSidebarWidth(999)).toBe(420);
    expect(clampSidebarWidth(320)).toBe(320);
    expect(clampSidebarWidth(null)).toBe(DEFAULT_SIDEBAR_WIDTH);
    expect(clampSidebarWidth('')).toBe(DEFAULT_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(false)).toBe(DEFAULT_SIDEBAR_WIDTH);
  });

  it('collapses and expands ReportsOverview sidebar with --sidebar-w update, localStorage persistence, and focus handoff', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W52') {
        return jsonResponse(makeWeekOverview({ week_key: '2026-W52' }));
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    const layoutShell = collapseBtn.closest('[data-sidebar-shell]');
    expect(layoutShell).toHaveStyle({ '--sidebar-w': '272px' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    await user.click(collapseBtn);

    expect(layoutShell).toHaveStyle({ '--sidebar-w': '0px' });
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY))).toEqual({
      collapsed: true,
      width: 272,
    });
    const expandBtn = await screen.findByRole('button', { name: 'Expand sidebar' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(expandBtn).toHaveFocus();

    await user.click(expandBtn);

    expect(layoutShell).toHaveStyle({ '--sidebar-w': '272px' });
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY))).toEqual({
      collapsed: false,
      width: 272,
    });
    const restoredCollapseBtn = await screen.findByRole('button', { name: 'Collapse sidebar' });
    expect(restoredCollapseBtn).toHaveFocus();
  });

  it('starts ProjectsManager collapsed when localStorage holds collapsed: true', async () => {
    window.localStorage.setItem(
      SIDEBAR_STORAGE_KEY,
      JSON.stringify({ collapsed: true, width: 272 }),
    );
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/projects') return jsonResponse([ACTIVE_PROJ_1]);
      if (url.pathname === '/api/v1/directions') return jsonResponse([OPEN_DIR]);
      if (url.pathname === '/api/v1/users') return jsonResponse([]);
      if (url.pathname === '/api/v1/projects/proj-1') return jsonResponse(ACTIVE_PROJ_1);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/projects/proj-1']);

    expect(await screen.findByRole('heading', { name: ACTIVE_PROJ_1.title })).toBeInTheDocument();
    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(expandBtn.closest('[data-sidebar-shell]')).toHaveStyle({ '--sidebar-w': '0px' });
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).not.toBeInTheDocument();

    // Expand and verify collapsing/re-opening the active section works
    await user.click(expandBtn);
    const activeToggle = await screen.findByRole('button', { name: 'Active (1)' });
    expect(activeToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(activeToggle);
    expect(activeToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(activeToggle);
    expect(activeToggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('resizes sidebar via pointer drag, disables transitions during drag, clamps to [220, 420], cleans up on blur, and resets on double-click', async () => {
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W52') {
        return jsonResponse(makeWeekOverview({ week_key: '2026-W52' }));
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/reports/2026-W52']);

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    const separator = screen.getByRole('separator', { name: 'Resize sidebar' });
    const shell = separator.closest('[data-sidebar-shell]');
    expect(separator).toHaveAttribute('aria-valuenow', '272');

    // Helper: jsdom lacks full PointerEvent init support for clientX
    function pointerEvent(type, clientX) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clientX', { value: clientX });
      return ev;
    }

    // Drag 272 -> 360
    fireEvent(separator, pointerEvent('pointerdown', 272));
    expect(shell).toHaveAttribute('data-resizing', 'true');
    expect(document.body.style.userSelect).toBe('none');
    fireEvent(window, pointerEvent('pointermove', 360));
    expect(shell).toHaveStyle({ '--sidebar-w': '360px' });
    fireEvent(window, pointerEvent('pointerup', 360));
    expect(shell).not.toHaveAttribute('data-resizing');
    expect(document.body.style.userSelect).toBe('');
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY))).toEqual({
      collapsed: false,
      width: 360,
    });
    expect(separator).toHaveAttribute('aria-valuenow', '360');

    // Clamp max (900 -> 420)
    fireEvent(separator, pointerEvent('pointerdown', 360));
    fireEvent(window, pointerEvent('pointermove', 900));
    expect(shell).toHaveStyle({ '--sidebar-w': '420px' });
    fireEvent(window, pointerEvent('pointerup', 900));
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).width).toBe(420);

    // Clamp min (50 -> 220) and clean up on window blur mid-drag
    fireEvent(separator, pointerEvent('pointerdown', 420));
    expect(shell).toHaveAttribute('data-resizing', 'true');
    fireEvent(window, pointerEvent('pointermove', 50));
    expect(shell).toHaveStyle({ '--sidebar-w': '220px' });
    fireEvent(window, new Event('blur'));
    expect(shell).not.toHaveAttribute('data-resizing');
    expect(document.body.style.userSelect).toBe('');
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).width).toBe(220);

    // Double-click resets to 272
    fireEvent.doubleClick(separator);
    expect(shell).toHaveStyle({ '--sidebar-w': '272px' });
    expect(JSON.parse(window.localStorage.getItem(SIDEBAR_STORAGE_KEY))).toEqual({
      collapsed: false,
      width: 272,
    });

    // Keyboard resizing (ArrowRight, Home, End, Enter reset)
    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    expect(shell).toHaveStyle({ '--sidebar-w': '288px' });
    fireEvent.keyDown(separator, { key: 'Home' });
    expect(shell).toHaveStyle({ '--sidebar-w': '220px' });
    fireEvent.keyDown(separator, { key: 'End' });
    expect(shell).toHaveStyle({ '--sidebar-w': '420px' });
    fireEvent.keyDown(separator, { key: 'Enter' });
    expect(shell).toHaveStyle({ '--sidebar-w': '272px' });
  });

  it('switches Timeline year successfully when starting from a concrete /admin/reports/:weekKey route', async () => {
    const timeline2025 = makeTimeline({
      year: 2025,
      available_years: [2026, 2025],
      current_week_key: '2025-W52',
      months: [
        {
          year_month: '2025-12',
          label: 'December 2025',
          weeks: [
            {
              week_key: '2025-W52',
              week_start: '2025-12-22',
              week_end: '2025-12-28',
              bucket_year_month: '2025-12',
              expected_count: 3,
              submitted_count: 3,
              open_need_pi_count: 0,
              due_tag: null,
            },
          ],
        },
      ],
    });
    const overview2025 = makeWeekOverview({
      week_key: '2025-W52',
      week_start: '2025-12-22',
      week_end: '2025-12-28',
      bucket_year_month: '2025-12',
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') {
        return jsonResponse(url.searchParams.get('year') === '2025' ? timeline2025 : makeTimeline());
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(makeWeekOverview());
      if (url.pathname === '/api/v1/admin/weeks/2025-W52') return jsonResponse(overview2025);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    const user = userEvent.setup();
    renderApp(['/admin/reports/2026-W51']);

    expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();
    const yearSelect = screen.getByLabelText('Select year');
    await user.selectOptions(yearSelect, '2025');

    expect(await screen.findByRole('heading', { name: 'Week 52' })).toBeInTheDocument();
    expect(yearSelect).toHaveValue('2025');
    expect(screen.getByText('December 2025')).toBeInTheDocument();
  });

  it('isolates Add Lab Member modal errors, traps Tab focus, closes on Escape, and restores focus', async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users') return jsonResponse([]);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/settings']);
    const addBtn = await screen.findByRole('button', { name: '+ Invite Member' });
    await user.click(addBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Invite Lab Member' });
    const nameInput = within(dialog).getByLabelText('Full Name');
    expect(nameInput).toHaveFocus();

    // Validation error stays local inside modal
    await user.click(within(dialog).getByRole('button', { name: 'Create Invite' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Full name and school email are required.',
    );

    // Tab cycles inside dialog (from Cancel back to close X button)
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    const closeBtn = within(dialog).getByRole('button', { name: 'Close Invite Lab Member dialog' });
    cancelBtn.focus();
    await user.tab();
    expect(closeBtn).toHaveFocus();
    await user.tab({ shift: true });
    expect(cancelBtn).toHaveFocus();

    // Escape closes modal, clears local error (no leak to main page), and restores focus
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add Lab Member' })).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Full name and school email are required.')).not.toBeInTheDocument();
    expect(addBtn).toHaveFocus();
  });

  it('isolates MemberEditModal API errors, traps Tab focus, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    const member = {
      id: 'stu-1',
      name: 'Lin Wei',
      email: 'lin.wei@zjnu.edu.cn',
      role: 'STUDENT',
      is_active: true,
      degree_track: 'PhD',
      enrolled_year: 2024,
      cohort_year: 2028,
      track_weekly_reports: true,
    };

    global.fetch = vi.fn(async (input, init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users' && (!init.method || init.method === 'GET')) {
        return jsonResponse([member]);
      }
      if (url.pathname === '/api/v1/admin/users/stu-1' && init.method === 'PATCH') {
        return jsonResponse({ detail: 'Server rejected update' }, { status: 400 });
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/settings']);
    const editBtn = await screen.findByRole('button', { name: 'Edit' });
    await user.click(editBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Edit Member' });
    expect(within(dialog).getByLabelText('Full Name')).toHaveFocus();

    // API failure appears inside dialog only
    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Server rejected update');

    // Focus trap holds inside Edit Member modal
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    const closeBtn = within(dialog).getByRole('button', { name: 'Close Edit Member dialog' });
    cancelBtn.focus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Closing via Escape does NOT leak stale error banner onto main page
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit Member' })).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Server rejected update')).not.toBeInTheDocument();
    expect(editBtn).toHaveFocus();
  });

  it('manages peek panel focus, honors defaultPrevented Escape, aligns Stage label, and supports right-edge resize persistence', async () => {
    window.localStorage.clear();
    window.localStorage.setItem('labplatform_locale', 'en');
    const user = userEvent.setup();
    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') return jsonResponse(makeWeekOverview());
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/reports/2026-W51']);
    const memberSection = (await screen.findByText('Member Updates')).closest('section');
    const row = within(memberSection).getByText('Zhao Lei').closest('[role="button"]');
    expect(row).not.toBeNull();
    row.focus();
    await user.click(row);

    const peek = await screen.findByRole('complementary', { name: 'Member report detail' });
    const closeBtn = within(peek).getByRole('button', { name: 'Close detail panel' });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Consistent Stage: label inside peek panel Project Updates
    expect(within(peek).getAllByText(/^Stage: /i).length).toBeGreaterThan(0);

    // Right-edge resize handle keyboard navigation + localStorage persistence
    const handle = screen.getByRole('separator', { name: 'Resize detail panel' });
    const shell = handle.parentElement;
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    const widened = Number(shell.style.getPropertyValue('--peek-panel-w').replace('px', ''));
    expect(widened).toBe(456);
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(shell.style.getPropertyValue('--peek-panel-w')).toBe('440px');
    fireEvent.keyDown(handle, { key: 'End' });
    expect(shell.style.getPropertyValue('--peek-panel-w')).toBe('680px');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(shell.style.getPropertyValue('--peek-panel-w')).toBe('340px');
    fireEvent.keyDown(handle, { key: 'Enter' });
    expect(shell.style.getPropertyValue('--peek-panel-w')).toBe('440px');
    expect(window.localStorage.getItem('labplatform_admin_peek_w')).toBe('440');

    // defaultPrevented Escape does NOT close peek panel
    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(screen.getByRole('complementary', { name: 'Member report detail' })).toBeInTheDocument();

    // Normal Escape closes peek panel and restores focus to originating row
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('complementary', { name: 'Member report detail' })).not.toBeInTheDocument();
    });
    await waitFor(() => expect(row).toHaveFocus());

    // Switching directly from row A -> row B updates restore target to row B
    const linRow = within(memberSection).getByText('Lin Wei').closest('[role="button"]');
    await user.click(row);
    await screen.findByRole('complementary', { name: 'Member report detail' });
    await user.click(linRow);
    await waitFor(() => {
      expect(within(screen.getByRole('complementary', { name: 'Member report detail' })).getByRole('heading', { name: 'Lin Wei' })).toBeInTheDocument();
    });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(linRow).toHaveFocus());
  });

  it('renders SegmentedProgressBar segments, falls back to PLANNED for unknown status, and uses continuous bar when empty', () => {
    const { container, rerender } = render(
      <SegmentedProgressBar
        stageStatuses={['DONE', 'ACTIVE', 'UNKNOWN_STATUS']}
        progressValue={47}
      />,
    );
    const segments = container.querySelectorAll('[data-stage-segment]');
    expect(segments).toHaveLength(3);
    expect(segments[0]).toHaveAttribute('data-stage-status', 'DONE');
    expect(segments[1]).toHaveAttribute('data-stage-status', 'ACTIVE');
    expect(segments[2]).toHaveAttribute('data-stage-status', 'PLANNED');

    rerender(<SegmentedProgressBar stages={[]} progressValue={60} />);
    expect(container.querySelectorAll('[data-stage-segment]')).toHaveLength(0);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60');
  });

  it('shows Updates available pill only when background poll detects changes, preserves peek panel and draft on apply, clears on local Seen, and fails silently', async () => {
    let nowMs = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
    const user = userEvent.setup();

    const baseOverview = makeWeekOverview();
    const updatedOverview = makeWeekOverview({
      lab_summary: {
        ...baseOverview.lab_summary,
        counts: {
          ...baseOverview.lab_summary.counts,
          submitted: 3,
          missing: 0,
          on_track: 2,
        },
      },
      member_updates: [
        baseOverview.member_updates[0],
        baseOverview.member_updates[1],
        {
          ...baseOverview.member_updates[2],
          submitted: true,
          report: {
            id: 'rep-li',
            week_key: '2026-W51',
            status: 'ON_TRACK',
            overall_text: 'Finished pilot stimuli validation and shared protocol.',
            next_week_goal: 'Start participant scheduling.',
            pi_blocker_note: '',
            seen_by_admin: false,
            seen_by_id: null,
            seen_by_name: null,
            seen_at: null,
            request_resolved: false,
            request_resolved_at: null,
            resolved_by_id: null,
            resolved_by_name: null,
            edited_after_seen: false,
            updated_at: '2026-12-19T09:15:00Z',
            project_updates: [],
            feedback: [],
          },
        },
      ],
    });

    let serverOverview = baseOverview;
    let shouldFailPoll = false;

    global.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init?.method || 'GET').toUpperCase();
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') {
        if (shouldFailPoll) {
          return jsonResponse({ detail: 'Network hiccup' }, { status: 500 });
        }
        return jsonResponse(serverOverview);
      }
      if (url.pathname === '/api/v1/admin/reports/rep-zhao/seen' && method === 'PATCH') {
        return jsonResponse({
          ...baseOverview.member_updates[0].report,
          seen_by_admin: true,
          seen_by_id: 'admin-1',
          seen_by_name: 'Dr. Sun',
          seen_at: '2026-12-19T09:20:00Z',
        });
      }
      return jsonResponse({ detail: `Unhandled ${method} ${url.pathname}` }, { status: 404 });
    });

    try {
      renderApp(['/admin/reports/2026-W51']);
      expect(await screen.findByText('2 / 3 reported')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Updates available/i })).not.toBeInTheDocument();

      // 1) Identical backend response on focus -> no pill
      nowMs += 3000;
      fireEvent.focus(window);
      await waitFor(() => expect(global.fetch).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: /Updates available/i })).not.toBeInTheDocument();

      // 2) Failed background poll -> fails silently, no alert banner, data intact
      shouldFailPoll = true;
      nowMs += 3000;
      fireEvent.focus(window);
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('2 / 3 reported')).toBeInTheDocument();
      shouldFailPoll = false;

      // 3) Changed backend response on focus -> pill appears while visible DOM stays unchanged
      serverOverview = updatedOverview;
      nowMs += 3000;
      fireEvent.focus(window);
      const pill = await screen.findByRole('button', { name: /Updates available/i });
      expect(pill).toBeInTheDocument();
      expect(screen.getByText('2 / 3 reported')).toBeInTheDocument();
      expect(screen.queryByText(/Finished pilot stimuli validation/i)).not.toBeInTheDocument();

      // 4) Open peek panel + type reply draft + click Updates available -> applies & preserves draft
      const memberSection = screen.getByText('Member Updates').closest('section');
      await user.click(within(memberSection).getByText('Zhao Lei').closest('[role="button"]'));
      const peek = await screen.findByRole('complementary', { name: 'Member report detail' });
      const draftBox = within(peek).getByPlaceholderText(/reply|note/i);
      await user.type(draftBox, 'Will review on Monday');

      await user.click(pill);
      expect(await screen.findByText('3 / 3 reported')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Updates available/i })).not.toBeInTheDocument();
      expect(screen.getByText(/Finished pilot stimuli validation/i)).toBeInTheDocument();
      expect(screen.getByRole('complementary', { name: 'Member report detail' })).toBeInTheDocument();
      expect(within(screen.getByRole('complementary', { name: 'Member report detail' })).getByPlaceholderText(/reply|note/i)).toHaveValue('Will review on Monday');

      // 5) Local Seen mutation clears a pending pill
      serverOverview = makeWeekOverview({
        ...updatedOverview,
        member_updates: updatedOverview.member_updates.map((row) =>
          row.user_id === 'stu-lin'
            ? { ...row, report: { ...row.report, updated_at: '2026-12-19T10:00:00Z' } }
            : row,
        ),
      });
      nowMs += 3000;
      fireEvent.focus(window);
      expect(await screen.findByRole('button', { name: /Updates available/i })).toBeInTheDocument();

      const zhaoRow = document.getElementById('member-row-stu-zhao');
      const seenBtn = within(zhaoRow).getByRole('button', { name: /^Seen$/i });
      await user.click(seenBtn);
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /Updates available/i })).not.toBeInTheDocument();
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('discards stale in-flight poll on week switch, clears pending pill, and resets 2s debounce', async () => {
    let nowMs = 1_700_000_100_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
    const user = userEvent.setup();

    const w51Base = makeWeekOverview({ week_key: '2026-W51' });
    const w50Base = makeWeekOverview({
      week_key: '2026-W50',
      week_start: '2026-12-07',
      week_end: '2026-12-13',
      member_updates: w51Base.member_updates.map((row) => ({
        ...row,
        report: row.report ? { ...row.report, week_key: '2026-W50' } : null,
      })),
    });

    let resolveStaleW51Poll = null;
    let w51Calls = 0;
    let w50Calls = 0;

    global.fetch = vi.fn((input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return Promise.resolve(jsonResponse(makeAdmin()));
      if (url.pathname === '/api/v1/admin/timeline') return Promise.resolve(jsonResponse(makeTimeline()));
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') {
        w51Calls += 1;
        if (w51Calls === 1) return Promise.resolve(jsonResponse(w51Base));
        return new Promise((resolve) => {
          resolveStaleW51Poll = resolve;
        });
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W50') {
        w50Calls += 1;
        if (w50Calls === 1) return Promise.resolve(jsonResponse(w50Base));
        return Promise.resolve(
          jsonResponse({
            ...w50Base,
            lab_summary: {
              ...w50Base.lab_summary,
              counts: { ...w50Base.lab_summary.counts, submitted: 3 },
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 }));
    });

    try {
      renderApp(['/admin/reports/2026-W51']);
      expect(await screen.findByRole('heading', { name: 'Week 51' })).toBeInTheDocument();

      // Start an in-flight poll on W51
      nowMs += 3000;
      fireEvent.focus(window);
      await waitFor(() => expect(w51Calls).toBe(2));

      // Switch to W50 before stale W51 poll resolves
      const w50Btn = screen.getByRole('button', { name: /W50/i });
      await user.click(w50Btn);
      expect(await screen.findByRole('heading', { name: 'Week 50' })).toBeInTheDocument();

      // Resolve stale W51 poll with changed data -> must NOT show pill on W50
      resolveStaleW51Poll(
        jsonResponse({
          ...w51Base,
          lab_summary: {
            ...w51Base.lab_summary,
            counts: { ...w51Base.lab_summary.counts, submitted: 3 },
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByRole('button', { name: /Updates available/i })).not.toBeInTheDocument();

      // Refocus within <2s of W51's poll -> debounce was reset on week switch so W50 checks immediately
      nowMs += 500;
      fireEvent.focus(window);
      expect(await screen.findByRole('button', { name: /Updates available/i })).toBeInTheDocument();
      expect(w50Calls).toBe(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('skips background polling in month mode and when tab is hidden, and restores focus / clears vanished peek panel on apply', async () => {
    let nowMs = 1_700_000_200_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    const user = userEvent.setup();

    let w51Calls = 0;
    const baseOverview = makeWeekOverview();
    const removedZhaoOverview = makeWeekOverview({
      lab_summary: {
        ...baseOverview.lab_summary,
        counts: { ...baseOverview.lab_summary.counts, submitted: 1, expected: 2 },
      },
      member_updates: [baseOverview.member_updates[1], baseOverview.member_updates[2]],
    });

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/timeline') return jsonResponse(makeTimeline());
      if (url.pathname === '/api/v1/admin/months/2026-12') {
        return jsonResponse({
          year_month: '2026-12',
          label: 'December 2026',
          total_weeks: 1,
          submitted_weeks: 1,
          counts: { on_track: 1, slow: 0, need_pi: 0, missing: 0 },
          weeks: [],
          projects: [],
          overall_updates: [],
          member_matrix: [],
        });
      }
      if (url.pathname === '/api/v1/admin/weeks/2026-W51') {
        w51Calls += 1;
        return jsonResponse(w51Calls === 1 ? baseOverview : removedZhaoOverview);
      }
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    try {
      // 1) Month mode skips week polling
      renderApp(['/admin/reports/2026-12']);
      await waitFor(() => expect(screen.getByText(/December 2026/i)).toBeInTheDocument());
      nowMs += 35_000;
      fireEvent.focus(window);
      await new Promise((r) => setTimeout(r, 20));
      expect(w51Calls).toBe(0);

      // 2) Hidden tab skips week polling on focus/visibility
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      const w51Btn = screen.getByRole('button', { name: /W51/i });
      await user.click(w51Btn);
      const heading = await screen.findByRole('heading', { name: 'Week 51' });
      expect(w51Calls).toBe(1);

      nowMs += 35_000;
      fireEvent.focus(window);
      await new Promise((r) => setTimeout(r, 20));
      expect(w51Calls).toBe(1);

      // 3) Visible tab detects vanished member update, restores focus to week heading, and closes peek panel
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      const memberSection = screen.getByText('Member Updates').closest('section');
      await user.click(within(memberSection).getByText('Zhao Lei').closest('[role="button"]'));
      expect(await screen.findByRole('complementary', { name: 'Member report detail' })).toBeInTheDocument();

      nowMs += 3000;
      fireEvent.focus(window);
      const pill = await screen.findByRole('button', { name: /Updates available/i });
      expect(pill.className).toContain('focus-visible:ring-2');

      pill.focus();
      await user.click(pill);

      await waitFor(() => {
        expect(screen.queryByRole('complementary', { name: 'Member report detail' })).not.toBeInTheDocument();
        expect(document.activeElement).toBe(heading);
      });
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete document.visibilityState;
      }
      nowSpy.mockRestore();
    }
  });

  it('separates Invited members from Active and keeps password-reset active members in Active', async () => {
    const users = [
      makeAdmin(),
      {
        ...ROSTER_USERS[1],
        id: 'stu-reset-active',
        name: 'Reset Active',
        email: 'reset.active@zjnu.edu.cn',
        must_change_password: true,
        password_updated_at: null,
        activated_at: '2025-09-01T08:00:00Z',
      },
      {
        ...ROSTER_USERS[2],
        id: 'stu-invited',
        name: 'Pending Student',
        email: 'pending@zjnu.edu.cn',
        must_change_password: true,
        password_updated_at: null,
        activated_at: null,
      },
      ROSTER_USERS[3],
    ];

    global.fetch = vi.fn(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/auth/me') return jsonResponse(makeAdmin());
      if (url.pathname === '/api/v1/admin/users') return jsonResponse(users);
      return jsonResponse({ detail: `Unhandled ${url.pathname}` }, { status: 404 });
    });

    renderApp(['/admin/settings']);

    expect(await screen.findByText('Reset Active')).toBeInTheDocument();
    expect(screen.getByText('Pending Student')).toBeInTheDocument();

    // Dedicated Invited heading and Pending first sign-in badge render
    expect(screen.getByRole('heading', { name: 'Invited' })).toBeInTheDocument();
    expect(screen.getByText('Pending first sign-in and password setup')).toBeInTheDocument();

    // Invited row shows Re-issue Code and Pending first sign-in badge
    const invitedRow = document.getElementById('lab-member-stu-invited');
    expect(within(invitedRow).getByText('Pending first sign-in')).toBeInTheDocument();
    expect(within(invitedRow).getByRole('button', { name: 'Re-issue Code' })).toBeInTheDocument();

    // Active member with must_change_password=true and non-null activated_at stays in Active
    const resetActiveRow = document.getElementById('lab-member-stu-reset-active');
    expect(within(resetActiveRow).queryByText('Pending first sign-in')).not.toBeInTheDocument();
    expect(within(resetActiveRow).getByRole('button', { name: 'Reset Password' })).toBeInTheDocument();
  });
});
