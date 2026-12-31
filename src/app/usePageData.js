import { useEffect, useMemo } from 'react';

// What each page shows from the server, apart from the live streams.
const PAGE_DATA = {
  dashboard: ['nodes'],
  nodes: ['nodes', 'outbounds', 'routing'],
  rules: ['routing', 'firewall', 'dynamicRules'],
  firewall: ['firewall', 'dynamicRules'],
  subscriptions: ['subscription'],
  inbounds: ['inbounds', 'dns'],
  settings: ['main']
};
const EVERYTHING = [...new Set(Object.values(PAGE_DATA).flat())];

const whenIdle = (task) => {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 500);
  return () => window.clearTimeout(id);
};

/**
 * Reads a page's data again whenever the page is opened. What the other pages
 * need is read once in the background, so that they open complete.
 *
 * `load(name, { silent })` reads one entry of PAGE_DATA and must keep what is
 * on screen until the answer is there.
 */
export function usePageData({ page, apiBase, accessKey, load }) {
  const names = PAGE_DATA[page] || [];
  const started = useMemo(() => new Set(), [apiBase, accessKey]);

  const loadPage = (options) => names.forEach((name) => {
    started.add(name);
    load(name, options);
  });

  useEffect(() => {
    loadPage();
  }, [page, apiBase, accessKey]);

  useEffect(() => {
    let cancelled = false;
    const cancel = whenIdle(async () => {
      for (const name of EVERYTHING) {
        if (cancelled) return;
        if (started.has(name)) continue;
        started.add(name);
        await load(name, { silent: true });
      }
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [apiBase, accessKey]);

  return { reloadPageData: () => loadPage({ silent: true }) };
}
