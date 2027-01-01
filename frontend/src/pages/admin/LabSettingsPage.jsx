import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/admin.js';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { useDialogFocusTrap } from '../../utils/useDialogFocusTrap.js';
import { useEventStream } from '../../utils/useEventStream.js';
import { formatAcademicMeta } from './AdminLayout.jsx';

const DEFAULT_DEGREES = ['PhD', 'Master', 'Undergrad', 'Visiting'];

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g., plain HTTP LAN origin)
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok =
      typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}

function TempPasswordModal({ info, onClose, restoreFocusRef = null }) {
  const [copiedKey, setCopiedKey] = useState(null); // 'pw' | 'msg' | null
  const [hasCopied, setHasCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);

  const dialogRef = useRef(null);
  const primaryCopyRef = useRef(null);
  const hasCopiedRef = useRef(hasCopied);
  const confirmingDismissRef = useRef(confirmingDismiss);

  hasCopiedRef.current = hasCopied;
  confirmingDismissRef.current = confirmingDismiss;

  const loginMessage = [
    `Lab Platform account ready for ${info.name}`,
    `Sign-in URL: ${window.location.origin}/login`,
    `Email: ${info.email}`,
    `Temporary password: ${info.tempPassword}`,
    'You will be required to change this password on first sign-in.',
  ].join('\n');

  useDialogFocusTrap({
    open: true,
    dialogRef,
    initialFocusRef: primaryCopyRef,
    restoreFocusRef,
    onEscape: () => {
      if (hasCopiedRef.current) {
        onClose?.();
      } else if (confirmingDismissRef.current) {
        setConfirmingDismiss(false);
      } else {
        setConfirmingDismiss(true);
      }
    },
  });

  async function handleCopy(text, key) {
    setCopyError('');
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setHasCopied(true);
      setConfirmingDismiss(false);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } else {
      setCopyError('Unable to copy automatically. Please select and copy the text manually.');
    }
  }

  function handleRequestClose() {
    if (hasCopied) {
      onClose();
    } else {
      setConfirmingDismiss(true);
    }
  }

  return (
    <div
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleRequestClose();
      }}
      className="fixed inset-0 z-50 bg-[#1c2430]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="temp-pw-title"
        tabIndex={-1}
        className="w-full max-w-md bg-white rounded-2xl border border-[#dce2ec] shadow-xl p-6 space-y-4 text-xs focus:outline-none"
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
            ref={primaryCopyRef}
            type="button"
            onClick={() => handleCopy(info.tempPassword, 'pw')}
            className="shrink-0 px-2.5 py-1 rounded-md border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            {copiedKey === 'pw' ? 'Copied' : 'Copy'}
          </button>
        </div>

        {copyError && (
          <p role="alert" className="text-xs text-[#b42318]">
            {copyError}
          </p>
        )}

        {confirmingDismiss ? (
          <div className="rounded-lg border border-[#f5c2bc] bg-[#fffaf8] p-3 space-y-2.5">
            <p className="text-[#b42318]">
              This temporary password has not been copied yet. Close anyway? It cannot be viewed
              again without resetting.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDismiss(false)}
                className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] font-medium cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-[#b42318] text-white font-medium hover:bg-[#912018] cursor-pointer"
              >
                Close Without Copying
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleCopy(loginMessage, 'msg')}
              className="px-3 py-2 rounded-lg border border-[#d6dce6] bg-white text-[#376593] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              {copiedKey === 'msg' ? 'Copied message' : 'Copy login message'}
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              className="academic-blue px-4 py-2 rounded-lg font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function MemberEditModal({ member, isSelf, degreeOptions, busy, onSave, onCancel }) {
  const [name, setName] = useState(member.name || '');
  const [degreeTrack, setDegreeTrack] = useState(member.degree_track || '');
  const [enrolledYear, setEnrolledYear] = useState(
    member.enrolled_year ? String(member.enrolled_year) : '',
  );
  const [cohortYear, setCohortYear] = useState(
    member.cohort_year ? String(member.cohort_year) : '',
  );
  const [role, setRole] = useState(member.role || 'STUDENT');
  const [localError, setLocalError] = useState('');
  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useDialogFocusTrap({
    open: true,
    dialogRef,
    initialFocusRef: nameInputRef,
    onEscape: () => {
      if (!busyRef.current) onCancel();
    },
  });

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setLocalError('Name is required.');
      return;
    }
    const patch = {
      name: cleanedName,
      degree_track: degreeTrack.trim() || null,
      enrolled_year: enrolledYear.trim() ? Number(enrolledYear.trim()) : null,
      cohort_year: cohortYear.trim() ? Number(cohortYear.trim()) : null,
    };
    if (!isSelf && role !== member.role) {
      patch.role = role;
    }
    setLocalError('');
    try {
      await onSave(patch);
    } catch (err) {
      setLocalError(err?.message || 'Unable to save member changes.');
    }
  }

  const idPrefix = `edit-member-${member.id}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idPrefix}-title`}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl p-6 sm:p-7 space-y-5 text-xs focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <h3
            id={`${idPrefix}-title`}
            className="text-lg font-semibold text-[#1c2430] tracking-tight"
          >
            Edit Member
          </h3>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close Edit Member dialog"
            className="w-9 h-9 rounded-full border border-[#1c2430]/70 text-[#1c2430] hover:bg-[#f4f6f9] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            <svg
              viewBox="0 0 16 16"
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 4L12 12M12 4L4 12" />
            </svg>
          </button>
        </div>

        {localError && (
          <div
            role="alert"
            className="rounded-xl border border-[#f5c2bc] bg-[#fdecea] px-3.5 py-2.5 text-xs text-[#b42318]"
          >
            {localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-name`} className="block text-xs font-medium text-[#1c2430]">
              Full Name
            </label>
            <input
              ref={nameInputRef}
              id={`${idPrefix}-name`}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-role`} className="block text-xs font-medium text-[#1c2430]">
              Role
            </label>
            <select
              id={`${idPrefix}-role`}
              disabled={isSelf}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30 disabled:opacity-60"
            >
              <option value="STUDENT">Student</option>
              <option value="ADMIN">Administrator</option>
            </select>
            {!isSelf && role !== member.role && (
              <p className="text-xs text-[#9a5b08]">
                Changing role alters administrator permissions immediately.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-degree`} className="block text-xs font-medium text-[#1c2430]">
                Degree Track
              </label>
              <input
                id={`${idPrefix}-degree`}
                type="text"
                list="lab-degree-suggestions"
                value={degreeTrack}
                onChange={(e) => setDegreeTrack(e.target.value)}
                placeholder="e.g., PhD Candidate"
                className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-enrolled`} className="block text-xs font-medium text-[#1c2430]">
                Enrollment Year
              </label>
              <input
                id={`${idPrefix}-enrolled`}
                type="number"
                min={1990}
                max={2100}
                value={enrolledYear}
                onChange={(e) => setEnrolledYear(e.target.value)}
                placeholder="e.g., 2025"
                className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-cohort`} className="block text-xs font-medium text-[#1c2430]">
              Cohort Year
            </label>
            <input
              id={`${idPrefix}-cohort`}
              type="number"
              min={1990}
              max={2100}
              value={cohortYear}
              onChange={(e) => setCohortYear(e.target.value)}
              placeholder="e.g., 2029"
              className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="academic-blue px-5 py-2.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
            >
              {busy ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-5 py-2.5 rounded-full bg-[#eef2f6] text-[#1c2430] text-xs font-medium hover:bg-[#e2e8f0] transition-colors cursor-pointer disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function LabSettingsPage() {
  const { t } = useI18n();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [allUsers, setAllUsers] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');

  const [filterYear, setFilterYear] = useState('');
  const [filterDegree, setFilterDegree] = useState('');
  const initialLoadedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const [retryKey, setRetryKey] = useState(0);

  const [showAddForm, setShowAddForm] = useState(false);
  const [addError, setAddError] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('STUDENT');
  const [newYear, setNewYear] = useState('');
  const [newDegree, setNewDegree] = useState('');
  const [newCohort, setNewCohort] = useState('');
  const [adding, setAdding] = useState(false);
  const addMemberBtnRef = useRef(null);
  const addDialogRef = useRef(null);
  const addNameInputRef = useRef(null);
  const addingRef = useRef(adding);
  addingRef.current = adding;

  function closeAddModal() {
    setShowAddForm(false);
    setAddError('');
  }

  useDialogFocusTrap({
    open: showAddForm,
    dialogRef: addDialogRef,
    initialFocusRef: addNameInputRef,
    onEscape: () => {
      if (!addingRef.current) closeAddModal();
    },
  });

  const [editingMemberId, setEditingMemberId] = useState(null);
  const [busyUserId, setBusyUserId] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'deactivate'|'reactivate'|'reset', member }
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
      setLoading(true);
    }
    setError('');
    setRefreshError('');

    fetchRoster(filterYear, filterDegree)
      .then((list) => {
        if (!active || seq !== requestSeqRef.current) return;
        initialLoadedRef.current = true;
        setMembers(list);
        if (!filterYear && !filterDegree) {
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
  }, [filterYear, filterDegree, fetchRoster, retryKey]);

  useEventStream(
    ['user.updated'],
    () => {
      const seq = ++requestSeqRef.current;
      fetchRoster(filterYear, filterDegree)
        .then((refreshed) => {
          if (seq !== requestSeqRef.current) return;
          setMembers(refreshed);
          if (!filterYear && !filterDegree) {
            setAllUsers(refreshed);
          }
        })
        .catch(() => {});
    },
    { enabled: true },
  );

  const yearOptions = useMemo(() => {
    const years = new Set();
    allUsers.forEach((u) => {
      if (u.enrolled_year) years.add(Number(u.enrolled_year));
    });
    if (filterYear) years.add(Number(filterYear));
    return Array.from(years)
      .filter((y) => Number.isFinite(y))
      .sort((a, b) => b - a);
  }, [allUsers, filterYear]);

  const degreeOptions = useMemo(() => {
    const degrees = new Set();
    allUsers.forEach((u) => {
      if (u.degree_track) degrees.add(u.degree_track);
    });
    DEFAULT_DEGREES.forEach((d) => degrees.add(d));
    if (filterDegree) degrees.add(filterDegree);
    return Array.from(degrees);
  }, [allUsers, filterDegree]);

  const isUserActiveJoined = (u) => Boolean(u.is_active && u.activated_at);
  const isUserInvited = (u) => Boolean(u.is_active && !u.activated_at);

  const allActiveCount = allUsers.filter(isUserActiveJoined).length;
  const allInvitedCount = allUsers.filter(isUserInvited).length;
  const allInactiveCount = allUsers.filter((u) => !u.is_active).length;
  const activeMembers = members.filter(isUserActiveJoined);
  const invitedMembers = members.filter(isUserInvited);
  const inactiveMembers = members.filter((u) => !u.is_active);
  const isFiltered = Boolean(filterYear || filterDegree);

  async function refreshRosterIndependently(year, degree) {
    setRefreshError('');
    const seq = ++requestSeqRef.current;
    try {
      const refreshed = await fetchRoster(year, degree);
      if (seq === requestSeqRef.current) {
        setMembers(refreshed);
        if (!year && !degree) {
          setAllUsers(refreshed);
        }
      }
    } catch (refreshErr) {
      if (seq === requestSeqRef.current) {
        setRefreshError(
          `Member created, but the roster could not be refreshed: ${refreshErr?.message || 'Unknown error'}.`,
        );
      }
    }
  }

  async function handleAddMember(e) {
    e.preventDefault();
    const cleanedName = newName.trim();
    const cleanedEmail = newEmail.trim();
    if (!cleanedName || !cleanedEmail) {
      setAddError('Full name and school email are required.');
      return;
    }
    setAdding(true);
    setAddError('');
    setRefreshError('');
    let createdRes = null;
    try {
      const payload = {
        name: cleanedName,
        email: cleanedEmail,
        role: newRole,
      };
      if (newYear.trim()) payload.enrolled_year = Number(newYear.trim());
      if (newDegree.trim()) payload.degree_track = newDegree.trim();
      if (newCohort.trim()) payload.cohort_year = Number(newCohort.trim());

      createdRes = await adminApi.createUser(payload);
    } catch (err) {
      setAddError(err?.message || 'Unable to add lab member.');
      setAdding(false);
      return;
    }

    // Immediately show one-time temporary password modal BEFORE refreshing roster (R05).
    setAllUsers((prev) => [createdRes.user, ...prev.filter((u) => u.id !== createdRes.user.id)]);
    setTempPwModal({
      title: 'Temporary Password Created',
      name: createdRes.user.name,
      email: createdRes.user.email,
      tempPassword: createdRes.temp_password,
      restoreFocusRef: addMemberBtnRef,
    });
    setNewName('');
    setNewEmail('');
    setNewRole('STUDENT');
    setNewYear('');
    setNewDegree('');
    setNewCohort('');
    closeAddModal();
    setAdding(false);

    await refreshRosterIndependently(filterYear, filterDegree);
  }

  async function handleUpdateMember(member, patch, { surfacePageError = true } = {}) {
    if (busyUserId) return;
    setBusyUserId(member.id);
    if (surfacePageError) setError('');
    try {
      const updated = await adminApi.updateUser(member.id, patch);
      setMembers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setAllUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      return updated;
    } catch (err) {
      if (surfacePageError) {
        setError(err?.message || 'Unable to update member.');
      }
      throw err;
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleSaveInlineEdit(member, patch) {
    await handleUpdateMember(member, patch, { surfacePageError: false });
    setEditingMemberId(null);
  }

  async function handleConfirmModalAction() {
    if (!confirmAction || busyUserId) return;
    const { type, member } = confirmAction;
    if (type === 'deactivate') {
      try {
        await handleUpdateMember(member, { is_active: false });
        setConfirmAction(null);
      } catch {
        setConfirmAction(null);
      }
      return;
    }
    if (type === 'reactivate') {
      try {
        await handleUpdateMember(member, { is_active: true });
        setConfirmAction(null);
      } catch {
        setConfirmAction(null);
      }
      return;
    }
    if (type === 'reset') {
      setBusyUserId(member.id);
      setError('');
      try {
        const res = await adminApi.resetUserPassword(member.id);
        setConfirmAction(null);
        setTempPwModal({
          title: 'Password Reset',
          name: member.name,
          email: member.email,
          tempPassword: res.temp_password,
        });
      } catch (err) {
        setError(err?.message || 'Unable to reset password.');
        setConfirmAction(null);
      } finally {
        setBusyUserId(null);
      }
    }
  }

  const handleCloseTempPwModal = useCallback(() => {
    setTempPwModal(null);
  }, []);

  function handleBack() {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/admin/reports');
    }
  }

  const confirmDialogConfig = confirmAction
    ? confirmAction.type === 'deactivate'
      ? {
          title: `Deactivate ${confirmAction.member.name}?`,
          description: `This marks ${confirmAction.member.name} as Alumni / inactive, immediately revokes all active sessions, and excludes them from future weekly tracking while preserving past history.`,
          confirmLabel: 'Deactivate',
          confirmVariant: 'danger',
        }
      : confirmAction.type === 'reactivate'
        ? {
            title: `Reactivate ${confirmAction.member.name}?`,
            description: `This restores sign-in access for ${confirmAction.member.name}. You can adjust weekly reporting tracking afterwards.`,
            confirmLabel: 'Reactivate',
            confirmVariant: 'primary',
          }
        : {
            title: `Reset password for ${confirmAction.member.name}?`,
            description: `This generates a new one-time temporary password, requires a password change on next sign-in, and immediately revokes all active sessions for ${confirmAction.member.name}.`,
            confirmLabel: 'Reset Password',
            confirmVariant: 'danger',
          }
    : null;

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] min-w-0">
      <div className="max-w-5xl mx-auto w-full space-y-5">
        <div>
          <button
            type="button"
            onClick={handleBack}
            className="text-xs font-medium text-[#376593] hover:text-[#194d79] cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            ← {t('nav.backToReports')}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {t('settings.labTitle')}
          </h2>
          <button
            ref={addMemberBtnRef}
            type="button"
            onClick={() => {
              setAddError('');
              setShowAddForm(true);
            }}
            className="academic-blue px-4 py-2 rounded-full text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            + {t('settings.addMember')}
          </button>
        </div>

        {/* Dedicated Roster Overview strip */}
        <div
          className={`grid gap-3 text-xs ${
            isFiltered
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          <div className="bg-white rounded-xl border border-[#e2e6ee] px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[#515f74]">{t('settings.activeMembers')}</span>
            <span className="text-xl font-semibold text-[#1c2430] tabular-nums">
              {allActiveCount}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-[#e2e6ee] px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[#515f74]">{t('settings.invitedMembers')}</span>
            <span className="text-xl font-semibold text-[#9a5b08] tabular-nums">
              {allInvitedCount}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-[#e2e6ee] px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[#515f74]">{t('settings.alumni')}</span>
            <span className="text-xl font-semibold text-[#515f74] tabular-nums">
              {allInactiveCount}
            </span>
          </div>
          {isFiltered && (
            <div className="bg-white rounded-xl border border-[#e2e6ee] px-5 py-3.5 flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-[#515f74]">{t('settings.matchingFilter')}</span>
              <span className="text-xl font-semibold text-[#194d79] tabular-nums">
                {members.length}
              </span>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-4 py-2.5 text-xs text-[#b42318]"
          >
            {error}
          </div>
        )}

        {refreshError && (
          <div
            role="alert"
            className="rounded-lg border border-[#f0ce8c] bg-[#fef6e7] px-4 py-2.5 text-xs text-[#9a5b08] flex flex-wrap items-center justify-between gap-2"
          >
            <span>{refreshError}</span>
            <button
              type="button"
              onClick={() => setRetryKey((n) => n + 1)}
              className="px-2.5 py-1 rounded border border-[#f0ce8c] bg-white text-[#9a5b08] font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <datalist id="lab-degree-suggestions">
          {degreeOptions.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>

        {/* Lab Members Roster */}
        <section className="bg-white rounded-xl border border-[#e2e6ee] p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="relative group inline-flex items-center">
              <h3
                tabIndex={0}
                aria-describedby="lab-members-tooltip"
                className="text-base font-semibold text-[#1c2430] tracking-tight rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
              >
                {t('settings.labMembers')}
              </h3>
              <span
                id="lab-members-tooltip"
                role="tooltip"
                className="pointer-events-none absolute left-0 bottom-full mb-2 w-max max-w-[18rem] rounded-lg bg-[#1c2430] px-2.5 py-1.5 text-xs leading-snug text-white shadow-md opacity-0 translate-y-0.5 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:translate-y-0 z-20"
              >
              {t('settings.memberInfoTooltip')}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative inline-flex items-center">
                <select
                  aria-label={t('settings.filterByYear')}
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-2.5 pr-7 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer transition"
                >
                  <option value="">{t('settings.allYears')}</option>
                  {yearOptions.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr}
                    </option>
                  ))}
                </select>
                <ChevronIcon
                  open
                  className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2"
                />
              </div>

              <div className="relative inline-flex items-center">
                <select
                  aria-label={t('settings.filterByDegree')}
                  value={filterDegree}
                  onChange={(e) => setFilterDegree(e.target.value)}
                  className="appearance-none text-xs font-medium text-[#1c2430] bg-white border border-[#d6dce6] hover:border-[#9fb0c7] rounded-lg pl-2.5 pr-7 py-1.5 focus:outline-none focus:border-[#194d79] cursor-pointer transition"
                >
                  <option value="">{t('settings.allDegrees')}</option>
                  {degreeOptions.map((deg) => (
                    <option key={deg} value={deg}>
                      {deg}
                    </option>
                  ))}
                </select>
                <ChevronIcon
                  open
                  className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2"
                />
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
                    <div key={m.id} id={`lab-member-${m.id}`} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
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
                              }).catch(() => {})
                            }
                            title="Applies starting with future/current reporting periods; past history is preserved."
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
                            onClick={() => setEditingMemberId(m.id)}
                            className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={busyUserId === m.id}
                            onClick={() => setConfirmAction({ type: 'reset', member: m })}
                            className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#376593] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                          >
                            Reset Password
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || busyUserId === m.id}
                            onClick={() => setConfirmAction({ type: 'deactivate', member: m })}
                            title={
                              isSelf
                                ? 'You cannot deactivate your own account'
                                : 'Mark member inactive / alumni'
                            }
                            className="px-2.5 py-1 rounded-lg border border-[#e7a9a2] bg-white text-[#b42318] hover:bg-[#fdecea] font-medium transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            Deactivate
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {invitedMembers.length > 0 && (
                <div className="pt-4 border-t border-[#eef0f5] space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-base font-semibold text-[#1c2430] tracking-tight">
                      {t('settings.invitedMembers')}
                    </h4>
                    <span className="text-xs text-[#9a5b08]">
                      {t('settings.invitedSectionSubtitle')}
                    </span>
                  </div>
                  <div className="divide-y divide-[#eef0f5]">
                    {invitedMembers.map((m) => {
                      const meta = formatAcademicMeta(m);
                      const roleLabel =
                        m.role === 'ADMIN' ? t('account.administrator') : t('account.student');
                      return (
                        <div key={m.id} id={`lab-member-${m.id}`} className="py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar user={m} size="sm" />
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-[#1c2430]">{m.name}</span>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#fef6e7] text-[#9a5b08] border border-[#f0ce8c]">
                                    {t('settings.awaitingJoin')}
                                  </span>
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
                                  }).catch(() => {})
                                }
                                title={t('settings.weeklyReportsInvitedTitle')}
                                className={`px-2.5 py-1 rounded-full border text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
                                  m.participates_in_reports
                                    ? 'border-[#c7d9ea] bg-[#eef4f9] text-[#194d79]'
                                    : 'border-[#d6dce6] bg-white text-[#8a96a8] hover:text-[#515f74]'
                                }`}
                              >
                                {m.participates_in_reports
                                  ? t('settings.weeklyReportsOn')
                                  : t('settings.weeklyReportsOff')}
                              </button>

                              <button
                                type="button"
                                disabled={busyUserId === m.id}
                                onClick={() => setEditingMemberId(m.id)}
                                className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                              >
                                {t('common.edit')}
                              </button>

                              <button
                                type="button"
                                disabled={busyUserId === m.id}
                                onClick={() => setConfirmAction({ type: 'reset', member: m })}
                                className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#376593] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                              >
                                {t('settings.reissueCode')}
                              </button>

                              <button
                                type="button"
                                disabled={busyUserId === m.id}
                                onClick={() => setConfirmAction({ type: 'deactivate', member: m })}
                                title={t('settings.deactivatePendingInviteTitle')}
                                className="px-2.5 py-1 rounded-lg border border-[#e7a9a2] bg-white text-[#b42318] hover:bg-[#fdecea] font-medium transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                {t('settings.deactivate')}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {inactiveMembers.length > 0 && (
                <div className="pt-4 border-t border-[#eef0f5] space-y-2">
                  <h4 className="text-base font-semibold text-[#1c2430] tracking-tight">
                    Alumni
                  </h4>
                  <div className="divide-y divide-[#eef0f5]">
                    {inactiveMembers.map((m) => {
                      const meta = formatAcademicMeta(m);
                      return (
                        <div
                          key={m.id}
                          id={`lab-member-${m.id}`}
                          className="py-3 text-[#515f74]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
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
                                onClick={() => setEditingMemberId(m.id)}
                                className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busyUserId === m.id}
                                onClick={() => setConfirmAction({ type: 'reset', member: m })}
                                className="px-2.5 py-1 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60"
                              >
                                Reset Password
                              </button>
                              <button
                                type="button"
                                disabled={busyUserId === m.id}
                                onClick={() => setConfirmAction({ type: 'reactivate', member: m })}
                                className="px-2.5 py-1 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] hover:bg-[#194d79] hover:text-white font-medium transition cursor-pointer disabled:opacity-60"
                              >
                                Reactivate
                              </button>
                            </div>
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

      {showAddForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !adding) closeAddModal();
          }}
        >
          <div
            ref={addDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-member-dialog-title"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white shadow-2xl p-6 sm:p-7 space-y-5 text-xs focus:outline-none"
          >
            <div className="flex items-center justify-between gap-3">
              <h3
                id="add-member-dialog-title"
                className="text-lg font-semibold text-[#1c2430] tracking-tight"
              >
                {t('settings.inviteMemberTitle')}
              </h3>
              <button
                type="button"
                disabled={adding}
                onClick={closeAddModal}
                aria-label="Close Invite Lab Member dialog"
                className="w-9 h-9 rounded-full border border-[#1c2430]/70 text-[#1c2430] hover:bg-[#f4f6f9] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
              >
                <svg
                  viewBox="0 0 16 16"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 4L12 12M12 4L4 12" />
                </svg>
              </button>
            </div>

            <p className="text-xs text-[#515f74] leading-relaxed">
              {t('settings.inviteModalHint')}
            </p>

            {addError && (
              <div
                role="alert"
                className="rounded-xl border border-[#f5c2bc] bg-[#fdecea] px-3.5 py-2.5 text-xs text-[#b42318]"
              >
                {addError}
              </div>
            )}

            <form onSubmit={handleAddMember} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="add-member-name" className="block text-xs font-medium text-[#1c2430]">
                  Full Name
                </label>
                <input
                  ref={addNameInputRef}
                  id="add-member-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Song Mei"
                  className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-member-email" className="block text-xs font-medium text-[#1c2430]">
                  School Email
                </label>
                <input
                  id="add-member-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@zjnu.edu.cn"
                  className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="add-member-role" className="block text-xs font-medium text-[#1c2430]">
                    Role
                  </label>
                  <select
                    id="add-member-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                  >
                    <option value="STUDENT">Student</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="add-member-year" className="block text-xs font-medium text-[#1c2430]">
                    Enrollment Year
                  </label>
                  <input
                    id="add-member-year"
                    type="number"
                    min={1990}
                    max={2100}
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    placeholder="e.g., 2026"
                    className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="add-member-degree" className="block text-xs font-medium text-[#1c2430]">
                    Degree Track
                  </label>
                  <input
                    id="add-member-degree"
                    type="text"
                    list="lab-degree-suggestions"
                    value={newDegree}
                    onChange={(e) => setNewDegree(e.target.value)}
                    placeholder="Optional (e.g., PhD, Master)"
                    className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="add-member-cohort" className="block text-xs font-medium text-[#1c2430]">
                    Cohort Year
                  </label>
                  <input
                    id="add-member-cohort"
                    type="number"
                    min={1990}
                    max={2100}
                    value={newCohort}
                    onChange={(e) => setNewCohort(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl bg-[#f4f6f9] px-4 py-2.5 text-sm text-[#1c2430] placeholder:text-[#8a96a8] focus:outline-none focus:ring-2 focus:ring-[#194d79]/30"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={adding}
                  className="academic-blue px-5 py-2.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
                >
                  {adding ? t('settings.creatingInvite') : t('settings.createInvite')}
                </button>
                <button
                  type="button"
                  disabled={adding}
                  onClick={closeAddModal}
                  className="px-5 py-2.5 rounded-full bg-[#eef2f6] text-[#1c2430] text-xs font-medium hover:bg-[#e2e8f0] transition-colors cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingMemberId && (() => {
        const editingMember = members.find((m) => m.id === editingMemberId);
        if (!editingMember) return null;
        return (
          <MemberEditModal
            key={editingMember.id}
            member={editingMember}
            isSelf={currentUser?.id === editingMember.id}
            degreeOptions={degreeOptions}
            busy={busyUserId === editingMember.id}
            onCancel={() => setEditingMemberId(null)}
            onSave={(patch) => handleSaveInlineEdit(editingMember, patch)}
          />
        );
      })()}

      <ConfirmDialog
        open={Boolean(confirmDialogConfig)}
        title={confirmDialogConfig?.title || ''}
        description={confirmDialogConfig?.description || ''}
        confirmLabel={confirmDialogConfig?.confirmLabel || 'Confirm'}
        confirmVariant={confirmDialogConfig?.confirmVariant || 'primary'}
        busy={Boolean(busyUserId)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmModalAction}
      />

      {tempPwModal && (
        <TempPasswordModal
          info={tempPwModal}
          restoreFocusRef={tempPwModal.restoreFocusRef || null}
          onClose={handleCloseTempPwModal}
        />
      )}
    </main>
  );
}
