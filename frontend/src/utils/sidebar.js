export const SIDEBAR_STORAGE_KEY = 'labplatform_admin_sidebar';
export const DEFAULT_SIDEBAR_WIDTH = 272;
export const MIN_SIDEBAR_WIDTH = 220;
export const MAX_SIDEBAR_WIDTH = 420;

export function clampSidebarWidth(
  value,
  {
    minWidth = MIN_SIDEBAR_WIDTH,
    maxWidth = MAX_SIDEBAR_WIDTH,
    defaultWidth = DEFAULT_SIDEBAR_WIDTH,
  } = {},
) {
  if (value === null || value === '' || typeof value === 'boolean') {
    return defaultWidth;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return defaultWidth;
  return Math.min(maxWidth, Math.max(minWidth, Math.round(num)));
}

export function loadSidebarPrefs(storageKey = SIDEBAR_STORAGE_KEY, bounds = undefined) {
  const defaultWidth = bounds?.defaultWidth ?? DEFAULT_SIDEBAR_WIDTH;
  const fallback = { collapsed: false, width: defaultWidth };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      collapsed: typeof parsed.collapsed === 'boolean' ? parsed.collapsed : false,
      width: clampSidebarWidth(parsed.width, bounds),
    };
  } catch {
    return fallback;
  }
}

export function saveSidebarPrefs(prefs, storageKey = SIDEBAR_STORAGE_KEY, bounds = undefined) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const normalized = {
      collapsed: Boolean(prefs?.collapsed),
      width: clampSidebarWidth(prefs?.width, bounds),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}
