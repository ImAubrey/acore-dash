import { createContext, useContext, useEffect, useRef } from 'react';

// Visited pages stay mounted behind the active one. Timers, focus and dialogs
// of a page ask here whether it is the one on screen; outside a page (the
// frame, the app's own dialogs) the answer is always yes.
export const PageActiveContext = createContext(true);

export const usePageActive = () => useContext(PageActiveContext);

/**
 * Runs `tick` every `ms` while the page is on screen and `enabled` holds, and
 * at once on return or when `key` (what the tick is about) changes.
 */
export function usePageInterval(tick, ms, enabled = true, key = '') {
  const running = usePageActive() && enabled;
  const tickRef = useRef(tick);
  tickRef.current = tick;
  useEffect(() => {
    if (!running) return undefined;
    tickRef.current();
    const timer = window.setInterval(() => tickRef.current(), ms);
    return () => window.clearInterval(timer);
  }, [running, ms, key]);
}
