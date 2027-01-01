import { useState } from 'react';
import { authApi } from '../api/auth.js';
import { useI18n } from '../i18n/I18nContext.jsx';

export default function ForcePasswordChangeModal({ user, onComplete, onSignOut }) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!currentPassword) {
      setError('Enter your current temporary password.');
      return;
    }
    if (newPassword.trim().length < 8) {
      setError('New password must be at least 8 non-blank characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      await onComplete?.();
    } catch (err) {
      setError(err?.message || 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#1c2430]/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="force-password-title"
        className="w-full max-w-md bg-white rounded-2xl border border-[#dce2ec] shadow-xl p-7 space-y-5"
      >
        <div className="space-y-1.5">
          <h2
            id="force-password-title"
            className="text-2xl font-semibold tracking-tight text-[#194d79]"
          >
            {t('dialogs.forcePasswordTitle')}
          </h2>
          <p className="text-xs text-[#515f74] leading-relaxed">
            {t('dialogs.forcePasswordDesc')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="space-y-1">
            <label htmlFor="force-current-password" className="block font-medium text-[#1c2430]">
              {t('settings.currentPassword')}
            </label>
            <input
              id="force-current-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={submitting}
              required
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="force-new-password" className="block font-medium text-[#1c2430]">
              {t('settings.newPassword')}
            </label>
            <input
              id="force-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={submitting}
              minLength={8}
              required
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
            />
            <p className="text-xs text-[#8a96a8]">Minimum 8 characters.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="force-confirm-password" className="block font-medium text-[#1c2430]">
              {t('settings.confirmNewPassword')}
            </label>
            <input
              id="force-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
              minLength={8}
              required
              className="w-full rounded-lg border border-[#d6dce6] bg-[#fcfcfd] px-3 py-2 text-xs text-[#1c2430] focus:outline-none focus:border-[#194d79]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#f5c2bc] bg-[#fdecea] px-3 py-2 text-xs text-[#b42318]"
            >
              {error}
            </div>
          )}

          <div className="pt-1 flex items-center justify-between gap-3">
            {onSignOut ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={submitting}
                className="text-xs font-medium text-[#515f74] hover:text-[#b42318] transition cursor-pointer"
              >
                Sign out
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={submitting}
              className="academic-blue px-4 py-2 rounded-lg font-medium transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
