import { useCallback, useEffect, useRef, useState } from 'react';
import { useEventStream } from './useEventStream.js';

export function useLiveUpdateCheck({
  enabled,
  resourceKey,
  currentData,
  getFingerprint,
  fetcher,
  isBusy = false,
  debounceMs = 2000,
}) {
  const [pendingUpdate, setPendingUpdate] = useState(null);
  const pollSeqRef = useRef(0);
  const lastCheckAtRef = useRef(0);
  const sseTimerRef = useRef(null);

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
    if (sseTimerRef.current) {
      clearTimeout(sseTimerRef.current);
      sseTimerRef.current = null;
    }
    pollSeqRef.current += 1;
    lastCheckAtRef.current = 0;
    setPendingUpdate(null);
  }, [resourceKey]);

  const runCheckRef = useRef(null);

  useEffect(() => {
    if (!enabled || !resourceKey) {
      runCheckRef.current = null;
      return undefined;
    }
    let cancelled = false;

    const runBackgroundCheck = async ({ force = false } = {}) => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isBusyRef.current) return;

      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < debounceMs) return;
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

    runCheckRef.current = runBackgroundCheck;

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

    return () => {
      cancelled = true;
      runCheckRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [enabled, resourceKey, debounceMs]);

  const sseEnabled = Boolean(enabled && resourceKey);

  useEffect(() => {
    if (!sseEnabled && sseTimerRef.current) {
      clearTimeout(sseTimerRef.current);
      sseTimerRef.current = null;
    }
    return () => {
      if (sseTimerRef.current) {
        clearTimeout(sseTimerRef.current);
        sseTimerRef.current = null;
      }
    };
  }, [sseEnabled]);

  useEventStream(
    ['report.updated'],
    () => {
      if (sseTimerRef.current) {
        clearTimeout(sseTimerRef.current);
      }
      sseTimerRef.current = setTimeout(() => {
        sseTimerRef.current = null;
        runCheckRef.current?.({ force: true });
      }, 600);
    },
    { enabled: sseEnabled },
  );

  const hasPendingUpdate = Boolean(pendingUpdate && pendingUpdate.key === resourceKey);

  return {
    pendingUpdate,
    hasPendingUpdate,
    invalidate,
    consumePending,
  };
}
