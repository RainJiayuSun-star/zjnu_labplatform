function compareStrings(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

export function buildWeekOverviewFingerprint(overview) {
  if (!overview || typeof overview !== 'object') return '';
  const counts = overview.lab_summary?.counts || {};
  const rows = [...(overview.member_updates || [])]
    .sort((a, b) => compareStrings(a.user_id, b.user_id))
    .map((r) => {
      const rep = r.report;
      return [
        r.user_id || '',
        r.user_name || '',
        r.expected_this_week ? 1 : 0,
        r.submitted ? 1 : 0,
        r.has_reminder ? 1 : 0,
        rep?.id || '',
        rep?.updated_at || '',
        rep?.status || '',
        rep?.seen_by_admin ? 1 : 0,
        rep?.request_resolved ? 1 : 0,
        rep?.edited_after_seen ? 1 : 0,
        rep?.feedback?.length || 0,
      ].join(':');
    });

  const earlier = [...(overview.earlier_open_requests || [])]
    .sort((a, b) => compareStrings(a.week_key, b.week_key))
    .map((e) => {
      const names = [...(e.member_names || [])].map((n) => String(n ?? '')).sort(compareStrings);
      return [e.week_key || '', Number(e.open_count ?? names.length), names.join(',')].join(':');
    });

  return JSON.stringify([
    overview.week_key || '',
    overview.is_waived ? 1 : 0,
    overview.waived_note || '',
    Number(counts.submitted ?? 0),
    Number(counts.expected ?? 0),
    rows,
    earlier,
  ]);
}
