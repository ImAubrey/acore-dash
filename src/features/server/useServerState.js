import { useCallback, useMemo, useRef, useState } from 'react';

/**
 * State that belongs to one server. After a switch it starts again from
 * `create(base)`, and answers that still arrive from the old server are
 * dropped, because every change names the server it is about.
 *
 * `create` must not change between renders.
 */
export function useServerState(apiBase, create) {
  const [state, setState] = useState(() => ({ base: apiBase, value: create(apiBase) }));
  const initial = useMemo(() => create(apiBase), [apiBase]);
  const currentBase = useRef(apiBase);
  currentBase.current = apiBase;

  const update = useCallback((base, change) => {
    if (base !== currentBase.current) return;
    setState((previous) => {
      const known = previous.base === base ? previous.value : create(base);
      const value = typeof change === 'function' ? change(known) : change;
      return previous.base === base && Object.is(value, known) ? previous : { base, value };
    });
  }, []);

  return [state.base === apiBase ? state.value : initial, update];
}
