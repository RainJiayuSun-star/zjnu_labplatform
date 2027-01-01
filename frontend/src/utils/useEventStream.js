import { useEffect, useRef } from 'react';

const STREAM_URL = '/api/v1/events/stream';
const KNOWN_EVENTS = ['project.updated', 'report.updated', 'reflection.updated', 'user.updated'];

let sharedSource = null;
let subscriberCount = 0;
const listeners = new Map();

function ensureListenerSet(eventType) {
  let set = listeners.get(eventType);
  if (!set) {
    set = new Set();
    listeners.set(eventType, set);
  }
  return set;
}

function dispatch(eventType, payload) {
  const set = listeners.get(eventType);
  if (!set) return;
  for (const cb of set) {
    try {
      cb(payload);
    } catch {
      // Never let a subscriber error break the shared stream.
    }
  }
}

function openSharedStream() {
  if (typeof window === 'undefined' || typeof window.EventSource !== 'function') {
    return null;
  }
  const closedState = window.EventSource.CLOSED ?? 2;
  if (sharedSource) {
    if (sharedSource.readyState !== closedState) {
      return sharedSource;
    }
    try {
      sharedSource.close();
    } catch {
      // ignore close errors on already-closed stream
    }
    sharedSource = null;
  }
  const source = new window.EventSource(STREAM_URL, { withCredentials: true });
  for (const eventType of KNOWN_EVENTS) {
    source.addEventListener(eventType, (event) => {
      let payload = { type: eventType };
      if (event?.data) {
        try {
          payload = JSON.parse(event.data);
        } catch {
          payload = { type: eventType };
        }
      }
      dispatch(eventType, payload);
    });
  }
  sharedSource = source;
  return source;
}

function closeSharedStreamIfIdle() {
  if (subscriberCount <= 0 && sharedSource) {
    sharedSource.close();
    sharedSource = null;
    subscriberCount = 0;
  }
}

/**
 * Subscribe to one or more server-sent event types over a single shared
 * EventSource connection per browser tab. Safely no-ops when EventSource
 * is unavailable (e.g. jsdom unit tests).
 */
export function useEventStream(eventTypes, handler, { enabled = true } = {}) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = Array.isArray(eventTypes) ? eventTypes.join(',') : String(eventTypes || '');

  useEffect(() => {
    if (!enabled || !key) return undefined;
    if (typeof window === 'undefined' || typeof window.EventSource !== 'function') {
      return undefined;
    }

    const types = key.split(',').filter(Boolean);
    const wrapped = (payload) => handlerRef.current?.(payload);
    for (const t of types) {
      ensureListenerSet(t).add(wrapped);
    }
    subscriberCount += 1;
    openSharedStream();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        openSharedStream();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      for (const t of types) {
        listeners.get(t)?.delete(wrapped);
      }
      subscriberCount = Math.max(0, subscriberCount - 1);
      closeSharedStreamIfIdle();
    };
  }, [key, enabled]);
}
