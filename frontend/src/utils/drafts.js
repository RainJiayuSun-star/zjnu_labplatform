const DRAFT_PREFIX = 'labplatform_draft:';

function hasSessionStorage() {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
}

function getDraftKey(userId, weekKey) {
  return `${DRAFT_PREFIX}${userId}:${weekKey}`;
}

export function loadDraft(userId, weekKey) {
  if (!userId || !weekKey || !hasSessionStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(getDraftKey(userId, weekKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraft(userId, weekKey, draft) {
  if (!userId || !weekKey || !hasSessionStorage()) return;
  try {
    window.sessionStorage.setItem(getDraftKey(userId, weekKey), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or privacy-mode errors so editing stays uninterrupted.
  }
}

export function clearDraft(userId, weekKey) {
  if (!userId || !weekKey || !hasSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(getDraftKey(userId, weekKey));
  } catch {
    // Ignore storage errors.
  }
}

export function clearAllDraftsForUser(userId) {
  if (!userId || !hasSessionStorage()) return;
  const userPrefix = `${DRAFT_PREFIX}${userId}:`;
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(userPrefix)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Ignore storage errors.
  }
}
