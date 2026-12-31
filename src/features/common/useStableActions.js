import { useRef, useState } from 'react';

/**
 * Functions with a fixed identity that always run the version given last. A
 * page that gets its actions this way is drawn again only when its data changes.
 */
export function useStableActions(actions) {
  const latest = useRef(actions);
  latest.current = actions;
  const [stable] = useState(() => Object.fromEntries(
    Object.keys(actions).map((name) => [name, (...args) => latest.current[name](...args)])
  ));
  return stable;
}
