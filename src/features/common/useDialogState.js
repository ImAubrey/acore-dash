import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MODAL_ANIMATION_MS } from '../../dashboardShared';

const CLOSED = { visible: false, closing: false, data: null };

/** Open state of a dialog. `hide` keeps it mounted until its closing animation is over. */
export function useDialogState() {
  const [state, setState] = useState(CLOSED);
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = useCallback((data = null) => {
    window.clearTimeout(timer.current);
    setState({ visible: true, closing: false, data });
  }, []);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setState((current) => (current.visible ? { ...current, closing: true } : current));
    timer.current = window.setTimeout(() => setState(CLOSED), MODAL_ANIMATION_MS);
  }, []);

  return useMemo(() => ({ ...state, show, hide }), [state, show, hide]);
}
