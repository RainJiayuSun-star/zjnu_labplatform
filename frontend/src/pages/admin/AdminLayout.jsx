import { Outlet } from 'react-router-dom';

export function formatAcademicMeta(member) {
  const parts = [];
  if (member?.degree_track) parts.push(member.degree_track);
  if (member?.enrolled_year && member?.cohort_year) {
    parts.push(`${member.enrolled_year}–${member.cohort_year}`);
  } else if (member?.enrolled_year) {
    parts.push(`Enrolled ${member.enrolled_year}`);
  } else if (member?.cohort_year) {
    parts.push(`Cohort ${member.cohort_year}`);
  }
  return parts.join(' · ');
}

export function parseYearFromAdminRoute(pathname, weekKey, yearMonth) {
  const fromParam = weekKey || yearMonth || '';
  let match = fromParam.match(/^(\d{4})-/);
  if (!match && typeof pathname === 'string') {
    match = pathname.match(/^\/admin\/(?:reports|months)\/(\d{4})-/);
  }
  if (!match) return null;
  const yr = Number(match[1]);
  return Number.isFinite(yr) && yr >= 1990 && yr <= 2100 ? yr : null;
}

export default function AdminLayout() {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f9f9fd]">
      <Outlet />
    </div>
  );
}
