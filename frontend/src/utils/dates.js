const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekShortLabel(weekKey) {
  if (!weekKey || typeof weekKey !== 'string') return 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  return match ? `W${match[1]}` : weekKey;
}

export function weekLongLabel(weekKey) {
  if (!weekKey || typeof weekKey !== 'string') return 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  return match ? `Week ${Number(match[1])}` : weekKey;
}

export function formatWeekWithYear(weekKey, weekStart, weekYear) {
  const shortWeek = weekShortLabel(weekKey);
  if (weekStart && typeof weekStart === 'string') {
    const match = weekStart.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) {
        return `${SHORT_MONTHS[month - 1]} ${year} · ${shortWeek}`;
      }
    }
  }
  const derivedYear =
    weekYear || (typeof weekKey === 'string' ? weekKey.match(/^(\d{4})-/)?.[1] : null);
  return derivedYear ? `${derivedYear} · ${shortWeek}` : shortWeek;
}

export function formatWeekDateRange(weekStart, weekEnd) {
  const parse = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  };
  const s = parse(weekStart);
  const e = parse(weekEnd);
  if (!s || !e) return '';
  if (s.year !== e.year) {
    return `${SHORT_MONTHS[s.month - 1]} ${s.day}, ${s.year} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
  }
  return `${SHORT_MONTHS[s.month - 1]} ${s.day} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
