import { useEffect, useId, useRef } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmVariant = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { t } = useI18n();
  const resolvedConfirm = confirmLabel ?? t('common.confirm');
  const resolvedCancel = cancelLabel ?? t('common.cancel');
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const busyRef = useRef(busy);
  const onCancelRef = useRef(onCancel);
  const confirmVariantRef = useRef(confirmVariant);

  busyRef.current = busy;
  onCancelRef.current = onCancel;
  confirmVariantRef.current = confirmVariant;

  useEffect(() => {
    if (!open) return undefined;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const initialTarget =
      confirmVariantRef.current === 'danger' ? cancelBtnRef.current : confirmBtnRef.current;
    if (initialTarget) {
      initialTarget.focus();
    } else {
      dialogRef.current?.focus();
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (!busyRef.current) {
          event.preventDefault();
          onCancelRef.current?.();
        }
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
        ).filter((el) => el instanceof HTMLElement);
        if (focusable.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const prev = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget && !busy) {
      onCancel?.();
    }
  }

  const confirmClass =
    confirmVariant === 'danger'
      ? 'bg-[#b42318] text-white hover:bg-[#912018]'
      : 'academic-blue';

  return (
    <div
      onMouseDown={handleBackdropClick}
      className="fixed inset-0 z-50 bg-[#1c2430]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className="w-full max-w-md bg-white rounded-2xl border border-[#dce2ec] shadow-xl p-6 space-y-4 focus:outline-none"
      >
        <div className="space-y-1.5">
          <h2
            id={titleId}
            className="text-lg font-semibold tracking-tight text-[#194d79]"
          >
            {title}
          </h2>
          {description && (
            <div
              id={descriptionId}
              className="text-xs text-[#515f74] leading-relaxed"
            >
              {description}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 text-xs">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={() => onCancel?.()}
            className="px-3.5 py-2 rounded-lg border border-[#d6dce6] bg-white text-[#515f74] hover:border-[#194d79] hover:text-[#194d79] font-medium transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79]"
          >
            {resolvedCancel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            disabled={busy}
            onClick={() => onConfirm?.()}
            className={`px-4 py-2 rounded-lg font-medium transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#194d79] ${confirmClass}`}
          >
            {resolvedConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
