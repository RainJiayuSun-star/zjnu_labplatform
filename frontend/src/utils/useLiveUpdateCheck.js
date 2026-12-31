import { useCallback, useEffect, useRef, useState } from 'react';

export function useLiveUpdateCheck({
  enabled,
  resourceKey,
  currentData,
  getFingerprint,
  fetcher,
  isBusy = false,
  intervalMs = 30_000,
  debounceMs = 2000,
}) {
  const [pendingUpdate, setPendingUpdate] = useState(null);
  const pollSeqRef = useRef(0);
  const lastCheckAtRef = useRef(0);

  const resourceKeyRef = useRef(resourceKey);
  resourceKeyRef.current = resourceKey;
  const currentDataRef = useRef(currentData);
  currentDataRef.current = currentData;
  const getFingerprintRef = useRef(getFingerprint);
  getFingerprintRef.current = getFingerprint;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const isBusyRef = useRef(isBusy);
  isBusyRef.current = isBusy;
  const pendingUpdateRef = useRef(pendingUpdate);
  pendingUpdateRef.current = pendingUpdate;

  const invalidate = useCallback(() => {
    pollSeqRef.current += 1;
    setPendingUpdate(null);
  }, []);

  const consumePending = useCallback(() => {
    const current = pendingUpdateRef.current;
    if (!current || current.key !== resourceKeyRef.current) {
      setPendingUpdate(null);
      return null;
    }
    pollSeqRef.current += 1;
    setPendingUpdate(null);
    return current.data;
  }, []);

  useEffect(() => {
    pollSeqRef.current += 1;
    lastCheckAtRef.current = 0;
    setPendingUpdate(null);
  }, [resourceKey]);

  useEffect(() => {
    if (!enabled || !resourceKey) return undefined;
    let cancelled = false;

    const runBackgroundCheck = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isBusyRef.current) return;

      const now = Date.now();
      if (now - lastCheckAtRef.current < debounceMs) return;
      lastCheckAtRef.current = now;

      const seq = (pollSeqRef.current += 1);
      const checkedKey = resourceKey;
      try {
        const freshResult = await fetcherRef.current(checkedKey);
        if (cancelled || seq !== pollSeqRef.current || checkedKey !== resourceKeyRef.current) {
          return;
        }
        const fpFn = getFingerprintRef.current;
        const currentFp = fpFn(currentDataRef.current);
        const freshFp = fpFn(freshResult?.overview ?? freshResult);
        if (freshFp && freshFp !== currentFp) {
          setPendingUpdate({ key: checkedKey, data: freshResult });
        } else {
          setPendingUpdate(null);
        }
      } catch {
        // Fail silently during background checks; keep current view intact.
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runBackgroundCheck();
      }
    };
    const handleFocus = () => {
      runBackgroundCheck();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    const intervalId = window.setInterval(runBackgroundCheck, intervalMs);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(intervalId);
    };
  }, [enabled, resourceKey, intervalMs, debounceMs]);

  const hasPendingUpdate = Boolean(pendingUpdate && pendingUpdate.key === resourceKey);

  return {
    pendingUpdate,
    hasPendingUpdate,
    invalidate,
    consumePending,
  };
}
