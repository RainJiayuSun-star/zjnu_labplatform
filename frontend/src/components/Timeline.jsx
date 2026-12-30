import { useEffect, useId, useState } from 'react';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ChevronIcon({ open = false, className = 'w-4 h-4 text-[#515f74] shrink-0' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {open ? <path d="m6 9 6 6 6-6" /> : <path d="m9 18 6-6-6-6" />}
    </svg>
  );
}

function defaultWeekShort(week) {
  const key = week?.week_key || '';
  const match = key.match(/W(\d{2})$/i);
  if (match) return `W${match[1]}`;
  return key || 'Week';
}

function parseIsoDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return {
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function defaultWeekRange(week) {
  const start = parseIsoDate(week?.week_start);
  const end = parseIsoDate(week?.week_end);
  if (!start || !end) return '';
  return `${SHORT_MONTHS[start.month - 1]} ${start.day} – ${SHORT_MONTHS[end.month - 1]} ${end.day}`;
}

export default function Timeline({
  year,
  availableYears = [],
  onYearChange,
  months = [],
  activeWeekKey = null,
  activeYearMonth = null,
  onSelectWeek,
  onSelectMonth,
  expandedMonths: controlledExpanded,
  onToggleMonth,
  renderWeekMeta,
  formatWeekShort = defaultWeekShort,
  formatWeekRange = defaultWeekRange,
  loading = false,
  error = '',
  onRetry,
  emptyMessage = 'No reporting weeks available.',
  mobileSummaryLabel = null,
  headerAction = null,
  footer = null,
  className = '',
}) {
  const navPanelId = useId();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [internalExpanded, setInternalExpanded] = useState(() => {
    const initial = {};
    months.forEach((m, idx) => {
      const containsActive =
        activeYearMonth === m.year_month ||
        (activeWeekKey && m.weeks?.some((w) => w.week_key === activeWeekKey));
      initial[m.year_month] = idx < 2 || Boolean(containsActive);
    });
    return initial;
  });

  useEffect(() => {
    if (controlledExpanded) return;
    setInternalExpanded((prev) => {
      const next = { ...prev };
      let changed = false;
      months.forEach((m, idx) => {
        const containsActive =
          activeYearMonth === m.year_month ||
          (activeWeekKey && m.weeks?.some((w) => w.week_key === activeWeekKey));
        if (next[m.year_month] === undefined) {
          next[m.year_month] = idx < 2 || Boolean(containsActive);
          changed = true;
        } else if (containsActive && !next[m.year_month]) {
          next[m.year_month] = true;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [months, activeWeekKey, activeYearMonth, controlledExpanded]);

  const expandedMap = controlledExpanded || internalExpanded;

  function handleToggle(yearMonth) {
    if (onToggleMonth) {
      onToggleMonth(yearMonth);
      return;
    }
    setInternalExpanded((prev) => ({
      ...prev,
      [yearMonth]: !prev[yearMonth],
    }));
  }

  const yearOptions = availableYears.length > 0 ? availableYears : year ? [year] : [];

  let resolvedMobileLabel = mobileSummaryLabel;
  if (!resolvedMobileLabel) {
    if (activeYearMonth) {
      const matchedMonth = months.find((m) => m.year_month === activeYearMonth);
      resolvedMobileLabel = matchedMonth?.label || activeYearMonth;
    } else if (activeWeekKey) {
      let matchedWeek = null;
      for (const m of months) {
        const found = (m.weeks || []).find((w) => w.week_key === activeWeekKey);
        if (found) {
          matchedWeek = found;
          break;
        }
      }
      if (matchedWeek) {
        const shortLabel = formatWeekShort(matchedWeek);
        const rangeLabel = formatWeekRange(matchedWeek);
        resolvedMobileLabel = rangeLabel ? `${shortLabel} · ${rangeLabel}` : shortLabel;
      } else {
        resolvedMobileLabel = activeWeekKey;
      }
    } else {
      resolvedMobileLabel = 'Timeline';
    }
  }

  function handleSelectMonthClick(yearMonth) {
    setMobileOpen(false);
    onSelectMonth?.(yearMonth);
  }

  function handleSelectWeekClick(weekKey) {
    setMobileOpen(false);
    onSelectWeek?.(weekKey);
  }

  return (
    <aside
      className={`bg-white border-b lg:border-b-0 border-[#e2e6ee] ${className}`.trim()}
    >
      <div className="p-3 lg:border-r border-[#e2e6ee] flex flex-col justify-between gap-3 lg:gap-4 h-full lg:w-[var(--sidebar-panel-w,100%)]">
      <div className="space-y-1.5">
        {/* Compact mobile week switcher (<lg) */}
        <div className="flex lg:hidden items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-[#194d79] truncate">
            {resolvedMobileLabel}
          </span>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls={navPanelId}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#d6dce6] bg-[#fcfcfd] text-xs font-medium text-[#1c2430] hover:border-[#194d79] hover:text-[#194d79] transition cursor-pointer shrink-0"
          >
            <span>History</span>
            <ChevronIcon open={mobileOpen} className="w-3.5 h-3.5 text-[#515f74] shrink-0" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-1 rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-2.5 py-2 text-xs text-[#b42318] flex flex-wrap items-center justify-between gap-2"
          >
            <span className="min-w-0 flex-1">{error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 font-semibold text-[#194d79] hover:underline cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div id={navPanelId} className={`${mobileOpen ? 'block' : 'hidden'} lg:block space-y-1.5`}>
          <div className="flex items-center justify-between gap-2 px-1.5 pb-2 border-b border-[#eef0f5] min-h-[2rem]">
            <span className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
              Timeline
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {yearOptions.length === 1 ? (
                <span className="text-xs font-medium text-[#515f74] tabular-nums">
                  {yearOptions[0]}
                </span>
              ) : yearOptions.length > 1 ? (
                <div className="relative inline-flex items-center">
                  <select
                    aria-label="Select year"
                    value={year ?? yearOptions[0]}
                    onChange={(e) => onYearChange?.(Number(e.target.value))}
                    className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-2.5 pr-7 py-1 focus:outline-none focus:border-[#194d79] cursor-pointer transition"
                  >
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                  <ChevronIcon
                    open
                    className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2"
                  />
                </div>
              ) : null}
              {headerAction}
            </div>
          </div>

          <nav className="divide-y divide-[#eef0f5]" aria-label="Timeline months and weeks">
            {loading && months.length === 0 ? (
              <p className="px-1.5 py-2 text-xs text-[#515f74]">Loading timeline...</p>
            ) : !error && months.length === 0 ? (
              <p className="px-1.5 py-2 text-xs text-[#8a96a8]">{emptyMessage}</p>
            ) : (
              months.map((month, idx) => {
                const isOpen = Boolean(expandedMap[month.year_month]);
                const isMonthActive = activeYearMonth === month.year_month;

                return (
                  <div key={month.year_month} className={`${idx > 0 ? 'pt-1.5' : ''} pb-1.5 space-y-0.5`}>
                    <button
                      type="button"
                      onClick={() => handleToggle(month.year_month)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between px-1.5 py-1 text-[13px] font-medium text-[#1c2430] hover:text-[#194d79] transition cursor-pointer"
                    >
                      <span>{month.label}</span>
                      <ChevronIcon open={isOpen} />
                    </button>

                    {isOpen && (
                      <div className="flex lg:flex-col gap-0.5 overflow-x-auto lg:overflow-visible pb-0.5 lg:pb-0">
                        {onSelectMonth && (
                          <button
                            type="button"
                            onClick={() => handleSelectMonthClick(month.year_month)}
                            aria-current={isMonthActive ? 'page' : undefined}
                            className={`shrink-0 text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                              isMonthActive
                                ? 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea] font-medium'
                                : 'text-[#515f74] hover:bg-[#f4f6fa] border border-transparent'
                            }`}
                          >
                            Monthly Summary
                          </button>
                        )}

                        {(month.weeks || []).map((week) => {
                          const isActive = !activeYearMonth && activeWeekKey === week.week_key;
                          const rangeLabel = formatWeekRange(week);
                          const shortLabel = formatWeekShort(week);

                          return (
                            <button
                              key={week.week_key}
                              type="button"
                              onClick={() => handleSelectWeekClick(week.week_key)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`shrink-0 text-left px-2.5 py-1.5 rounded-lg text-xs leading-snug transition cursor-pointer ${
                                isActive
                                  ? 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]'
                                  : 'text-[#1c2430] hover:bg-[#f4f6fa] border border-transparent'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold tabular-nums">{shortLabel}</span>
                                {renderWeekMeta ? renderWeekMeta(week) : null}
                              </div>
                              {rangeLabel && (
                                <div className="text-xs text-[#515f74]">{rangeLabel}</div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </nav>
        </div>
      </div>

      {footer && (
        <div className="hidden lg:block pt-3 border-t border-[#eef0f5] px-1.5 text-xs text-[#515f74] space-y-1">
          {footer}
        </div>
      )}
      </div>
    </aside>
  );
}
