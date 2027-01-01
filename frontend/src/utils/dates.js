const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekShortLabel(weekKey) {
  if (!weekKey || typeof weekKey !== 'string') return 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  return match ? `W${match[1]}` : weekKey;
}

export function weekLongLabel(weekKey, locale = 'en') {
  if (!weekKey || typeof weekKey !== 'string') return locale === 'zh-CN' ? '周报' : 'Week';
  const match = weekKey.match(/W(\d{2})$/i);
  if (!match) return weekKey;
  const num = Number(match[1]);
  return locale === 'zh-CN' ? `第 ${num} 周` : `Week ${num}`;
}

export function formatWeekWithYear(weekKey, weekStart, weekYear, locale = 'en') {
  const shortWeek = weekShortLabel(weekKey);
  if (weekStart && typeof weekStart === 'string') {
    const match = weekStart.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) {
        return locale === 'zh-CN'
          ? `${year}年${month}月 · ${shortWeek}`
          : `${SHORT_MONTHS[month - 1]} ${year} · ${shortWeek}`;
      }
    }
  }
  const derivedYear =
    weekYear || (typeof weekKey === 'string' ? weekKey.match(/^(\d{4})-/)?.[1] : null);
  return derivedYear ? `${derivedYear} · ${shortWeek}` : shortWeek;
}

export function formatWeekDateRange(weekStart, weekEnd, locale = 'en') {
  const parse = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  };
  const s = parse(weekStart);
  const e = parse(weekEnd);
  if (!s || !e) return '';
  if (locale === 'zh-CN') {
    if (s.year !== e.year) {
      return `${s.year}年${s.month}月${s.day}日 – ${e.year}年${e.month}月${e.day}日`;
    }
    return `${s.year}年${s.month}月${s.day}日 – ${e.month}月${e.day}日`;
  }
  if (s.year !== e.year) {
    return `${SHORT_MONTHS[s.month - 1]} ${s.day}, ${s.year} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
  }
  return `${SHORT_MONTHS[s.month - 1]} ${s.day} – ${SHORT_MONTHS[e.month - 1]} ${e.day}, ${e.year}`;
}

export function formatShortDate(iso, locale = 'en') {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (locale === 'zh-CN') {
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestamp(iso, locale = 'en') {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (locale === 'zh-CN') {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
  }
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function previousIsoWeekKey(weekStart) {
  if (!weekStart || typeof weekStart !== 'string') return null;
  const match = weekStart.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, dayOfMonth));
  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== dayOfMonth
  ) {
    return null;
  }
  // Move back 7 days in UTC to land in the immediately preceding ISO week
  d.setUTCDate(d.getUTCDate() - 7);
  // Shift to Thursday of that week to determine ISO week-year and week number
  const day = d.getUTCDay() || 7;
  const thursday = new Date(d.getTime());
  thursday.setUTCDate(thursday.getUTCDate() + (4 - day));
  const isoYear = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((thursday - jan1) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}
