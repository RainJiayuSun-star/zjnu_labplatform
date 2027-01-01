import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { meApi } from '../../api/me.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import StatusPill, { StatusCountsGrid } from '../../components/StatusPill.jsx';
import { formatWeekDateRange, weekShortLabel } from '../../utils/dates.js';

export default function StudentMonthlySummary() {
  const { locale, t } = useI18n();
  const { yearMonth } = useParams();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!yearMonth) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    meApi
      .getMonthSummary(yearMonth)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load monthly summary.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [yearMonth]);

  if (loading) {
    return <div className="py-12 text-sm text-[#515f74]">Loading monthly summary...</div>;
  }

  if (error || !summary) {
    return (
      <section className="bg-white rounded-xl border border-[#e7a9a2] p-6 text-sm text-[#b42318]">
        {error || 'Monthly summary not found.'}
      </section>
    );
  }

  const counts = summary.counts || {};
  const totalWeeks = Number(summary.total_weeks ?? 0);
  const submittedWeeks = Number(summary.submitted_weeks ?? 0);
  let submissionSubtitle;
  if (totalWeeks <= 0) {
    submissionSubtitle =
      submittedWeeks > 0
        ? `${submittedWeeks} weekly ${submittedWeeks === 1 ? 'report' : 'reports'} submitted (outside scheduled period)`
        : 'No scheduled weeks in this period';
  } else if (submittedWeeks > totalWeeks) {
    submissionSubtitle = `${submittedWeeks} submitted (${totalWeeks} scheduled)`;
  } else {
    submissionSubtitle = `${submittedWeeks} of ${totalWeeks} weekly reports submitted`;
  }

  const submittedWeekKeys = summary.submitted_week_keys || [];
  const overallUpdates = Array.isArray(summary.overall_updates)
    ? [...summary.overall_updates].sort((a, b) =>
        String(a.week_start || a.week_key).localeCompare(String(b.week_start || b.week_key)),
      )
    : [];
  const projectUpdates = summary.project_updates || [];
  const feedbackItems = summary.feedback || [];

  return (
    <div className="space-y-5 w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {summary.label}
        </h2>
        <span className="text-xs text-[#515f74]">{submissionSubtitle}</span>
      </div>

      {/* Fixed-Format Submission Recap & Week Jumps */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
            {t('monthly.title')}
          </h3>
          {submittedWeekKeys.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {submittedWeekKeys.map((wk) => (
                <Link
                  key={wk}
                  to={`/student/weeks/${wk}`}
                  className="text-[#376593] hover:text-[#194d79] underline decoration-[#c7d9ea] underline-offset-2"
                >
                  {weekShortLabel(wk)}
                </Link>
              ))}
            </div>
          )}
        </div>

        <StatusCountsGrid counts={counts} />
      </section>

      {/* Chronological Overall Progress */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 sm:p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          {t('monthly.overallProgress')}
        </h3>
        {overallUpdates.length === 0 ? (
          <p className="text-sm text-[#8a96a8]">
            {t('monthly.noOverallUpdates')}
          </p>
        ) : (
          <ul className="divide-y divide-[#eef0f5] -my-2">
            {overallUpdates.map((item) => {
              const range =
                item.week_start && item.week_end
                  ? formatWeekDateRange(item.week_start, item.week_end, locale)
                  : '';
              return (
                <li
                  key={item.report_id || item.week_key}
                  className="py-3 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusPill
                        status={item.status}
                        resolved={item.request_resolved}
                      />
                      {range && <span className="text-[#8a96a8]">{range}</span>}
                    </div>
                    <p className="text-sm text-[#1c2430] leading-relaxed whitespace-pre-wrap">
                      {item.overall_text}
                    </p>
                  </div>
                  <Link
                    to={`/student/weeks/${item.week_key}`}
                    className="shrink-0 text-xs text-[#376593] hover:text-[#194d79] font-medium"
                  >
                    {weekShortLabel(item.week_key)} →
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Project Updates */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 sm:p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
          Project Updates
        </h3>
        {projectUpdates.length === 0 ? (
          <p className="text-sm text-[#8a96a8]">
            No project updates recorded for this month.
          </p>
        ) : (
          <ul className="divide-y divide-[#eef0f5] -my-2">
            {projectUpdates.map((item, idx) => (
              <li
                key={`${item.report_id}-${item.project_id}-${idx}`}
                className="py-3 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      to={`/student/projects/${item.project_id}`}
                      className="font-semibold text-[#194d79] hover:underline"
                    >
                      {item.project_title}
                    </Link>
                    {item.stage_label && (
                      <span className="px-2 py-0.5 rounded bg-[#f2f4f8] text-[#376593]">
                        {item.stage_label}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#1c2430] leading-relaxed">{item.body_text}</p>
                </div>
                <Link
                  to={`/student/weeks/${item.week_key}`}
                  className="shrink-0 text-xs text-[#376593] hover:text-[#194d79] font-medium"
                >
                  {weekShortLabel(item.week_key)} →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Aggregated PI Feedback */}
      {feedbackItems.length > 0 && (
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-5 sm:p-6 space-y-3">
          <h3 className="text-base font-semibold text-[#1c2430] tracking-tight">
            PI Feedback
          </h3>
          <div className="divide-y divide-[#eef0f5] -my-2">
            {feedbackItems.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold text-[#1c2430]">
                    {item.author_name}
                  </div>
                  <p className="text-sm text-[#1c2430] leading-relaxed">{item.body_text}</p>
                </div>
                <Link
                  to={`/student/weeks/${item.week_key}`}
                  className="shrink-0 text-xs text-[#376593] hover:text-[#194d79] font-medium"
                >
                  {weekShortLabel(item.week_key)} →
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
