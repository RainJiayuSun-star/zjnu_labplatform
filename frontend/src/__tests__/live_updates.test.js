import { describe, expect, it } from 'vitest';
import { buildWeekOverviewFingerprint } from '../utils/liveUpdates.js';

function makeBaseOverview(overrides = {}) {
  return {
    week_key: '2026-W51',
    lab_summary: {
      counts: { submitted: 1, expected: 2, on_track: 1, slow: 0, need_pi: 0, missing: 1 },
    },
    member_updates: [
      {
        user_id: 'u-2',
        user_name: 'Zhao Lei',
        expected_this_week: true,
        submitted: true,
        has_reminder: false,
        report: {
          id: 'rep-2',
          updated_at: '2026-12-18T10:00:00Z',
          status: 'ON_TRACK',
          seen_by_admin: false,
          request_resolved: false,
          edited_after_seen: false,
          feedback: [{ id: 'fb-1' }],
        },
      },
      {
        user_id: 'u-1',
        user_name: 'Lin Wei',
        expected_this_week: true,
        submitted: false,
        has_reminder: false,
        report: null,
      },
    ],
    earlier_open_requests: [
      { week_key: '2026-W50', open_count: 2, member_names: ['Zhao Lei', 'Lin Wei'] },
      { week_key: '2026-W49', open_count: 1, member_names: ['Chen Yu'] },
    ],
    ...overrides,
  };
}

describe('buildWeekOverviewFingerprint', () => {
  it('handles null, undefined, non-object, and missing arrays safely', () => {
    expect(buildWeekOverviewFingerprint(null)).toBe('');
    expect(buildWeekOverviewFingerprint(undefined)).toBe('');
    expect(buildWeekOverviewFingerprint('bad')).toBe('');
    expect(buildWeekOverviewFingerprint({})).toBeTruthy();
  });

  it('is deterministic across member_updates, earlier_open_requests, and member_names order', () => {
    const a = makeBaseOverview();
    const b = makeBaseOverview({
      member_updates: [...a.member_updates].reverse(),
      earlier_open_requests: [
        { week_key: '2026-W49', open_count: 1, member_names: ['Chen Yu'] },
        { week_key: '2026-W50', open_count: 2, member_names: ['Lin Wei', 'Zhao Lei'] },
      ],
    });
    expect(buildWeekOverviewFingerprint(a)).toBe(buildWeekOverviewFingerprint(b));
  });

  it('flips when expected_this_week, user_name, or earlier_open_requests member_names change', () => {
    const base = buildWeekOverviewFingerprint(makeBaseOverview());

    const swappedExpected = makeBaseOverview();
    swappedExpected.member_updates[0].expected_this_week = false;
    swappedExpected.member_updates[1].expected_this_week = true;
    expect(buildWeekOverviewFingerprint(swappedExpected)).not.toBe(base);

    const renamed = makeBaseOverview();
    renamed.member_updates[0].user_name = 'Zhao Lei (Senior)';
    expect(buildWeekOverviewFingerprint(renamed)).not.toBe(base);

    const changedEarlierNames = makeBaseOverview();
    changedEarlierNames.earlier_open_requests[0].member_names = ['Zhao Lei', 'Wang Qian'];
    expect(buildWeekOverviewFingerprint(changedEarlierNames)).not.toBe(base);
  });

  it('flips when report fields, reminder, counts, or feedback length change', () => {
    const base = buildWeekOverviewFingerprint(makeBaseOverview());

    const mutations = [
      (o) => { o.lab_summary.counts.submitted = 2; },
      (o) => { o.lab_summary.counts.expected = 3; },
      (o) => { o.member_updates[1].has_reminder = true; },
      (o) => { o.member_updates[0].submitted = false; },
      (o) => { o.member_updates[0].report.status = 'SLOW'; },
      (o) => { o.member_updates[0].report.updated_at = '2026-12-18T11:00:00Z'; },
      (o) => { o.member_updates[0].report.seen_by_admin = true; },
      (o) => { o.member_updates[0].report.request_resolved = true; },
      (o) => { o.member_updates[0].report.edited_after_seen = true; },
      (o) => { o.member_updates[0].report.feedback.push({ id: 'fb-2' }); },
    ];

    for (const mutate of mutations) {
      const next = makeBaseOverview();
      mutate(next);
      expect(buildWeekOverviewFingerprint(next)).not.toBe(base);
    }
  });
});
