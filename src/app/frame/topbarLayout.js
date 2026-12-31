import React from 'react';

const COLLAPSE_VIEWPORT_WIDTH = 1024;
const FIT_BUFFER = 12;

export function resolveTopbarLayout({
  viewportWidth = 0,
  containerWidth = 0,
  navContentWidth = 0
} = {}) {
  const width = Number.isFinite(viewportWidth) ? viewportWidth : 0;
  const container = Number.isFinite(containerWidth) ? containerWidth : 0;
  const content = Number.isFinite(navContentWidth) ? navContentWidth : 0;
  const narrowViewport = width > 0 && width < COLLAPSE_VIEWPORT_WIDTH;
  const menuDoesNotFit = container > 0 && content > 0 && content > container - FIT_BUFFER;
  const collapsed = narrowViewport || menuDoesNotFit;

  return {
    collapsed,
    aligned: !collapsed
  };
}

/**
 * Decides whether the page links stand in the topbar or behind a menu button.
 * The links are always measured in the expanded layout: measured in the
 * compact one, a topbar that collapsed once would never expand again.
 * Measuring and restoring happen before the browser paints.
 */
export function useTopbarLayout() {
  const barRef = React.useRef(null);
  const navRef = React.useRef(null);
  const [collapsed, setCollapsed] = React.useState(() => (
    typeof window !== 'undefined' && window.innerWidth < COLLAPSE_VIEWPORT_WIDTH
  ));

  React.useLayoutEffect(() => {
    const measure = () => {
      const bar = barRef.current;
      const nav = navRef.current;
      if (!bar || !nav) return;
      const viewportWidth = window.innerWidth;
      let next = resolveTopbarLayout({ viewportWidth });
      if (!next.collapsed) {
        const compact = bar.classList.contains('is-compact');
        bar.classList.remove('is-compact');
        next = resolveTopbarLayout({
          viewportWidth,
          containerWidth: nav.parentElement.clientWidth,
          navContentWidth: Math.ceil(nav.scrollWidth)
        });
        if (compact) bar.classList.add('is-compact');
      }
      setCollapsed(next.collapsed);
    };

    measure();
    window.addEventListener('resize', measure);
    // The links get their final width when the web font arrives.
    document.fonts?.ready.then(measure);
    document.fonts?.addEventListener?.('loadingdone', measure);
    return () => {
      window.removeEventListener('resize', measure);
      document.fonts?.removeEventListener?.('loadingdone', measure);
    };
  }, []);

  return { barRef, navRef, collapsed };
}
