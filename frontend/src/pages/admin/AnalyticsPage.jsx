import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { StatusMarker, statusDotLabel } from '../../components/StatusPill.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';
import { formatWeekDateRange, weekLongLabel, weekShortLabel } from '../../utils/dates.js';
import { useI18n } from '../../i18n/I18nContext.jsx';

export default function AnalyticsPage() {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [weeksWindow, setWeeksWindow] = useState(8);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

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
  }, [weeksWindow, retryKey]);

  const weeks = data?.weeks || [];
  const matrix = data?.matrix || [];
  const activeProjects = data?.active_projects || [];

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] min-w-0">
      <div className="max-w-5xl mx-auto w-full space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {t('analytics.title')}
          </h2>
          <div className="relative inline-flex items-center">
            <select
              aria-label={t('analytics.rangeLabel')}
              value={weeksWindow}
              onChange={(e) => setWeeksWindow(Number(e.target.value))}
              className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-3 pr-8 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer"
            >
              <option value={8}>{t('analytics.lastNWeeks', { n: 8 })}</option>
              <option value={4}>{t('analytics.lastNWeeks', { n: 4 })}</option>
            </select>
            <ChevronIcon
              open
              className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318] flex flex-wrap items-center justify-between gap-3"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRetryKey((n) => n + 1)}
              className="px-3 py-1 rounded-md border border-[#d6dce6] bg-white text-[#194d79] font-medium hover:border-[#194d79] cursor-pointer"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-12 text-sm text-[#515f74]">{t('analytics.loading')}</div>
        ) : (
          <>
            {/* Weekly Status Matrix */}
            <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#eef0f5] flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-base font-semibold text-[#1c2430] tracking-tight">
                  {t('analytics.weeklyStatusMatrix')}
                </span>
                <span className="text-xs text-[#515f74] tabular-nums">
                  {locale === 'zh-CN'
                    ? `平均 ${Number(data?.avg_submitted ?? 0).toFixed(1)} / ${Number(data?.avg_expected ?? 0).toFixed(1)} 已提交`
                    : `Avg ${Number(data?.avg_submitted ?? 0).toFixed(1)} / ${Number(data?.avg_expected ?? 0).toFixed(1)} submitted`}
                </span>
              </div>

              {matrix.length === 0 ? (
                <div className="px-5 py-6 text-sm text-[#8a96a8] flex flex-wrap items-center justify-between gap-2">
                  <span>{t('analytics.noTrackedMembers')}</span>
                  <Link
                    to="/admin/settings"
                    className="text-xs font-medium text-[#194d79] hover:underline"
                  >
                    {t('analytics.manageMembersLink')}
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#eef0f5] text-[#515f74]">
                        <th className="py-2.5 px-5 font-medium sticky left-0 bg-white z-10 border-r border-[#eef0f5]">
                          {t('analytics.member')}
                        </th>
                        {weeks.map((w) => {
                          const range = formatWeekDateRange(w.week_start, w.week_end);
                          const headerTooltip = range
                            ? `${weekLongLabel(w.week_key)} · ${range}`
                            : weekLongLabel(w.week_key);
                          return (
                            <th key={w.week_key} className="py-2.5 px-3 text-center font-medium">
                              <Link
                                to={`/admin/reports/${w.week_key}`}
                                title={headerTooltip}
                                className="text-[#515f74] hover:text-[#194d79] hover:underline underline-offset-2 whitespace-nowrap"
                              >
                                {weekShortLabel(w.week_key)}
                              </Link>
                            </th>
                          );
                        })}
                        <th className="py-2.5 px-5 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef0f5]">
                      {matrix.map((row) => {
                        const expectedCount = (row.cells || []).filter((c) => c.expected).length;
                        const submittedCount = (row.cells || []).filter((c) => c.submitted).length;
                        const totalLabel =
                          expectedCount === 0 ? '—' : `${submittedCount} / ${expectedCount}`;
                        return (
                          <tr key={row.user_id} className="group hover:bg-[#fcfcfd]">
                            <td className="py-2.5 px-5 font-medium text-[#1c2430] whitespace-nowrap sticky left-0 bg-white z-10 border-r border-[#eef0f5] group-hover:bg-[#fcfcfd]">
                              {row.user_name}
                            </td>
                            {(row.cells || []).map((cell) => {
                              const short = weekShortLabel(cell.week_key);
                              const label = statusDotLabel(cell, { checkExpected: true });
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
                                    className="p-1.5 rounded-md hover:bg-[#eef4f9] transition cursor-pointer inline-flex items-center justify-center"
                                  >
                                    <StatusMarker item={cell} />
                                  </button>
                                </td>
                              );
                            })}
                            <td
                              className="py-2.5 px-5 text-right tabular-nums text-[#515f74]"
                              title={
                                expectedCount === 0 && submittedCount > 0
                                  ? `${submittedCount} submitted (none expected)`
                                  : undefined
                              }
                            >
                              {totalLabel}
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
                  <StatusMarker status="ON_TRACK" />
                  {t('status.ON_TRACK')}
                </span>
                <span className="flex items-center gap-1.5">
                  <StatusMarker status="SLOW" />
                  {t('status.SLOW')}
                </span>
                <span className="flex items-center gap-1.5">
                  <StatusMarker status="NEED_PI" />
                  {t('status.NEED_PI')}
                </span>
                <span className="flex items-center gap-1.5">
                  <StatusMarker status="NEED_PI" resolved />
                  {t('status.RESOLVED')}
                </span>
                <span className="flex items-center gap-1.5">
                  <StatusMarker status="MISSING" />
                  {t('status.MISSING')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-[#8a96a8] font-medium leading-none" aria-hidden="true">
                    —
                  </span>
                  {t('analytics.notExpected')}
                </span>
              </div>
            </section>

            {/* Active Projects Table */}
            <section className="bg-white rounded-xl border border-[#e2e6ee] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#eef0f5] flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-base font-semibold text-[#1c2430] tracking-tight">
                  {t('analytics.activeProjects')}
                </span>
                <span className="text-xs text-[#515f74]">{t('analytics.lastNWeeks', { n: 4 })}</span>
              </div>
              {activeProjects.length === 0 ? (
                <div className="px-5 py-6 text-sm text-[#8a96a8] flex flex-wrap items-center justify-between gap-2">
                  <span>{t('analytics.noActiveProjects')}</span>
                  <Link
                    to="/admin/projects"
                    className="text-xs font-medium text-[#194d79] hover:underline"
                  >
                    {t('analytics.viewAllProjects')}
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#eef0f5] text-[#515f74]">
                        <th className="py-2.5 px-5 font-medium">{t('projects.title')}</th>
                        <th className="py-2.5 px-4 font-medium">{locale === 'zh-CN' ? '负责人' : 'Lead'}</th>
                        <th className="py-2.5 px-4 font-medium">{locale === 'zh-CN' ? '当前阶段' : 'Current Stage'}</th>
                        <th className="py-2.5 px-5 text-right font-medium">{locale === 'zh-CN' ? '近期动态' : 'Activity'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef0f5]">
                      {activeProjects.map((p) => {
                        const updateCount = Number(p.direct_update_count_4w ?? 0);
                        const hasRecent = updateCount > 0;
                        const updateWord = updateCount === 1 ? 'update' : 'updates';
                        const activityLabel = hasRecent
                          ? p.latest_week_key
                            ? `${updateCount} ${updateWord} · ${weekShortLabel(p.latest_week_key)}`
                            : `${updateCount} ${updateWord}`
                          : 'No direct updates';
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
                              className={`py-3 px-5 text-right whitespace-nowrap tabular-nums ${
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
      </div>
    </main>
  );
}
