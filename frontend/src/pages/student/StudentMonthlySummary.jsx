import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { meApi } from '../../api/me.js';
import { weekShortLabel } from './StudentLayout.jsx';

export default function StudentMonthlySummary() {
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
  const submittedWeekKeys = summary.submitted_week_keys || [];
  const projectUpdates = summary.project_updates || [];
  const feedbackItems = summary.feedback || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          {summary.label}
        </h2>
        <span className="text-xs text-[#515f74]">
          {summary.submitted_weeks} of {summary.total_weeks} weekly reports submitted
        </span>
      </div>

      {/* Fixed-Format Submission Recap & Week Jumps */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Monthly Summary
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
            <div className="text-[#515f74]">On Track</div>
            <div className="text-base font-semibold text-[#1f6b3b] tabular-nums mt-0.5">
              {counts.on_track ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
            <div className="text-[#515f74]">Slow</div>
            <div className="text-base font-semibold text-[#9a5b08] tabular-nums mt-0.5">
              {counts.slow ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
            <div className="text-[#515f74]">Need PI</div>
            <div className="text-base font-semibold text-[#b42318] tabular-nums mt-0.5">
              {counts.need_pi ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-[#e2e6ee] bg-[#f9f9fd] px-3 py-2.5">
            <div className="text-[#515f74]">Missing</div>
            <div className="text-base font-semibold text-[#515f74] tabular-nums mt-0.5">
              {counts.missing ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* Project Updates & Milestones */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
        <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
          Project Updates &amp; Milestones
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
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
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
