import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PAGE, pageHref, readPageFromHash } from './pages.jsx';

function currentPage() {
  if (typeof window === 'undefined') return DEFAULT_PAGE;
  return readPageFromHash(window.location.hash) || DEFAULT_PAGE;
}

// Hash routing keeps the build a single static file that works from any path.
// A missing or unknown hash is rewritten to the default page without adding a
// history entry, so Back never lands on an empty route.
export function useHashPage() {
  const [page, setPage] = useState(currentPage);

  useEffect(() => {
    const sync = () => {
      const next = readPageFromHash(window.location.hash);
      if (!next) {
        window.history.replaceState(window.history.state, '', pageHref(DEFAULT_PAGE));
      }
      setPage(next || DEFAULT_PAGE);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const navigate = useCallback((key) => {
    setPage(key);
    const href = pageHref(key);
    if (window.location.hash !== href) window.location.hash = href;
  }, []);

  return [page, navigate];
}
