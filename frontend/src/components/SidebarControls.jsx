import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  SIDEBAR_STORAGE_KEY,
  clampSidebarWidth,
  loadSidebarPrefs,
  saveSidebarPrefs,
} from '../utils/sidebar.js';

export function useSidebarState(storageKey = SIDEBAR_STORAGE_KEY, options = {}) {
  const minWidth = options.minWidth ?? MIN_SIDEBAR_WIDTH;
  const maxWidth = options.maxWidth ?? MAX_SIDEBAR_WIDTH;
  const defaultWidth = options.defaultWidth ?? DEFAULT_SIDEBAR_WIDTH;
  const [prefs, setPrefs] = useState(() =>
    loadSidebarPrefs(storageKey, { minWidth, maxWidth, defaultWidth }),
  );
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const updatePrefs = useCallback(
    (updater) => {
      const prev = prefsRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      prefsRef.current = next;
      saveSidebarPrefs(next, storageKey, { minWidth, maxWidth, defaultWidth });
      setPrefs(next);
    },
    [storageKey, minWidth, maxWidth, defaultWidth],
  );

  const toggleCollapsed = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, collapsed: !prev.collapsed }));
  }, [updatePrefs]);

  const setWidth = useCallback(
    (nextWidth) => {
      const clamped = clampSidebarWidth(nextWidth, { minWidth, maxWidth, defaultWidth });
      updatePrefs((prev) => ({ ...prev, width: clamped }));
    },
    [updatePrefs, minWidth, maxWidth, defaultWidth],
  );

  const resetWidth = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, width: defaultWidth }));
  }, [updatePrefs, defaultWidth]);

  return {
    collapsed: prefs.collapsed,
    width: prefs.width,
    effectiveWidth: prefs.collapsed ? 0 : prefs.width,
    toggleCollapsed,
    setWidth,
    resetWidth,
  };
}

export function useSidebarFocusHandoff(collapsed, collapseBtnRef, expandBtnRef) {
  const prevCollapsedRef = useRef(collapsed);

  useEffect(() => {
    if (prevCollapsedRef.current === collapsed) return;
    prevCollapsedRef.current = collapsed;
    if (collapsed) {
      expandBtnRef.current?.focus();
    } else {
      collapseBtnRef.current?.focus();
    }
  }, [collapsed, collapseBtnRef, expandBtnRef]);
}

function PanelLeftIcon({ collapsed }) {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      {collapsed ? <path d="m14 9 3 3-3 3" /> : <path d="m16 15-3-3 3-3" />}
    </svg>
  );
}

function PanelRightIcon({ collapsed }) {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M15 3v18" />
      {collapsed ? <path d="m10 15-3-3 3-3" /> : <path d="m8 9 3 3-3 3" />}
    </svg>
  );
}

export const SidebarToggleButton = forwardRef(function SidebarToggleButton(
  { collapsed, onClick, className = '', side = 'left', ariaLabel },
  ref,
) {
  const { t } = useI18n();
  const defaultLabel =
    side === 'right'
      ? collapsed
        ? t('sidebar.expandProjects')
        : t('sidebar.collapseProjects')
      : collapsed
        ? t('sidebar.expand')
        : t('sidebar.collapse');
  const label = ariaLabel || defaultLabel;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className={`inline-flex items-center justify-center w-7 h-7 rounded-md text-[#515f74] hover:text-[#194d79] hover:bg-[#eef4f9] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79] ${className}`.trim()}
    >
      {side === 'right' ? (
        <PanelRightIcon collapsed={collapsed} />
      ) : (
        <PanelLeftIcon collapsed={collapsed} />
      )}
    </button>
  );
});

export function SidebarResizeHandle({
  width,
  onResizeEnd,
  onReset,
  containerRef,
  side = 'left',
  minWidth = MIN_SIDEBAR_WIDTH,
  maxWidth = MAX_SIDEBAR_WIDTH,
  cssVarPrefix = '--sidebar',
  ariaLabel,
}) {
  const { t } = useI18n();
  const resolvedAriaLabel = ariaLabel || t('sidebar.resize');
  const cleanupRef = useRef(null);
  const direction = side === 'right' ? -1 : 1;

  function clampLocal(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return minWidth;
    return Math.max(minWidth, Math.min(maxWidth, Math.round(num)));
  }

  useEffect(() => () => cleanupRef.current?.(false), []);

  function handlePointerDown(event) {
    if (event.button != null && event.button !== 0) return;
    event.preventDefault();
    const shell = containerRef?.current;
    if (!shell) return;

    const startX = event.clientX;
    const startWidth = width;
    let latestWidth = width;
    const prevUserSelect = document.body.style.userSelect;

    shell.dataset.resizing = 'true';
    document.body.style.userSelect = 'none';

    function handleMove(moveEvent) {
      const delta = (moveEvent.clientX - startX) * direction;
      const clamped = clampLocal(startWidth + delta);
      latestWidth = clamped;
      shell.style.setProperty(`${cssVarPrefix}-w`, `${clamped}px`);
      shell.style.setProperty(`${cssVarPrefix}-panel-w`, `${clamped}px`);
    }

    function finish(commit = true) {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('blur', handleCancel);
      cleanupRef.current = null;
      delete shell.dataset.resizing;
      document.body.style.userSelect = prevUserSelect;
      if (commit && latestWidth !== startWidth) {
        onResizeEnd?.(latestWidth);
      }
    }

    function handlePointerUp() {
      finish(true);
    }

    function handleCancel() {
      finish(true);
    }

    cleanupRef.current = finish;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('blur', handleCancel);
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onResizeEnd?.(clampLocal(width - 16 * direction));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onResizeEnd?.(clampLocal(width + 16 * direction));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onResizeEnd?.(minWidth);
    } else if (event.key === 'End') {
      event.preventDefault();
      onResizeEnd?.(maxWidth);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onReset?.();
    }
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={resolvedAriaLabel}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      tabIndex={0}
      title={t('sidebar.resizeHint')}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={onReset}
      className="hidden lg:block w-1.5 -mx-[3px] touch-none cursor-col-resize relative z-10 shrink-0 hover:bg-[#194d79]/15 active:bg-[#194d79]/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194d79] transition-colors"
    />
  );
}
