export const SIDEBAR_STORAGE_KEY = 'labplatform_admin_sidebar';
export const DEFAULT_SIDEBAR_WIDTH = 272;
export const MIN_SIDEBAR_WIDTH = 220;
export const MAX_SIDEBAR_WIDTH = 420;

export function clampSidebarWidth(value) {
  if (value === null || value === '' || typeof value === 'boolean') {
    return DEFAULT_SIDEBAR_WIDTH;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(num)));
}

export function loadSidebarPrefs() {
  const fallback = { collapsed: false, width: DEFAULT_SIDEBAR_WIDTH };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      collapsed: typeof parsed.collapsed === 'boolean' ? parsed.collapsed : false,
      width: clampSidebarWidth(parsed.width),
    };
  } catch {
    return fallback;
  }
}

export function saveSidebarPrefs(prefs) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const normalized = {
      collapsed: Boolean(prefs?.collapsed),
      width: clampSidebarWidth(prefs?.width),
    };
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}
