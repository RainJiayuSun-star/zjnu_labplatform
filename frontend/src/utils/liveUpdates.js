export function buildWeekOverviewFingerprint(overview) {
  if (!overview || typeof overview !== 'object') return '';
  const counts = overview.lab_summary?.counts || {};
  const rows = [...(overview.member_updates || [])]
    .sort((a, b) => String(a.user_id || '').localeCompare(String(b.user_id || '')))
    .map((r) => {
      const rep = r.report;
      return [
        r.user_id || '',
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
    .sort((a, b) => String(a.week_key || '').localeCompare(String(b.week_key || '')))
    .map((e) => `${e.week_key}:${Number(e.open_count ?? e.member_names?.length ?? 0)}`);

  return JSON.stringify([
    overview.week_key || '',
    Number(counts.submitted ?? 0),
    Number(counts.expected ?? 0),
    rows,
    earlier,
  ]);
}
