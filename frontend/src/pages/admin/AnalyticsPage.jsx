import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { weekShortLabel } from '../student/StudentLayout.jsx';

function cellDotClass(cell) {
  if (!cell?.submitted) return 'border border-[#cbd2dd] bg-transparent';
  if (cell.status === 'NEED_PI') {
    return cell.request_resolved ? 'bg-[#376593]' : 'bg-[#c53030]';
  }
  if (cell.status === 'SLOW') return 'bg-[#d97706]';
  return 'bg-[#2f855a]';
}

function cellStatusText(cell) {
  if (!cell?.expected) return 'Not expected';
  if (!cell?.submitted) return 'Missing';
  if (cell.status === 'NEED_PI') return cell.request_resolved ? 'Resolved' : 'Need PI';
  if (cell.status === 'SLOW') return 'Slow';
  return 'On Track';
}

export default function AnalyticsPage() {
  const navigate = useNavigate();
  const [weeksWindow, setWeeksWindow] = useState(8);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    adminApi
      .getAnalytics(weeksWindow)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [weeksWindow]);

  const weeks = data?.weeks || [];
  const matrix = data?.matrix || [];
  const activeProjects = data?.active_projects || [];

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          Analytics
        </h2>
        <div className="relative inline-flex items-center">
          <select
            aria-label="Analytics range"
            value={weeksWindow}
            onChange={(e) => setWeeksWindow(Number(e.target.value))}
            className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-3 pr-8 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer"
          >
            <option value={8}>Last 8 Weeks</option>
            <option value={4}>Last 4 Weeks</option>
          </select>
          <svg
            className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-sm text-[#515f74]">Loading analytics...</div>
      ) : (
        <>
          {/* Weekly Status Matrix */}
          <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#eef0f5] flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
                Weekly Status Matrix
              </span>
              <span className="text-xs text-[#515f74] tabular-nums">
                Avg {Number(data?.avg_submitted ?? 0).toFixed(1)} /{' '}
                {Number(data?.avg_expected ?? 0).toFixed(1)} submitted
              </span>
            </div>

            {matrix.length === 0 ? (
              <div className="px-5 py-6 text-sm text-[#8a96a8]">
                No tracked members found for this window.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#eef0f5] text-[#515f74]">
                      <th className="py-2.5 px-5 font-medium">Member</th>
                      {weeks.map((w) => (
                        <th key={w.week_key} className="py-2.5 px-3 text-center font-medium">
                          {weekShortLabel(w.week_key)}
                        </th>
                      ))}
                      <th className="py-2.5 px-5 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef0f5]">
                    {matrix.map((row) => {
                      const expectedCount = (row.cells || []).filter((c) => c.expected).length;
                      const submittedCount = (row.cells || []).filter((c) => c.submitted).length;
                      return (
                        <tr key={row.user_id} className="hover:bg-[#fcfcfd]">
                          <td className="py-2.5 px-5 font-medium text-[#1c2430] whitespace-nowrap">
                            {row.user_name}
                          </td>
                          {(row.cells || []).map((cell) => {
                            const short = weekShortLabel(cell.week_key);
                            const label = cellStatusText(cell);
                            if (!cell.expected && !cell.submitted) {
                              return (
                                <td
                                  key={cell.week_key}
                                  className="py-2 px-3 text-center text-[#aeb7c4]"
                                  title={`${row.user_name} · ${short}: Not expected`}
                                >
                                  —
                                </td>
                              );
                            }
                            return (
                              <td key={cell.week_key} className="py-2 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      `/admin/reports/${cell.week_key}?expand=${row.user_id}`,
                                    )
                                  }
                                  aria-label={`${row.user_name} · ${short}: ${label}`}
                                  title={`${row.user_name} · ${short}: ${label}`}
                                  className="p-1.5 rounded-md hover:bg-[#eef4f9] transition cursor-pointer"
                                >
                                  <span
                                    className={`inline-block w-2.5 h-2.5 rounded-full ${cellDotClass(cell)}`}
                                    aria-hidden="true"
                                  />
                                </button>
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-5 text-right tabular-nums text-[#515f74]">
                            {submittedCount} / {expectedCount || row.cells?.length || 0}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="px-5 py-3 border-t border-[#eef0f5] bg-[#fcfcfd] flex flex-wrap items-center gap-5 text-xs text-[#515f74]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2f855a]" aria-hidden="true" />
                On Track
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" aria-hidden="true" />
                Slow
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#c53030]" aria-hidden="true" />
                Need PI
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#376593]" aria-hidden="true" />
                Resolved
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-[#cbd2dd]"
                  aria-hidden="true"
                />
                Missing
              </span>
            </div>
          </section>

          {/* Active Projects Table */}
          <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#eef0f5] text-[15px] font-semibold text-[#1c2430] tracking-tight">
              Active Projects
            </div>
            {activeProjects.length === 0 ? (
              <div className="px-5 py-6 text-sm text-[#8a96a8]">No active projects.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#eef0f5] text-[#515f74]">
                      <th className="py-2.5 px-5 font-medium">Project</th>
                      <th className="py-2.5 px-4 font-medium">Lead</th>
                      <th className="py-2.5 px-4 font-medium">Current Stage</th>
                      <th className="py-2.5 px-5 text-right font-medium">Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef0f5]">
                    {activeProjects.map((p) => {
                      const hasRecent = p.direct_update_count_4w > 0;
                      const activityLabel = hasRecent
                        ? p.latest_week_key
                          ? `Updated ${weekShortLabel(p.latest_week_key)} (${p.direct_update_count_4w})`
                          : `${p.direct_update_count_4w} updates (4w)`
                        : 'No direct log (4w)';
                      return (
                        <tr
                          key={p.project_id}
                          onClick={() => navigate(`/admin/projects/${p.project_id}`)}
                          className="hover:bg-[#fcfcfd] cursor-pointer"
                        >
                          <td className="py-3 px-5 font-medium whitespace-nowrap">
                            <Link
                              to={`/admin/projects/${p.project_id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#194d79] hover:underline"
                            >
                              {p.title}
                            </Link>
                          </td>
                          <td className="py-3 px-4 text-[#1c2430] whitespace-nowrap">
                            {p.lead_names || '—'}
                          </td>
                          <td className="py-3 px-4 text-[#515f74] whitespace-nowrap">
                            {p.active_stage_label || '—'}
                          </td>
                          <td
                            className={`py-3 px-5 text-right whitespace-nowrap ${
                              hasRecent ? 'text-[#515f74]' : 'text-[#9a5b08] font-medium'
                            }`}
                          >
                            {activityLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
