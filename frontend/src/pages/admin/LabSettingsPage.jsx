import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatAcademicMeta } from './AdminLayout.jsx';

const DEFAULT_DEGREES = ['PhD', 'Master', 'Undergrad', 'Visiting'];

function TempPasswordModal({ info, onClose }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(info.tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2430]/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="temp-pw-title"
        className="w-full max-w-md bg-white rounded-2xl border border-[#dce2ec] shadow-xl p-6 space-y-4 text-xs"
      >
        <div className="space-y-1">
          <h3
            id="temp-pw-title"
            className="text-lg font-semibold tracking-tight text-[#194d79]"
          >
            {info.title}
          </h3>
          <p className="text-[#515f74] leading-relaxed">
            For <span className="font-semibold text-[#1c2430]">{info.name}</span> ({info.email}).
            This temporary password is shown only once. Share it securely — the member will be
            required to change it on sign-in.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#d6dce6] bg-[#f9f9fd] px-3.5 py-2.5">
          <code className="font-mono text-sm font-semibold text-[#194d79] select-all break-all">
            {info.tempPassword}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 px-2.5 py-1 rounded-md border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white font-medium transition cursor-pointer"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LabSettingsPage() {
  const { user: currentUser } = useAuth();

  const [allUsers, setAllUsers] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filterYear, setFilterYear] = useState('');
  const [filterDegree, setFilterDegree] = useState('');
  const initialLoadedRef = useRef(false);
  const requestSeqRef = useRef(0);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('STUDENT');
  const [newYear, setNewYear] = useState('');
  const [newDegree, setNewDegree] = useState('');
  const [newCohort, setNewCohort] = useState('');
  const [adding, setAdding] = useState(false);

  const [busyUserId, setBusyUserId] = useState(null);
  const [tempPwModal, setTempPwModal] = useState(null);

  const fetchRoster = useCallback(async (year, degree) => {
    const params = {};
    if (year) params.year = Number(year);
    if (degree) params.degree = degree;
    const list = await adminApi.listUsers(params);
    return list || [];
  }, []);

  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;
    const isInitial = !initialLoadedRef.current;
    if (isInitial) {
      initialLoadedRef.current = true;
      setLoading(true);
    }
    setError('');

    fetchRoster(filterYear, filterDegree)
      .then((list) => {
        if (!active || seq !== requestSeqRef.current) return;
        setMembers(list);
        if (isInitial && !filterYear && !filterDegree) {
          setAllUsers(list);
        }
      })
      .catch((err) => {
        if (!active || seq !== requestSeqRef.current) return;
        setError(err?.message || 'Unable to load lab members.');
      })
      .finally(() => {
        if (!active || seq !== requestSeqRef.current) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filterYear, filterDegree, fetchRoster]);

  const yearOptions = useMemo(() => {
    const years = new Set([2026, 2025, 2024, 2023]);
    allUsers.forEach((u) => {
      if (u.enrolled_year) years.add(u.enrolled_year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [allUsers]);

  const degreeOptions = useMemo(() => {
    const degrees = new Set(DEFAULT_DEGREES);
    allUsers.forEach((u) => {
      if (u.degree_track) degrees.add(u.degree_track);
    });
    return Array.from(degrees);
  }, [allUsers]);

  const allActiveCount = allUsers.filter((u) => u.is_active).length;
  const allInactiveCount = allUsers.filter((u) => !u.is_active).length;
  const activeMembers = members.filter((u) => u.is_active);
  const inactiveMembers = members.filter((u) => !u.is_active);
  const isFiltered = Boolean(filterYear || filterDegree);

  async function handleAddMember(e) {
    e.preventDefault();
    const cleanedName = newName.trim();
    const cleanedEmail = newEmail.trim();
    if (!cleanedName || !cleanedEmail) {
      setError('Full name and school email are required.');
      return;
    }
    setAdding(true);
    setError('');
    try {
      const payload = {
        name: cleanedName,
        email: cleanedEmail,
        role: newRole,
      };
      if (newYear.trim()) payload.enrolled_year = Number(newYear.trim());
      if (newDegree.trim()) payload.degree_track = newDegree.trim();
      if (newCohort.trim()) payload.cohort_year = Number(newCohort.trim());

      const res = await adminApi.createUser(payload);
      setAllUsers((prev) => [res.user, ...prev]);
      const seq = ++requestSeqRef.current;
      const refreshed = await fetchRoster(filterYear, filterDegree);
      if (seq === requestSeqRef.current) {
        setMembers(refreshed);
      }
      setNewName('');
      setNewEmail('');
      setNewRole('STUDENT');
      setNewYear('');
      setNewDegree('');
      setNewCohort('');
      setTempPwModal({
        title: 'Temporary Password Created',
        name: res.user.name,
        email: res.user.email,
        tempPassword: res.temp_password,
      });
    } catch (err) {
      setError(err?.message || 'Unable to add lab member.');
    } finally {
      setAdding(false);
    }
  }

  async function handleUpdateMember(member, patch) {
    if (busyUserId) return;
    setBusyUserId(member.id);
    setError('');
    try {
      const updated = await adminApi.updateUser(member.id, patch);
      setMembers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setAllUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      setError(err?.message || 'Unable to update member.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleResetPassword(member) {
    if (busyUserId) return;
    setBusyUserId(member.id);
    setError('');
    try {
      const res = await adminApi.resetUserPassword(member.id);
      setTempPwModal({
        title: 'Password Reset',
        name: member.name,
        email: member.email,
        tempPassword: res.temp_password,
      });
    } catch (err) {
      setError(err?.message || 'Unable to reset password.');
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd]">
      <div className="max-w-3xl mx-auto space-y-5">
        <div>
          <Link
            to="/admin/reports"
            className="text-xs font-medium text-[#376593] hover:text-[#194d79]"
          >
            ← Back to Reports
          </Link>
        </div>

        <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
          Lab Settings
        </h2>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
          >
            {error}
          </div>
        )}

        {/* Add Lab Member */}
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4 text-xs">
          <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
            Add Lab Member
          </h3>
          <form onSubmit={handleAddMember} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                aria-label="Full name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full name"
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
              <input
                type="email"
                aria-label="School email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="School email (@zjnu.edu.cn)"
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
              <select
                aria-label="Role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
              >
                <option value="STUDENT">Student</option>
                <option value="ADMIN">Administrator</option>
              </select>
              <input
                type="number"
                aria-label="Enrollment year"
                min={1990}
                max={2100}
                value={newYear}
                onChange={(e) => setNewYear(e.target.value)}
                placeholder="Enrolled (e.g. 2026)"
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                list="degree-track-options"
                aria-label="Degree track"
                value={newDegree}
                onChange={(e) => setNewDegree(e.target.value)}
                placeholder="Degree (optional, e.g. PhD)"
                className="lg:col-span-2 rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
              <datalist id="degree-track-options">
                {DEFAULT_DEGREES.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
              <input
                type="number"
                aria-label="Cohort year"
                min={1990}
                max={2100}
                value={newCohort}
                onChange={(e) => setNewCohort(e.target.value)}
                placeholder="Cohort year (optional)"
                className="rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={adding}
                  className="w-full sm:w-auto academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer disabled:opacity-60"
                >
                  {adding ? 'Adding...' : '+ Add Member'}
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Lab Members Roster */}
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-md">
              <h3 className="text-[15px] font-semibold text-[#1c2430] tracking-tight">
                Lab Members
              </h3>
              <p className="text-[#515f74]">
                Accounts are never deleted. Inactive members are excluded from weekly tracking
                while preserving past history.
              </p>
              <div className="pt-1 text-xs font-medium text-[#194d79] tabular-nums">
                {allActiveCount} active · {allInactiveCount} alumni / inactive
                {isFiltered && (
                  <span className="font-normal text-[#515f74]">
                    {' '}
                    (showing {members.length})
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative inline-flex items-center">
                <select
                  aria-label="Filter by year"
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-2.5 pr-7 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer transition"
                >
                  <option value="">All Years</option>
                  {yearOptions.map((yr) => (
                    <option key={yr} value={String(yr)}>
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

              <div className="relative inline-flex items-center">
                <select
                  aria-label="Filter by degree"
                  value={filterDegree}
                  onChange={(e) => setFilterDegree(e.target.value)}
                  className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-2.5 pr-7 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer transition"
                >
                  <option value="">All Degrees</option>
                  {degreeOptions.map((deg) => (
                    <option key={deg} value={deg}>
                      {deg}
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

              {isFiltered && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterYear('');
                    setFilterDegree('');
                  }}
                  className="text-xs text-[#376593] hover:text-[#194d79] font-medium cursor-pointer pl-1"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <p className="py-4 text-[#515f74]">Loading lab members...</p>
          ) : members.length === 0 ? (
            <p className="py-4 text-center text-[#8a96a8]">
              No members match the selected filter.
            </p>
          ) : (
            <>
              <div className="divide-y divide-[#eef0f5]">
                {activeMembers.map((m) => {
                  const isSelf = currentUser?.id === m.id;
                  const meta = formatAcademicMeta(m);
                  const roleLabel = m.role === 'ADMIN' ? 'Administrator' : 'Student';
                  return (
                    <div
                      key={m.id}
                      id={`lab-member-${m.id}`}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar user={m} size="sm" />
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1c2430]">{m.name}</span>
                            <span className="text-[#8a96a8]">{m.email}</span>
                          </div>
                          <div className="text-[#515f74]">
                            {meta ? `${meta} · ${roleLabel}` : roleLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyUserId === m.id}
                          onClick={() =>
                            handleUpdateMember(m, {
                              participates_in_reports: !m.participates_in_reports,
                            })
                          }
                          title="Whether this member is tracked in weekly check-in counts"
                          className={`px-2.5 py-1 rounded-full border text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
                            m.participates_in_reports
                              ? 'border-[#c7d9ea] bg-[#eef4f9] text-[#194d79]'
                              : 'border-[#d6dce6] bg-white text-[#8a96a8] hover:text-[#515f74]'
                          }`}
                        >
                          {m.participates_in_reports
                            ? 'Weekly reports: On'
                            : 'Weekly reports: Off'}
                        </button>

                        <button
                          type="button"
                          disabled={busyUserId === m.id}
                          onClick={() => handleResetPassword(m)}
                          className="px-2.5 py-1 rounded-full border border-[#d6dce6] bg-white text-[#376593] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                        >
                          Reset Password
                        </button>

                        <button
                          type="button"
                          disabled={isSelf || busyUserId === m.id}
                          onClick={() => handleUpdateMember(m, { is_active: false })}
                          title={
                            isSelf
                              ? 'You cannot deactivate your own account'
                              : 'Click to mark inactive / alumni'
                          }
                          className="px-3 py-1 rounded-full border border-[#a7d7b8] bg-[#eaf6ee] text-[#1f6b3b] font-medium hover:bg-[#fef6e7] hover:border-[#f0ce8c] hover:text-[#9a5b08] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          ● Active
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {inactiveMembers.length > 0 && (
                <div className="pt-3 border-t border-[#eef0f5] space-y-2">
                  <div className="text-xs uppercase tracking-wider font-semibold text-[#8a96a8]">
                    Alumni / Inactive ({inactiveMembers.length})
                  </div>
                  <div className="divide-y divide-[#eef0f5]">
                    {inactiveMembers.map((m) => {
                      const meta = formatAcademicMeta(m);
                      return (
                        <div
                          key={m.id}
                          id={`lab-member-${m.id}`}
                          className="py-3 flex flex-wrap items-center justify-between gap-3 text-[#515f74]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar user={m} size="sm" />
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-[#515f74]">{m.name}</span>
                                <span className="text-[#8a96a8]">{m.email}</span>
                              </div>
                              {meta && <div className="text-[#8a96a8]">{meta}</div>}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyUserId === m.id}
                              onClick={() => handleResetPassword(m)}
                              className="px-2.5 py-1 rounded-full border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              disabled={busyUserId === m.id}
                              onClick={() => handleUpdateMember(m, { is_active: true })}
                              title="Click to reactivate"
                              className="px-3 py-1 rounded-full border border-[#d6dce6] bg-[#f4f6fa] text-[#515f74] font-medium hover:border-[#194d79] hover:text-[#194d79] transition cursor-pointer disabled:opacity-60"
                            >
                              ○ Inactive
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {tempPwModal && (
        <TempPasswordModal info={tempPwModal} onClose={() => setTempPwModal(null)} />
      )}
    </main>
  );
}
