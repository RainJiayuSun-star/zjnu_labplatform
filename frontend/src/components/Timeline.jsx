import { useEffect, useState } from 'react';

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
  footer = null,
  className = '',
}) {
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

  return (
    <aside
      className={`bg-white border-b lg:border-b-0 lg:border-r border-[#e2e6ee] p-3 flex flex-col justify-between gap-4 ${className}`.trim()}
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-1.5 pb-2 border-b border-[#eef0f5]">
          <span className="text-xs uppercase tracking-wider font-semibold text-[#515f74]">
            Timeline
          </span>
          {yearOptions.length > 0 && (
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
              <svg
                className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2"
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
          )}
        </div>

        <nav className="divide-y divide-[#eef0f5]" aria-label="Timeline months and weeks">
          {months.map((month, idx) => {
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
                        onClick={() => onSelectMonth(month.year_month)}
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
                          onClick={() => onSelectWeek?.(week.week_key)}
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
          })}
        </nav>
      </div>

      {footer && (
        <div className="hidden lg:block pt-3 border-t border-[#eef0f5] px-1.5 text-xs text-[#515f74] space-y-1">
          {footer}
        </div>
      )}
    </aside>
  );
}
