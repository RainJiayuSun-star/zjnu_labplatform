import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/auth.js';
import { meApi } from '../../api/me.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { UserAvatar } from '../../components/AccountMenu.jsx';
import { ChevronIcon } from '../../components/Timeline.jsx';

const DEGREE_TRACK_OPTIONS = [
  'PhD Candidate',
  'Master Student',
  'Undergraduate Researcher',
  'Visiting / Postdoc',
];

function formatDate(iso, locale, t) {
  if (!iso) return t('settings.notUpdatedYet');
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return t('settings.recentlyUpdated');
  return date.toLocaleDateString(locale === 'zh-CN' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function parseOptionalYear(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export default function AccountSettingsPage() {
  const { t, locale } = useI18n();
  const { user, isAdmin, isAlumni, canEditAcademic, logout, refreshMe, setUser } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [name, setName] = useState(user?.name || '');
  const [enrolledYear, setEnrolledYear] = useState(user?.enrolled_year ?? '');
  const [cohortYear, setCohortYear] = useState(user?.cohort_year ?? '');
  const [degreeTrack, setDegreeTrack] = useState(user?.degree_track || '');

  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [exportFormat, setExportFormat] = useState('md');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    setName(user?.name || '');
    setEnrolledYear(user?.enrolled_year ?? '');
    setCohortYear(user?.cohort_year ?? '');
    setDegreeTrack(user?.degree_track || '');
  }, [user]);

  if (!user) return null;

  const backPath = isAdmin ? '/admin/reports' : '/student/weeks';
  const trackOptions =
    degreeTrack && !DEGREE_TRACK_OPTIONS.includes(degreeTrack)
      ? [degreeTrack, ...DEGREE_TRACK_OPTIONS]
      : DEGREE_TRACK_OPTIONS;

  async function handleProfileSave(event) {
    event.preventDefault();
    if (isAlumni) return;
    setProfileMessage('');
    setProfileError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setProfileError(t('settings.displayNameEmpty'));
      return;
    }

    const payload = { name: trimmedName };
    if (canEditAcademic) {
      payload.enrolled_year = parseOptionalYear(enrolledYear);
      payload.cohort_year = parseOptionalYear(cohortYear);
      payload.degree_track = degreeTrack.trim() || null;
    }

    setProfileSaving(true);
    try {
      const updated = await authApi.updateProfile(payload);
      setUser(updated);
      setProfileMessage(t('settings.profileSaved'));
    } catch (err) {
      setProfileError(err?.message || t('settings.unableToSaveProfile'));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleAvatarChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isAlumni) return;

    setAvatarError('');
    setAvatarUploading(true);
    try {
      await authApi.uploadAvatar(file);
      await refreshMe();
    } catch (err) {
      setAvatarError(err?.message || t('settings.unableToUploadPhoto'));
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handlePasswordSave(event) {
    event.preventDefault();
    if (isAlumni) return;
    setPasswordMessage('');
    setPasswordError('');

    if (!currentPassword) {
      setPasswordError(t('settings.enterCurrentPassword'));
      return;
    }
    if (newPassword.trim().length < 8) {
      setPasswordError(t('settings.newPasswordMinLength'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('settings.passwordsDoNotMatch'));
      return;
    }

    setPasswordSaving(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      await refreshMe();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordForm(false);
      setPasswordMessage(t('settings.passwordUpdated'));
    } catch (err) {
      setPasswordError(err?.message || t('settings.unableToUpdatePassword'));
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleExport() {
    setExportError('');
    setExporting(true);
    try {
      const { blob, filename } = await meApi.exportHistory(exportFormat);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename || `lab-history.${exportFormat}`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL?.(url), 1000);
    } catch (err) {
      setExportError(err?.message || t('settings.unableToDownloadHistory'));
    } finally {
      setExporting(false);
    }
  }

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <main className="p-6 sm:p-8 bg-[#f9f9fd] min-w-0">
      <div className="max-w-5xl mx-auto w-full space-y-5">
        <div>
          <Link
            to={backPath}
            className="text-xs font-medium text-[#376593] hover:text-[#194d79]"
          >
            ← {isAdmin ? t('nav.backToReports') : t('nav.backToWorkspace')}
          </Link>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-[#194d79]">
            {t('settings.accountTitle')}
          </h1>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              isAlumni
                ? 'bg-[#f1f3f7] text-[#515f74] border border-[#d6dce6]'
                : isAdmin
                  ? 'bg-[#194d79] text-white'
                  : 'bg-[#eef4f9] text-[#194d79] border border-[#c7d9ea]'
            }`}
          >
            {isAlumni ? t('settings.alumniAccount') : isAdmin ? t('settings.adminAccount') : t('settings.studentAccount')}
          </span>
        </div>

      {/* Profile & Academic Info */}
      <form
        onSubmit={handleProfileSave}
        className="bg-white rounded-xl border border-[#e2e6ee] p-5 sm:p-6 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#eef0f5]">
          <div className="flex items-center gap-3">
            <UserAvatar user={user} size="lg" />
            <div>
              <div className="font-semibold text-[#1c2430]">{user.name}</div>
              <div className="text-[#515f74] mt-0.5">{user.email}</div>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarChange}
              disabled={isAlumni || avatarUploading}
              className="hidden"
            />
            <button
              type="button"
              disabled={isAlumni || avatarUploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-[#fcfcfd] text-[#376593] font-medium hover:border-[#376593] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {avatarUploading ? t('settings.uploading') : t('settings.changePhoto')}
            </button>
            {avatarError && <p className="text-xs text-[#b42318]">{avatarError}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="account-display-name" className="block font-medium text-[#515f74]">
              {t('settings.displayName')}
            </label>
            <input
              id="account-display-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isAlumni || profileSaving}
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] disabled:bg-[#f4f6fa] disabled:text-[#8a96a8] disabled:cursor-not-allowed"
            />
          </div>

          <div className="space-y-1">
            <span className="block font-medium text-[#515f74]">{t('settings.accountType')}</span>
            <div className="w-full rounded-lg border border-[#e2e6ee] bg-[#f4f7fb] px-3 py-2 text-xs text-[#194d79] font-medium flex items-center justify-between gap-2">
              <span>{isAlumni ? t('account.alumni') : isAdmin ? t('account.administrator') : t('account.student')}</span>
              {!isAlumni && isAdmin && user.participates_in_reports && (
                <span className="text-[#515f74] font-normal">{t('settings.alsoReportsWeekly')}</span>
              )}
              {isAlumni && (
                <span className="text-[#515f74] font-normal">{t('settings.readOnlyArchive')}</span>
              )}
            </div>
          </div>

          {canEditAcademic && (
            <>
              <div className="space-y-1">
                <label htmlFor="account-enrolled-year" className="block font-medium text-[#515f74]">
                  {t('settings.enrollmentYear')}
                </label>
                <input
                  id="account-enrolled-year"
                  type="number"
                  min={1990}
                  max={2100}
                  value={enrolledYear}
                  onChange={(e) => setEnrolledYear(e.target.value)}
                  disabled={isAlumni || profileSaving}
                  placeholder="2025"
                  className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] disabled:bg-[#f4f6fa] disabled:text-[#8a96a8] disabled:cursor-not-allowed"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="account-cohort-year" className="block font-medium text-[#515f74]">
                  {t('settings.cohortYear')}
                </label>
                <input
                  id="account-cohort-year"
                  type="number"
                  min={1990}
                  max={2100}
                  value={cohortYear}
                  onChange={(e) => setCohortYear(e.target.value)}
                  disabled={isAlumni || profileSaving}
                  placeholder="2029"
                  className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] disabled:bg-[#f4f6fa] disabled:text-[#8a96a8] disabled:cursor-not-allowed"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="account-degree-track" className="block font-medium text-[#515f74]">
                  {t('settings.programTrack')}
                </label>
                <div className="relative inline-flex items-center w-full">
                  <select
                    id="account-degree-track"
                    value={degreeTrack}
                    onChange={(e) => setDegreeTrack(e.target.value)}
                    disabled={isAlumni || profileSaving}
                    className="appearance-none w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] pl-3 pr-8 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] disabled:bg-[#f4f6fa] disabled:text-[#8a96a8] disabled:cursor-not-allowed"
                  >
                    <option value="">{t('settings.selectProgramTrack')}</option>
                    {trackOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <ChevronIcon
                    open
                    className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {profileError && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-3 py-2 text-xs text-[#b42318]"
          >
            {profileError}
          </div>
        )}

        <div className="pt-2 flex items-center justify-between gap-3">
          <span className="text-[#1f6b3b] font-medium">{profileMessage}</span>
          <button
            type="submit"
            disabled={isAlumni || profileSaving}
            className="academic-blue px-4 py-2 rounded-lg font-medium transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {profileSaving ? t('common.saving') : t('settings.saveChanges')}
          </button>
        </div>
      </form>

      {/* Sign-in Methods & Security */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] divide-y divide-[#eef0f5] text-xs overflow-hidden">
        <div className="px-6 py-4 bg-[#fcfcfd]">
          <h2 className="text-base font-semibold text-[#1c2430] tracking-tight">
            {t('settings.signInSecurity')}
          </h2>
        </div>

        <div className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-medium text-[#1c2430]">{t('auth.email')}</div>
            <div className="text-[#515f74] mt-0.5">{user.email}</div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-[#eaf6ee] text-[#1f6b3b] font-medium">
            {t('settings.primary')}
          </span>
        </div>

        <div className="px-6 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-medium text-[#1c2430]">{t('auth.password')}</div>
              <div className="text-[#515f74] mt-0.5">
                {t('settings.lastUpdated', { date: formatDate(user.password_updated_at, locale, t) })}
              </div>
            </div>
            <button
              type="button"
              disabled={isAlumni}
              onClick={() => {
                setShowPasswordForm((prev) => !prev);
                setPasswordError('');
                setPasswordMessage('');
              }}
              className="px-3 py-1.5 rounded-lg border border-[#d6dce6] bg-[#fcfcfd] text-[#376593] font-medium hover:border-[#376593] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {showPasswordForm ? t('common.cancel') : t('settings.changePassword')}
            </button>
          </div>

          {passwordMessage && (
            <p className="text-[#1f6b3b] font-medium">{passwordMessage}</p>
          )}

          {showPasswordForm && !isAlumni && (
            <form onSubmit={handlePasswordSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="account-current-password" className="block font-medium text-[#515f74]">
                  {t('settings.currentPassword')}
                </label>
                <input
                  id="account-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={passwordSaving}
                  className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="account-new-password" className="block font-medium text-[#515f74]">
                  {t('settings.newPassword')}
                </label>
                <input
                  id="account-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={passwordSaving}
                  minLength={8}
                  className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="account-confirm-password" className="block font-medium text-[#515f74]">
                  {t('settings.confirmNewPassword')}
                </label>
                <input
                  id="account-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={passwordSaving}
                  minLength={8}
                  className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs focus:outline-none focus:border-[#194d79]"
                />
              </div>

              {passwordError && (
                <div
                  role="alert"
                  className="sm:col-span-2 rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-3 py-2 text-xs text-[#b42318]"
                >
                  {passwordError}
                </div>
              )}

              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="academic-blue px-3.5 py-1.5 rounded-lg font-medium transition cursor-pointer disabled:opacity-60"
                >
                  {passwordSaving ? t('settings.updating') : t('dialogs.updatePassword')}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Lab History Export */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] px-6 py-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#1c2430] tracking-tight">
              {t('settings.labHistoryExport')}
            </h2>
            <p className="text-[#515f74] mt-0.5">
              {t('settings.exportDesc')}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative inline-flex items-center">
              <select
                aria-label={t('settings.exportFormat')}
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value)}
                disabled={exporting}
                className="appearance-none rounded-lg border border-[#d6dce6] bg-[#fcfcfd] pl-3 pr-8 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79] cursor-pointer"
              >
                <option value="md">Markdown (.md)</option>
                <option value="json">JSON (.json)</option>
              </select>
              <ChevronIcon
                open
                className="w-3.5 h-3.5 text-[#515f74] pointer-events-none absolute right-2.5"
              />
            </div>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="px-3.5 py-2 rounded-lg border border-[#c7d9ea] bg-[#eef4f9] text-[#194d79] font-medium hover:bg-[#e1ecf6] transition cursor-pointer disabled:opacity-60"
            >
              {exporting ? t('common.loading') : t('settings.downloadHistory')}
            </button>
          </div>
        </div>
        {exportError && (
          <div
            role="alert"
            className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-3 py-2 text-xs text-[#b42318]"
          >
            {exportError}
          </div>
        )}
      </section>

      {/* Session / Sign Out */}
      <section className="bg-white rounded-xl border border-[#e2e6ee] px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <h2 className="text-base font-semibold text-[#1c2430] tracking-tight">{t('settings.sessionTitle')}</h2>
          <p className="text-[#515f74] mt-0.5">{t('settings.sessionDesc')}</p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="px-4 py-2 rounded-lg border border-[#e7a9a2] bg-[#fffaf8] text-[#b42318] font-medium hover:bg-[#fdecea] transition cursor-pointer"
        >
          {t('account.signOut')}
        </button>
      </section>
      </div>
    </main>
  );
}
