import { useEffect, useRef } from 'react';

export const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialogFocusTrap({
  open = true,
  dialogRef,
  initialFocusRef = null,
  restoreFocusRef: overrideRestoreFocusRef = null,
  onEscape = null,
}) {
  const restoreFocusRef = useRef(null);
  const onEscapeRef = useRef(onEscape);
  const initialFocusRefHolder = useRef(initialFocusRef);
  const overrideRestoreFocusRefHolder = useRef(overrideRestoreFocusRef);

  onEscapeRef.current = onEscape;
  initialFocusRefHolder.current = initialFocusRef;
  overrideRestoreFocusRefHolder.current = overrideRestoreFocusRef;

  useEffect(() => {
    if (!open) return undefined;

    const overrideTarget = overrideRestoreFocusRefHolder.current?.current;
    restoreFocusRef.current =
      overrideTarget instanceof HTMLElement
        ? overrideTarget
        : document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

    const initialTarget = initialFocusRefHolder.current?.current || dialogRef.current;
    if (initialTarget && typeof initialTarget.focus === 'function') {
      initialTarget.focus();
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        onEscapeRef.current?.();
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
  }, [open, dialogRef]);
}
